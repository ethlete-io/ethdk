import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { BOTH, openProduct } from './fixtures/split-canvas.mjs';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';
import { waitFor } from './fixtures/canvas-app.mjs';

const EXAMPLES = JSON.parse(readFileSync(new URL('./sdk-tag-examples.json', import.meta.url), 'utf8'));
/** The examples of a kind the prompt lists with its inputs; the others are form fields. */
const KINDS = Object.keys(EXAMPLES).filter((kind) => kind.replace('-headless', '') in SDK_PARTS);
const FIELDS = Object.keys(EXAMPLES).filter((kind) => !KINDS.includes(kind));

const rowOf = (kind) => `<div class="row" data-kind="${kind}"><div class="tag">${EXAMPLES[kind].html}</div></div>`;
const PAGE = `<section data-section="werkzeuge" data-name="Werkzeuge"><h2>Werkzeuge</h2>${KINDS.map(rowOf).join('')}</section>`;
const CSS =
  'section{padding:32px}h2{height:40px;margin:0}.row{display:grid;grid-template-columns:480px;margin-bottom:24px}.row>div{padding:8px;min-width:0}@media (max-width:600px){section{padding:16px}.row{grid-template-columns:100%}}';

const centerOf = async (locator) => {
  const box = await locator.boundingBox();

  return [box.x + box.width / 2, box.y + box.height / 2];
};

/** Clicks `trigger` once it stands in view, then says whether `content` opens in the prototype. */
const opensIn = async (opened, trigger, content) => {
  await trigger.scrollIntoViewIfNeeded();
  await opened.page.mouse.click(...(await centerOf(trigger)));
  await waitFor(async () => (await content.count()) > 0, 'the overlay opens', 10_000);
  await opened.page.waitForTimeout(700);

  return content
    .first()
    .evaluate((element) => (element.closest('[data-screen]') ? 'the screen' : 'outside the screen'));
};
const closes = async ({ page }, content) => {
  await page.keyboard.press('Escape');
  await waitFor(async () => (await content.count()) === 0, 'the overlay closes', 10_000);
};

/** The slides whose middle stands inside `cell`. */
const shownIn = (cell) =>
  cell.evaluate((element) => {
    const { left, right } = element.getBoundingClientRect();

    return [...element.querySelectorAll('.et-carousel-item')]
      .filter((slide) => {
        const box = slide.getBoundingClientRect();
        const middle = box.left + box.width / 2;

        return middle > left && middle < right;
      })
      .map((slide) => slide.textContent.trim());
  });

test('every SDK part kind has an example, and none needs a Studio name', async () => {
  const wanted = Object.entries(SDK_PARTS).flatMap(([kind, row]) => [
    kind,
    ...(row.headless ? [`${kind}-headless`] : []),
  ]);
  for (const kind of wanted) assert.ok(kind in EXAMPLES, kind);
  for (const [kind, { html }] of Object.entries(EXAMPLES))
    assert.doesNotMatch(html.replaceAll('<studio-icon ', '<'), /studio|\|/iu, kind);
});

test('no example fixes where something opens, on which device or what it holds', () => {
  for (const [kind, example] of Object.entries(EXAMPLES))
    assert.doesNotMatch(
      JSON.stringify(example),
      /inject\w+Strategy|breakpoint|\bsheet\b|\bphone\b|\bdesktop\b|navigation|<nav\b/iu,
      kind,
    );
});

/** Two products that open their own content from the same example, each at a place of its own. */
const OPENED = {
  tischlerei: {
    section: 'holz',
    button: 'Eiche ansehen',
    title: 'Eiche, geölt',
    place: 'placement="top-start"',
    isPlaced: (opener, panel) => panel.y + panel.height <= opener.y,
  },
  lagerleitstand: {
    section: 'tore',
    button: 'Tor 4 sperren',
    title: 'Tor 4 bis 14:00 sperren',
    place: 'mode="modal"',
    isPlaced: (opener, panel, screen) =>
      Math.abs(panel.x + panel.width / 2 - (screen.x + screen.width / 2)) < 2 && panel.y > opener.y + opener.height,
  },
};

