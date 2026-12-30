import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { canvasFitted, waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';
import { readInFrame } from './fixtures/read-in-frame.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const shotDir = process.env['STUDIO_SHOT_DIR'];
const PRODUCTS = [
  { id: 'tischlerei', bar: '<dialog class="leiste">Inhalt</dialog>', opens: true },
  { id: 'lagerleitstand', bar: '<div class="leiste"></div>', opens: false },
];
const PLACES = [0.41, 0.5, 0.6, 0.66, 0.75, 1].flatMap((zoom) => [0, 0.3, 0.5].map((offset) => ({ zoom, offset })));
const FRAME_END = 700;
const SHOT = { x: 480, y: FRAME_END - 10, width: 60, height: 14 };

const filesOf = async ({ id, bar }) => {
  const root = join(PAGES, id);
  const files = {};
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name).slice(root.length + 1);
    if (entry.isFile() && /^(?:foundations|assets)\//u.test(path))
      files[path] = await readFile(join(root, path), 'utf8');
  }
  const page = join(root, 'pages/start/layouts-round-1/seite');
  const [html, css, source] = await Promise.all(
    ['html', 'css', 'component.ts'].map((ending) => readFile(`${page}.${ending}`, 'utf8')),
  );

  return {
    ...files,
    'pages/start/page.html': `${html}<div class="grund"></div>${bar}`,
    'pages/start/page.css': `${css}
.grund { height: 300px; background: rgb(255 0 0); }
.leiste { position: fixed; z-index: 1; inset: auto 0 0; width: auto; max-width: none; height: 60px; margin: 0; padding: 0; border: 0; outline: 0; background: rgb(0 0 255); }`,
    'pages/start/page.component.ts': source,
  };
};

/** The browser paints a frame from the nearest whole px of the canvas layer, not from its laid out place. */
const paintedEdgesOf = (scroller, zoom) =>
  scroller.evaluate((element, zoom) => {
    const laidOut = parseFloat(element.parentElement.style.top);
    const shift = (Math.round(laidOut) - laidOut) * zoom;
    const { top, bottom } = element.getBoundingClientRect();

    return { top: top + shift, bottom: bottom + shift };
  }, zoom);

/** The most red over green in the picture, where only the page under the bar is red, and how many rows are all bar. */
const readPicture = (page, picture) =>
  page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
    context.drawImage(bitmap, 0, 0);
    const { data: pixels } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    let red = 0;
    const barRows = new Set(Array.from({ length: bitmap.height }, (_, row) => row));
    for (let at = 0; at < pixels.length; at += 4) {
      red = Math.max(red, pixels[at] - pixels[at + 1]);
      if (pixels[at] > 3 || pixels[at + 2] < 250) barRows.delete(Math.floor(at / 4 / bitmap.width));
    }

    return { red, barRows: barRows.size };
  }, picture.toString('base64'));

for (const product of PRODUCTS)
  test(
    `${product.id}: nothing of the page shows under what is fixed at the lower edge of its frame`,
    { timeout: 280_000 },
    async (t) => {
      const { page, canvas } = await openProduct(t, await filesOf(product));
      await waitFor(() => canvas()?.locator('[data-frame-box="page:phone"] .leiste').count(), 'the page');
      await canvasFitted(page);
      await page.waitForTimeout(2000);
      const view = (change) =>
        page.evaluate(({ zoom, x = 0, y = 0 }) => {
          const canvasView = window.ng.getComponent(document.querySelector('et-canvas'));
          if (zoom) canvasView.zoomBy(zoom / canvasView.scale());
          canvasView.tx.update((tx) => tx + x);
          canvasView.ty.update((ty) => ty + y);
        }, change);
      const endAt = async (box, { zoom, offset }) => {
        await view({ zoom });
        await page.waitForTimeout(700);
        const at = await box.boundingBox();
        await view({ x: 450 - at.x, y: FRAME_END + offset - at.y - at.height });
        await page.waitForTimeout(400);
      };
      const wrong = [];
      for (const device of ['desktop', 'phone']) {
        const box = canvas().locator(`[data-frame-box="page:${device}"]`);
        await endAt(box, { zoom: 1, offset: 0 });
        if (product.opens)
          await readInFrame(canvas(), `[data-frame-box="page:${device}"] .leiste`, (element) => element.showModal());
        for (const place of PLACES) {
          await endAt(box, place);
          const { bottom } = await paintedEdgesOf(box.locator('[data-frame-scroll]'), place.zoom);
          const top = await page.locator('et-canvas iframe').evaluate((element) => element.getBoundingClientRect().top);
          const wholeRows = Math.floor(top + bottom + 0.05) - SHOT.y;
          const picture = await page.screenshot({ clip: SHOT });
          const name = `${device}-${place.zoom}-${place.offset}`;
          if (shotDir) await writeFile(join(shotDir, `${product.id}-${name}.png`), picture);
          const { red, barRows } = await readPicture(page, picture);
          if (red > 12 || barRows !== wholeRows) wrong.push(`${name}: red ${red}, ${barRows} of ${wholeRows} rows`);
        }
      }
      assert.deepEqual(wrong, []);
    },
  );

