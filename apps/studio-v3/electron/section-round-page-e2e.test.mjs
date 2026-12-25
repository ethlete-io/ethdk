import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { dragScrollbar } from './fixtures/drag-scrollbar.mjs';
import { BOTH, openProduct, roundShown, writeRound } from './fixtures/split-canvas.mjs';
import { OVER_PICTURE, TOOL } from './fixtures/whole-page-rounds.mjs';

/** Whether part of `selector` is visible inside the frame. */
const isSeenIn = (canvas, frameId, selector) =>
  canvas.locator(`[data-frame-box="${frameId}"]`).evaluate((frame, wanted) => {
    const element = frame.querySelector(wanted);
    if (!element || getComputedStyle(element).visibility !== 'visible') return false;
    const [box, around] = [element, frame].map((one) => one.getBoundingClientRect());

    return Math.min(box.bottom, around.bottom) - Math.max(box.top, around.top) > 1;
  }, selector);

for (const { name, files, section, neighbours, fixed, alternative } of [OVER_PICTURE, TOOL]) {
  test(
    `a variant of a section shows the page around it and what is fixed on it (${name})`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, files);
      await writeRound(app.product, `${section}-round-1`, {
        a: { files: alternative, recommended: true },
        b: { files: { ...alternative, css: `${alternative.css} :host { letter-spacing: 2px; }` } },
      });
      await app.pick(section[0].toUpperCase() + section.slice(1));
      await roundShown(app, { id: section, alternatives: ['a', 'b'], devices: BOTH });
      await app.page.getByRole('button', { name: 'Einpassen', exact: true }).click();
      await app.page.waitForTimeout(1500);
      await app.shot(`whole-page-${name}`);

      for (const device of BOTH) {
        for (const option of ['a', 'b']) {
          const frameId = `section:${section}:r1:${option}:${device}`;
          for (const wanted of [...[section, ...neighbours].map((id) => `[studio-element-${id}]`), fixed]) {
            await waitFor(() => isSeenIn(app.canvas(), frameId, wanted), `${wanted} can be seen in ${frameId}`, 15_000);
          }
        }
      }
    },
  );
}

const readComments = async (product) => {
  const folder = join(product, 'comments');
  const files = await readdir(folder).catch(() => []);

  return Promise.all(files.map(async (file) => JSON.parse(await readFile(join(folder, file), 'utf8'))));
};

for (const { name, files, section, neighbours, alternative } of [OVER_PICTURE, TOOL]) {
  test(
    `a comment on a neighbour section inside a variant stays where it was put and names both sections, a click there chooses the variant (${name})`,
    { timeout: 300_000 },
    async (t) => {
      const app = await openProduct(t, files);
      const { page, product } = app;
      await writeRound(product, `${section}-round-1`, {
        a: { files: alternative, recommended: true },
        b: { files: alternative },
      });
      await app.pick(section[0].toUpperCase() + section.slice(1));
      await roundShown(app, { id: section, alternatives: ['a', 'b'], devices: BOTH });
      const fit = async () => {
        await page.getByRole('button', { name: 'Einpassen', exact: true }).click();
        await page.waitForTimeout(1500);
      };
      await fit();
      const below = neighbours.at(-1);
      const frame = app.canvas().locator(`[data-frame-box="section:${section}:r1:b:desktop"]`);
      const neighbour = frame.locator(`[studio-element-${below}]`);
      const pin = page.locator('[data-pin][title="Zum Nachbarn"]');

      const scroller = frame.locator('[data-frame-scroll]');
      const room = await scroller.evaluate((element) => element.scrollHeight - element.clientHeight);
      await dragScrollbar(page, { frame, distance: room });
      await waitFor(
        async () => (await scroller.evaluate((element) => element.scrollTop)) > room - 40,
        'the variant is scrolled to its end',
        5_000,
      );

      const box = await waitFor(async () => {
        const before = await neighbour.boundingBox();
        await page.waitForTimeout(400);

        return before.y === (await neighbour.boundingBox()).y ? before : null;
      }, 'the neighbour stands still after the scroll');
      const spot = { x: box.x + box.width * 0.6, y: box.y + box.height * 0.4 };
      await page.getByRole('button', { name: 'Kommentar (C)' }).click();
      await page.mouse.click(spot.x, spot.y);
      await page.getByRole('textbox', { name: 'Kommentar', exact: true }).fill('Zum Nachbarn');
      await page.getByRole('button', { name: 'Hinzufügen' }).click();
      await pin.waitFor({ timeout: 10_000 });
      const [comment] = await waitFor(async () => {
        const stored = await readComments(product);

        return stored.length ? stored : null;
      }, 'the comment is stored');
      assert.deepEqual(
        [comment.sectionId, comment.section, comment.option, comment.device],
        [section, below[0].toUpperCase() + below.slice(1), 'b', 'desktop'],
      );

      const tip = await pin.boundingBox();
      assert.ok(Math.abs(tip.y + tip.height - spot.y) <= 2, `pin tip at ${tip.y + tip.height}, clicked ${spot.y}`);
      await fit();
      const [placed, fitted] = await Promise.all([pin, neighbour].map((one) => one.boundingBox()));
      const share = (placed.y + placed.height - fitted.y) / fitted.height;
      assert.ok(Math.abs(share - 0.4) < 0.05, `the pin stands at ${share} of the neighbour`);
      await app.shot(`neighbour-pin-${name}`);

      await page.getByRole('button', { name: 'Bewegen (V)' }).click();
      const moved = await neighbour.boundingBox();
      await page.mouse.click(moved.x + moved.width * 0.3, moved.y + moved.height * 0.7);
      await page.getByRole('button', { name: 'Übernehmen', exact: true }).waitFor({ timeout: 10_000 });
      await app.shot(`neighbour-click-${name}`);
    },
  );
}