for (const [product, { section, button, title, place, isPlaced }] of Object.entries(OPENED))
  test(
    `${product}: the overlay example opens at the place the page gives it and closes again`,
    {
      timeout: 240_000,
    },
    async (t) => {
      const html = EXAMPLES.overlay.html
        .replace('<div etOverlay>', `<div etOverlay ${place}>`)
        .replace('Open<', `${button}<`)
        .replace('Title<', `${title}<`)
        .replace('Close<', 'Fertig<');
      const opened = await openProduct(t, {
        'pages/start/page.html': `<section data-section="${section}" data-name="Bereich"><h2>${title}</h2>${html}</section>`,
        'pages/start/page.css': 'section{padding:120px 24px;min-height:600px}h2{margin:0 0 24px}',
      });
      const { canvas, page, shot } = opened;
      await waitFor(async () => (await canvas().locator('[etOverlayTrigger]').count()) === 2, 'both frames');
      for (const device of BOTH) {
        const box = await openPrototype({ page, canvas: canvas() }, device);
        const opener = box.getByRole('button', { name: button });
        const close = canvas().getByRole('button', { name: 'Fertig' });
        assert.equal(await opensIn(opened, opener, close), 'the screen');
        await shot(`${product}-${device}-overlay`);
        const panel = await canvas().locator('et-overlay-template-host, .et-overlay-template-host').boundingBox();
        const screen = await canvas().locator('[data-screen]').boundingBox();
        assert.ok(isPlaced(await opener.boundingBox(), panel, screen), JSON.stringify({ device, panel, screen }));
        await page.mouse.click(...(await centerOf(close)));
        await waitFor(async () => (await close.count()) === 0, `${device} closes`, 10_000);
        await leavePrototype({ page, canvas: canvas() });
      }
    },
  );

test('the SDK tag of every kind draws and works in use', { timeout: 300_000 }, async (t) => {
  const opened = await openProduct(t, {
    'pages/start/page.html': PAGE,
    'pages/start/page.css': CSS,
  });
  const { page, canvas, shot, errors } = opened;
  const desktop = canvas().locator('[data-frame-box="page:desktop"]');
  await waitFor(async () => (await desktop.locator('.row').count()) === KINDS.length, 'the page').catch(
    async (error) => {
      throw new Error(`${error.message}\n${await canvas().locator('body').innerText()}\n${errors.join('\n')}`);
    },
  );
  await page.waitForTimeout(2000);
  await shot('all-kinds');
  for (const device of BOTH) {
    const box = await openPrototype({ page, canvas: canvas() }, device);
    const cell = (kind) => box.locator(`[data-kind="${kind}"] > .tag`);
    const showOnly = (shown) =>
      box
        .locator('.row')
        .evaluateAll(
          (rows, kind) => rows.forEach((row) => (row.style.display = row.dataset.kind === kind ? '' : 'none')),
          shown,
        );
    const click = async (locator) => {
      await locator.scrollIntoViewIfNeeded();
      await page.mouse.click(...(await centerOf(locator)));
      await page.waitForTimeout(700);
    };
    await showOnly('tabs');
    await click(cell('tabs').getByRole('tab', { name: 'Done' }));
    assert.equal(await cell('tabs').getByText('Nine done').isVisible(), true);
    await showOnly('accordion');
    await click(cell('accordion').getByRole('button', { name: 'Question one' }));
    assert.equal(
      await cell('accordion').getByRole('button', { name: 'Question one' }).getAttribute('aria-expanded'),
      'true',
    );
    for (const kind of ['carousel', 'carousel-headless']) {
      await showOnly(kind);
      await cell(kind).scrollIntoViewIfNeeded();
      const before = await shownIn(cell(kind));
      await click(cell(kind).getByRole('button', { name: 'Nächste Folie', exact: true }));
      assert.deepEqual([before, await shownIn(cell(kind))], [['First'], ['Second']], `${device} ${kind}`);
    }
    await showOnly('menu');
    const entries = canvas().locator('et-menu a');
    const place = await opensIn(opened, cell('menu').getByRole('button', { name: 'More' }), entries);
    await shot(`${device}-menu`);
    assert.deepEqual([place, await entries.count()], ['the screen', 2]);
    await closes(opened, entries);
    await showOnly('overlay');
    const opener = cell('overlay').getByRole('button', { name: 'Open' });
    const close = canvas().getByRole('button', { name: 'Close', exact: true });
    assert.equal(await opensIn(opened, opener, close), 'the screen');
    await shot(`${device}-overlay`);
    await closes(opened, close);
    await opensIn(opened, opener, close);
    await click(close);
    await waitFor(async () => (await close.count()) === 0, `${device} its own button closes the overlay`, 10_000);
    await leavePrototype({ page, canvas: canvas() });
  }
});

