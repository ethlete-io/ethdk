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
const PLACES = [0.41, 0.5, 0.66, 1].flatMap((zoom) => [0, 0.3, 0.5].map((offset) => ({ zoom, offset })));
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
          const { bottom } = await box
            .locator('[data-frame-scroll]')
            .evaluate((element) => element.getBoundingClientRect());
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
