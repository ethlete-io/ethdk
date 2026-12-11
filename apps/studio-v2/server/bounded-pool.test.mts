import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapPool } from './bounded-pool.mts';

test('never runs more than the limit at once and keeps the order', async () => {
  let running = 0;
  let peak = 0;
  const results = await mapPool([5, 1, 4, 2, 3, 6], 3, async (item) => {
    running++;
    peak = Math.max(peak, running);
    await new Promise((done) => setTimeout(done, item));
    running--;

    return item * 10;
  });

  assert.deepEqual(results, [50, 10, 40, 20, 30, 60]);
  assert.equal(peak, 3);
});

test('a lane never runs two items at once', async () => {
  const busy = new Set<number>();
  await mapPool([1, 2, 3, 4, 5, 6, 7, 8], 3, async (_, lane) => {
    assert.ok(!busy.has(lane));
    busy.add(lane);
    await new Promise((done) => setTimeout(done, 2));
    busy.delete(lane);
  });
});

test('runs each item once and handles fewer items than lanes or none', async () => {
  const seen: number[] = [];
  assert.deepEqual(await mapPool([1, 2], 8, async (item) => (seen.push(item), item)), [1, 2]);
  assert.deepEqual(seen.sort(), [1, 2]);
  assert.deepEqual(await mapPool([], 4, async (item) => item), []);
});
