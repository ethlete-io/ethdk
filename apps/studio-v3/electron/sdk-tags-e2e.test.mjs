import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { BOTH, differentPixels, openProduct } from './fixtures/split-canvas.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';

const EXAMPLES = JSON.parse(readFileSync(new URL('./sdk-tag-examples.json', import.meta.url), 'utf8'));
const LINKS = '<a href="#">First</a><a href="#">Second</a>';

/** The `studio-part` that draws the same as the example of its kind: its appearance and children. */
const PARTS = {
  button: [{ variant: 'tonal', size: 'lg' }, 'Save'],
  card: [{ variant: 'elevated' }, '<h3>Heading</h3><p>Short text</p>'],
  scrollable: [{ itemSize: 'half' }, '<et-card>First</et-card><et-card>Second</et-card><et-card>Third</et-card>'],
  carousel: [{ itemSize: 'full' }, '<et-card>First</et-card><et-card>Second</et-card>'],
  'carousel-headless': [
    { itemSize: 'full' },
    '<div studio-role="track"><p>First</p><p>Second</p></div><button studio-role="previous" type="button">Back</button><button studio-role="next" type="button">Next</button>',
  ],
  tabs: [{ size: 'lg' }, '<p aria-label="Open">Three open</p><p aria-label="Done">Nine done</p>'],
  accordion: [{}, '<p aria-label="Question one">Answer one</p><p aria-label="Question two">Answer two</p>'],
  chip: [{}, 'Label'],
  badge: [{ variant: 'filled', size: 'lg' }, 'New'],
  avatar: [{ shape: 'square', size: 'lg' }, 'AB'],
  divider: [{ orientation: 'horizontal' }, ''],
  breadcrumb: [{}, '<span>Home</span><span>This page</span>'],
  pagination: [{ size: 'sm' }, ''],
  menu: [{}, `More${LINKS}`],
  'navigation-sheet': [{}, `Menu${LINKS}`],
};
const KINDS = Object.keys(PARTS);
const FIELDS = Object.keys(EXAMPLES).filter((kind) => !KINDS.includes(kind));
const partOf = (kind) =>
  kind.endsWith('-headless')
    ? { kind: kind.replace('-headless', ''), tier: 'headless', appearance: PARTS[kind][0] }
    : { kind, appearance: PARTS[kind][0] };

const rowOf = (kind) =>
  `<div class="row" data-kind="${kind}"><div class="tag">${EXAMPLES[kind].html}</div><div class="part"><studio-part ref="p-${kind}">${PARTS[kind][1]}</studio-part></div></div>`;
const PAGE = `<section data-section="werkzeuge" data-name="Werkzeuge"><h2>Werkzeuge</h2>${KINDS.map(rowOf).join('')}</section>`;
const CSS =
  'section{padding:32px}h2{height:40px;margin:0}.row{display:grid;grid-template-columns:480px;margin-bottom:24px}.row>div{padding:8px;min-width:0}.row:not(.old)>.part,.old>.tag{display:none}@media (max-width:600px){section{padding:16px}.row{grid-template-columns:100%}}';

const centerOf = async (locator) => {
  const box = await locator.boundingBox();

  return [box.x + box.width / 2, box.y + box.height / 2];
};

/** Puts `locator` at the same whole pixel of the window at scale 1. */
const placeAt = async ({ page }, locator, spot) => {
  await page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).scale.set(1));
  await waitFor(async () => {
    const box = await locator.boundingBox();
    await page.evaluate(
      ({ x, y }) => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));
        view.tx.update((tx) => tx + x);
        view.ty.update((ty) => ty + y);
      },
      { x: spot.x - box.x, y: spot.y - box.y },
    );
    await page.waitForTimeout(150);
    const moved = await locator.boundingBox();

    return Math.abs(moved.x - spot.x) < 0.01 && Math.abs(moved.y - spot.y) < 0.01;
  }, 'the place at scale 1');
};

const operate = async (opened, device, heading) => {
  const box = opened.canvas().locator(`[data-frame-box="page:${device}"]`);
  await placeAt(opened, box.locator('h2').first(), { x: 500, y: 200 });
  await opened.page.mouse.dblclick(...(await centerOf(box.getByRole('heading', { name: heading, exact: true }))));
  await waitFor(async () => (await box.getAttribute('data-operating')) !== null, `the ${device} frame in use`);

  return box;
};

/** Clicks `trigger` once it stands in view, then names the frame `content` opens in. */
const opensIn = async (opened, trigger, content) => {
  await placeAt(opened, trigger, { x: 520, y: 300 });
  await opened.page.mouse.click(...(await centerOf(trigger)));
  await waitFor(async () => (await content.count()) > 0, 'the overlay opens', 10_000);
  await opened.page.waitForTimeout(700);

  return content.first().evaluate((element) => element.closest('[data-frame-box]')?.dataset.frameBox ?? 'no frame');
};
const closes = async ({ page }, content) => {
  await page.keyboard.press('Escape');
  await waitFor(async () => (await content.count()) === 0, 'the overlay closes', 10_000);
};

/** The slides whose middle stands inside `cell`. */
const shownIn = (cell) =>
  cell.evaluate((element) => {
    const { left, right } = element.getBoundingClientRect();

    return [...element.querySelectorAll('et-card, p')]
      .filter((slide) => {
        const box = slide.getBoundingClientRect();
        const middle = box.left + box.width / 2;

        return middle > left && middle < right;
      })
      .map((slide) => slide.textContent.trim());
  });

