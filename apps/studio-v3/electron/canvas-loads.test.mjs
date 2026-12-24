import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canvasLoadsEnded } from './canvas-loads.mjs';

const windowOf = (...answers) => ({
  isDestroyed: () => false,
  mainFrame: { framesInSubtree: answers.map((answer) => ({ executeJavaScript: answer })) },
});

test('waits until every canvas has loaded its frames', async () => {
  const load = Promise.withResolvers();
  let isOver = false;
  const ended = canvasLoadsEnded([
    windowOf(
      async () => undefined,
      () => load.promise,
    ),
  ]).then(() => (isOver = true));
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(isOver, false);
  load.resolve();
  await ended;
});

test(
  'does not wait for ever: no window, a closed one, a frame that is gone and one that hangs',
  { timeout: 5_000 },
  async () => {
    await canvasLoadsEnded([]);
    await canvasLoadsEnded([{ isDestroyed: () => true }]);
    await canvasLoadsEnded([windowOf(() => Promise.reject(new Error('gone')))]);
    await canvasLoadsEnded([windowOf(() => new Promise(() => undefined))], { waitMs: 20 });
  },
);
