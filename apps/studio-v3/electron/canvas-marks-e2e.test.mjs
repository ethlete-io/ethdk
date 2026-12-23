import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { PICKS } from './fixtures/section-pick.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import { splitOf } from './split-start-page.mjs';

const set = (name) => JSON.stringify({ name, fields: { text: 'Text' }, rows: [{ text: name }] });
const loop = (id) => `@for (row of ${id}(); track row.text) { <div>{{ row.text }}</div> }`;

const filesOf = async ({ name, section }) => {
  const read = (ext) =>
    readFile(
      new URL(`./fixtures/split-pages/${name}/pages/start/layouts-round-1/seite.${ext}`, import.meta.url),
      'utf8',
    );
  const [html, css, source] = await Promise.all(['html', 'css', 'component.ts'].map(read));
  const { files } = splitOf({ html, css, source });
  const dir = `elements/${section}/${section}`;

  return {
    ...files,
    'data/eins.json': set('Eins'),
    'data/zwei.json': set('Zwei'),
    [`${dir}.html`]: `
      <div class="zeilen"><div>${loop('eins')}</div><div>${loop('zwei')}</div></div>
      <div class="schmuck" aria-hidden="true">${loop('eins')}</div>
      <div studio-component-bewegung></div>`,
    [`${dir}.css`]: `
      :host { position: relative; display: block; min-height: 220px; padding: 48px 24px 24px; }
      .zeilen { display: grid; width: 140px; pointer-events: none; }
      .zeilen > div { grid-area: 1 / 1; }
      .schmuck { position: absolute; inset: 0; pointer-events: none; }
      .schmuck > div { width: 100%; height: 100%; }`,
    'components/bewegung/bewegung.json': JSON.stringify({ tag: 'div', name: 'Bewegung' }),
    'components/bewegung/bewegung.html': `
      <div [class.versetzt]="versetzt">
        <button et-button type="button" (click)="versetzt = true">Verschieben</button>
      </div>`,
    'components/bewegung/bewegung.css': `
      :host { display: block; width: max-content; margin-top: 24px; transition: transform 400ms; }
      :host:has(.versetzt) { transform: translateX(64px); }`,
    'components/bewegung/bewegung.component.ts': 'export class Bewegung { protected versetzt = false; }',
  };
};

const pickSection = async (page, section) =>
  page
    .locator('nav[aria-label="Explorer"] .et-tree-node-label')
    .filter({ has: page.locator(`[title="${await section.getAttribute('data-name')}"]`) })
    .last()
    .click({ timeout: 60_000 });

const sameBox = (a, b) => !!a && !!b && ['x', 'y', 'width', 'height'].every((side) => Math.abs(a[side] - b[side]) < 1);

