import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, openProduct } from './fixtures/split-canvas.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];

const part = (dir, id, { name, tag, html, page, css = '' }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify({ name, tag, page }),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: `:host { display: block; padding: 24px; } ${css}`,
});

const ENTRIES = ['Tisch', 'Bank'];
const ROWS = ['Aus Eiche', 'Hobelbank', 'Weiter', 'Brett'];

const FILES = {
  'pages/start/page.html': '<section studio-element-teil data-section="teil" data-name="Werkstatt"></section>',
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  ...part('elements', 'teil', {
    name: 'Werkstatt',
    page: 'start',
    tag: 'section',
    html: '<h1>Oben</h1><div studio-component-kasten></div><div studio-component-breit></div>',
  }),
  ...part('components', 'kasten', {
    name: 'Holzkasten',
    tag: 'div',
    html: `<h2>Aus Eiche</h2><studio-media kind="image" asset="hobelbank" label="Hobelbank" purpose="Foto" aspect="4:3"></studio-media><button>Weiter</button>${ENTRIES.map((word) => `<article studio-component-eintrag><h3>${word}</h3></article>`).join('')}`,
    css: 'studio-media { display: block; width: 320px; }',
  }),
  ...part('components', 'breit', {
    name: 'Breit',
    tag: 'div',
    html: '<b>Nur breit</b>',
    css: '@media (max-width: 600px) { :host { display: none; } }',
  }),
  ...part('components', 'eintrag', { name: 'Brett', tag: 'article', html: '<ng-content />' }),
};

const outlineOf = (page) => {
  const tree = page.locator('et-tree[aria-label="Aufbau"]');
  const row = (label, scope = tree) =>
    scope
      .locator('.et-tree-node-label')
      .filter({ has: page.locator(`[title="${label}"]`) })
      .first();
  const listed = (level) =>
    tree
      .locator(`.et-tree-node[aria-level="${level}"] [title]`)
      .evaluateAll((all) => all.map((one) => one.getAttribute('title')));
  const lists = async (level, expected) => {
    let last;
    await waitFor(
      async () => {
        last = await listed(level);

        return JSON.stringify(last) === JSON.stringify(expected);
      },
      `${expected} in „Aufbau“`,
      30_000,
    ).catch(() => assert.deepEqual(last, expected));
  };
  const selected = () => tree.locator('.et-tree-node[aria-selected="true"] [title]').first().getAttribute('title');

  return { row, listed, lists, selected };
};

