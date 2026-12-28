import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { canvasFitted, waitFor } from './fixtures/canvas-app.mjs';
import { CLUB, openProduct, SHOP } from './fixtures/split-canvas.mjs';

const shotDir = process.env['STUDIO_SHOT_DIR'];
const PRODUCTS = { shop: SHOP, club: CLUB };
const EXTRA = `<button class="taste" type="button">Zeiger</button><div etOverlay mode="modal" role="dialog"><button class="oeffner" et-button type="button" etOverlayTrigger>Los</button><ng-template etOverlaySurface><p class="inhalt">Offen</p></ng-template></div><div class="voll"></div><div class="fest">Fest</div>`;
const EXTRA_CSS = `
.taste { display: block; margin: 90px 40px 10px; background: rgb(0, 90, 200); color: white; } .taste:hover { background: rgb(200, 0, 0); }
.voll { box-sizing: border-box; width: 50vw; height: 100vh; background: rgb(120, 160, 120); animation: herein 600ms both; }
.fest { position: fixed; right: 0; bottom: 0; left: 0; height: 40px; background: rgb(240, 200, 0); color: black; }
@media (min-width: 1000px) { .voll { border-top: 7px solid black; } }
@keyframes herein { from { opacity: 0; } to { opacity: 1; } }`;
const pageOf = (files) => ({
  ...files,
  'pages/start/page.html': EXTRA + files['pages/start/page.html'],
  'pages/start/page.css': files['pages/start/page.css'] + EXTRA_CSS,
});