for (const fixture of PICKS) {
  test(`${fixture.name}: one hint per set and the mark follows a transform`, { timeout: 240_000 }, async (t) => {
    const { page, canvas, shot } = await openProduct(t, await filesOf(fixture));
    const desktop = canvas().locator('[data-frame-id="page:desktop"][data-ready]');
    const section = desktop.locator(`[data-section="${fixture.section}"]`);
    const component = section.locator('[studio-component-bewegung]');
    const button = component.getByRole('button', { name: 'Verschieben' });
    const mark = desktop.locator('.outline-4');
    const badges = desktop.locator('[data-set-badge]');
    await button.waitFor({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Einpassen' }).click();
    await pickSection(page, section);
    await waitFor(async () => sameBox(await mark.boundingBox(), await section.boundingBox()), 'section marked');
    await waitFor(async () => {
      const { x, y } = await button.boundingBox();
      if (Math.abs(x - 620) < 1 && Math.abs(y - 390) < 1) return true;
      await page.evaluate(
        ({ x, y }) => {
          const view = window.ng.getComponent(document.querySelector('et-canvas'));
          view.tx.update((tx) => tx + 620 - x);
          view.ty.update((ty) => ty + 390 - y);
        },
        { x, y },
      );
      return false;
    }, 'section in view');

    const { x, y, width, height } = await button.boundingBox();
    await page.mouse.click(x + width / 2, y + height / 2);
    await waitFor(async () => sameBox(await mark.boundingBox(), await component.boundingBox()), 'component marked');

    const rows = await Promise.all(
      ['eins', 'zwei'].map((id) => section.locator(`.zeilen [data-set="${id}"]`).boundingBox()),
    );
    assert.ok(sameBox(...rows), 'the visible rows overlap');
    const hints = await badges.all();
    assert.deepEqual((await badges.allTextContents()).map((text) => text.trim()).sort(), [
      'Serverdaten · Eins',
      'Serverdaten · Zwei',
    ]);
    const [above, below] = (await Promise.all(hints.map((hint) => hint.boundingBox()))).sort((a, b) => a.y - b.y);
    assert.ok(above.y + above.height <= below.y + 0.1, 'both names are readable');
    const rings = await desktop.locator('[data-set-outline]').all();
    assert.equal(rings.length, 2);
    for (const ring of rings) assert.ok(sameBox(await ring.boundingBox(), rows[0]), 'the outline excludes decoration');

    await button.evaluate((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      element.dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true, clientX: x + width / 2, clientY: y + height / 2 }),
      );
    });
    await canvas().locator('[data-frame-box="page:desktop"][data-operating]').waitFor();
    await shot(`g27-${fixture.name}-vor`);
    const before = await component.boundingBox();
    await button.click();
    await waitFor(
      () => component.evaluate((element) => element.matches(':has(.versetzt)') && element.getAnimations().length === 0),
      'transform transition finished',
    );
    const after = await component.boundingBox();
    assert.ok(after.x > before.x + 5, 'the component moved');
    assert.ok(Math.abs(after.width - before.width) < 1 && Math.abs(after.height - before.height) < 1);
    await waitFor(
      async () => sameBox(await mark.boundingBox(), after),
      'the mark follows the component to within 1 px',
      5_000,
    );
    await shot(`g27-${fixture.name}-nach`);
  });
}

const besideOf = async (t, fixture, columns) => {
  const files = await filesOf(fixture);
  const css = `elements/${fixture.section}/${fixture.section}.css`;
  files[css] += `
      .zeilen { grid-template-columns: ${columns}; column-gap: 8px; width: max-content; }
      .zeilen > div { grid-area: auto; }`;
  const product = await openProduct(t, files);
  const desktop = product.canvas().locator('[data-frame-id="page:desktop"][data-ready]');
  const section = desktop.locator(`[data-section="${fixture.section}"]`);
  await section.waitFor({ timeout: 60_000 });
  await product.page.getByRole('button', { name: 'Einpassen' }).click();
  await pickSection(product.page, section);

  const hintsOf = async () => {
    const boxes = async (locator) =>
      (await Promise.all((await locator.all()).map((element) => element.boundingBox()))).sort((a, b) => a.x - b.x);

    return [await boxes(desktop.locator('[data-set-badge]')), await boxes(desktop.locator('[data-set-outline]'))];
  };

  return { ...product, hintsOf };
};

const onOwnOutline = (badge, ring) => Math.abs(badge.x - ring.x) < 1 && Math.abs(badge.y + badge.height - ring.y) < 1;

for (const fixture of PICKS) {
  test(`${fixture.name}: sets side by side keep each hint at its own outline`, { timeout: 240_000 }, async (t) => {
    const { hintsOf, shot } = await besideOf(t, fixture, '320px 320px');
    await waitFor(
      async () => {
        const [badges, rings] = await hintsOf();

        return badges.length === 2 && rings.length === 2 && badges.every((badge, i) => onOwnOutline(badge, rings[i]));
      },
      'both hints on their own outline',
      10_000,
    );
    await shot(`g27-${fixture.name}-nebeneinander`);
  });

  test(
    `${fixture.name}: hints of narrow sets side by side do not cover each other`,
    { timeout: 240_000 },
    async (t) => {
      const { hintsOf, shot } = await besideOf(t, fixture, '40px 40px');
      await waitFor(
        async () => {
          const [badges, rings] = await hintsOf();
          if (badges.length !== 2 || rings.length !== 2) return false;
          const [first, second] = badges.sort((a, b) => a.y - b.y);

          return onOwnOutline(first, rings[0]) && first.y + first.height <= second.y + 0.1;
        },
        'the second hint moves below the first',
        10_000,
      );
      await shot(`g27-${fixture.name}-schmal`);
    },
  );
}