test('„Aufbau“ lists and marks the elements of an open component', { timeout: 300_000 }, async (t) => {
  const { page, canvas } = await openProduct(t, FILES);
  const { row, listed, lists, selected } = outlineOf(page);
  const markOver = (text) =>
    canvas()
      .locator('[data-frame-box$=":desktop"]')
      .evaluate((frame, text) => {
        const mark = frame.querySelector('.outline-et-tone-brand-fill');
        const element = [...frame.querySelectorAll('h2, button, article')].find(
          (one) => one.innerText.trim() === text && one.getClientRects().length,
        );
        if (!mark || !element) return false;
        const [a, b] = [mark.getBoundingClientRect(), element.getBoundingClientRect()];

        return ['left', 'top', 'width', 'height'].every((side) => Math.abs(a[side] - b[side]) < 2);
      }, text);
  const shot = (step) => shotDir && page.screenshot({ path: join(shotDir, `component-outline-${step}.png`) });

  const expectOnlyDevice = async (drawn, other) => {
    const device = (label) => page.getByRole('radio', { name: label, exact: true });
    await waitFor(async () => (await device(drawn).getAttribute('aria-checked')) === 'true', `${drawn} is chosen`);
    assert.ok(await device(other).isDisabled(), `the component is not drawn on ${other}`);
  };

  const components = page.locator('et-tree[aria-label="Komponenten"]');
  await lists(1, ['Werkstatt']);
  const branch = components
    .locator('.et-tree-node[aria-expanded]')
    .filter({ has: page.locator('[title="Holzkasten"]') });
  const before = await branch.getAttribute('aria-expanded');
  for (const expanded of [before === 'true' ? 'false' : 'true', before]) {
    await branch.locator('et-tree-marker').click();
    await waitFor(async () => (await branch.getAttribute('aria-expanded')) === expanded, 'the marker folds its row');
    await page.waitForTimeout(400);
    assert.deepEqual(await listed(1), ['Werkstatt'], 'the marker opens no component');
  }
  await row('Holzkasten', components).click();
  await lists(1, ROWS);
  assert.equal(
    await page.evaluate(() => document.activeElement?.querySelector('[title]')?.getAttribute('title')),
    'Holzkasten',
    'the clicked row keeps the focus',
  );
  assert.match(await row('Brett').innerText(), /2/u);
  await row('Aus Eiche').click();
  await waitFor(() => markOver('Aus Eiche'), 'the row marks its element');
  await shot('row');

  const picture = page.locator('[data-image-entry="hobelbank"][aria-current="true"]');
  await row('Hobelbank').click();
  await picture.waitFor();
  assert.equal(await selected(), 'Hobelbank');
  await shot('picture');
  await row('Aus Eiche').click();
  await picture.waitFor({ state: 'detached' });
  await waitFor(() => markOver('Aus Eiche'), 'the next row marks its element again');

  await page.keyboard.press('Escape');
  await waitFor(async () => !(await markOver('Aus Eiche')), 'Esc takes the mark away');
  await lists(1, ROWS);

  const box = await canvas().locator('[data-frame-box$=":desktop"] article').filter({ hasText: 'Bank' }).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await waitFor(() => markOver('Bank'), 'a click marks its element');
  await waitFor(async () => (await selected()) === 'Bank', 'a click marks its row');
  await lists(2, ENTRIES);
  await shot('canvas');

  await expectOnlyDevice('Desktop', 'Mobil');
  await row('Brett').click();
  await lists(1, ['Tisch']);
  await shot('opened');

  await row('Breit', components).click();
  await lists(1, ['Nur breit']);
  await expectOnlyDevice('Desktop', 'Mobil');
  await page.keyboard.press('Escape');
  await lists(1, ['Werkstatt']);
});

test(
  '„Aufbau“ lists and marks the elements of a component with a table of its values',
  { timeout: 300_000 },
  async (t) => {
    const { page, canvas, pick, shot, errors } = await openProduct(t, CLUB);
    const { row, lists, selected } = outlineOf(page);
    const rest = () =>
      canvas().locator('[data-frame-box*="-use-inputs-"] [data-use-line="rest"] [data-use-cell]').first();
    const markOver = (tag) =>
      rest().evaluate((cell, tag) => {
        const mark = cell.closest('[data-frame-box]').querySelector('.outline-et-tone-brand-fill');
        const element = cell.querySelector(tag);
        if (!mark || !element) return false;
        const [a, b] = [mark.getBoundingClientRect(), element.getBoundingClientRect()];

        return ['left', 'top', 'width', 'height'].every((side) => Math.abs(a[side] - b[side]) < 2);
      }, tag);

    await pick('Spiel');
    await rest().waitFor({ timeout: 60_000 });
    const rows = await rest()
      .locator('b, span')
      .evaluateAll((all) => all.map((one) => one.textContent.trim()));
    assert.ok(rows.length);
    await lists(1, rows);
    await shot('component-outline-table');

    await row(rows[0]).click();
    await waitFor(() => markOver('b'), 'the row marks its element in the cell at rest');
    await shot('component-outline-table-row');
    await page.keyboard.press('Escape');
    await waitFor(async () => !(await markOver('b')), 'Esc takes the mark away');

    const box = await rest().locator('b').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await waitFor(() => markOver('b'), 'a click marks its element');
    await waitFor(async () => (await selected()) === rows[0], 'a click marks its row');

    const input = page.locator('[data-input-field="heim"]');
    await input.getByRole('switch').click();
    const tried = canvas()
      .locator('[data-frame-box]:not([data-frame-box*="-use-inputs-"]) [studio-component-spiel]')
      .filter({ visible: true });
    await tried.first().waitFor({ timeout: 30_000 });
    assert.equal(await tried.locator('span').count(), 0, 'the tried value shows beside the table');
    await page.waitForTimeout(1_000);
    await lists(1, rows);
    await shot('component-outline-table-tried');
    assert.deepEqual(errors, []);
  },
);
