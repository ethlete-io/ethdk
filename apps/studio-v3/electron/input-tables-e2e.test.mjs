import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

process.env['STUDIO_V3_SDK_ALIKE_LOG'] = '1';

const shownIn = (canvas) =>
  canvas()
    .locator('[data-frame-box*="-use-inputs-"]')
    .evaluateAll((frames) =>
      frames
        .map((frame) => ({
          error: frame.querySelector('[data-design-error], [data-section-error]')?.textContent ?? null,
          table: [...frame.querySelectorAll('[data-use-table]')].findLast((one) => one.checkVisibility()) ?? frame,
        }))
        .map(({ error, table }) => ({
          error,
          columns: [...table.querySelectorAll('th[scope="col"]')]
            .filter((one) => one.checkVisibility())
            .map((one) => one.textContent),
          rows: [...table.querySelectorAll('th[scope="row"]')].map((one) => one.textContent),
          colors: [...table.querySelectorAll('[data-use]')]
            .filter((one) => one.checkVisibility())
            .map((one) => getComputedStyle(one).backgroundColor),
        })),
    );

const PAGE = {
  'pages/start/page.html':
    '<main data-section="kasse" data-name="Kasse" style="padding: 24px"><button studio-component-knopf type="button" text="Bezahlen"></button></main>',
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  'components/knopf/knopf.json': JSON.stringify({ name: 'Knopf', tag: 'button' }),
  'components/knopf/knopf.html': '<span [class.leise]="art() === \'leise\'">{{ text() }}</span>',
  'components/knopf/knopf.css':
    ':host { background: rgb(1, 1, 1); color: white; } :host(:has(.leise)) { background: rgb(2, 2, 2); } :host(:hover) { background: rgb(3, 3, 3); } :host(:disabled) { background: rgb(4, 4, 4); }',
  'components/knopf/knopf.component.ts':
    "export class Knopf { public text = input.required<string>(); public art = input<'voll' | 'leise'>('voll'); }",
};

test('shop: each value of an input stands beside the states of the browser', { timeout: 300_000 }, async (t) => {
  const { canvas, pick, shot } = await openProduct(t, PAGE);
  await pick('Knopf');
  let last = null;
  await waitFor(
    async () => {
      last = await shownIn(canvas);

      return last.length === 1 && last[0].colors.includes('rgb(3, 3, 3)');
    },
    'the table',
    60_000,
  ).catch(() => assert.fail(JSON.stringify(last)));
  await shot('input-tables-knopf');
  const parts = await canvas()
    .locator('[data-frame-box*="knopf"]')
    .evaluateAll((frames) => frames.map((frame) => frame.dataset.frameBox));
  assert.equal(parts.length, 1, `the look at rest stands once: ${parts.join(', ')}`);
  assert.equal(last[0].error, null);
  assert.deepEqual(last[0].columns, ['Default', 'Hover', 'Focus', 'Active', 'Disabled']);
  assert.deepEqual(last[0].rows, ['Voll', 'Leise']);
  const [voll, leise] = [last[0].colors.slice(0, 5), last[0].colors.slice(5)];
  assert.deepEqual([voll[0], voll[1], voll[4]], ['rgb(1, 1, 1)', 'rgb(3, 3, 3)', 'rgb(4, 4, 4)']);
  assert.equal(leise[0], 'rgb(2, 2, 2)');
});

const partOf = (dir, id, { css, html, source, ...meta }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify(meta),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: css,
  [`${dir}/${id}/${id}.component.ts`]: source,
});

const IN_SECTION = {
  shop: {
    part: 'Angebot',
    files: {
      'pages/start/page.html': '<main studio-element-regal data-section="regal" data-name="Regal"></main>',
      'pages/start/page.css': '',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...partOf('elements', 'regal', {
        name: 'Regal',
        page: 'start',
        tag: 'main',
        html: '<h2>Neu im Regal</h2><div class="raster"><article studio-component-angebot text="Huila"></article><i>frei</i></div>',
        css: ':host { display: block; padding: 40px; background: rgb(240, 230, 210); } .raster { display: grid; grid-template-columns: 420px 1fr; gap: 20px; }',
        source: 'export class Regal {}',
      }),
      ...partOf('components', 'angebot', {
        name: 'Angebot',
        tag: 'article',
        html: '<b [class.leise]="art() === \'leise\'">{{ text() }}</b>',
        css: ':host { display: block; padding: 20px; background: white; } .leise { opacity: 0.5; }',
        source:
          "export class Angebot { public text = input.required<string>(); public art = input<'voll' | 'leise'>('voll'); }",
      }),
    },
    rows: ['Voll', 'Leise'],
  },
  verein: {
    part: 'Meldung',
    files: {
      'pages/start/page.html': '<section studio-element-tafel data-section="tafel" data-name="Tafel"></section>',
      'pages/start/page.css': '',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...partOf('elements', 'tafel', {
        name: 'Tafel',
        page: 'start',
        tag: 'section',
        html: '<div class="zeile"><b>Heute</b><button studio-component-meldung type="button" phase="live"></button></div>',
        css: '.zeile { display: flex; align-items: center; } b { flex: 0 0 150px; }',
        source: 'export class Tafel {}',
      }),
      ...partOf('components', 'meldung', {
        name: 'Meldung',
        tag: 'button',
        html: "{{ phase() === 'live' ? 'Läuft' : phase() === 'ende' ? 'Vorbei' : 'Pause' }}",
        css: ':host { padding: 12px 30px; border: 0; background: gold; }',
        source: "export class Meldung { public phase = input<'live' | 'pause' | 'ende'>('pause'); }",
      }),
    },
    rows: ['Live', 'Pause', 'Ende'],
  },
};

