import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bigPageOf } from './fixtures/big-page.mjs';
import { waitFor } from './fixtures/canvas-app.mjs';
import { openProduct } from './fixtures/split-canvas.mjs';

const MOVES = 30;

const countPosts = () => {
  const post = MessagePort.prototype.postMessage;
  window.posted = [];
  MessagePort.prototype.postMessage = function (message, ...rest) {
    if (message?.kind) window.posted.push(message.kind);

    return post.call(this, message, ...rest);
  };
};

for (const name of ['shop', 'club'])
  test(`${name}: a drag of the screen's edge costs no more than its page`, { timeout: 300_000 }, async (t) => {
    const { page, canvas, errors } = await openProduct(t, await bigPageOf(name), {
      beforeProduct: (shell) => shell.evaluate(countPosts),
    });
    await waitFor(() => canvas().locator('[data-frame-box="page:desktop"] .wand').count(), 'the page', 60_000);
    await page.waitForTimeout(2000);
    await page.getByRole('button', { name: 'Prototyp', exact: true }).click();
    const screen = canvas().locator('[data-screen]');
    await waitFor(() => screen.locator('.wand').isVisible(), 'the screen', 20_000);
    await screen.locator('.feld').fill('bleibt');
    await waitFor(() => screen.locator('.film').evaluate((film) => film.currentTime > 0), 'the video runs');
    await page.waitForTimeout(1500);
    await canvas().evaluate(countPosts);
    await screen.evaluate((box) => {
      const scroller = box.querySelector('[data-frame-scroll]');
      scroller.scrollTop = 40;
      window.kept = { film: box.querySelector('.film'), field: box.querySelector('.feld'), pauses: 0 };
      window.kept.film.addEventListener('pause', () => window.kept.pauses++);
      window.gaps = [];
      const look = () => {
        const grip = document.querySelector('[data-screen-grip="right"]')?.getBoundingClientRect().left ?? Infinity;
        window.gaps.push(grip - box.getBoundingClientRect().right);
        requestAnimationFrame(look);
      };
      look();
    });
    const edgeOf = async () => {
      const { x, width } = await screen.boundingBox();

      return x + width;
    };
    const postsOf = (where) =>
      where.evaluate(() => window.posted.splice(0).filter((kind) => kind === 'content' || kind === 'measure'));
    const handle = page.locator('[data-screen-edge="right"]');
    const gap = (await handle.boundingBox()).x - (await edgeOf());
    const pressEdge = async () => {
      // A release fits the screen anew, first in Studio (`hover` waits for it), then in the canvas.
      await handle.hover();
      const box = await handle.boundingBox();
      const edge = box.x - gap;
      await waitFor(async () => Math.abs((await edgeOf()) - edge) < 1, 'the edge stands at its handle', 10_000);
      await page.mouse.down();

      return { x: box.x + box.width / 2, y: box.y + box.height / 2, edge };
    };
    const drag = async (by) => {
      const from = await pressEdge();
      await postsOf(page);
      await postsOf(canvas());
      await page.mouse.move(from.x + by, from.y, { steps: MOVES });
      await waitFor(
        async () => Math.abs((await edgeOf()) - from.edge - by) < 2,
        'the edge stands at the pointer',
        10_000,
      );
      await page.waitForTimeout(500);
      const posts = { shell: await postsOf(page), canvas: await postsOf(canvas()) };
      await page.mouse.up();

      return posts;
    };

    assert.deepEqual(await drag(-120), { shell: [], canvas: [] }, 'no frame is sent or measured anew');
    const { shell } = await drag(-240);
    assert.equal(await screen.locator('.probe').evaluate((e) => getComputedStyle(e).borderTopWidth), '0px', 'phone');
    assert.ok(shell.length <= 3, `the change of device sends the frames, not each move: ${shell.length}`);

    const kept = await screen.evaluate((box) => ({
      isSame: box.contains(window.kept.film) && box.contains(window.kept.field),
      text: window.kept.field.value,
      pauses: window.kept.pauses,
      isPlaying: !window.kept.film.paused,
      scrollTop: box.querySelector('[data-frame-scroll]').scrollTop,
      gap: Math.max(...window.gaps) - Math.min(...window.gaps),
    }));
    assert.ok(kept.gap < 1, `the grip never leaves the edge: ${kept.gap}`);
    assert.deepEqual(
      { ...kept, gap: 0 },
      { isSame: true, text: 'bleibt', pauses: 0, isPlaying: true, scrollTop: 40, gap: 0 },
    );

    const from = await pressEdge();
    await screen.evaluate((element) => {
      window.widths = [];
      new MutationObserver(() => {
        if (window.widths.at(-1) !== element.style.width) window.widths.push(element.style.width);
      }).observe(element, { attributeFilter: ['style'] });
      setTimeout(() => {
        const end = performance.now() + 1500;
        while (performance.now() < end);
      });
    });
    // Sent inside Studio: Chromium holds a real pointer back while the canvas is busy.
    await page.locator('[data-screen-edge="right"]').evaluate(async (edge, { x, y }) => {
      for (let step = 1; step <= 12; step += 1) {
        const at = { clientX: x + step * 5, clientY: y, buttons: 1, bubbles: true };
        edge.dispatchEvent(new PointerEvent('pointermove', at));
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
    }, from);
    await page.waitForTimeout(2000);
    await page.mouse.up();
    const widths = await canvas().evaluate(() => window.widths);
    assert.ok(widths.length >= 1 && widths.length <= 4, `moves that piled up are dropped: ${widths}`);

    await page.getByRole('button', { name: 'Tablet' }).click();
    await waitFor(async () => (await screen.evaluate((box) => box.clientWidth)) === 820, 'the tablet', 5000);
    assert.deepEqual(errors, []);
  });
