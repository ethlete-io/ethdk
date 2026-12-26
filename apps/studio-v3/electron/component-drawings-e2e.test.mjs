import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const productOf = ({ markup, inputs, html, drawings }) => ({
  'pages/start/page.html': `<section data-section="liste" data-name="Liste" style="padding: 24px">${markup}</section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  'components/zeile/zeile.json': JSON.stringify({ name: 'Zeile', page: 'start' }),
  'components/zeile/zeile.html': html,
  'components/zeile/zeile.css': '',
  'components/zeile/zeile.component.ts': `export class Zeile { ${inputs} }`,
  ...(drawings && { 'components/zeile/zeile.drawings.html': drawings }),
});

const PRODUCTS = {
  tischlerei: {
    files: productOf({
      markup: '<div studio-component-zeile titel="Esstisch"></div>',
      html: '<b>{{ titel().trim() }}</b> {{ holz() }}',
      inputs: "titel = input(''); holz = input('Eiche');",
      drawings: `<div data-drawing="Langer Titel" style="width: 180px"><div studio-component-zeile titel="Ausziehbarer Esstisch"></div></div>
<div data-drawing="Auf Stein" style="padding: 32px; background: #ddd; color: #111"><div studio-component-zeile titel="Bank"></div></div>
<div studio-component-zeile data-drawing="Allein" titel="Regal"></div>`,
    }),
    drawn: [
      ['Langer Titel', 'Ausziehbarer Esstisch Eiche'],
      ['Auf Stein', 'Bank Eiche'],
      ['Allein', 'Regal Eiche'],
    ],
    broken: ['titel="Regal"', '[titel]="$any(null)"'],
    field: 'holz',
    tried: ['Ausziehbarer Esstisch Ulme', 'Bank Ulme', 'Regal Ulme'],
  },
  lagerleitstand: {
    files: productOf({
      markup: '<div style="height: 90px"><p studio-component-zeile [nr]="71" style="height: 100%"></p></div>',
      html: 'Auftrag {{ nr().toFixed(0) }}',
      inputs: 'nr = input.required<number>();',
      drawings: `<div data-drawing="In Halle Nord" style="height: 240px; width: 300px"><p studio-component-zeile [nr]="80" style="height: 100%"></p></div>
<div data-drawing="Kaputt"><p studio-component-zeile [nr]="$any(null)"></p></div>
<div data-drawing="Leer"><p studio-component-zeile [nr]="0"></p></div>`,
    }),
    drawn: [
      ['In Halle Nord', 'Auftrag 80'],
      ['Kaputt', null],
      ['Leer', 'Auftrag 0'],
    ],
    broken: ['[nr]="0"', '[nr]="$any(null)"'],
    height: 240,
  },
};

for (const [name, { files, drawn, broken, field, tried, height }] of Object.entries(PRODUCTS)) {
  test(`${name}: an opened component shows the drawings of its file, by name and in order`, async (t) => {
    const { page, product, canvas, pick, shot } = await openProduct(t, files);
    const read = () =>
      canvas()
        .locator('et-design-component-site[data-frame-id^="drawing-"]')
        .evaluateAll((all) =>
          all.map((site) => {
            const alone = site.querySelector('[data-studio-alone]');

            return {
              error: site.querySelector('[data-design-error]')?.textContent ?? null,
              text: site.querySelector('[data-design-error]')
                ? null
                : (alone?.textContent.replace(/\s+/gu, ' ').trim() ?? ''),
              height: alone?.offsetHeight ?? 0,
            };
          }),
        );
    const shows = async (texts) => {
      let last;
      const textsOf = () => last.map(({ text }) => text);
      await waitFor(async () => {
        last = await read();

        return JSON.stringify(textsOf()) === JSON.stringify(texts);
      }, 'the drawings').catch(() => assert.deepEqual(textsOf(), texts, last.map(({ error }) => error).join('\n')));
    };
    await pick('Zeile');
    await shows(drawn.map(([, text]) => text));
    for (const [title] of drawn) {
      await waitFor(async () => (await page.getByText(title, { exact: true }).count()) > 0, `the name ${title}`);
    }
    await shot(`${name}-drawings`);
    if (height) assert.equal((await read())[0].height, height);
    if (field) {
      await page.locator(`[data-section-stack="eingaben"] [data-input-field="${field}"] input`).fill('Ulme');
      await shows(tried);
      await shot(`${name}-tried`);
    }
    const texts = tried ?? drawn.map(([, text]) => text);
    const component = join(product, 'components/zeile');
    const template = files['components/zeile/zeile.drawings.html'];
    const generated = async () => (await readdir(join(component, 'drawings'))).length;
    const step = (name) =>
      page.locator('[data-canvas-header]').getByRole('button', { name, exact: true }).click({ timeout: 30_000 });
    await writeFile(join(component, 'zeile.drawings.html'), template.split('\n').slice(1).join('\n'));
    await shows(texts.slice(1));
    assert.equal(await generated(), 2);
    await step('Rückgängig');
    await shows(texts);
    assert.equal(await generated(), 3);
    await step('Wiederholen');
    await shows(texts.slice(1));
    assert.equal(await generated(), 2);
    await step('Rückgängig');
    await shows(texts);
    await writeFile(join(component, 'zeile.drawings.html'), template.replace(...broken));
    await shows([...texts.slice(0, -1), null]);
    await writeFile(join(component, 'zeile.drawings.html'), template);
    await shows(texts);
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(800);
    await shot(`${name}-1024`);
  });
}
