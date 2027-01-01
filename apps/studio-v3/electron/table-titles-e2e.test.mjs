import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const tablesIn = (canvas) =>
  canvas().evaluate(() =>
    [...document.querySelectorAll('[data-frame-box] [data-design-host]:not([inert]) [data-drawing]')]
      .filter((drawing) => drawing.checkVisibility() && drawing.querySelector('[data-use-column]'))
      .map((drawing) => {
        const scale = drawing.getBoundingClientRect().width / drawing.offsetWidth;
        const visible = (selector) => [...drawing.querySelectorAll(selector)].filter((one) => one.checkVisibility());
        const textBoxOf = (title) => {
          const range = document.createRange();
          range.selectNodeContents(title);

          return range.getBoundingClientRect();
        };
        const titles = visible('th, [data-use-cell-title]').filter(({ textContent }) => textContent);
        const cells = visible('[data-use-cell], td[data-use-column] > :not([data-use-cell-title])');
        const frame = drawing.getBoundingClientRect();
        const cellBoxes = cells.map((cell) => cell.getBoundingClientRect());

        return {
          stacked: !!drawing.querySelector('[data-use-stacked]'),
          texts: titles.map(({ textContent }) => textContent),
          sizes: titles.map((title) => parseFloat(getComputedStyle(title).fontSize) * scale),
          note: drawing.dataset.useAlso ? parseFloat(getComputedStyle(drawing, '::before').fontSize) * scale : null,
          covering: titles
            .filter((title) => {
              const box = textBoxOf(title);

              return cellBoxes.some(
                (cell) =>
                  box.left < cell.right && box.right > cell.left && box.top < cell.bottom && box.bottom > cell.top,
              );
            })
            .map(({ textContent }) => textContent),
          cut: titles
            .filter((title) => {
              const [text, own] = [textBoxOf(title), title.getBoundingClientRect()];

              return (
                text.left < own.left - 1 ||
                text.right > own.right + 1 ||
                text.left < frame.left ||
                text.right > frame.right
              );
            })
            .map(({ textContent }) => textContent),
          lines: titles.map((title) => {
            const range = document.createRange();
            range.selectNodeContents(title);

            return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
          }),
          cells: cells.map((cell) => [cell.offsetWidth, cell.offsetHeight]),
          places: cells.map((cell) => {
            const box = cell.getBoundingClientRect();

            return [(box.left - frame.left) / scale, (box.top - frame.top) / scale].map(
              (side) => Math.round(side * 100) / 100,
            );
          }),
        };
      }),
  );

const page = (html) => ({
  'pages/start/page.html': html,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
});

const PRODUCTS = {
  tischlerei: {
    part: 'Hinweis',
    cellWidth: 700,
    named: 'Ruhig · Termin steht und die Werkstatt meldet sich am Vortag',
    files: {
      ...page(
        '<main data-section="werkstatt" data-name="Werkstatt" style="width: 700px"><p studio-component-hinweis></p></main>',
      ),
      'components/hinweis/hinweis.json': JSON.stringify({ name: 'Hinweis', tag: 'p' }),
      'components/hinweis/hinweis.drawings.html':
        '<div data-drawing="Termin steht und die Werkstatt meldet sich am Vortag"><p studio-component-hinweis></p></div>',
      'components/hinweis/hinweis.html':
        '@if (mitAusfuehrlicherErklaerung()) {<b>Lang</b>}<button type="button" [class]="anlass()">Termin</button>',
      'components/hinweis/hinweis.css':
        ':host { display: block; box-sizing: border-box; width: 700px; margin: 0; padding: 20px; background: rgb(20, 60, 40); } .eilt { background: rgb(200, 80, 20); }',
      'components/hinweis/hinweis.component.ts':
        "export class Hinweis { public anlass = input<'ruhig' | 'eilt'>('ruhig'); public mitAusfuehrlicherErklaerung = input(false); }",
    },
  },
  lagerleitstand: {
    part: 'Torzeile',
    cellWidth: 900,
    named: 'Belegt · Rampe gesperrt',
    files: {
      ...page(
        '<main data-section="tore" data-name="Tore" style="width: 900px"><a href="#" studio-component-torzeile></a></main>',
      ),
      'components/torzeile/torzeile.json': JSON.stringify({ name: 'Torzeile', tag: 'a' }),
      'components/torzeile/torzeile.drawings.html':
        '<div data-drawing="frei"><a href="#" studio-component-torzeile></a></div><div data-drawing="Rampe gesperrt"><a href="#" studio-component-torzeile stand="belegt"></a></div>',
      'components/torzeile/torzeile.html': '<span>Tor 4</span><i>{{ stand() }}</i>',
      'components/torzeile/torzeile.css':
        ':host { display: flex; box-sizing: border-box; width: 900px; justify-content: space-between; padding: 6px 12px; font: 14px monospace; background: rgb(240, 240, 240); color: black; }',
      'components/torzeile/torzeile.component.ts':
        "export class Torzeile { public stand = input<'frei' | 'belegt' | 'frisch' | 'wartetAufFreigabeDerSchichtleitung'>('frei'); }",
    },
  },
};

const settledTables = async (canvas, isReady) => {
  let last = null;
  await waitFor(
    async () => {
      const now = await tablesIn(canvas).catch(() => null);
      const isSame = JSON.stringify(now) === JSON.stringify(last);
      last = now;
      await new Promise((resolve) => setTimeout(resolve, 700));

      return isSame && !!now?.length && isReady(now);
    },
    'the tables at rest',
    90_000,
  ).catch(() => assert.fail(JSON.stringify(last)));

  return last;
};

