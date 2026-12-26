import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { waitFor } from './fixtures/canvas-app.mjs';
import { filesOf, handOf, placeOf, PRODUCTS, SCALE } from './fixtures/native-modal.mjs';
import { pressVariant, variantFrame, withVariant } from './fixtures/pressed-variant.mjs';
import { leavePrototype, openPrototype } from './fixtures/prototype.mjs';
import { BOTH, openProduct } from './fixtures/split-canvas.mjs';
import { quietBrowser } from './headless-electron.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const ANCHORED = {
  unter: { top: 160, css: 'position-area: bottom span-right;' },
  ueber: { top: 240, css: 'position-area: top; margin: 0 0 8px;' },
  neben: { top: 320, css: 'position-area: right center;' },
  kante: { top: 400, css: 'inset: calc(anchor(bottom) + 8px) auto auto anchor(left); margin: 0;' },
  mitte: { top: 480, css: 'inset: auto auto anchor(top) anchor(center); margin: 0;' },
  benannt: { top: 560, css: 'position-anchor: auto; inset: anchor(--anker-benannt bottom) auto auto 20px; margin: 0;' },
  rest: { top: 200, css: 'top: anchor(bottom);' },
  wechsel: {
    top: 600,
    css: 'height: 240px; max-height: none; position-area: bottom; position-try-fallbacks: flip-block;',
  },
  knapp: { top: 680, css: 'height: 240px; position-area: bottom; position-try-fallbacks: flip-block;' },
};
const ANCHORS = `<div class="anker-ort">${Object.keys(ANCHORED)
  .map(
    (id) =>
      `<button type="button" class="anker" id="anker-${id}" command="show-modal" commandfor="an-${id}">${id}</button><dialog class="am-anker" id="an-${id}">${id}</dialog>`,
  )
  .join('')}</div>`;
const ANCHOR_CSS = `.anker-ort { position: relative; height: 900px; }
.anker { position: absolute; left: 40px; box-sizing: border-box; width: 120px; height: 40px; }
.am-anker { box-sizing: border-box; width: 140px; height: 60px; background: rgb(255, 220, 120); }
${Object.entries(ANCHORED)
  .map(
    ([id, { top, css }]) =>
      `#anker-${id} { top: ${top}px; anchor-name: --anker-${id}; } #an-${id} { position-anchor: --anker-${id}; ${css} }`,
  )
  .join('\n')}`;

/** The place of `dialog` once it stands at `wanted` twice in a row, else the one after 700 ms. */
const settledPlaceOf = async (page, dialog, wanted) => {
  const end = Date.now() + 700;
  let earlier;
  for (;;) {
    const { left, top, right, bottom } = await placeOf(dialog);
    const place = [left, top, right - left, bottom - top].map(Math.round);
    if (Date.now() > end || (`${place}` === `${wanted}` && `${place}` === earlier)) return place;
    earlier = `${place}`;
    await page.waitForTimeout(100);
  }
};

for (const product of PRODUCTS)
  test(
    `${product.id}: a dialog placed at an element by css stands there, as in a browser tab`,
    { timeout: 300_000 },
    async (t) => {
      const browser = await chromium.launch(quietBrowser);
      t.after(() => browser.close());
      const files = await filesOf(product);
      const anchored = withVariant({
        ...files,
        'pages/start/page.html': `${ANCHORS}${files['pages/start/page.html']}`,
        'pages/start/page.css': files['pages/start/page.css'] + ANCHOR_CSS,
      });
      const { page, product: folder, canvas, shot, errors } = await openProduct(t, anchored);
      const { panTo, zoomTo, click } = handOf(page);
      const boxOf = (device) => canvas().locator(`[data-frame-box="${variantFrame(device)}"]`);
      for (const device of BOTH)
        await waitFor(() => boxOf(device).locator('.anker').count(), `the ${device} page`, 60_000);
      await page.waitForTimeout(2000);
      await zoomTo(SCALE);
      const seen = {};
      const wanted = {};
      const compare = async ({ box, device, where, openAt, closeAt }) => {
        const { left, top, width, height } = await placeOf(box.locator('.anker-ort'));
        const tab = await browser.newPage({ viewport: { width: Math.round(width), height: Math.round(height) } });
        await tab.setContent(`<!doctype html><style>body { margin: 0; padding: ${top}px 0 0 ${left}px; }
${ANCHOR_CSS}</style>${ANCHORS}`);
        for (const id of Object.keys(ANCHORED)) {
          await tab.locator(`#anker-${id}`).click();
          const inTab = await tab.locator(`#an-${id}`).evaluate((node) => {
            const { x, y, width: wide, height: high } = node.getBoundingClientRect();

            return [x, y, wide, high].map(Math.round);
          });
          if (shotDir) await tab.screenshot({ path: join(shotDir, `${product.id}-${device}-${id}-tab.png`) });
          await tab.keyboard.press('Escape');
          const dialog = box.locator(`#an-${id}`);
          await openAt(id);
          await waitFor(() => dialog.evaluate((node) => node.open), `${where} ${device}: ${id} opens`, 20_000);
          const inFrame = await settledPlaceOf(page, dialog, inTab);
          await shot(`${product.id}-${where}-${device}-${id}`);
          wanted[`${where} ${device} ${id}`] = inTab;
          seen[`${where} ${device} ${id}`] = inFrame;
          await closeAt();
          await waitFor(() => dialog.evaluate((node) => !node.open), `${where} ${device}: ${id} closes`, 20_000);
        }
        await tab.close();
      };
      for (const device of BOTH) {
        const box = boxOf(device);
        await panTo(box, { frameY: 0, below: 60 });
        const openAt = (id) => pressVariant(folder, `anker-${id}`);
        await compare({ box, device, where: 'canvas', openAt, closeAt: () => pressVariant(folder) });
      }
      const tested = { page, canvas: canvas() };
      await panTo(boxOf('desktop'), { frameY: 0, below: 60 });
      await page.locator(`[data-chip="${variantFrame('desktop')}"] [role=button]`).click();
      for (const device of BOTH) {
        const box = await openPrototype(tested, device);
        const openAt = (id) => click(box.locator(`#anker-${id}`));
        await compare({ box, device, where: 'prototype', openAt, closeAt: () => page.keyboard.press('Escape') });
      }
      await leavePrototype(tested);
      for (const key of Object.keys(wanted)) t.diagnostic(`${key}: tab ${wanted[key]} frame ${seen[key]}`);
      assert.deepEqual(seen, wanted);
      assert.deepEqual(errors, []);
    },
  );