const TOP_PLACES = [0.5, 0.6, 0.75, 1].flatMap((zoom) => [0, 0.3, 0.5, 0.7].map((offset) => ({ zoom, offset })));
const FRAME_TOP = 300;
const TOP_SHOT = { x: 480, y: FRAME_TOP - 4, width: 60, height: 14 };
const TOP_BARS = {
  tischlerei: '<dialog class="oben"></dialog>',
  lagerleitstand: '<div class="oben"></div>',
};

/** For each row of the picture the most red over green, and the least blue over green. */
const readRows = (page, picture) =>
  page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
    context.drawImage(bitmap, 0, 0);

    return Array.from({ length: bitmap.height }, (_, row) => {
      const { data: pixels } = context.getImageData(0, row, bitmap.width, 1);
      const over = (channel) =>
        Array.from({ length: bitmap.width }, (_, at) => pixels[at * 4 + channel] - pixels[at * 4 + 1]);

      return { red: Math.max(...over(0)), blue: Math.min(...over(2)) };
    });
  }, picture.toString('base64'));

for (const product of PRODUCTS)
  test(
    `${product.id}: nothing of a scrolled page shows above what is fixed at the upper edge of its frame`,
    { timeout: 280_000 },
    async (t) => {
      const files = await filesOf({ id: product.id, bar: TOP_BARS[product.id] });
      const { page, canvas } = await openProduct(t, {
        ...files,
        'pages/start/page.css': `${files['pages/start/page.css']}
body { background: rgb(255 0 0); }
@media (max-width: 600px) { body { padding-bottom: 3000px; } }
.oben { position: fixed; z-index: 1; inset: 0 0 auto; width: auto; max-width: none; height: 60px; margin: 0; padding: 0; border: 0; outline: 0; background: rgb(0 0 255); }`,
      });
      await waitFor(() => canvas()?.locator('[data-frame-box="page:phone"] .oben').count(), 'the page');
      await page.waitForTimeout(2000);
      const wrong = [];
      const id = 'page:phone';
      const box = canvas().locator(`[data-frame-box="${id}"]`);
      const scroller = box.locator('[data-frame-scroll]');
      if (product.opens) await box.locator('.oben').evaluate((element) => element.show());
      const show = async ({ zoom, offset, scrolled }) => {
        await page.evaluate(
          ({ id, zoom, scrolled }) => {
            const canvasView = window.ng.getComponent(document.querySelector('et-canvas'));
            canvasView.returnTo({ ...canvasView.viewNow(), scale: zoom, scrolls: { [id]: scrolled } });
          },
          { id, zoom, scrolled },
        );
        await page.waitForTimeout(500);
        const at = await box.boundingBox();
        await page.evaluate(
          ({ x, y }) => {
            const canvasView = window.ng.getComponent(document.querySelector('et-canvas'));
            canvasView.tx.update((tx) => tx + x);
            canvasView.ty.update((ty) => ty + y);
          },
          { x: 450 - at.x, y: FRAME_TOP + offset - at.y },
        );
        await page.waitForTimeout(400);
      };
      for (const place of TOP_PLACES)
        for (const scrolled of [600, 0]) {
          await show({ ...place, scrolled });
          const { top } = await paintedEdgesOf(scroller, place.zoom);
          const stand = await scroller.evaluate((element) => element.scrollTop);
          const name = `${place.zoom}-${place.offset}-${scrolled}`;
          assert.equal(stand, scrolled, name);
          const start =
            top + (await page.locator('et-canvas iframe').evaluate((element) => element.getBoundingClientRect().top));
          const firstWhole = Math.ceil(start - 0.05) - TOP_SHOT.y;
          const covered = firstWhole + TOP_SHOT.y - start;
          const picture = await page.screenshot({ clip: TOP_SHOT });
          if (shotDir) await writeFile(join(shotDir, `${product.id}-top-${name}.png`), picture);
          const rows = await readRows(page, picture);
          const red = Math.max(...rows.map((row) => row.red));
          if (scrolled && red > 12) wrong.push(`${name}: red ${red}`);
          if (rows.slice(firstWhole).some(({ blue }) => blue < 250)) wrong.push(`${name}: a whole row is lost`);
          if (!scrolled && covered > 0.2 && rows[firstWhole - 1].blue < 255 * covered ** 2 * 0.7)
            wrong.push(`${name}: the first row is lost, blue ${rows[firstWhole - 1].blue} at ${covered.toFixed(2)}`);
        }
      if (shotDir) {
        await show({ zoom: 0.6, offset: 0.5, scrolled: 600 });
        await writeFile(join(shotDir, `${product.id}-top-canvas.png`), await page.screenshot());
      }
      assert.deepEqual(wrong, []);
    },
  );
