import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const BOTH = ['desktop', 'phone'];
const NOTE = 'Keine Seite zeigt diese Komponente auf diesem Gerät gerade.';

const component = (id, { name, tag, html, css, source }) => ({
  [`components/${id}/${id}.json`]: JSON.stringify({ name, tag }),
  [`components/${id}/${id}.html`]: html,
  [`components/${id}/${id}.css`]: `:host { display: block; padding: 20px; font-size: 22px; } ${css}`,
  [`components/${id}/${id}.component.ts`]: source,
});
const startPage = (html, css) => ({
  'pages/start/page.html': html,
  'pages/start/page.css': css,
  'pages/start/page.component.ts': 'export class Seite {}',
});
const secondPage = (id, { name, html, css = '' }) => ({
  [`pages/${id}/page.json`]: JSON.stringify({ free: true, name, split: true }),
  [`pages/${id}/content.html`]: html,
  [`pages/${id}/content.css`]: css,
});

const PRODUCTS = [
  {
    name: 'workshop: folded to no height',
    id: 'termin',
    row: 'Termin',
    words: 'Dienstag um neun',
    page: 'kontakt',
    field: 'text',
    files: {
      ...startPage(
        '<main data-section="zeiten" data-name="Zeiten"><h1>Zeiten</h1><div class="falte"><div class="innen"><p studio-component-termin text="Montag um acht"></p></div></div></main>',
        '.falte { display: grid; grid-template-rows: 0fr; } .innen { overflow: hidden; min-height: 0; }',
      ),
      ...component('termin', {
        name: 'Termin',
        tag: 'p',
        html: '<b>{{ text() }}</b>',
        css: 'b { color: rgb(20, 90, 60); }',
        source: 'export class Termin { public text = input.required<string>(); }',
      }),
      ...secondPage('kontakt', {
        name: 'Kontakt',
        html: '<section data-section="anfahrt" data-name="Anfahrt"><h1>Anfahrt</h1><div class="halt"><p studio-component-termin text="Dienstag um neun"></p></div></section>',
      }),
    },
  },
  {
    name: 'choir: laid over the page but not visible',
    id: 'probe',
    row: 'Probe',
    words: 'Alt im Saal',
    page: 'stimmen',
    field: 'ort',
    files: {
      ...startPage(
        '<header data-section="kopf" data-name="Kopf"><h1>Chor am Fluss</h1><aside class="lade"><article studio-component-probe ort="Bass im Keller"></article></aside></header>',
        'body { background: rgb(24, 20, 40); color: white; } .lade { position: fixed; inset: 0 0 auto auto; width: 280px; visibility: hidden; }',
      ),
      ...component('probe', {
        name: 'Probe',
        tag: 'article',
        html: '<strong>{{ ort() }}</strong>',
        css: ':host { background: rgb(90, 40, 120); }',
        source: 'export class Probe { public ort = input.required<string>(); }',
      }),
      ...secondPage('stimmen', {
        name: 'Stimmen',
        html: '<section data-section="plan" data-name="Plan"><h1>Plan</h1><div class="halt"><article studio-component-probe ort="Alt im Saal"></article></div></section>',
      }),
    },
  },
];

const framesShown = (canvas) =>
  canvas()
    .locator('[data-frame-box]')
    .evaluateAll((frames) =>
      frames.map((frame) => ({
        id: frame.dataset.frameBox,
        text: frame.querySelector('[data-studio-alone]')?.innerText.trim() ?? null,
        note: frame.querySelector('[data-alone-missing]')?.textContent.trim() ?? null,
      })),
    );
const expectFrames = async (canvas, expected) => {
  let last = null;
  await waitFor(
    async () => {
      last = await framesShown(canvas);

      return JSON.stringify(last) === JSON.stringify(expected);
    },
    'the component alone',
    30_000,
  ).catch(() => assert.deepEqual(last, expected));
};

for (const { name, id, row, words, page: pageId, field, files } of PRODUCTS) {
  test(`${name}: the component comes from the page that shows it`, { timeout: 300_000 }, async (t) => {
    const { page, product, canvas, pick, shot } = await openProduct(t, files);
    const onSecond = (text) => BOTH.map((device) => ({ id: `component-${id}@${pageId}:${device}`, text, note: null }));
    await pick(row);
    await expectFrames(canvas, onSecond(words));
    await shot(`component-page-${id}`);
    const input = page.locator(`[data-section-stack="eingaben"] [data-input-field="${field}"] input`);
    assert.equal(await input.inputValue(), words);
    await input.fill('Ausprobiert');
    await expectFrames(canvas, onSecond('Ausprobiert'));
    await page.getByRole('button', { name: 'Zurücksetzen' }).click();
    await expectFrames(canvas, onSecond(words));
    const template = join(product, `components/${id}/${id}.html`);
    await writeFile(template, `${await readFile(template, 'utf8')}<i> neu</i>`);
    await expectFrames(canvas, onSecond(`${words} neu`));
  });

  test(`${name}: with every place closed the note stays`, { timeout: 300_000 }, async (t) => {
    const { canvas, pick, shot } = await openProduct(t, {
      ...files,
      [`pages/${pageId}/content.css`]: '.halt { height: 0; overflow: hidden; }',
    });
    await pick(row);
    const noted = BOTH.map((device) => ({ id: `component-${id}:${device}`, text: null, note: NOTE }));
    await expectFrames(canvas, noted);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.deepEqual(await framesShown(canvas), noted);
    await shot(`component-page-${id}-closed`);
  });
}