const tableLookIn = (canvas) =>
  canvas()
    .locator('[data-frame-box*="-use-inputs-"]')
    .first()
    .evaluate((box) => {
      const table = [...box.querySelectorAll('[data-use-table]')].findLast((one) => one.checkVisibility());
      if (!table) return null;
      const outer = box.getBoundingClientRect();
      const zoom = outer.width / box.offsetWidth;
      const rows = [...table.rows]
        .map((row) => [...row.cells].filter((one) => one.checkVisibility()))
        .filter((cells) => cells.length)
        .map((cells) => cells.map((one) => one.getBoundingClientRect()));
      const all = rows.flat();
      const edgeOf = (pick, edge) => pick(...all.map((cell) => cell[edge]));
      const inPixels = (value) => Math.round(value / zoom);
      const titles = [...table.querySelectorAll('th[scope="row"]')];

      return {
        rows: titles.map((one) => one.textContent),
        titleOpacity: getComputedStyle(titles[0] ?? table).opacity,
        gaps: {
          beside: inPixels(rows.at(-1)[1].left - rows.at(-1)[0].right),
          below: inPixels(rows.at(-1)[0].top - rows.at(-2)[0].bottom),
        },
        room: {
          left: inPixels(edgeOf(Math.min, 'left') - outer.left) - box.clientLeft,
          above: inPixels(edgeOf(Math.min, 'top') - outer.top) - box.clientTop,
          right: inPixels(outer.right - edgeOf(Math.max, 'right')) - box.clientLeft,
          below: inPixels(outer.bottom - edgeOf(Math.max, 'bottom')) - box.clientTop,
        },
      };
    });

for (const [name, { part, files, rows }] of Object.entries(IN_SECTION))
  test(
    `${name}: the values of a component inside a section stand in a table with its look and room around it`,
    { timeout: 300_000 },
    async (t) => {
      const { canvas, pick, shot } = await openProduct(t, files);
      await pick(part);
      await waitFor(async () => (await shownIn(canvas))[0]?.rows.length, 'the table', 60_000);
      const expected = {
        rows,
        titleOpacity: '0.7',
        gaps: { beside: 32, below: 24 },
        room: { isEvenAtTheSides: true, isEvenAbove: true, isEvenBelow: true },
      };
      const seen = async () => {
        const look = await tableLookIn(canvas);
        if (!look) return null;
        const { left, above, right, below } = look.room;
        const isEven = (one, other) => Math.abs(one - other) <= 1;

        return {
          ...look,
          room: {
            isEvenAtTheSides: left >= 24 && isEven(left, right),
            isEvenAbove: isEven(above, 24),
            isEvenBelow: isEven(below, 24),
          },
        };
      };
      let last = null;
      await waitFor(
        async () => isDeepStrictEqual((last = await seen()), expected),
        'the look of a table',
        20_000,
      ).catch(() => null);
      await shot(`input-tables-section-${name}`);
      assert.deepEqual(last, expected);
    },
  );

const EQUAL = {
  shop: {
    part: 'Knopf',
    files: {
      ...PAGE,
      'components/knopf/knopf.css': PAGE['components/knopf/knopf.css'].replace('rgb(2, 2, 2)', 'rgb(90, 90, 90)'),
      'components/knopf/knopf.component.ts':
        "export class Knopf { public text = input.required<string>(); public art = input<'voll' | 'leise' | 'gleich'>('voll'); }",
    },
    note: 'Voll = Gleich',
    rows: ['Voll', 'Leise'],
  },
  verein: {
    part: 'Spielstand',
    files: {
      'pages/start/page.html':
        '<main data-section="tafel" data-name="Tafel"><p studio-component-spielstand></p><p studio-component-spielstand phase="live"></p></main>',
      'pages/start/page.css': '',
      'pages/start/page.component.ts': 'export class Seite {}',
      'components/spielstand/spielstand.json': JSON.stringify({ name: 'Spielstand', tag: 'p' }),
      'components/spielstand/spielstand.html': "{{ phase() === 'live' ? 'Läuft' : 'Pause' }}",
      'components/spielstand/spielstand.css': ':host { background: rgb(9, 9, 9); color: white; }',
      'components/spielstand/spielstand.component.ts':
        "export class Spielstand { public phase = input<'halbzeit' | 'live' | 'ruhe'>('ruhe'); }",
    },
    note: 'Ruhe = Halbzeit',
    rows: ['Ruhe', 'Live'],
  },
};

