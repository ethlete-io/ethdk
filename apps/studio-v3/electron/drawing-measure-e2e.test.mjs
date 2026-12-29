import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const part = (dir, id, { name, tag, html, css, source, ...rest }) => ({
  [`${dir}/${id}/${id}.json`]: JSON.stringify({ name, tag, ...rest }),
  [`${dir}/${id}/${id}.html`]: html,
  [`${dir}/${id}/${id}.css`]: css,
  [`${dir}/${id}/${id}.component.ts`]: source,
});

const PRODUCTS = [
  {
    name: 'coffee shop',
    files: {
      'pages/start/page.html': `<section studio-element-regal data-section="regal" data-name="Regal"></section>
<footer studio-element-fuss data-section="fuss" data-name="Fuss"></footer>`,
      'pages/start/page.css':
        'body { font-family: Georgia, serif; background: rgb(250, 244, 232); color: rgb(38, 30, 24); }',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...part('elements', 'regal', {
        name: 'Regal',
        page: 'start',
        tag: 'section',
        html: `<div class="alt"><article studio-component-sorte name="Verborgen"></article></div>
<div class="raster">@for (sorte of sorten; track sorte) {<article class="feld" studio-component-sorte [name]="sorte"></article>}</div>
@for (sorte of sorten; track sorte) {@if (sorte === 'Ausverkauft') {<p studio-component-hinweis></p>}}
<div class="zeile"><i>Seit 1987</i> geröstet <aside studio-component-notiz><b>Heute</b> frisch</aside></div>`,
        css: '.alt { display: none; } .raster { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 24px; padding: 32px; } .feld { margin: 0 7px; } .zeile { display: flex; gap: 20px; padding: 32px; } .zeile aside { flex: 0 1 37.3%; }',
        source:
          "export class Regal { protected readonly sorten = ['Huila', 'Nyeri', 'Sidamo', 'Antigua', 'Tarrazu', 'Kona']; }",
      }),
      ...part('elements', 'fuss', {
        name: 'Fuss',
        page: 'start',
        tag: 'footer',
        html: '<nav studio-component-schnellwahl></nav>',
        css: ':host { display: block; padding: 0 16px; } nav { display: none; } @media (max-width: 600px) { nav { display: block; } }',
        source: 'export class Fuss {}',
      }),
      ...part('components', 'sorte', {
        name: 'Sorte',
        tag: 'article',
        html: '<b>{{ name() }}</b> aus Hochlagen, langsam geröstet',
        css: ':host { display: block; padding: 24px; background: rgb(226, 206, 170); font-size: 22px; }',
        source: 'export class Sorte { public name = input.required<string>(); }',
      }),
      ...part('components', 'hinweis', {
        name: 'Hinweis',
        tag: 'p',
        html: 'Ausverkauft',
        css: ':host { display: block; }',
        source: 'export class Hinweis {}',
      }),
      ...part('components', 'notiz', {
        name: 'Notiz',
        tag: 'aside',
        html: '<ng-content /> aus der Trommel',
        css: ':host { display: block; padding: 12px 5%; background: rgb(38, 30, 24); color: rgb(250, 240, 225); }',
        source: 'export class Notiz {}',
      }),
      ...part('components', 'schnellwahl', {
        name: 'Schnellwahl',
        tag: 'nav',
        html: 'Kaffee und Zubehör',
        css: ':host { padding: 20px; background: rgb(60, 48, 38); color: rgb(250, 240, 225); }',
        source: 'export class Schnellwahl {}',
      }),
    },
    parts: [
      {
        id: 'sorte',
        row: 'Sorte',
        isStretched: true,
        device: 'desktop',
        text: 'Huila aus Hochlagen, langsam geröstet',
        others: ['Verborgen aus Hochlagen, langsam geröstet'],
        goesFrom: 'elements/regal/regal.html',
        withoutPlace: (html) =>
          html.replace(
            /<div class="raster">.*<\/div>/u,
            '<main><article studio-component-sorte name="Djimmah"></article></main>',
          ),
        next: 'Djimmah aus Hochlagen, langsam geröstet',
      },
      { id: 'notiz', row: 'Notiz', device: 'desktop', text: 'Heute frisch aus der Trommel' },
      { id: 'schnellwahl', row: 'Schnellwahl', device: 'phone', text: 'Kaffee und Zubehör' },
    ],
    nowhere: 'Hinweis',
  },
  {
    name: 'football club',
    files: {
      'pages/start/page.html': `<main studio-element-plan data-section="plan" data-name="Plan"></main>
<div class="nur-schmal"><section studio-element-kasse data-section="kasse" data-name="Kasse"></section></div>`,
      'pages/start/page.css':
        'body { font-family: Arial, sans-serif; background: rgb(255, 255, 255); color: rgb(20, 40, 90); } @media (min-width: 601px) { .nur-schmal { display: none; } }',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...part('elements', 'plan', {
        name: 'Plan',
        page: 'start',
        tag: 'main',
        html: `<table><tbody><tr hidden><td><span studio-component-stand tore="0:0"></span></td></tr></tbody></table>
<ol>@for (spiel of spiele; track spiel.gast) {<li><strong>{{ spiel.gast }}</strong><span studio-component-stand [tore]="spiel.tore"></span></li>}</ol>
<div class="kacheln"><section studio-component-rahmen titel="Training">@for (tag of tage; track tag) {<em>{{ tag }} </em>}</section><section studio-component-rahmen titel="Heim">Platz 2</section></div>
@if (spiele.length > 9) {<div studio-component-pokal></div>}`,
        css: ':host { display: block; padding: 48px; } ol { list-style: none; margin: 0; padding: 0; } li { display: flex; justify-content: space-between; padding: 16px 0; border-top: 2px solid rgb(20, 40, 90); } .kacheln { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 18px; } .kacheln section { justify-self: start; width: 70%; }',
        source:
          "export class Plan { protected readonly spiele = [{ gast: 'Nord', tore: '2:1' }, { gast: 'Süd', tore: '0:3' }, { gast: 'West', tore: '1:1' }]; protected readonly tage = ['Dienstag', 'Freitag']; }",
      }),
      ...part('elements', 'kasse', {
        name: 'Kasse',
        page: 'start',
        tag: 'section',
        html: '<button type="button" studio-component-karten>Karten</button>',
        css: ':host { display: flex; padding: 16px; } button { flex: 1; }',
        source: 'export class Kasse {}',
      }),
      ...part('components', 'stand', {
        name: 'Stand',
        tag: 'span',
        html: 'Endstand {{ tore() }}',
        css: ':host { padding: 4px 12px; background: rgb(200, 30, 40); color: rgb(255, 255, 255); }',
        source: 'export class Stand { public tore = input.required<string>(); }',
      }),
      ...part('components', 'rahmen', {
        name: 'Rahmen',
        tag: 'section',
        html: '<h3>{{ titel() }}</h3><p><ng-content /></p>',
        css: ':host { display: block; padding: 20px; border: 3px solid rgb(20, 40, 90); } h3 { margin: 0; }',
        source: 'export class Rahmen { public titel = input.required<string>(); }',
      }),
      ...part('components', 'pokal', {
        name: 'Pokal',
        tag: 'div',
        html: 'Pokal',
        css: ':host { display: block; }',
        source: 'export class Pokal {}',
      }),
      ...part('components', 'karten', {
        name: 'Karten',
        tag: 'button',
        html: '<ng-content /> kaufen',
        css: ':host { padding: 14px; border: 0; background: rgb(20, 40, 90); color: rgb(255, 255, 255); font-size: 18px; }',
        source: 'export class Karten {}',
      }),
    },
    parts: [
      {
        id: 'stand',
        row: 'Stand',
        device: 'desktop',
        text: 'Endstand 2:1',
        others: ['Endstand 0:0'],
        goesFrom: 'elements/plan/plan.html',
        withoutPlace: (html) =>
          html.replace(/<ol>.*<\/ol>/u, '<p>Tabelle <span studio-component-stand tore="4:4"></span></p>'),
        next: 'Endstand 4:4',
      },
      { id: 'rahmen', row: 'Rahmen', device: 'desktop', text: 'Training Dienstag Freitag', others: ['Heim Platz 2'] },
      { id: 'karten', row: 'Karten', device: 'phone', text: 'Karten kaufen' },
    ],
    nowhere: 'Pokal',
  },
];