const assertReadable = (tables) => {
  for (const { sizes, note, covering, cut } of tables) {
    for (const size of [...sizes, ...(note === null ? [] : [note])])
      assert.ok(size >= 10 && size <= 16, `a title of ${size} px on the screen`);
    assert.deepEqual([covering, cut], [[], []]);
  }
};

for (const [name, { files, part, cellWidth, named }] of Object.entries(PRODUCTS))
  test(`${name}: the titles of a wide table can be read when the component opens`, { timeout: 300_000 }, async (t) => {
    const { page: window, canvas, pick, shot } = await openProduct(t, files);
    await pick(part);
    const opened = await settledTables(canvas, ([{ sizes }]) => sizes.length > 4);
    await shot(`table-titles-${name}`);
    assertReadable(opened);
    assert.ok(
      opened[0].texts.some((title) => title === named || title.startsWith(`${named} · `)),
      opened[0].texts.join(', '),
    );
    assert.ok(!opened[0].texts.some((text) => text.endsWith('· frei')), 'a name that says the title stands once');
    assert.ok(opened[0].stacked || opened[0].lines.some((lines) => lines > 1), 'a long title wraps');
    assert.deepEqual([...new Set(opened[0].cells.map(([width]) => width))], [cellWidth]);

    const zoom = await window.getByText(/^\d+\s?%$/u).first();
    const before = await zoom.textContent();
    await window.mouse.move(760, 500);
    await window.keyboard.down('Control');
    await window.mouse.wheel(0, -400);
    await window.keyboard.up('Control');
    await waitFor(async () => (await zoom.textContent()) !== before, 'another zoom', 10_000);
    const [zoomed] = await settledTables(canvas, () => true);
    assert.deepEqual([zoomed.cells, zoomed.places], [opened[0].cells, opened[0].places]);
  });

test('tischlerei: the titles of an SDK component at full size stay as they are', { timeout: 300_000 }, async (t) => {
  const { canvas, pick, shot } = await openProduct(
    t,
    page('<main data-section="kasse" data-name="Kasse"><button et-button type="button">Anfragen</button></main>'),
  );
  await pick('Button');
  const tables = await settledTables(canvas, () => true);
  await shot('table-titles-button');
  assertReadable(tables);
});

/** The title size each table has, and the one the rule gives: 14 px on the screen with the drawing in the canvas, from 12 px on. */
const titleSizesIn = (canvas) =>
  canvas().evaluate(() =>
    [...document.querySelectorAll('[data-frame-box] [data-design-host]:not([inert]) [data-drawing]')]
      .filter((drawing) => drawing.checkVisibility() && drawing.querySelector('[data-use-column], [data-use-row]'))
      .map((drawing) => {
        const has = drawing.style.getPropertyValue('--studio-table-title-size');
        drawing.style.removeProperty('--studio-table-title-size');
        const room = Math.max(320, drawing.ownerDocument.documentElement.clientWidth - 2 * 72);
        const size = Math.round((14 * drawing.offsetWidth) / room);
        if (has) drawing.style.setProperty('--studio-table-title-size', has);

        return { has, rule: size > 12 ? `${size}px` : '' };
      }),
  );

test(
  'a wide table of an SDK component has the title size of the rule, on first open and after the prototype',
  { timeout: 300_000 },
  async (t) => {
    const {
      page: window,
      canvas,
      pick,
      shot,
    } = await openProduct(
      t,
      page(
        '<main data-section="tore" data-name="Tore" style="padding: 24px"><div style="display: grid; grid-template-columns: 1fr 1fr"><p>Tor 4 ist frei</p><et-form-field style="width: 180px"><et-select aria-label="Zone" placeholder="Zone"><et-select-option value="nord">Nord</et-select-option></et-select></et-form-field></div></main>',
      ),
    );
    await pick('Form field');
    await settledTables(canvas, (tables) => tables.some(({ texts }) => texts.includes('Primary')));
    await shot('table-titles-form-field');
    const opened = await titleSizesIn(canvas);
    assert.deepEqual(
      opened.map(({ has }) => has),
      opened.map(({ rule }) => rule),
      'on first open',
    );
    await openPrototype({ page: window, canvas: canvas() });
    await leavePrototype({ page: window, canvas: canvas() });
    await settledTables(canvas, (tables) => tables.some(({ texts }) => texts.includes('Primary')));
    await shot('table-titles-form-field-after');
    assert.deepEqual(await titleSizesIn(canvas), opened, 'after the prototype');
  },
);

const REAL = process.env['STUDIO_REAL_PRODUCT'];

process.env['STUDIO_V3_SDK_ALIKE_LOG'] = '1';

test('the reported component', { skip: !REAL, timeout: 300_000 }, async (t) => {
  const { canvas, pick, shot, output } = await openProduct(t, PRODUCTS.tischlerei.files, {
    prepare: (design) => {
      const product = join(design, 'produkt-a');
      for (const one of ['pages', 'components', 'elements'])
        rmSync(join(product, one), { recursive: true, force: true });
      cpSync(REAL, product, { recursive: true, filter: (path) => !/\/product\.json$/u.test(path) });
    },
  });
  await waitFor(() => /sdk-alike \{"part":"own:statushinweis"/u.test(output()), 'the compared table', 200_000);
  await pick('Statushinweis');
  const tables = await settledTables(canvas, ([{ sizes }]) => sizes.length > 4);
  await shot('table-titles-real');
  assertReadable(tables);
});