for (const [name, { part, files, note, rows }] of Object.entries(EQUAL))
  test(`${name}: a row that looks like the one at rest is only named there`, { timeout: 300_000 }, async (t) => {
    const { canvas, pick, shot, output } = await openProduct(t, files);
    await waitFor(() => /sdk-alike \{"part":"own:/u.test(output()), 'the compared table', 120_000);
    await pick(part);
    const seen = () =>
      canvas()
        .locator('[data-frame-box*="-use-inputs-"] [data-drawing]')
        .evaluateAll((drawings) =>
          drawings
            .filter((one) => one.checkVisibility() && one.querySelector('[data-use-table], table'))
            .map((one) => ({
              note: one.dataset.useAlso,
              rows: [...one.querySelectorAll('th[scope="row"]')]
                .filter((title) => title.checkVisibility())
                .map((title) => title.textContent),
            })),
        );
    let last = null;
    await waitFor(async () => (last = await seen()).some((one) => one.note), 'the note', 60_000).catch(() =>
      assert.fail(JSON.stringify([last, output().match(/sdk-alike .*/gu)])),
    );
    await shot(`input-tables-equal-${name}`);
    assert.deepEqual(last.at(-1), { note, rows });
  });

const TRIED = {
  shop: {
    part: 'Knopf',
    files: PAGE,
    field: 'art',
    choice: 'Leise',
    start: 'Voll',
    rows: ['Voll', 'Leise'],
    look: { text: 'Bezahlen', color: 'rgb(2, 2, 2)' },
  },
  verein: {
    part: 'Spielstand',
    files: {
      ...EQUAL.verein.files,
      'pages/start/page.html':
        '<main data-section="tafel" data-name="Tafel"><a studio-component-spielstand href="#tafel"></a></main>',
      'components/spielstand/spielstand.json': JSON.stringify({ name: 'Spielstand', tag: 'a' }),
      'components/spielstand/spielstand.drawings.html':
        '<div data-drawing="Vor dem Spiel"><a studio-component-spielstand href="#tafel" phase="ruhe"></a></div>',
    },
    field: 'phase',
    choice: 'Live',
    start: 'Ruhe',
    rows: ['Halbzeit', 'Live', 'Ruhe · Vor dem Spiel'],
    look: { text: 'Läuft', color: 'rgb(9, 9, 9)' },
  },
};

for (const [name, { part, files, field, choice, start, rows, look }] of Object.entries(TRIED))
  test(
    `${name}: a tried value shows beside the table, whose cells keep their look`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, pick, shot } = await openProduct(t, files);
      await pick(part);
      const tables = () => shownIn(canvas);
      await waitFor(async () => (await tables())[0]?.rows.length, 'the table', 60_000);
      const before = await tables();
      assert.deepEqual([...before[0].rows].sort(), [...rows].sort());
      const input = page.locator(`[data-input-field="${field}"]`);
      await waitFor(async () => (await input.textContent()).includes(start), `the start value ${start}`, 30_000);
      const tried = () =>
        canvas()
          .locator('[data-frame-box]:not([data-frame-box*="-use-inputs-"]) [data-drawing]')
          .evaluateAll((all) =>
            all
              .filter((one) => one.checkVisibility())
              .map((one) => one.querySelector('[studio-component-knopf], [studio-component-spielstand]') ?? one)
              .map((one) => ({ text: one.textContent.trim(), color: getComputedStyle(one).backgroundColor })),
          );
      assert.deepEqual(await tried(), []);
      await input.locator('et-select').click();
      await page.getByRole('option', { name: choice, exact: true }).click();
      let last = null;
      await waitFor(
        async () => JSON.stringify((last = await tried())) === JSON.stringify([look]),
        'the tried look',
        30_000,
      ).catch(async () => assert.fail(JSON.stringify([last, await tables()])));
      await shot(`input-tables-tried-${name}`);
      assert.deepEqual(await tables(), before);
    },
  );

const REAL = process.env['STUDIO_REAL_PRODUCT'];

test('the reported component', { skip: !REAL, timeout: 300_000 }, async (t) => {
  const { page, canvas, pick, shot, output } = await openProduct(t, PAGE, {
    prepare: (design) => {
      const product = join(design, 'produkt-a');
      for (const name of ['pages', 'components', 'elements'])
        rmSync(join(product, name), { recursive: true, force: true });
      cpSync(REAL, product, { recursive: true, filter: (path) => !/\/product\.json$/u.test(path) });
    },
  });
  await page.screenshot({ path: join(process.env['STUDIO_SHOT_DIR'], 'real-start.png') });
  await waitFor(() => /sdk-alike \{"part":"own:statushinweis"/u.test(output()), 'the compared table', 200_000);
  console.log((output().match(/sdk-alike .*/gu) ?? []).join('\n'));
  await pick('Statushinweis');
  await waitFor(async () => (await shownIn(canvas)).some(({ rows }) => rows.length), 'the table', 90_000);
  await shot('input-tables-real');
  const [{ error, columns, rows }] = await shownIn(canvas);
  assert.equal(error, null);
  assert.deepEqual(columns, ['Default', 'Hover', 'Focus', 'Active']);
  assert.ok(rows.length > 1);
});