const FAILS = "export class Seite { public constructor() { throw new Error('Kaputt'); } }";

/** The first use of `id` to be seen in every frame on the canvas, with its layout size. */
const shownIn = (canvas, id) =>
  canvas()
    .locator('[data-frame-box]')
    .evaluateAll(
      (frames, id) =>
        frames.map((frame) => {
          const shown = [...frame.querySelectorAll(`[studio-component-${id}]`)].find(
            (one) => one.getClientRects().length && getComputedStyle(one).visibility === 'visible',
          );

          return {
            frame: frame.dataset.frameBox,
            text: shown?.innerText.replace(/\s+/gu, ' ').trim(),
            width: shown?.offsetWidth,
            height: shown?.offsetHeight,
            look: shown && [getComputedStyle(shown).color, getComputedStyle(shown).fontFamily].join(),
            error: frame.querySelector('[data-design-error], [data-section-error]')?.textContent ?? null,
            missing: !!frame.querySelector('[data-alone-missing]'),
            edges: (() => {
              const holder = frame.querySelector('[data-design-host]')?.parentElement;
              if (!shown || !holder) return null;
              const cuts = getComputedStyle(holder)
                .clipPath.match(/[\d.]+(?=px)/gu)
                ?.map(Number) ?? [0];
              const [top, right = top, bottom = top] = cuts;
              const [outer, inner] = [holder.getBoundingClientRect(), shown.getBoundingClientRect()];
              const scale = outer.width / holder.offsetWidth;

              return [
                outer.right / scale - right - inner.right / scale,
                outer.bottom / scale - bottom - inner.bottom / scale,
              ];
            })(),
          };
        }),
      id,
    );

