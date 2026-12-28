import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const SHOTS = process.env.PIECE_SPACE_SHOTS;
const PAGE = 'pages/start/page.html';
const KEYS = ['a', 'b', 'c'];

const PRODUCTS = [
  {
    name: 'shop',
    html: `<section data-section="kopf" data-name="Kopf"><div class="flex gap-4 p-4">
<b data-k="a" class="mr-auto p-4">Honigladen</b>
<i data-k="b" class="p-4">Kerzen</i>
<i data-k="c" class="p-4">Warenkorb</i>
</div></section>`,
    css: 'body { font: 20px/1.4 Georgia, serif; background: rgb(250, 240, 215); } b, i { background: rgb(240, 200, 90); }',
    near: 'left',
    far: 'right',
  },
  {
    name: 'control room',
    html: `<section data-section="leiste" data-name="Leiste"><div class="flex h-[600px] w-[240px] flex-col gap-2">
<p data-k="a" class="p-4">Lage</p>
<p data-k="b" class="mt-auto p-4">Funk</p>
<p data-k="c" class="p-4">Dienst</p>
</div></section>`,
    css: 'body { font: 16px/1.4 Arial, sans-serif; background: rgb(24, 24, 30); color: white; } p { background: rgb(60, 60, 80); }',
    near: 'top',
    far: 'bottom',
  },
];

for (const { name, html, css, near, far } of PRODUCTS)
  test(`the ${name}: the row stays open where it was`, { timeout: 400_000 }, async (t) => {
    let product = '';
    const { page, canvas } = await openProduct(
      t,
      { [PAGE]: html, 'pages/start/page.css': css },
      { prepare: (design) => (product = join(design, 'produkt-a')) },
    );
    const inFrame = (key) => canvas().locator(`[data-frame-box="page:desktop"] [data-k="${key}"]`);
    await waitFor(() => inFrame('a').count(), 'the page', 90_000);
    const source = () => readFile(join(product, PAGE), 'utf8');
    const picture = () =>
      inFrame('a').evaluate((piece) => {
        const row = piece.parentElement;
        const around = row.getBoundingClientRect();
        const share = (at, start, size) => Math.round(((at - start) / size) * 500) / 500;

        return [...row.children].map((one) => {
          const { left, top, right, bottom } = one.getBoundingClientRect();

          return {
            key: one.dataset.k,
            left: share(left, around.left, around.width),
            right: share(right, around.left, around.width),
            top: share(top, around.top, around.height),
            bottom: share(bottom, around.top, around.height),
          };
        });
      });
    const rests = async () => {
      let last = '';
      await waitFor(
        async () => {
          const now = JSON.stringify([await picture().catch(() => Math.random()), await inFrame('a').boundingBox()]);
          const isSame = now === last;
          last = now;
          await page.waitForTimeout(500);

          return isSame;
        },
        'the page rests',
        40_000,
      );
    };
    const shot = async (what) => {
      if (!SHOTS) return;
      await mkdir(SHOTS, { recursive: true });
      await page.screenshot({ path: join(SHOTS, `${name.replace(' ', '-')}-${what}.png`) });
    };
    const rowOf = (pieces) => {
      const ends = [0, ...pieces.map((one) => one[far])];
      const open = ends.map((at, index) => ((pieces[index]?.[near] ?? 1) - at > 0.2 ? '_' : ''));

      return pieces.map(({ key }, at) => open[at] + key).join('') + open.at(-1);
    };
    const pointOn = async (key) => {
      const { x, y, width, height } = await inFrame(key).boundingBox();

      return [x + Math.min(8, width / 2), y + height / 2];
    };
    const showRow = async () => {
      const { x, y } = await inFrame('a').boundingBox();
      await page.evaluate(
        (by) => {
          const view = window.ng.getComponent(document.querySelector('et-canvas'));
          view.tx.update((tx) => tx + by.x);
          view.ty.update((ty) => ty + by.y);
          window.ng.applyChanges(view);
        },
        { x: 400 - x, y: 250 - y },
      );
    };
    const isWritten = (test, what) => waitFor(async () => test(await source()), what, 20_000);
    const isDrawnAs = async (wanted, why) => {
      const isDrawn = async () => JSON.stringify(await picture()) === JSON.stringify(wanted);
      await waitFor(isDrawn, why, 30_000).catch(() => null);
      await rests();
      assert.deepEqual(await picture(), wanted, why);
    };

    for (const [to, wanted] of [
      [2, 'bc_a'],
      [1, '_bac'],
    ]) {
      await rests();
      await page.keyboard.down('Control');
      await page.mouse.click(...(await pointOn('a')));
      await page.keyboard.up('Control');
      await page.waitForTimeout(800);
      await showRow();
      await rests();
      const [before, sourceBefore] = [await picture(), await source()];
      assert.equal(rowOf(before), 'a_bc');
      await shot(`${wanted}-1-before`);
      const [start, beyond] = [await pointOn('a'), await pointOn(KEYS[to])];
      await page.mouse.move(...start);
      await page.mouse.down();
      await page.mouse.move(...beyond, { steps: 12 });
      await page.waitForTimeout(700);
      const during = await picture();
      await shot(`${wanted}-2-during`);
      await inFrame('a').evaluate((one) => (one.ownerDocument.defaultView.draggedPiece = one));
      await page.mouse.up();
      assert.equal(rowOf(during), wanted, 'the row stays open while the piece is dragged');
      await isWritten((text) => text !== sourceBefore, 'the new source');
      const sourceAfter = await source();
      await waitFor(() => canvas().evaluate(() => !window.draggedPiece.isConnected), 'the page drawn anew', 30_000);
      await isDrawnAs(during, 'the released page is the one shown while dragging');
      await shot(`${wanted}-3-after`);
      await page.keyboard.press('Control+z');
      await isWritten((text) => text === sourceBefore, 'one undo brings the file back');
      await isDrawnAs(before, 'undo');
      await page.keyboard.press('Control+Shift+z');
      await isWritten((text) => text === sourceAfter, 'one redo brings the file again');
      await isDrawnAs(during, 'redo');
      await page.keyboard.press('Control+z');
      await isWritten((text) => text === sourceBefore, 'the start of the next drag');
      await isDrawnAs(before, 'undo after redo');
    }
  });
