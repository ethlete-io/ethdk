import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { PNG } from 'pngjs';
import { FIT_PADDING } from '../src/app/canvas-layout.ts';
import { TITLE_SIZE_PROPERTY } from '../src/canvas/table-title-size.ts';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { inMain } from './fixtures/in-main.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';
import { stepButtonsOf } from './fixtures/step-buttons.mjs';
import { toldAgent } from './fixtures/told-agent.mjs';

process.env['STUDIO_V3_SDK_ALIKE_LOG'] = '1';

/** With `checkOpacity` the unseen copy of a table that Studio keeps ready does not count. */
const shownIn = (canvas, { checkOpacity = false } = {}) =>
  canvas()
    .locator('[data-frame-box*="-use-inputs-"]')
    .evaluateAll(
      (frames, checkOpacity) =>
        frames
          .map((frame) => ({
            error: frame.querySelector('[data-design-error], [data-section-error]')?.textContent ?? null,
            table:
              [...frame.querySelectorAll('[data-use-table]')].findLast((one) =>
                one.checkVisibility({ checkOpacity }),
              ) ?? frame,
          }))
          .map(({ error, table }) => {
            const visible = (one) => one.checkVisibility({ checkOpacity });
            const titlesIn = (selector) => [...table.querySelectorAll(selector)].map((one) => one.textContent);
            const stackedRows = table.hasAttribute('data-use-stacked')
              ? [...table.rows]
                  .filter((row) => row.hasAttribute('data-use-line') && visible(row))
                  .map((row) =>
                    [...row.querySelectorAll(':scope > td > [data-use-cell-title]')].filter(visible).map((title) => {
                      const text = title.textContent;
                      const split = text.lastIndexOf(' · ');

                      return split < 0
                        ? { row: text, state: text }
                        : { row: text.slice(0, split), state: text.slice(split + 3) };
                    }),
                  )
                  .filter((titles) => titles.length)
              : null;
            const columns = stackedRows
              ? [...new Set(stackedRows.flatMap((titles) => titles.map(({ state }) => state)))]
              : [...table.querySelectorAll('th[scope="col"]')].filter(visible).map((one) => one.textContent);
            const rows = stackedRows ? stackedRows.map(([first]) => first.row) : titlesIn('th[scope="row"]');
            const colorsIn = (cell) =>
              [...cell.querySelectorAll('[data-use]')]
                .filter(visible)
                .map((one) => getComputedStyle(one).backgroundColor);
            const cellsByRow = () => {
              if (stackedRows)
                return [...table.rows]
                  .filter((row) => row.hasAttribute('data-use-line') && visible(row))
                  .map((row) =>
                    [...row.querySelectorAll(':scope > td > [data-use-cell-title]')].filter(visible).map((title) => ({
                      state: title.textContent.slice(title.textContent.lastIndexOf(' · ') + 3),
                      colors: colorsIn(title.parentElement),
                    })),
                  )
                  .filter((cells) => cells.length);
              const heads = [...table.querySelectorAll('th[scope="col"]')];

              return [...table.rows]
                .filter((row) => row.querySelector(':scope > th[scope="row"]'))
                .map((row) =>
                  [...row.querySelectorAll(':scope > td')]
                    .map((cell) => ({
                      state: heads.find((head) => head.cellIndex === cell.cellIndex)?.textContent,
                      colors: colorsIn(cell),
                    }))
                    .filter(({ colors }) => colors.length),
                );
            };

            return {
              error,
              columns,
              rows,
              colors: [...table.querySelectorAll('[data-use]')]
                .filter(visible)
                .map((one) => getComputedStyle(one).backgroundColor),
              ...(checkOpacity && { cells: cellsByRow() }),
            };
          }),
      checkOpacity,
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

const tableLookIn = (canvas, frame = '[data-frame-box*="-use-inputs-"]') =>
  canvas()
    .locator(frame)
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

const IN_FRAME = {
  gaps: { beside: 24, below: 24 },
  room: { left: 24, above: 24, right: 24, below: 24 },
};

const isInFrame = (look) =>
  Object.entries(IN_FRAME).every(([key, sides]) =>
    Object.entries(sides).every(([side, wanted]) => Math.abs(look[key][side] - wanted) <= 1),
  );

const seesTable = async (canvas, { frame, isWanted = () => true }) => {
  let last = null;
  await waitFor(
    async () => (last = await tableLookIn(canvas, frame)) && isInFrame(last) && isWanted(last),
    'the table in its frame',
    40_000,
  ).catch(() => assert.fail(JSON.stringify(last)));
};

for (const [name, { part, files, rows }] of Object.entries(IN_SECTION))
  test(
    `${name}: the values of a component inside a section stand in a table with its look and the same room on every side`,
    { timeout: 300_000 },
    async (t) => {
      const { canvas, pick, shot } = await openProduct(t, files);
      await pick(part);
      await waitFor(async () => (await shownIn(canvas))[0]?.rows.length, 'the table', 60_000);
      await shot(`input-tables-section-${name}`);
      await seesTable(canvas, {
        isWanted: (look) => isDeepStrictEqual(look.rows, rows) && look.titleOpacity === '0.7',
      });
      await shot(`input-tables-section-${name}`);
    },
  );

test('an SDK component: its table has the same room on every side', { timeout: 300_000 }, async (t) => {
  const { canvas, pick, shot } = await openProduct(t, {
    'pages/start/page.html':
      '<section data-section="suche" data-name="Suche" style="padding: 24px"><et-form-field style="width: 180px"><et-input aria-label="Ort" /></et-form-field></section>',
    'pages/start/page.css': '',
    'pages/start/page.component.ts': 'export class Seite {}',
  });
  await pick('Form field');
  const frame = '[data-frame-box^="drawing-sdk-"]:has([data-use-table])';
  await waitFor(() => canvas().locator(frame).count(), 'the table', 60_000);
  await seesTable(canvas, { frame });
  await shot('input-tables-sdk');
});

const OWN_ROWS = {
  shop: {
    part: 'Preis',
    count: 1,
    files: {
      ...PAGE,
      'pages/start/page.html':
        '<main data-section="preise" data-name="Preise"><table><tbody><tr studio-component-preis></tr></tbody></table></main>',
      ...partOf('components', 'preis', {
        name: 'Preis',
        tag: 'tr',
        html: '<td>Huila</td><td [class.leise]="art() === \'leise\'">14</td>',
        css: '.leise { opacity: 0.5; }',
        source: "export class Preis { public art = input<'voll' | 'leise'>('voll'); }",
      }),
    },
  },
  verein: {
    part: 'Tabelle',
    count: 2,
    files: {
      ...PAGE,
      'pages/start/page.html':
        '<main data-section="liga" data-name="Liga"><table studio-component-tabelle><tr><td>Nord</td><td>3</td></tr><tr><td>West</td><td>1</td></tr></table></main>',
      ...partOf('components', 'tabelle', {
        name: 'Tabelle',
        tag: 'table',
        html: '<caption>{{ phase() }}</caption><ng-content />',
        css: ':host { background: gold; }',
        source: "export class Tabelle { public phase = input<'live' | 'ende'>('ende'); }",
      }),
    },
  },
};

for (const [name, { part, count, files }] of Object.entries(OWN_ROWS))
  test(`${name}: a component keeps the table rows of its own markup in the cells`, { timeout: 300_000 }, async (t) => {
    const { canvas, pick, shot } = await openProduct(t, files);
    await pick(part);
    await waitFor(async () => (await shownIn(canvas))[0]?.rows.length, 'the table', 60_000);
    await shot(`input-tables-rows-${name}`);
    const shown = await canvas()
      .locator('[data-frame-box*="-use-inputs-"]')
      .first()
      .locator('[data-use-cell]')
      .evaluateAll((cells) =>
        cells
          .filter((cell) => cell.closest('td').checkVisibility())
          .map((cell) => [...cell.querySelectorAll('tr')].filter((row) => row.offsetHeight > 0).length),
      );
    assert.ok(shown.length > 1);
    assert.deepEqual([...new Set(shown)], [count]);
  });

const IN_TEXT = {
  shop: {
    part: 'Marke',
    rows: ['Voll', 'Leise'],
    color: 'rgb(120, 40, 10)',
    files: {
      ...PAGE,
      'pages/start/page.html':
        '<main data-section="text" data-name="Text"><p class="satz">Heute <b studio-component-marke></b> im Regal</p></main>',
      'pages/start/page.css': '.satz { color: rgb(120, 40, 10); }',
      ...partOf('components', 'marke', {
        name: 'Marke',
        tag: 'b',
        html: '<span [class.leise]="art() === \'leise\'">frisch</span>',
        css: '.leise { opacity: 0.5; }',
        source: "export class Marke { public art = input<'voll' | 'leise'>('voll'); }",
      }),
    },
  },
  verein: {
    part: 'Stand',
    rows: ['Live', 'Ende'],
    color: 'rgb(10, 60, 140)',
    files: {
      ...PAGE,
      'pages/start/page.html': '<section studio-element-kopf data-section="kopf" data-name="Kopf"></section>',
      ...partOf('elements', 'kopf', {
        name: 'Kopf',
        page: 'start',
        tag: 'section',
        html: '<div><p>Spiel <i studio-component-stand></i></div>',
        css: 'p { color: rgb(10, 60, 140); }',
        source: 'export class Kopf {}',
      }),
      ...partOf('components', 'stand', {
        name: 'Stand',
        tag: 'i',
        html: '{{ phase() }}',
        css: ':host { padding: 4px; }',
        source: "export class Stand { public phase = input<'live' | 'ende'>('ende'); }",
      }),
    },
  },
};

for (const [name, { part, rows, color, files }] of Object.entries(IN_TEXT))
  test(
    `${name}: a component inside a paragraph has its table, with the rules of the page`,
    { timeout: 300_000 },
    async (t) => {
      const { canvas, pick, shot } = await openProduct(t, files);
      await pick(part);
      await waitFor(
        async () => (await shownIn(canvas)).some((one) => one.error || one.rows.length),
        'the table',
        60_000,
      ).catch(() => null);
      await shot(`input-tables-text-${name}`);
      const [seen] = await shownIn(canvas);
      assert.equal(seen?.error, null);
      assert.deepEqual([...seen.rows].sort(), [...rows].sort());
      const colors = await canvas()
        .locator('[data-frame-box*="-use-inputs-"]')
        .first()
        .locator('[data-use]')
        .evaluateAll((all) => all.filter((one) => one.checkVisibility()).map((one) => getComputedStyle(one).color));
      assert.deepEqual([...new Set(colors)], [color]);
    },
  );

const placedPartOf = (id, { tag, css, html = '{{ text() }}' }) => ({
  [`components/${id}/${id}.json`]: JSON.stringify({ name: id, tag }),
  [`components/${id}/${id}.html`]: html,
  [`components/${id}/${id}.css`]: css,
  [`components/${id}/${id}.component.ts`]: `export class Teil { public text = input.required<string>(); public art = input<'voll' | 'leise'>('voll'); }`,
});

test(
  'a page-wide component opens with its first value-table cell at half size or larger',
  { timeout: 300_000 },
  async (t) => {
    const { canvas, pick } = await openProduct(t, {
      ...PAGE,
      'components/knopf/knopf.css': `${PAGE['components/knopf/knopf.css']}
      :host { width: 100%; }
      :host(:focus-visible) { background: rgb(5, 5, 5); }
      :host(:active) { background: rgb(6, 6, 6); }`,
    });
    const pageWidth = await canvas()
      .locator('[data-frame-id="page:desktop"][data-ready] [studio-component-knopf]')
      .evaluate((use) => use.offsetWidth);
    await pick('Knopf');
    const first = await waitFor(
      () =>
        canvas()
          .locator(
            '[data-frame-box*="-use-inputs-"] [data-ready] [data-design-host]:not([inert]) [data-use-line] [data-use]',
          )
          .evaluateAll((uses) => {
            const use = uses.find((one) => one.checkVisibility({ checkOpacity: true, visibilityProperty: true }));

            return use && { real: use.offsetWidth, shown: use.getBoundingClientRect().width };
          }),
      'the first shown table cell',
      60_000,
    );
    assert.ok(pageWidth >= 1000, `the fixture is page-wide (${pageWidth}px)`);
    assert.ok(Math.abs(first.real - pageWidth) <= 1, `${first.real}px in the table, ${pageWidth}px on the page`);
    assert.ok(first.shown >= first.real * 0.5, `${first.shown}px shown at a real width of ${first.real}px`);
  },
);

const PLACED = {
  shop: {
    files: {
      'pages/start/page.html':
        '<main data-section="regal" data-name="Regal"><div class="raster"><article studio-component-angebot text="Huila"></article><i>frei</i></div><div><a studio-component-marke href="#regal" text="Neu"></a></div><ul><li studio-component-plakat text="Ernte"></li><li>Sorten</li></ul></main>',
      'pages/start/page.css':
        '.raster { display: grid; grid-template-columns: 420px 1fr; gap: 20px; } main { padding: 24px; } ul { display: flex; height: 260px; margin: 0; padding: 0; list-style: none; } li { flex: 1; }',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...placedPartOf('plakat', {
        tag: 'li',
        html: '<b>{{ text() }}</b>',
        css: ':host { position: relative; } b { position: absolute; inset: 0; background: white; }',
      }),
      ...placedPartOf('angebot', {
        tag: 'article',
        css: ':host { display: block; padding: 20px; background: white; }',
      }),
      ...placedPartOf('marke', {
        tag: 'a',
        css: ':host { display: inline-block; padding: 4px 12px; background: white; }',
      }),
    },
    widths: { angebot: 420 },
    heights: { plakat: 260 },
    own: 'marke',
  },
  verein: {
    files: {
      'pages/start/page.html':
        '<section data-section="tafel" data-name="Tafel"><div class="zeile"><b>Heute</b><button studio-component-meldung type="button" text="Training"></button></div><div class="zeile"><span studio-component-stand text="2 zu 1"></span></div><div class="platz"><div studio-component-plan text="Halle"></div></div></section>',
      'pages/start/page.css':
        '.zeile { display: flex; width: 700px; } b { flex: 0 0 150px; } .zeile > button { flex: 1; margin-left: 50px; } .platz { position: relative; width: 320px; aspect-ratio: 2; } .platz > div { position: absolute; inset: 0; }',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...placedPartOf('plan', {
        tag: 'div',
        html: '<p><i>{{ text() }}</i></p>',
        css: 'p { height: 100%; margin: 0; } i { display: block; height: 100%; overflow: hidden; background: gold; contain: size; }',
      }),
      ...placedPartOf('meldung', { tag: 'button', css: ':host { padding: 12px 30px; background: gold; }' }),
      ...placedPartOf('stand', { tag: 'span', css: ':host { display: flex; padding: 8px; background: gold; }' }),
    },
    widths: { meldung: 500 },
    heights: { plan: 160 },
    own: 'stand',
  },
};

for (const [name, { files, widths, heights, own }] of Object.entries(PLACED))
  test(
    `${name}: a component is in each cell as wide and high as its place on the page makes it, or as it is itself`,
    { timeout: 300_000 },
    async (t) => {
      const { canvas, pick, shot } = await openProduct(t, files);
      const usesIn = (frame, id) =>
        canvas()
          .locator(`[data-frame-id="${frame}"][data-ready] [studio-component-${id}]`)
          .evaluateAll((all) =>
            all.filter((one) => one.checkVisibility()).map((one) => [one.offsetWidth, one.offsetHeight]),
          );
      const onPage = {};
      for (const id of [...Object.keys(widths), ...Object.keys(heights), own])
        await waitFor(async () => ([onPage[id]] = await usesIn('page:desktop', id))[0], `${id} on the page`, 60_000);
      for (const [id, width] of Object.entries(widths)) assert.equal(onPage[id][0], width);
      for (const [id, height] of Object.entries(heights)) assert.equal(onPage[id][1], height);
      for (const [id, size] of Object.entries(onPage)) {
        await pick(id);
        let last = null;
        await waitFor(
          async () => {
            last = await canvas()
              .locator(`[data-frame-box*="${id}-use-inputs-"] [data-ready]`)
              .locator(`[studio-component-${id}]`)
              .evaluateAll((all) =>
                all.filter((one) => one.checkVisibility()).map((one) => [one.offsetWidth, one.offsetHeight]),
              );

            return last.length > 1 && last.every((one) => one.every((side, at) => Math.abs(side - size[at]) <= 1));
          },
          `${id} in its cells`,
          30_000,
        ).catch(() => assert.fail(`${id}: ${last.join(' ')} instead of ${size}`));
        await shot(`input-tables-width-${name}-${id}`);
      }
      const measured = await canvas()
        .locator(`[data-frame-box*="${own}-use-inputs-"] [data-ready] [studio-component-${own}]`)
        .first()
        .evaluate(async (use) => {
          const frames = (count) =>
            new Promise((done) => (count ? requestAnimationFrame(() => done(frames(count - 1))) : done()));
          let moves = 0;
          const observer = new MutationObserver((changes) => (moves += changes.length));
          observer.observe(use.closest('[data-ready]'), { subtree: true, childList: true });
          use.append(document.createComment('changed'));
          await frames(10);
          const settled = moves;
          await frames(10);
          observer.disconnect();

          return {
            isMeasuredAgain: settled > 1,
            isAtRest: moves === settled,
            isInCell: !!use.closest('[data-use-cell]'),
          };
        });
      assert.deepEqual(measured, {
        isMeasuredAgain: true,
        isAtRest: true,
        isInCell: true,
      });
    },
  );

const drawnAlone = (id, tag) => {
  const use = (text) => `<${tag} studio-component-${id} text="${text}"></${tag}>`;

  return `<div data-drawing="Anders" style="width: 130px">${use('Ein anderer Text')}</div>\n<div data-drawing="Berührt" data-when="${tag}:hover" style="width: 90px">${use('Noch einer')}</div>\n`;
};

for (const [name, { files, widths, heights }] of Object.entries(PLACED))
  test(
    `${name}: a drawing of the agent shows the component as wide and high as its place on the page makes it`,
    { timeout: 300_000 },
    async (t) => {
      const ids = [...Object.keys(widths), ...Object.keys(heights)];
      const tagOf = (id) => JSON.parse(files[`components/${id}/${id}.json`]).tag;
      const drawn = Object.fromEntries(
        ids.map((id) => [`components/${id}/${id}.drawings.html`, drawnAlone(id, tagOf(id))]),
      );
      const { canvas, pick, shot } = await openProduct(t, { ...files, ...drawn });
      for (const id of ids) {
        await pick(id);
        let last = null;
        await waitFor(
          async () => {
            last = await canvas()
              .locator(`[data-frame-box^="drawing-${id}-"] [data-ready]`)
              .locator(`[studio-component-${id}]`)
              .evaluateAll((all) =>
                all
                  .filter((one) => one.checkVisibility({ checkOpacity: true, visibilityProperty: true }))
                  .map((one) => [one.offsetWidth, one.offsetHeight, one.textContent.trim()]),
              );

            return (
              ['Ein anderer Text', 'Noch einer'].every((text) => last.some((one) => one[2] === text)) &&
              last.every(
                ([width, height]) =>
                  width === (widths[id] ?? width) && height === (heights[id] ?? height) && width > 130,
              )
            );
          },
          `${id} at its place in each drawing`,
          30_000,
        ).catch(() => assert.fail(`${id}: ${JSON.stringify(last)}`));
        await shot(`input-tables-drawn-${name}-${id}`);
      }
    },
  );

const NARROW_AND_WIDE = {
  shop: {
    id: 'plakat',
    tag: 'li',
    files: {
      'pages/start/page.html':
        '<main data-section="regal" data-name="Regal"><ul class="gross"><li studio-component-plakat text="Ernte"></li></ul><ul class="klein"><li studio-component-plakat text="Huila"></li><li studio-component-plakat text="Yirga"></li></ul></main>',
      'pages/start/page.css':
        'ul { display: flex; margin: 0; padding: 0; list-style: none; } .gross { height: 260px; } .gross > li { width: 560px; } .klein { height: 180px; } .klein > li { width: 110px; }',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...placedPartOf('plakat', {
        tag: 'li',
        html: '<b>{{ text() }}</b>',
        css: ':host { position: relative; } b { position: absolute; inset: 0; background: white; }',
      }),
    },
    sizes: { Eng: [110, 180], Weit: [560, 260], Ohne: [560, 260] },
  },
  verein: {
    id: 'meldung',
    tag: 'button',
    files: {
      'pages/start/page.html':
        '<section data-section="tafel" data-name="Tafel"><div class="zeile"><button studio-component-meldung type="button" text="Training"></button></div><div class="spalte"><button studio-component-meldung type="button" text="Spiel"></button></div></section>',
      'pages/start/page.css':
        '.zeile, .spalte { display: flex; width: 500px; } .spalte { width: 140px; } button { flex: 1; }',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...placedPartOf('meldung', { tag: 'button', css: ':host { padding: 12px 0; background: gold; }' }),
    },
    sizes: { Eng: [140], Weit: [500], Ohne: [500] },
  },
};

for (const [name, { id, tag, files, sizes }] of Object.entries(NARROW_AND_WIDE))
  test(
    `${name}: a drawing of the agent takes the place whose width is nearest to the one it wrote`,
    { timeout: 300_000 },
    async (t) => {
      const drawing = (text, style) =>
        `<div data-drawing="${text}"${style}><${tag} studio-component-${id} text="${text}"></${tag}></div>\n`;
      const { canvas, pick, shot } = await openProduct(t, {
        ...files,
        [`components/${id}/${id}.drawings.html`]:
          drawing('Eng', ' style="width: 130px"') + drawing('Weit', ' style="width: 640px"') + drawing('Ohne', ''),
      });
      await pick(id);
      let last = null;
      await waitFor(
        async () => {
          last = await canvas()
            .locator(`[data-frame-box^="drawing-${id}-"] [data-ready] [studio-component-${id}]`)
            .evaluateAll((all) =>
              all
                .filter((one) => one.checkVisibility({ checkOpacity: true, visibilityProperty: true }))
                .map((one) => [one.textContent.trim(), one.offsetWidth, one.offsetHeight]),
            );

          return Object.entries(sizes).every(([text, [width, height]]) => {
            const shown = last.filter((one) => one[0] === text);

            return shown.length && shown.every((one) => one[1] === width && one[2] === (height ?? one[2]));
          });
        },
        'each drawing at its nearest place',
        30_000,
      ).catch(() => assert.fail(JSON.stringify(last)));
      await shot(`input-tables-nearest-${name}`);
    },
  );

const sectionOf = (id, { tag, html, css }) => ({
  'pages/start/page.html': `<${tag} studio-element-${id} data-section="${id}" data-name="${id}"></${tag}>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  [`elements/${id}/${id}.json`]: JSON.stringify({ name: id, tag, page: 'start' }),
  [`elements/${id}/${id}.html`]: html,
  [`elements/${id}/${id}.css`]: css,
});
const TEXT_ONLY = 'export class Teil { public text = input.required<string>(); }';

const MOVED = {
  shop: {
    id: 'angebot',
    tag: 'article',
    section: 'regal',
    files: {
      ...sectionOf('regal', {
        tag: 'main',
        html: '<div class="raster"><article studio-component-angebot text="Huila"></article><i>frei</i></div>',
        css: ':host { display: block; padding: 24px; } .raster { display: grid; grid-template-columns: 420px 1fr; gap: 20px; }',
      }),
      ...placedPartOf('angebot', {
        tag: 'article',
        css: ':host { display: block; padding: 20px; background: white; }',
      }),
      'components/angebot/angebot.component.ts': TEXT_ONLY,
    },
    edit: ['420px', '560px'],
    widths: [420, 560],
  },
  verein: {
    id: 'meldung',
    tag: 'button',
    section: 'tafel',
    files: {
      ...sectionOf('tafel', {
        tag: 'section',
        html: '<div class="zeile"><b>Heute</b><button studio-component-meldung type="button" text="Training"></button></div>',
        css: '.zeile { display: flex; width: 700px; } b { flex: 0 0 150px; } .zeile > button { flex: 1; margin-left: 50px; }',
      }),
      ...placedPartOf('meldung', { tag: 'button', css: ':host { padding: 12px 30px; background: gold; }' }),
      'components/meldung/meldung.component.ts': TEXT_ONLY,
    },
    edit: ['700px', '540px'],
    widths: [500, 340],
  },
};

const drawingSizesOf = (canvas, id) => ({
  watchSizes: () =>
    canvas().evaluate((component) => {
      const seen = (globalThis.sizesSeen = []);
      const look = () => {
        if (globalThis.sizesSeen !== seen) return;
        const sizes = [...document.querySelectorAll(`[data-frame-box^="drawing-${component}-"] [data-ready]`)]
          .flatMap((frame) => [...frame.querySelectorAll(`[studio-component-${component}]`)])
          .filter((one) => one.checkVisibility({ checkOpacity: true, visibilityProperty: true }))
          .map((one) => [one.offsetWidth, one.textContent.trim(), one.offsetHeight]);
        const now = JSON.stringify(sizes);
        if (sizes.length && now !== seen.at(-1)) seen.push(now);
        requestAnimationFrame(look);
      };
      look();
    }, id),
  sizesSeen: async () => (await canvas().evaluate(() => globalThis.sizesSeen)).map((one) => JSON.parse(one)),
});

/** Runs in the main process: the window forces no state between `holdStates()` and `freeStates()`. */
const STATES_GATE = `(() => {
  const handlers = require('electron').ipcMain._invokeHandlers;
  const force = handlers.get('canvas:browser-states');
  let gate = null;
  globalThis.holdStates = () => void (gate = Promise.withResolvers());
  globalThis.freeStates = () => void gate?.resolve();
  handlers.set('canvas:browser-states', async (...args) => {
    await gate?.promise;

    return force(...args);
  });
})()`;

for (const [name, { id, tag, section, files, edit, widths }] of Object.entries(MOVED))
  for (const isLate of [false, true])
    test(
      `${name}: a drawing of the agent follows the size of its place, and the one before never comes back${isLate ? ', with its state forced after the new size' : ''}`,
      { timeout: 400_000 },
      async (t) => {
        const drawings = `components/${id}/${id}.drawings.html`;
        const round = `pages/start/${section}-round-1/a`;
        const source = `elements/${section}/${section}`;
        const third = `<div data-drawing="Später" style="width: 110px"><${tag} studio-component-${id} text="Ein dritter"></${tag}></div>\n`;
        const agent = await toldAgent([
          {
            when: 'Ändere den Platz',
            say: 'Fertig.',
            files: {
              [`${round}.html`]: files[`${source}.html`],
              [`${round}.css`]: files[`${source}.css`].replace(...edit),
              [`${round}.json`]: JSON.stringify({ name: 'Platz geändert', why: 'Weil.', direct: true }),
            },
          },
          {
            when: 'Zeichne noch einen Zustand',
            say: 'Gezeichnet.',
            files: { [drawings]: drawnAlone(id, tag) + third },
          },
        ]);
        t.after(agent.clear);
        const inspect = isLate ? await freePort() : null;
        const { page, canvas, pick, shot, framesOf } = await openProduct(
          t,
          { ...files, [drawings]: drawnAlone(id, tag) },
          { args: inspect ? [`--inspect=${inspect}`] : [] },
        );
        const { undoOnce, redo } = stepButtonsOf(page);
        await waitFor(async () => (await framesOf()).some((frame) => frame.ready), 'the page', 60_000);
        await page.evaluate(() => {
          globalThis.statesSeen = 0;
          window.studioV3.onEvent(({ type }) => (globalThis.statesSeen += type === 'start' ? 1 : 0));
        });
        const { watchSizes, sizesSeen } = drawingSizesOf(canvas, id);
        const shownAt = async (width, { what, from = width, texts = ['Ein anderer Text', 'Noch einer'] }) => {
          let seen = [];
          await waitFor(
            async () => {
              seen = await sizesSeen();

              return texts.every((text) => seen.at(-1)?.some((one) => one[1] === text && one[0] === width));
            },
            what,
            60_000,
          ).catch(() => assert.fail(`${what}: ${JSON.stringify(seen)}`));
          await new Promise((done) => setTimeout(done, 2000));
          const order = (await sizesSeen())
            .map((sizes) => [...new Set(sizes.map((one) => one[0]))].join('+'))
            .filter((one, at, all) => one !== all[at - 1]);
          assert.deepEqual(order, [...new Set([from, width])].map(String), what);
          await shot(`input-tables-moved-${name}-${what.replaceAll(' ', '-')}`);
        };
        const movedBy = async (step, width, { what, from, isHeld = isLate }) => {
          await watchSizes();
          if (isHeld) await inMain(inspect, 'holdStates()');
          await step();
          if (isHeld) {
            const isMoved = async () =>
              (await sizesSeen()).at(-1)?.some((one) => one[1] === 'Ein anderer Text' && one[0] === width);
            await waitFor(isMoved, `${what}, the drawing without a state`, 60_000);
            await new Promise((done) => setTimeout(done, 300));
            await inMain(inspect, 'freeStates()');
          }
          await shownAt(width, { what, from });
        };
        const send = async (text) => {
          const input = page.getByLabel('Nachricht an den Agent');
          await input.fill(text);
          await input.press('Enter');
        };
        const [before, after] = widths;

        await watchSizes();
        await pick(id);
        await shownAt(before, { what: 'opened' });
        assert.equal(await page.evaluate(() => globalThis.statesSeen), 0, 'the measured place builds no state');
        if (inspect) await inMain(inspect, STATES_GATE);

        await movedBy(() => send('Ändere den Platz'), after, { what: 'edited', from: before });
        await movedBy(undoOnce, before, { what: 'undone', from: after, isHeld: false });
        await movedBy(() => redo.click(), after, { what: 'redone', from: before });
        await movedBy(undoOnce, before, { what: 'undone again', from: after });

        await pick('Startseite');
        await waitFor(
          async () => (await framesOf()).some((frame) => frame.id === 'page:desktop' && frame.ready),
          'the page again',
          60_000,
        );
        await redo.click();
        await waitFor(
          async () =>
            (await canvas()
              .locator(`[data-frame-id="page:desktop"][data-ready] [studio-component-${id}]`)
              .evaluateAll((all) => all.find((one) => one.checkVisibility())?.offsetWidth)) === after,
          'the page with the step taken again',
          60_000,
        );
        await watchSizes();
        await pick(id);
        await shownAt(after, { what: 'opened after the step' });

        await watchSizes();
        await send('Zeichne noch einen Zustand');
        await shownAt(after, { what: 'drawn anew', texts: ['Ein anderer Text', 'Noch einer', 'Ein dritter'] });
      },
    );

const WRITTEN_ANEW = {
  shop: { secondEdit: ['420px', '480px'], secondWidth: 480, padding: ['20px', '44px'] },
  verein: { secondEdit: ['700px', '640px'], secondWidth: 440, padding: ['12px 30px', '30px 30px'] },
};

for (const [name, { id, tag, section, files, edit, widths }] of Object.entries(MOVED))
  test(
    `${name}: what the agent writes anew with the component open stands at once in the size of its place`,
    { timeout: 400_000 },
    async (t) => {
      const { secondEdit, secondWidth, padding } = WRITTEN_ANEW[name];
      const drawings = `components/${id}/${id}.drawings.html`;
      const source = `elements/${section}/${section}`;
      const part = `components/${id}/${id}`;
      const placeEdited = (round, change) => ({
        [`pages/start/${section}-round-${round}/a.html`]: files[`${source}.html`].replace(...change),
        [`pages/start/${section}-round-${round}/a.css`]: files[`${source}.css`].replace(...change),
        [`pages/start/${section}-round-${round}/a.json`]: JSON.stringify({
          name: `Platz ${round}`,
          why: 'Weil.',
          direct: true,
        }),
      });
      const drawn = (first, second) =>
        drawnAlone(id, tag)
          .replace('130px', '210px')
          .replace('90px', '70px')
          .replace('Ein anderer Text', first)
          .replace('Noch einer', second);
      const partWritten = (round, change) => ({
        [`${part}-round-${round}/a.html`]: files[`${part}.html`],
        [`${part}-round-${round}/a.css`]: files[`${part}.css`].replace(...change),
        [`${part}-round-${round}/a.json`]: JSON.stringify({ name: `Form ${round}`, why: 'Weil.', direct: true }),
      });
      const agent = await toldAgent([
        { when: 'Platz eins', say: 'Fertig.', files: placeEdited(1, edit) },
        { when: 'Platz zwei', say: 'Fertig.', files: placeEdited(2, secondEdit) },
        { when: 'Zustände neu', say: 'Gezeichnet.', files: { [drawings]: drawn('Neu eins', 'Neu zwei') } },
        { when: 'Komponente neu', say: 'Fertig.', files: partWritten(1, padding) },
        {
          when: 'Beides neu',
          say: 'Fertig.',
          files: { ...partWritten(2, [padding[0], '2px']), [drawings]: drawn('Beides eins', 'Beides zwei') },
        },
      ]);
      t.after(agent.clear);
      const { page, canvas, pick, shot } = await openProduct(t, { ...files, [drawings]: drawnAlone(id, tag) });
      const { watchSizes, sizesSeen } = drawingSizesOf(canvas, id);
      let before = null;
      const shows = async (what, { texts, width, isGrown = null }) => {
        let seen = [];
        await waitFor(
          async () => {
            seen = await sizesSeen();
            const now = seen.at(-1) ?? [];

            return (
              texts.every((text) => now.some((one) => one[1] === text && one[0] === width)) &&
              (isGrown === null || now.every((one) => (isGrown ? one[2] > before[1] : one[2] < before[1])))
            );
          },
          what,
          60_000,
        ).catch(() => assert.fail(`${what}: ${JSON.stringify(seen)}`));
        await new Promise((done) => setTimeout(done, 2000));
        const all = await sizesSeen();
        const changesOf = (lookOf) => all.map(lookOf).filter((one, at, looks) => one !== looks[at - 1]);
        const last = all.at(-1)[0];
        const after = [last[0], last[2]];
        const from = before ?? after;
        assert.deepEqual(
          changesOf((sizes) => [...new Set(sizes.map((one) => one[0]))].join('+')),
          [...new Set([from[0], after[0]])].map(String),
          `${what}: all drawings change their width at once`,
        );
        for (const at of texts.keys())
          assert.deepEqual(
            changesOf((sizes) => `${sizes[at]?.[0]}x${sizes[at]?.[2]}`),
            [...new Set([from.join('x'), after.join('x')])],
            `${what}: drawing ${at} goes from its size to the next`,
          );
        before = after;
        await shot(`input-tables-anew-${name}-${what.replaceAll(' ', '-')}`);
      };
      const answers = async (wish, expected) => {
        await watchSizes();
        const input = page.getByLabel('Nachricht an den Agent');
        await input.fill(wish);
        await input.press('Enter');
        await shows(wish, expected);
      };
      const texts = ['Ein anderer Text', 'Noch einer'];
      const newTexts = ['Neu eins', 'Neu zwei'];

      await watchSizes();
      await pick(id);
      await shows('opened', { texts, width: widths[0] });
      await answers('Platz eins', { texts, width: widths[1] });
      await answers('Platz zwei', { texts, width: secondWidth });
      await answers('Zustände neu', { texts: newTexts, width: secondWidth });
      await answers('Komponente neu', { texts: newTexts, width: secondWidth, isGrown: true });
      await answers('Beides neu', { texts: ['Beides eins', 'Beides zwei'], width: secondWidth, isGrown: false });
    },
  );

const ALIKE_AT_PLACE = {
  shop: {
    id: 'angebot',
    tag: 'article',
    files: {
      ...PLACED.shop.files,
      ...placedPartOf('angebot', {
        tag: 'article',
        html: '<b [class]="art()">{{ text() }}</b>',
        css: ':host { display: block; container-type: inline-size; } b { display: block; padding: 20px; background: white; } @container (min-width: 300px) { .leise, .gleich { background: rgb(90, 90, 90); } } @container (max-width: 299px) { .gleich { background: rgb(20, 90, 20); } }',
      }),
      'components/angebot/angebot.component.ts':
        "export class Teil { public text = input.required<string>(); public art = input<'voll' | 'leise' | 'gleich'>('voll'); }",
    },
    other: 'marke',
    note: 'Leise = Gleich',
    rows: ['Leise'],
  },
  verein: {
    id: 'meldung',
    tag: 'button',
    files: {
      ...PLACED.verein.files,
      ...placedPartOf('meldung', {
        tag: 'button',
        html: '<b>{{ text() }}</b><i [class]="lage()">!</i>',
        css: ':host { container-type: inline-size; padding: 12px 0; background: gold; } i { display: none; } @container (min-width: 200px) { .dringend { display: inline-block; width: 60px; background: crimson; } } @container (max-width: 199px) { .offen { display: inline-block; width: 30px; background: navy; } }',
      }),
      'components/meldung/meldung.component.ts':
        "export class Teil { public text = input.required<string>(); public lage = input<'ruhig' | 'dringend' | 'offen'>('ruhig'); }",
    },
    other: 'stand',
    note: 'Ruhig · Anders = Offen',
    rows: ['Ruhig · Anders', 'Dringend'],
  },
};

for (const [name, { id, tag, files, other, note, rows }] of Object.entries(ALIKE_AT_PLACE))
  test(
    `${name}: rows are one where they look the same at the place, not at the width the agent wrote`,
    { timeout: 300_000 },
    async (t) => {
      const { canvas, pick, shot, output } = await openProduct(t, {
        ...files,
        [`components/${id}/${id}.drawings.html`]: drawnAlone(id, tag),
      });
      await pick(id);
      await waitFor(() => output().includes(`sdk-alike {"part":"own:${id}"`), 'the compared table', 120_000);
      await pick(other);
      await pick(id);
      const seen = () =>
        canvas()
          .locator('[data-frame-box*="-use-inputs-"] [data-drawing]')
          .evaluateAll((drawings) =>
            drawings
              .filter((one) => one.checkVisibility())
              .map((one) => ({
                notes: one.dataset.useAlso?.split('\n') ?? [],
                rows: [...one.querySelectorAll('[data-use-line]')]
                  .filter((line) => line.checkVisibility())
                  .map((line) => line.querySelector('th').textContent),
              })),
          );
      let last = null;
      await waitFor(
        async () => (last = await seen()).some(({ notes }) => notes.includes(note)),
        'the note',
        30_000,
      ).catch(() => assert.fail(JSON.stringify([last, output().match(/sdk-alike .*/gu)])));
      await shot(`input-tables-alike-at-place-${name}`);
      assert.deepEqual(last.at(-1).rows, rows, JSON.stringify(last));
    },
  );

const switchOf = (id, css) => ({
  [`components/${id}/${id}.json`]: JSON.stringify({ name: id, tag: 'button' }),
  [`components/${id}/${id}.html`]: '{{ text() }}@if (neu()) {<b>neu</b>}',
  [`components/${id}/${id}.css`]: css,
  [`components/${id}/${id}.component.ts`]:
    'export class Teil { public text = input.required<string>(); public neu = input(false); }',
});

const ON_GROUND = {
  shop: {
    part: 'sorte',
    files: {
      'pages/start/page.html':
        '<main data-section="regal" data-name="Regal"><div class="rand"><div class="innen"><button studio-component-sorte type="button" text="Huila"></button></div></div><p>Frisch</p></main>',
      'pages/start/page.css':
        'main { display: grid; grid-template-columns: 260px 1fr; background: rgb(250, 244, 232); } .rand { padding: 16px; background: rgb(38, 30, 24); color: rgb(250, 240, 225); border: 3px solid rgb(214, 140, 60); border-radius: 20px; box-shadow: 0 0 0 6px rgb(200, 30, 40); } .innen { background: rgba(255, 255, 255, 0.1); }',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...switchOf('sorte', ':host { width: 100%; padding: 12px; border: 0; background: rgb(214, 140, 60); }'),
    },
    top: [60, 53, 47],
    bottom: [60, 53, 47],
  },
  verein: {
    part: 'termin',
    files: {
      'pages/start/page.html': '<section studio-element-tafel data-section="tafel" data-name="Tafel"></section>',
      'pages/start/page.css': 'body { background: rgb(255, 255, 255); }',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...partOf('elements', 'tafel', {
        name: 'Tafel',
        page: 'start',
        tag: 'section',
        html: '<b>Heute</b><div class="feld"><button studio-component-termin type="button" text="Training"></button></div>',
        css: ':host { display: flex; } b { flex: 1; } .feld { width: 220px; padding: 20px; border-left: 4px solid gold; color: white; background: linear-gradient(rgb(20, 40, 90), rgb(120, 20, 60)) no-repeat; }',
        source: 'export class Tafel {}',
      }),
      ...switchOf('termin', ':host { padding: 12px 30px; border: 0; background: gold; }'),
    },
    top: [20, 40, 90],
    bottom: [120, 20, 60],
  },
};

/** The colours of the frame in the middle of its margin, at `parts` steps along each side. */
const marginIn = async ({ page, canvas }, frame) => {
  const box = await canvas().locator(frame).first().boundingBox();
  const { data, width } = PNG.sync.read(await page.screenshot());
  const zoom =
    box.width /
    (await canvas()
      .locator(frame)
      .first()
      .evaluate((one) => one.offsetWidth));
  const at = (x, y) => [...data.subarray((Math.round(y) * width + Math.round(x)) * 4).subarray(0, 3)];
  const margin = 10 * zoom;
  const steps = Array.from({ length: 41 }, (_, step) => step / 40);
  const [right, bottom] = [box.x + box.width - margin, box.y + box.height - margin];
  const across = (part) => box.x + margin + part * (box.width - 2 * margin);
  const down = (part) => box.y + margin + part * (box.height - 2 * margin);

  return {
    top: steps.map((part) => at(across(part), box.y + margin)),
    bottom: steps.map((part) => at(across(part), bottom)),
    left: steps.map((part) => at(box.x + margin, down(part))),
    right: steps.map((part) => at(right, down(part))),
  };
};

const isNear = (one, other, by) => one.every((value, index) => Math.abs(value - other[index]) <= by);

const contrastOf = (one, other) => {
  const [light, dark] = [one, other]
    .map((color) =>
      color
        .map((value) => value / 255)
        .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
        .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0),
    )
    .sort((a, b) => b - a);

  return (light + 0.05) / (dark + 0.05);
};

for (const [name, { part, files, top, bottom }] of Object.entries(ON_GROUND))
  test(
    `${name}: the frame of a table shows the ground around its component over its whole area`,
    { timeout: 300_000 },
    async (t) => {
      const opened = await openProduct(t, files);
      const { canvas, pick, shot } = opened;
      const frame = '[data-frame-box*="-use-inputs-"]';
      await pick(part);
      await waitFor(async () => (await shownIn(canvas))[0]?.rows.length, 'the table', 60_000);
      await seesTable(canvas, {});
      let last = null;
      await waitFor(
        async () => {
          last = await marginIn(opened, frame);

          return (
            last.top.every((one) => isNear(one, top, 20)) &&
            last.bottom.every((one) => isNear(one, bottom, 20)) &&
            last.left.every((one, index) => isNear(one, last.right[index], 3))
          );
        },
        'one ground',
        15_000,
      ).catch(() => null);
      await shot(`input-tables-ground-${name}`);
      const runs = Object.entries(last).map(([side, colors]) => [
        side,
        colors.map(String).filter((color, index, all) => color !== all[index - 1]),
      ]);
      const wrong = JSON.stringify(runs);
      assert.ok(
        last.top.every((one) => isNear(one, top, 20)),
        wrong,
      );
      assert.ok(
        last.bottom.every((one) => isNear(one, bottom, 20)),
        wrong,
      );
      assert.ok(
        last.left.every((one, index) => isNear(one, last.right[index], 3)),
        wrong,
      );
      const titles = await canvas()
        .locator(frame)
        .first()
        .locator('th, [data-use-cell-title]')
        .evaluateAll((all) =>
          all
            .filter((one) => one.checkVisibility())
            .map((one) =>
              getComputedStyle(one)
                .color.match(/[\d.]+/gu)
                .slice(0, 3)
                .map(Number),
            ),
        );
      for (const color of titles) for (const ground of [top, bottom]) assert.ok(contrastOf(color, ground) >= 4.5);
    },
  );

const NAMED_ON = {
  shop: { part: IN_SECTION.shop.part, files: IN_SECTION.shop.files },
  verein: { part: IN_TEXT.verein.part, files: IN_TEXT.verein.files },
  verlauf: {
    part: 'termin',
    files: {
      ...ON_GROUND.verein.files,
      'elements/tafel/tafel.css':
        ':host { display: flex; } b { flex: 1; } .feld { width: 220px; padding: 20px; color: rgb(128, 128, 128); background: linear-gradient(90deg, rgb(0, 0, 0), rgb(255, 255, 255)); }',
    },
  },
  bild: {
    part: 'termin',
    files: {
      ...ON_GROUND.verein.files,
      'elements/tafel/tafel.css': `:host { display: flex; } b { flex: 1; } .feld { width: 220px; padding: 20px; color: rgb(128, 128, 128); background: url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><path fill="#000" d="M0 0h8v8H0z"/><path fill="#fff" d="M0 0h4v8H0z"/></svg>')}"); }`,
    },
  },
  lesbar: { part: ON_GROUND.shop.part, files: ON_GROUND.shop.files, isKept: true },
};

const NAMES = ':is([data-use-table] th, [data-use-title], [data-use-cell-title])';

const contrastsIn = async ({ page, canvas }, frame) => {
  const box = canvas().locator(frame).first();
  await box.locator(NAMES).evaluateAll((all) => {
    for (const one of all)
      if (one.textContent.trim()) one.firstChild.data = '\u2588'.repeat(one.textContent.trim().length);
  });
  await page.waitForTimeout(1500);
  const places = await box.locator(NAMES).evaluateAll((all) =>
    all
      .filter((one) => one.checkVisibility() && one.textContent.trim())
      .map((one) => {
        const range = document.createRange();
        range.selectNodeContents(one);
        const [text, own] = [range.getClientRects()[0], one.getBoundingClientRect()];

        return {
          x: (text.left - own.left) / own.width,
          y: (text.top - own.top) / own.height,
          width: text.width / own.width,
          height: text.height / own.height,
        };
      }),
  );
  const shown = box.locator(NAMES).filter({ hasText: '\u2588' }).filter({ visible: true });
  const boxes = await Promise.all((await shown.all()).map((one) => one.boundingBox()));
  const drawn = PNG.sync.read(await page.screenshot());
  await shown.evaluateAll((all) => {
    for (const one of all) one.style.setProperty('-webkit-text-fill-color', 'transparent', 'important');
  });
  await page.waitForTimeout(300);
  const without = PNG.sync.read(await page.screenshot());
  const at = ({ data, width }, x, y) => [...data.subarray((y * width + x) * 4).subarray(0, 3)];

  return places.map(({ x, y, width, height }, index) => {
    const own = boxes[index];
    const row = Math.round(own.y + (y + height / 2) * own.height);
    const from = own.x + x * own.width;
    const length = width * own.width;
    const steps = Array.from({ length: 31 }, (_, step) => Math.round(from + (0.1 + (0.8 * step) / 30) * length));

    return Math.min(
      ...steps.map((column) =>
        Math.max(...[-2, 0, 2].map((by) => contrastOf(at(drawn, column + by, row), at(without, column + by, row)))),
      ),
    );
  });
};

for (const [name, { part, files, isKept }] of Object.entries(NAMED_ON))
  test(`${name}: the names of a table are readable on the ground drawn there`, { timeout: 300_000 }, async (t) => {
    const opened = await openProduct(t, files);
    const { canvas, pick, shot } = opened;
    const frame = '[data-frame-box*="-use-inputs-"]';
    await pick(part);
    await waitFor(async () => (await shownIn(canvas))[0]?.rows.length, 'the table', 60_000);
    await opened.page.waitForTimeout(2000);
    await shot(`input-tables-names-${name}`);
    const looks = await canvas()
      .locator(frame)
      .first()
      .locator(NAMES)
      .evaluateAll((all) =>
        all
          .filter((one) => one.checkVisibility() && one.textContent.trim())
          .map((one) => {
            const { color, opacity, backgroundColor, webkitTextFillColor } = getComputedStyle(one);

            return { color, opacity, backgroundColor, webkitTextFillColor };
          }),
      );
    const contrasts = await contrastsIn(opened, frame);
    assert.ok(contrasts.length > 1);
    assert.ok(
      contrasts.every((one) => one >= 4.5),
      contrasts.map((one) => one.toFixed(2)).join(', '),
    );
    if (!isKept) return;
    for (const { color, opacity, backgroundColor, webkitTextFillColor } of looks) {
      assert.equal(opacity, '0.7');
      assert.equal(backgroundColor, 'rgba(0, 0, 0, 0)');
      assert.equal(webkitTextFillColor, color);
    }
  });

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

const STATES_WITH_A_LOOK = ['Hover', 'Focus', 'Active'];

const STATES_KEPT = {
  shop: {
    part: 'Knopf',
    files: {
      ...SHOP,
      'elements/regal/regal.html': `${SHOP['elements/regal/regal.html']}<button studio-component-knopf type="button" text="In den Korb"></button>`,
      ...partOf('components', 'knopf', {
        name: 'Knopf',
        tag: 'button',
        html: '<span [class.leise]="art() === \'leise\'">{{ text() }}</span>@if (mitPfeil()) {<span> →</span>}',
        css: ':host { padding: 14px 28px; background: rgb(38, 30, 24); color: white; } :host(:has(.leise)) { border-radius: 20px; } :host(:hover) { background: rgb(214, 140, 60); } :host(:focus-visible) { background: rgb(30, 90, 200); } :host(:active) { background: rgb(150, 30, 90); } :host(:disabled) { opacity: 0.4; }',
        source:
          "export class Knopf { public text = input.required<string>(); public art = input<'voll' | 'leise'>('voll'); public mitPfeil = input(false); }",
      }),
    },
    columns: ['Default', 'Hover', 'Focus', 'Active', 'Disabled'],
    rowCount: 3,
    looks: ['rgb(214, 140, 60)', 'rgb(30, 90, 200)', 'rgb(150, 30, 90)'],
    field: 'text',
  },
  verein: {
    part: 'Spielstand',
    files: {
      ...CLUB,
      'elements/verein/verein.html': `${CLUB['elements/verein/verein.html']}<a studio-component-spielstand href="#verein" gast="Nord" phase="live"></a>`,
      ...partOf('components', 'spielstand', {
        name: 'Spielstand',
        tag: 'a',
        html: "<b>{{ gast() }}</b> {{ phase() === 'live' ? 'Läuft' : phase() === 'ende' ? 'Vorbei' : 'Geplant' }}@if (heim()) {<i>Heimspiel</i>}",
        css: ':host { display: flex; gap: 16px; padding: 20px; background: rgb(20, 40, 90); color: white; } :host(:hover) { background: rgb(200, 30, 40); } :host(:focus-visible) { background: rgb(30, 150, 80); } :host(:active) { background: rgb(230, 170, 40); }',
        source:
          "export class Spielstand { public gast = input.required<string>(); public phase = input<'geplant' | 'live' | 'ende'>('geplant'); public heim = input(false); }",
      }),
    },
    columns: ['Default', 'Hover', 'Focus', 'Active'],
    rowCount: 4,
    looks: ['rgb(200, 30, 40)', 'rgb(30, 150, 80)', 'rgb(230, 170, 40)'],
    field: 'gast',
  },
};

for (const [name, { part, files, columns, rowCount, looks, field }] of Object.entries(STATES_KEPT))
  test(
    `${name}: the table keeps every state of the browser while a value is tried, after the reset and at each opening`,
    { timeout: 300_000 },
    async (t) => {
      const { page, canvas, pick, shot } = await openProduct(t, files);
      const atRest = columns.filter((column) => !STATES_WITH_A_LOOK.includes(column));
      const holdsAll = (row) =>
        isDeepStrictEqual(
          row.map(({ state }) => state),
          columns,
        ) &&
        isDeepStrictEqual(
          row.filter(({ state }) => STATES_WITH_A_LOOK.includes(state)).map(({ colors }) => colors),
          looks.map((look) => [look]),
        );
      const holdsNone = (row) =>
        isDeepStrictEqual(
          row.map(({ state }) => state),
          atRest,
        );
      const keepsLooks = async (when, start) => {
        let last = null;
        const isWhole = async () => {
          last = await shownIn(canvas, { checkOpacity: true });
          const [table] = last;
          if (!isDeepStrictEqual(table?.columns, columns)) return false;
          const [first, ...others] = table.cells;

          return (
            table.rows.length === rowCount &&
            table.cells.length === rowCount &&
            holdsAll(first) &&
            others.every((row) => holdsAll(row) || holdsNone(row)) &&
            (!start || isDeepStrictEqual({ rows: table.rows, cells: table.cells }, start))
          );
        };
        await waitFor(isWhole, 'the looks', 15_000).catch(() => undefined);
        await page.waitForTimeout(1500);
        const isKept = await isWhole();
        await shot(`input-tables-states-${name}-${when}`);
        assert.ok(isKept, `${when}: ${JSON.stringify({ start, last })}`);

        return { rows: last[0].rows, cells: last[0].cells };
      };
      const keepsLooksWhileTried = async (opening, start) => {
        await page.locator(`[data-input-field="${field}"] input`).click();
        await page.keyboard.press('Control+A');
        await page.keyboard.type('Ausprobiert', { delay: 20 });
        await waitFor(
          async () =>
            (await canvas().locator('[data-drawing]').allTextContents()).some((one) => one.includes('Ausprobiert')),
          'the tried value',
          30_000,
        );
        await keepsLooks(`${opening}-tried`, start);
        await page.getByRole('button', { name: 'Zurücksetzen' }).click();
        await keepsLooks(`${opening}-reset`, start);
      };
      await pick(part);
      const opened = await keepsLooks('opened');
      if (name === 'verein') {
        const sizes = await canvas()
          .locator('[data-frame-box*="-use-inputs-"] [data-use-table]')
          .evaluateAll(
            (tables, { padding, titleSizeProperty }) => {
              const table = tables.findLast((one) => one.checkVisibility({ checkOpacity: true }));
              const drawing = table.closest('[data-drawing]');
              const stacked = table.hasAttribute('data-use-stacked');
              const titleSize = drawing.style.getPropertyValue(titleSizeProperty);
              table.removeAttribute('data-use-stacked');
              drawing.style.removeProperty(titleSizeProperty);
              const grid = table.offsetWidth;
              if (titleSize) drawing.style.setProperty(titleSizeProperty, titleSize);
              if (stacked) table.setAttribute('data-use-stacked', '');

              return { stacked, grid, room: document.documentElement.clientWidth - 2 * padding };
            },
            { padding: FIT_PADDING, titleSizeProperty: TITLE_SIZE_PROPERTY },
          );
        t.diagnostic(`Spielstand horizontal grid ${sizes.grid}px, canvas room ${sizes.room}px`);
        assert.ok(sizes.grid * 0.5 > sizes.room, 'the horizontal table needs less than half scale');
        assert.ok(sizes.stacked, 'the table opens stacked');
      }
      await keepsLooksWhileTried('opened', opened);
      for (const time of [1, 2, 3]) {
        await page.locator('et-tree[aria-label="Seiten"] .et-tree-node-label').first().click();
        await waitFor(async () => !(await shownIn(canvas)).some(({ rows }) => rows.length), 'the page', 30_000).catch(
          () => undefined,
        );
        await pick(part);
        const again = await keepsLooks(`again-${time}`);
        if (time === 3) await keepsLooksWhileTried('again-3', again);
      }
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
