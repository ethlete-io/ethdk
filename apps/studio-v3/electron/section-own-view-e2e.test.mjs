import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { element, openProduct, squeezed } from './fixtures/split-canvas.mjs';

const PRODUCTS = {
  tischlerei: {
    id: 'arbeiten',
    row: 'Arbeiten',
    width: 640,
    own: 'Unsere Arbeiten Esstisch',
    drawings: `<div data-drawing="Schmal" style="width: 320px"><section studio-element-arbeiten titel="Aus Eiche"></section></div>
<section studio-element-arbeiten data-drawing="Ganz frei" titel="Noch nichts"></section>`,
    drawn: [
      ['Schmal', 'Aus Eiche Esstisch'],
      ['Ganz frei', 'Noch nichts Esstisch'],
    ],
    change: ['Esstisch', 'Werkbank'],
    files: {
      'pages/start/page.html': `<main style="width: 640px"><section studio-element-arbeiten data-section="arbeiten" data-name="Arbeiten" [titel]="titel"></section></main>
<section data-section="kontakt" data-name="Kontakt">Kontakt</section>`,
      'pages/start/page.css': '',
      'pages/start/page.component.ts': "export class Seite { protected readonly titel = 'Unsere Arbeiten'; }",
      ...element('arbeiten', {
        name: 'Arbeiten',
        tag: 'section',
        html: '<h2>{{ titel() }} <b>Esstisch</b></h2>',
        css: ':host { display: block; padding: 24px; }',
        source: 'export class Arbeiten { public titel = input.required<string>(); }',
      }),
    },
  },
  lagerleitstand: {
    id: 'tore',
    row: 'Tore',
    width: 500,
    own: 'Tor 3 Freigeben',
    drawings: `<div studio-element-tore data-drawing="Tor 12" [nummer]="12"></div>
<div studio-element-tore data-drawing="Tor 0" [nummer]="0"></div>`,
    drawn: [
      ['Tor 12', 'Tor 12 Freigeben'],
      ['Tor 0', 'Tor 0 Freigeben'],
    ],
    change: ['Freigeben', 'Sperren'],
    files: {
      'pages/start/page.html':
        '<div style="display: grid; grid-template-columns: 500px 1fr"><div studio-element-tore data-section="tore" data-name="Tore" [nummer]="3"></div><div data-section="lkw" data-name="Lkw">Lkw</div></div>',
      'pages/start/page.css': '',
      'pages/start/page.component.ts': 'export class Seite {}',
      ...element('tore', {
        name: 'Tore',
        tag: 'div',
        html: 'Tor {{ nummer() }} <button et-button type="button">Freigeben</button>',
        css: ':host { display: block; padding: 12px; }',
        source: 'export class Tore { public nummer = input.required<number>(); }',
      }),
    },
  },
};

for (const [name, { id, row, width, own, drawings, drawn, change, files }] of Object.entries(PRODUCTS)) {
  test(`${name}: a section opens alone from its row in "Aufbau"`, { timeout: 300_000 }, async (t) => {
    const { page, product, canvas, pick, shot } = await openProduct(t, files);
    const read = () =>
      canvas()
        .locator('et-design-component-site[data-frame-id^="drawing-"]')
        .evaluateAll((all) =>
          all.map((site) => ({
            text: (site.querySelector('[data-design-error]') ?? site.querySelector('[data-studio-alone]'))?.textContent,
            width: site.querySelector('[data-studio-alone]')?.offsetWidth,
          })),
        );
    const shows = async (texts, at) => {
      let last = [];
      await waitFor(
        async () => {
          last = (await read()).map(({ text }) => squeezed(text ?? ''));

          return JSON.stringify(last) === JSON.stringify(texts);
        },
        at,
        30_000,
      ).catch(() => assert.deepEqual(last, texts, at));
    };
    const header = async () => squeezed(await page.locator('[data-canvas-header]').textContent());
    await pick(row);
    await page.waitForTimeout(500);
    assert.deepEqual(await read(), [], 'the first click marks the section on the page');
    await pick(row);
    await shows([own], 'its own drawing');
    assert.equal((await read())[0].width, width, 'as wide as on the page');
    assert.match(await header(), new RegExp(`/ ${row}`, 'u'));
    const context = page.locator('et-chat-panel').getByText(`› ${row}`);
    assert.ok(await context.count(), 'the chat names the section');
    await shot(`${name}-own`);

    await writeFile(join(product, `elements/${id}/${id}.drawings.html`), drawings);
    await shows(
      drawn.map(([, text]) => text),
      'the drawings of its file',
    );
    for (const [title] of drawn)
      await waitFor(
        async () => (await page.locator('[data-chip]').getByText(title, { exact: true }).count()) === 1,
        `the title ${title}`,
      );
    await shot(`${name}-drawings`);

    const template = `elements/${id}/${id}.html`;
    await writeFile(join(product, template), files[template].replace(...change));
    await shows(
      drawn.map(([, text]) => text.replace(...change)),
      'the changed section',
    );
    await page.keyboard.press('Escape');
    await waitFor(async () => (await read()).length === 0, 'the page again');
    assert.doesNotMatch(await header(), new RegExp(`/ ${row}`, 'u'));
    await waitFor(
      async () =>
        squeezed(await canvas().locator(`[studio-element-${id}]`).first().textContent()) === own.replace(...change),
      'the change on the page',
    );
    await shot(`${name}-page`);
  });
}

for (const [name, { row, own, files }] of Object.entries(PRODUCTS))
  test(
    `${name}: a second click before the page is drawn opens the section once it is`,
    { timeout: 300_000 },
    async (t) => {
      let draw;
      const drawn = new Promise((resolve) => (draw = resolve));
      t.after(() => draw());
      let isHeld = false;
      const { page, canvas, pick, shot } = await openProduct(t, files, {
        beforeProduct: (window) =>
          window.route(/pages\/start\/page/u, async (route) => {
            isHeld = true;
            await drawn;
            await route.continue().catch(() => undefined);
          }),
      });
      await waitFor(() => isHeld, 'the page waits for its file');
      await pick(row);
      await page.waitForTimeout(500);
      assert.equal(await canvas().locator('[data-ready]').count(), 0, 'nothing is drawn at the second click');
      await pick(row);
      await page.waitForTimeout(500);
      draw();
      const alone = canvas().locator('et-design-component-site[data-frame-id^="drawing-"] [data-studio-alone]');
      await waitFor(
        async () => (await alone.count()) === 1 && squeezed(await alone.textContent()) === own,
        'the section opens',
        30_000,
      );
      await shot(`${name}-early-click`);
    },
  );