test('the form fields of the examples draw and keep what is typed and chosen', { timeout: 240_000 }, async (t) => {
  const opened = await openProduct(t, {
    'pages/start/page.html': `<section data-section="werkzeuge" data-name="Werkzeuge"><h2>Werkzeuge</h2>${FIELDS.map((kind) => EXAMPLES[kind].html).join('')}<output>{{ name() }}/{{ group() }}/{{ agreed() }}/{{ filter() }}</output></section>`,
    'pages/start/page.css': 'section{display:grid;gap:24px;padding:32px}h2{height:40px;margin:0}',
    'pages/start/page.component.ts':
      "import { signal } from '@angular/core';\nexport class Page {\n  protected name = signal('');\n  protected group = signal('a');\n  protected agreed = signal(false);\n  protected filter = signal('all');\n}\n",
  });
  const { canvas, page, shot, errors } = opened;
  const desktop = canvas().locator('[data-frame-box="page:desktop"]');
  await waitFor(async () => (await desktop.locator('output').count()) === 1, 'the page').catch(async (error) => {
    throw new Error(`${error.message}\n${await canvas().locator('body').innerText()}\n${errors.join('\n')}`);
  });
  await page.waitForTimeout(1500);
  await shot('fields');
  for (const device of BOTH) {
    const box = await openPrototype({ page, canvas: canvas() }, device);
    const click = async (locator) => {
      await locator.scrollIntoViewIfNeeded();
      await page.mouse.click(...(await centerOf(locator)));
      await page.waitForTimeout(500);
    };
    await click(box.locator('et-input input'));
    await page.keyboard.type('Kim');
    await click(box.locator('et-checkbox'));
    await click(box.getByText('Open', { exact: true }));
    const option = canvas().locator('et-select-option:visible', { hasText: 'Second' });
    assert.equal(await opensIn(opened, box.locator('et-select'), option), 'the screen');
    await shot(`${device}-select`);
    await page.mouse.click(...(await centerOf(option)));
    await waitFor(async () => (await box.locator('output').textContent()) === 'Kim/b/true/open', `${device} values`);
    await waitFor(async () => (await option.count()) === 0, `${device} the list closes`, 10_000);
    await leavePrototype({ page, canvas: canvas() });
  }
});

test('a menu lists the rows of a data set, one entry each, in both frames', { timeout: 240_000 }, async (t) => {
  const opened = await openProduct(t, {
    'pages/start/page.html':
      '<section data-section="gruppen" data-name="Gruppen"><h2>Gruppen</h2><div etMenu><button et-button etMenuTrigger type="button">Gruppe</button><ng-template etMenuSurface><et-menu>@for (gruppe of gruppen(); track $index) {<a et-menu-item href="#">{{ gruppe.titel }}</a>}</et-menu></ng-template></div></section>',
    'pages/start/page.css': 'section{padding:32px;height:320px}',
    'data/gruppen.json': JSON.stringify({
      name: 'Gruppen',
      fields: { titel: 'Titel' },
      rows: [{ titel: 'Jugend' }, { titel: 'Erwachsene' }, { titel: 'Senioren' }],
    }),
  });
  const { canvas, page, shot } = opened;
  await waitFor(async () => (await canvas().locator('[etMenuTrigger]').count()) === 2, 'the page in both frames');
  await page.waitForTimeout(1500);
  for (const device of BOTH) {
    const box = await openPrototype({ page, canvas: canvas() }, device);
    const entries = canvas().locator('et-menu a');
    assert.equal(await opensIn(opened, box.locator('[etMenuTrigger]'), entries), 'the screen');
    const lines = (await entries.allTextContents()).map((line) => line.trim());
    assert.deepEqual(lines, ['Jugend', 'Erwachsene', 'Senioren']);
    await shot(`${device}-menu-rows`);
    await closes(opened, entries);
    await leavePrototype({ page, canvas: canvas() });
  }
});
