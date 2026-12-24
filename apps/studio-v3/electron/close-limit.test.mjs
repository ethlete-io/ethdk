import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { productWritesSettled, serialized, withinCloseLimit } from './queue.mjs';

test('a closing Studio waits for an open write, but not for one that never ends', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const write = Promise.withResolvers();
  void serialized('ends', () => write.promise);
  const ends = withinCloseLimit(productWritesSettled()).then(() => 'closed');
  assert.equal(await Promise.race([ends, setImmediate('open')]), 'open');
  write.resolve();
  assert.equal(await ends, 'closed');

  void serialized('never ends', () => new Promise(() => undefined));
  const never = withinCloseLimit(productWritesSettled()).then(() => 'closed');
  t.mock.timers.tick(4999);
  assert.equal(await Promise.race([never, setImmediate('open')]), 'open');
  t.mock.timers.tick(1);
  assert.equal(await never, 'closed');
});
