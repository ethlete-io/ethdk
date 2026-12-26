import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { BOTH, CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const ROUND = 'pages/start/layouts-round-1';
const PRODUCTS = {
  shop: {
    files: SHOP,
    states: { a: 'hover', b: 'hover:active' },
    html: (id) =>
      `<section data-section="regal" data-name="Regal"><h1>Weg ${id}</h1><button type="button" id="ziel" class="ziel">Huila</button></section>`,
    css: (id) =>
      `section { padding: 32px; } .ziel { padding: 24px; background: rgb(220, 220, 220); }
.ziel:hover { background: ${id === 'a' ? 'rgb(10, 120, 60)' : 'rgb(20, 60, 160)'}; } .ziel:active { background: rgb(160, 30, 30); }`,
    looks: { a: 'rgb(10, 120, 60)', b: 'rgb(160, 30, 30)' },
  },
  club: {
    files: CLUB,
    states: { a: 'hover', b: 'focus-visible' },
    html: (id) =>
      `<section data-section="termine" data-name="Termine"><h1>Weg ${id}</h1><p>Training</p><a href="#termine" id="ziel" class="ziel">Dienstag</a></section>`,
    css: (id) =>
      `section { padding: 32px; } .ziel { display: block; padding: 24px; background: rgb(240, 230, 200); }
.ziel:${id === 'a' ? 'hover' : 'focus-visible'} { background: ${id === 'a' ? 'rgb(120, 40, 140)' : 'rgb(200, 90, 20)'}; }`,
    looks: { a: 'rgb(120, 40, 140)', b: 'rgb(200, 90, 20)' },
  },
};

/** Runs in the canvas: the ground of the element each frame draws, by the id of the frame. */
const grounds = () =>
  Object.fromEntries(
    [...document.querySelectorAll('[data-frame-box]')].map((box) => {
      const target = box.querySelector('#ziel');

      return [
        box.dataset.frameBox,
        box.querySelector('[data-design-error]')?.textContent ?? (target && getComputedStyle(target).backgroundColor),
      ];
    }),
  );

for (const [name, { files, states, html, css, looks }] of Object.entries(PRODUCTS))
  test(
    `${name}: a variant shows the state its drawing names, after the pick that state stands under the page`,
    { timeout: 240_000 },
    async (t) => {
      const { page, product, canvas, shot } = await openProduct(t, files);
      await mkdir(join(product, ROUND), { recursive: true });
      for (const id of ['a', 'b', 'c'])
        for (const [ending, text] of Object.entries({
          html: html(id),
          css: css(id),
          'component.ts': 'export class Seite {}',
          ...(states[id] && {
            'drawings.html': `<page data-drawing="Am Ziel" data-when="#ziel:${states[id]}"></page>`,
          }),
          json: JSON.stringify({ name: `Weg ${id}`, why: 'Weil.', recommended: id === 'a' }),
        }))
          await writeFile(join(product, ROUND, `${id}.${ending}`), text);
      let last;
      const shown = (wanted, what) =>
        waitFor(
          async () => {
            last = await canvas()
              .evaluate(grounds)
              .catch(() => ({}));

            return Object.entries(wanted).every(([id, ground]) => last[id] === ground);
          },
          what,
          60_000,
        ).catch((error) => {
          throw new Error(`${error.message} ${JSON.stringify(last)}`);
        });
      const rest = name === 'shop' ? 'rgb(220, 220, 220)' : 'rgb(240, 230, 200)';
      const onBoth = (idOf, ground) => Object.fromEntries(BOTH.map((device) => [idOf(device), ground]));
      await shown(
        {
          ...onBoth((device) => `r1:a:${device}`, looks.a),
          ...onBoth((device) => `r1:b:${device}`, looks.b),
          ...onBoth((device) => `r1:c:${device}`, rest),
        },
        'each variant in the state it names, the one beside them at rest',
      );
      await page.getByRole('button', { name: 'Einpassen', exact: true }).click();
      await page.waitForTimeout(1000);
      await shot(`page-states-${name}-1-variants`);

      const chip = page.locator('[data-chip^="r1:b"] [role="button"]').first();
      await chip.waitFor();
      await page.waitForTimeout(1500);
      await chip.click();
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).click();
      await waitFor(
        () => page.getByText('Am Ziel', { exact: true }).first().isVisible(),
        'the state stands under the page',
        60_000,
      );
      const drawn = async () => Object.keys(await canvas().evaluate(grounds)).filter((id) => id.includes('drawing-'));
      await waitFor(async () => (await drawn()).length === 2, 'the drawing on both devices');
      await shown(
        {
          ...onBoth((device) => `page:${device}`, rest),
          ...Object.fromEntries((await drawn()).map((id) => [id, looks.b])),
        },
        'the page at rest, the drawing below it in its state',
      );
      assert.equal((await drawn()).length, 2);
      await shot(`page-states-${name}-2-picked`);
    },
  );
