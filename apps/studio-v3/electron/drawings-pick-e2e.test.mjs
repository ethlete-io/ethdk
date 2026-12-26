import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const ROUND = 'pages/start/layouts-round-1';
const css = 'section { padding: 32px; background: rgb(236, 226, 205); color: rgb(30, 26, 20); }';
const PRODUCTS = {
  shop: {
    files: SHOP,
    state: 'Filter offen',
    word: 'Nur ganze Bohnen',
    drawings: '<page data-drawing="Filter offen" [offen]="true"></page>',
    source: 'export class Seite { protected offen = signal(false); }',
    html: (title) =>
      `<section data-section="regal" data-name="Regal"><h1>${title}</h1><button type="button" (click)="offen.set(true)">Filter</button>@if (offen()) {<p>Nur ganze Bohnen</p>}</section>`,
  },
  club: {
    files: CLUB,
    state: 'Termin gewählt',
    word: 'Training am Dienstag',
    drawings: '<page data-drawing="Termin gewählt" data-press="dienstag"></page>',
    source: "export class Seite { protected tag = signal(''); }",
    html: (title) =>
      `<section data-section="termine" data-name="Termine"><h1>${title}</h1><button id="dienstag" type="button" (click)="tag.set('Dienstag')">Di</button>@if (tag()) {<p>Training am {{ tag() }}</p>}</section>`,
  },
};

for (const [name, { files, state, word, drawings, source, html }] of Object.entries(PRODUCTS))
  test(
    `${name}: every variant shows what it opens, after the pick that state stands under the page`,
    { timeout: 240_000 },
    async (t) => {
      const { page, product, canvas, shot } = await openProduct(t, files);
      await mkdir(join(product, ROUND), { recursive: true });
      for (const id of ['a', 'b'])
        for (const [ending, text] of Object.entries({
          html: html(`Weg ${id}`),
          css,
          'component.ts': source,
          'drawings.html': drawings,
          json: JSON.stringify({ name: `Weg ${id}`, why: 'Weil.', recommended: id === 'a' }),
        }))
          await writeFile(join(product, ROUND, `${id}.${ending}`), text);
      const isShown = (id) =>
        canvas()
          .locator(`[data-frame-box="${id}"]`)
          .evaluate((box, wanted) => {
            const textsOf = (root) =>
              [...root.querySelectorAll('*')]
                .map((one) => `${one.innerText ?? ''}${one.shadowRoot ? textsOf(one.shadowRoot) : ''}`)
                .join(' ');

            return textsOf(box).includes(wanted);
          }, word)
          .catch(() => null);
      const stands = (ids, wanted, what) =>
        waitFor(async () => (await Promise.all(ids.map(isShown))).every((one) => one === wanted), what, 60_000);

      const variants = ['a', 'b'].flatMap((id) => BOTH.map((device) => `r1:${id}:${device}`));
      await stands(variants, true, 'every variant is drawn opened');
      await page.getByRole('button', { name: 'Einpassen', exact: true }).click();
      await page.waitForTimeout(1000);
      await shot(`drawings-pick-${name}-1-variants`);

      const chip = page.locator('[data-chip^="r1:b"] [role="button"]').first();
      await chip.waitFor();
      await page.waitForTimeout(1500);
      await chip.click();
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await waitFor(
        () => page.getByText(state, { exact: true }).first().isVisible(),
        'the state stands under the page',
        60_000,
      );
      await stands(
        BOTH.map((device) => `page:${device}`),
        false,
        'the page itself stays closed',
      );
      const boxes = await canvas()
        .locator('[data-frame-box]')
        .evaluateAll((all) => all.map((box) => box.dataset.frameBox).filter((id) => id.includes('drawing-')));
      assert.equal(boxes.length, 2, boxes.join(' '));
      await stands(boxes, true, 'the state is opened on both devices');
      await shot(`drawings-pick-${name}-2-picked`);
    },
  );