const until = async (read, isDone, what) => {
  let last = null;
  await waitFor(async () => isDone((last = await read())), what, 40_000).catch(() =>
    assert.fail(`${what}: ${JSON.stringify(last)}`),
  );

  return last;
};

const isDrawn = (frames, { id, text, others = [] }) =>
  frames.length === 1 + others.length &&
  frames.every(({ frame, error }) => frame.startsWith(`drawing-${id}-`) && error === null) &&
  [text, ...others].every((one) => frames.some((frame) => frame.text === one));

const openDrawing = async ({ page, canvas, pick, shot }, part) => {
  const { id, row, device, text } = part;
  await pick(row);
  const frames = await until(
    () => shownIn(canvas, id),
    (found) => isDrawn(found, part),
    `the drawings of ${row}`,
  );
  for (const { edges } of frames)
    for (const edge of edges) assert.ok(Math.abs(edge) <= 0.03, `${row}: the page shows ${edge} px beside the drawing`);
  const chosen = page.getByRole('radio', { name: device === 'phone' ? 'Mobil' : 'Desktop', exact: true });
  await waitFor(
    async () => (await chosen.getAttribute('aria-checked')) === 'true',
    `${row}: the device of the drawing`,
  );
  await shot(`measure-${id}`);

  return frames.find((frame) => frame.text === text);
};

const expectReadableNote = async ({ page, canvas, shot }, name) => {
  const sizeOnScreen = () =>
    canvas()
      .locator('[data-frame-box] p:is([data-alone-missing], :has(+ [data-design-error]))')
      .evaluateAll(([note]) => {
        const box = note.closest('[data-frame-box]');

        return parseFloat(getComputedStyle(note).fontSize) * (box.getBoundingClientRect().width / box.offsetWidth);
      });
  const isAsLargeAsNames = async (at) => {
    let size;
    await waitFor(async () => Math.abs((size = await sizeOnScreen()) - 14) < 0.2, `the note ${at}`).catch(() =>
      assert.fail(`the note is ${size} px large ${at}`),
    );
  };
  const zoom = async (button, times) => {
    for (let time = 0; time < times; time++) await page.getByRole('button', { name: button, exact: true }).click();
  };
  await isAsLargeAsNames('fitted');
  await zoom('Verkleinern', 3);
  await isAsLargeAsNames('zoomed out');
  await shot(`${name}-small`);
  await zoom('Vergrößern', 6);
  await isAsLargeAsNames('zoomed in');
  await shot(`${name}-large`);
  await zoom('Verkleinern', 3);
  assert.equal(await page.locator('[data-chip]').count(), 0, 'no device stands over the note');
};

const recordShown = (canvas, { id, text }) =>
  canvas()
    .locator('body')
    .evaluate(
      (body, { id, text }) => {
        const record = { widths: [], isMeasured: false };
        window.shownRecord = record;
        const note = () => {
          if (window.shownRecord !== record) return;
          record.isMeasured ||= !!body.querySelector('[data-frame-scroll*="measure-"]');
          const shown = [...body.querySelectorAll(`[data-frame-box^="drawing-${id}-"] [studio-component-${id}]`)].find(
            (one) =>
              one.getClientRects().length &&
              getComputedStyle(one).visibility === 'visible' &&
              one.innerText.replace(/\s+/gu, ' ').trim() === text,
          );
          const width = shown?.offsetWidth ?? null;
          if (record.widths.at(-1) !== width) record.widths.push(width);
          requestAnimationFrame(note);
        };
        note();
      },
      { id, text },
    );