test('every SDK part kind has an example, and none needs a Studio name', async () => {
  const { SDK_PARTS } = await import('../src/app/sdk-parts.ts');
  const wanted = Object.entries(SDK_PARTS).flatMap(([kind, row]) => [
    kind,
    ...(row.headless ? [`${kind}-headless`] : []),
  ]);
  assert.deepEqual([...KINDS].sort(), wanted.sort());
  for (const kind of wanted) assert.ok(kind in EXAMPLES, kind);
  for (const [kind, { html }] of Object.entries(EXAMPLES)) assert.doesNotMatch(html, /studio|\|/iu, kind);
});

test('the SDK tag of every kind looks like its studio-part and works in use', { timeout: 300_000 }, async (t) => {
  const parts = Object.fromEntries(KINDS.map((kind) => [`p-${kind}`, partOf(kind)]));
  const opened = await openProduct(t, {
    'pages/start/page.html': PAGE,
    'pages/start/page.css': CSS,
    'pages/start/page.component.ts': EXAMPLES['navigation-sheet'].source.join('\n'),
    'parts.json': JSON.stringify({ version: 1, parts }),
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
  const different = {};
  for (const kind of KINDS) {
    const images = [];
    for (const side of ['tag', 'part']) {
      const row = desktop.locator(`[data-kind="${kind}"]`);
      const cell = row.locator(`> .${side}`);
      await row.evaluate((element, isOld) => element.classList.toggle('old', isOld), side === 'part');
      await page.waitForTimeout(300);
      await placeAt(opened, cell, { x: 500, y: 300 });
      await page.mouse.move(5, 5);
      const { width, height } = await cell.boundingBox();
      const png = await page.screenshot({
        clip: { x: 500, y: 300, width: Math.floor(width), height: Math.floor(height) },
      });
      images.push(PNG.sync.read(png));
    }
    await desktop.locator(`[data-kind="${kind}"]`).evaluate((element) => element.classList.remove('old'));
    const count = differentPixels(images[0], images[1]);
    if (count) different[kind] = count;
  }
  assert.deepEqual(different, {});

  for (const device of BOTH) {
    const box = await operate(opened, device, 'Werkzeuge');
    const cell = (kind) => box.locator(`[data-kind="${kind}"] > .tag`);
    const showOnly = (shown) =>
      box
        .locator('.row')
        .evaluateAll(
          (rows, kind) => rows.forEach((row) => (row.style.display = row.dataset.kind === kind ? '' : 'none')),
          shown,
        );
    const click = async (locator) => {
      await placeAt(opened, locator, { x: 520, y: 300 });
      await page.mouse.click(...(await centerOf(locator)));
      await page.waitForTimeout(700);
    };
    // The phone frame cuts what stands below its screen, so each kind is used alone.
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
      await placeAt(opened, cell(kind), { x: 500, y: 300 });
      const before = await shownIn(cell(kind));
      await click(cell(kind).getByRole('button', { name: /next/iu }).first());
      assert.deepEqual([before, await shownIn(cell(kind))], [['First'], ['Second']], `${device} ${kind}`);
    }
    await showOnly('menu');
    const entries = canvas().locator('et-menu a');
    const place = await opensIn(opened, cell('menu').getByRole('button', { name: 'More' }), entries);
    await shot(`${device}-menu`);
    assert.deepEqual([place, await entries.count()], [`page:${device}`, 2]);
    await closes(opened, entries);
    await showOnly('navigation-sheet');
    const links = canvas().locator('et-overlay-body a');
    assert.equal(
      await opensIn(opened, cell('navigation-sheet').getByRole('button', { name: 'Menu' }), links),
      `page:${device}`,
    );
    await shot(`${device}-sheet`);
    const strategy = await links
      .first()
      .evaluate((element) => element.closest('[class*="et-overlay--"]')?.className ?? '');
    assert.match(strategy, device === 'phone' ? /bottom-sheet/u : /right-sheet/u);
    await closes(opened, links);
    await page.keyboard.press('Escape');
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
    const box = await operate(opened, device, 'Werkzeuge');
    const click = async (locator) => {
      await placeAt(opened, locator, { x: 520, y: 300 });
      await page.mouse.click(...(await centerOf(locator)));
      await page.waitForTimeout(500);
    };
    await click(box.locator('et-input input'));
    await page.keyboard.type('Kim');
    await click(box.locator('et-checkbox'));
    await click(box.getByText('Open', { exact: true }));
    const option = canvas().locator('et-select-option:visible', { hasText: 'Second' });
    assert.equal(await opensIn(opened, box.locator('et-select'), option), `page:${device}`);
    await shot(`${device}-select`);
    await page.mouse.click(...(await centerOf(option)));
    await waitFor(async () => (await box.locator('output').textContent()) === 'Kim/b/true/open', `${device} values`);
    await page.keyboard.press('Escape');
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
    const box = await operate(opened, device, 'Gruppen');
    const entries = canvas().locator('et-menu a');
    assert.equal(await opensIn(opened, box.locator('[etMenuTrigger]'), entries), `page:${device}`);
    const lines = (await entries.allTextContents()).map((line) => line.trim());
    assert.deepEqual(lines, ['Jugend', 'Erwachsene', 'Senioren']);
    await shot(`${device}-menu-rows`);
    await closes(opened, entries);
    await page.keyboard.press('Escape');
  }
});