for (const [name, files] of Object.entries(PRODUCTS))
  test(`${name}: the prototype shows the open page as a real screen`, { timeout: 300_000 }, async (t) => {
    const { page, canvas, errors } = await openProduct(t, pageOf(files));
    await waitFor(() => canvas().locator('[data-frame-box="page:desktop"] .taste').count(), 'the page', 60_000);
    await page.waitForTimeout(2000);
    const shot = (what) =>
      shotDir ? page.screenshot({ path: join(shotDir, `proto-${name}-${what}.png`) }) : undefined;
    const viewOf = () =>
      page.evaluate(() => {
        const view = window.ng.getComponent(document.querySelector('et-canvas'));

        return [view.scale(), view.tx(), view.ty()];
      });
    await canvasFitted(page);
    await page.evaluate(() => window.ng.getComponent(document.querySelector('et-canvas')).zoomBy(1.3));
    const view = await viewOf();
    const chosen = await page.locator('[data-canvas-header]').innerText();
    await canvas()
      .locator('body')
      .evaluate((body) => {
        const win = body.ownerDocument.defaultView;
        win.entered = 0;
        win.addEventListener(
          'animationstart',
          ({ target }) => target.matches('[data-screen] .voll') && win.entered++,
          true,
        );
      });
    const entered = () =>
      canvas()
        .locator('body')
        .evaluate((body) => body.ownerDocument.defaultView.entered);
    const button = page.getByRole('button', { name: 'Prototyp', exact: true });
    const screen = canvas().locator('[data-screen]');
    const boxOf = (selector) => screen.locator(selector).first().boundingBox();
    const near = (seen, wanted, what) => assert.ok(Math.abs(seen - wanted) < 3, `${what}: ${seen}, not ${wanted}`);
    const typeSide = async (side, value) => {
      await page.locator(`[data-screen-side="${side}"] input, input[data-screen-side="${side}"]`).fill(`${value}`);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(400);
    };
    const scaleNow = async () => Number.parseInt(await page.locator('[data-screen-percent]').innerText(), 10) / 100;

    await button.click();
    await waitFor(() => screen.locator('.taste').isVisible(), 'the screen', 20_000);
    await page.waitForTimeout(1200);
    assert.equal(await entered(), 1, 'the entry animation runs on open');
    assert.ok((await page.locator('aside').first().boundingBox()).x <= -319, 'the left column is folded in');
    await shot('desktop');

    await screen.locator('.taste').hover();
    await waitFor(
      async () =>
        (await screen.locator('.taste').evaluate((e) => getComputedStyle(e).backgroundColor)) === 'rgb(200, 0, 0)',
      'hover',
      5000,
    );
    const outer = await screen.boundingBox();
    const fixed = await boxOf('.fest');
    near(fixed.y + fixed.height, outer.y + outer.height, 'the fixed part at the lower edge');
    const before = (await boxOf('.taste')).y;
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(500);
    assert.ok((await boxOf('.taste')).y < before - 100, 'the wheel scrolls the page');
    near((await boxOf('.fest')).y, fixed.y, 'the fixed part stays');
    await page.mouse.wheel(0, -2000);
    await page.waitForTimeout(500);

    await page.getByRole('button', { name: 'Smartphone' }).click();
    await page.waitForTimeout(500);
    const phone = await scaleNow();
    near((await screen.boundingBox()).width / phone, 392, 'the phone width');
    near((await boxOf('.voll')).width / phone, 195, '50vw on the phone');
    near((await boxOf('.voll')).height / phone, 844, '100vh on the phone');
    await shot('phone');

    await typeSide('w', 1100);
    await typeSide('h', 500);
    const free = await scaleNow();
    near((await boxOf('.voll')).width / free, 550, '50vw at a free width');
    near((await boxOf('.voll')).height / free, 500, '100vh at a free height');
    const border = () => screen.locator('.voll').evaluate((e) => getComputedStyle(e).borderTopWidth);
    assert.equal(await border(), '7px', 'the width media rule holds at 1100');
    await shot('free');

    const dragBy = async (edge, dx, dy) => {
      const box = await page.locator(`[data-screen-edge="${edge}"]`).boundingBox();
      const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + dx, from.y + dy, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(500);
      const { width, height } = await boxOf('.voll');
      const scale = await scaleNow();

      return { width: width / scale, height: height / scale };
    };
    const corner = await dragBy('corner', -150, -50);
    near(corner.width, 550 - 150 / free, 'the corner follows the pointer to the side');
    near(corner.height, 500 - 100 / free, 'the corner follows the pointer up');
    assert.equal(await border(), '0px', 'the width media rule ends');
    const side = await dragBy('right', 60, 40);
    near(side.width, corner.width + 60, 'the right edge follows the pointer');
    near(side.height, corner.height, 'the right edge keeps the height');

    await screen.locator('.oeffner').click();
    await waitFor(() => screen.locator('.inhalt').isVisible(), 'the overlay', 10_000);
    await page.waitForTimeout(700);
    const root = await boxOf('.et-overlay-runtime-root');
    const now = await screen.boundingBox();
    near(root.height, now.height, 'the overlay is as high as the screen');
    await shot('open');
    await page.getByRole('button', { name: 'Smartphone' }).click();
    await page.waitForTimeout(500);
    await page.keyboard.press('Escape');
    await waitFor(async () => !(await screen.locator('.inhalt').count()), 'Escape closes the overlay first', 5000);
    assert.equal(await screen.count(), 1, 'the prototype stays');
    await page.waitForTimeout(500);
    await page.keyboard.press('Escape');
    await waitFor(async () => !(await screen.count()), 'Escape leads back', 5000);
    await page.waitForTimeout(1000);
    assert.deepEqual(await viewOf(), view, 'zoom and place');
    assert.equal(await page.locator('[data-canvas-header]').innerText(), chosen, 'the mark');
    near((await page.locator('aside').first().boundingBox()).x, 0, 'the left column is back');
    await shot('back');

    await button.click();
    await waitFor(async () => (await entered()) === 2, 'the entry animation runs again on the second open', 10_000);
    await button.click();
    await waitFor(async () => !(await screen.count()), 'the button leads back', 5000);
    assert.deepEqual(errors, []);
  });