const recordMost = (canvas, id) =>
  canvas()
    .locator('body')
    .evaluate((body, id) => {
      window.mostShown = 0;
      const note = () => {
        const shown = [...body.querySelectorAll(`[data-frame-box^="drawing-${id}-"]`)].filter((frame) =>
          frame.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
        );
        window.mostShown = Math.max(window.mostShown, shown.length);
        requestAnimationFrame(note);
      };
      note();
    }, id);

const recorded = (canvas) =>
  canvas()
    .locator('body')
    .evaluate(() => ({ widths: window.shownRecord.widths, isMeasured: window.shownRecord.isMeasured }));

for (const { name, files, parts, nowhere } of PRODUCTS) {
  test(`${name}: each use of a component is drawn in the size its page gives it`, { timeout: 400_000 }, async (t) => {
    const app = await openProduct(t, files);
    const { canvas, pick, shot } = app;
    const pageFrame = { desktop: 0, phone: 1 };
    const onPage = {};
    for (const { id, device } of parts) {
      const frames = await until(
        () => shownIn(canvas, id),
        (found) => !!found[pageFrame[device]]?.width,
        `${id} on the page`,
      );
      onPage[id] = frames[pageFrame[device]];
    }

    for (const one of parts) {
      const drawn = await openDrawing(app, one);
      const page = onPage[one.id];
      t.diagnostic(`${one.id}: page ${page.width} x ${page.height}, drawing ${drawn.width} x ${drawn.height}`);
      assert.ok(Math.abs(drawn.width - page.width) <= 1, `${one.id}: ${drawn.width} instead of ${page.width}`);
      assert.equal(drawn.look, page.look);
      if (!one.isStretched)
        assert.ok(Math.abs(drawn.height - page.height) <= 1, `${one.id}: ${drawn.height} high, not ${page.height}`);
    }

    const gone = parts[0];
    await openDrawing(app, gone);
    await writeFile(join(app.product, gone.goesFrom), gone.withoutPlace(files[gone.goesFrom]));
    const moved = await until(
      () => shownIn(canvas, gone.id),
      (frames) => frames.some(({ text }) => text === gone.next) && !frames.some(({ text }) => text === gone.text),
      `${gone.row} drawn from its new place after the old one went`,
    );
    assert.ok(moved.every(({ error }) => error === null));

    await pick(nowhere);
    await until(
      () => shownIn(canvas, nowhere.toLowerCase()),
      (found) => found.length === 1 && !!found[0].text && !found[0].missing && !found[0].error,
      'the use in a branch not taken',
    );
    await shot(`measure-${nowhere.toLowerCase()}`);
  });

  test(
    `${name}: a page that fails shows its error once, and the drawing after its repair`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, { ...files, 'pages/start/page.component.ts': FAILS });
      const { canvas, pick, shot, product } = app;
      await recordMost(canvas, parts[0].id);
      await pick(parts[0].row);
      await until(
        () => shownIn(canvas, parts[0].id),
        (found) => found.length === 1 && !!found[0].error && !found[0].missing,
        'the one frame with the error of the page',
      );
      const most = await waitFor(
        () =>
          canvas()
            .locator('body')
            .evaluate(() => window.mostShown),
        'the error painted',
      );
      assert.equal(most, 1, `${most} frames said the same before they became one`);
      await expectReadableNote(app, `measure-fails-${parts[0].id}`);
      await shot(`measure-fails-${parts[0].id}`);
      await writeFile(join(product, 'pages/start/page.component.ts'), files['pages/start/page.component.ts']);
      await until(
        () => shownIn(canvas, parts[0].id),
        (found) => isDrawn(found, parts[0]),
        'every drawing after the repair, without picking it again',
      );
      await shot(`measure-repaired-${parts[0].id}`);
    },
  );

  test(
    `${name}: the drawing takes the new width its place has after a change of the page, in one step`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, files);
      const { canvas, product } = app;
      const one = parts[0].isStretched ? parts[0] : parts[1];
      const useOf = (frames) => frames.find(({ text }) => text === one.text);
      const first = await openDrawing(app, one);
      await recordShown(canvas, one);
      await writeFile(
        join(product, 'pages/start/page.css'),
        `${files['pages/start/page.css']} body { padding: 0 180px; }`,
      );
      const narrow = useOf(
        await until(
          () => shownIn(canvas, one.id),
          (frames) => isDrawn(frames, one) && useOf(frames).width < first.width - 5,
          `${first.width} px before, while open`,
        ),
      );
      await new Promise((done) => setTimeout(done, 1500));
      assert.deepEqual(await recorded(canvas), { widths: [first.width, narrow.width], isMeasured: false });
    },
  );
}
