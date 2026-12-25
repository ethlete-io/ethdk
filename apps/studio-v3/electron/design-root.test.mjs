import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { allowDesignRoot } from './design-root.mjs';

const fakeVite = (reply) => {
  const vite = new EventEmitter();
  vite.send = (message) => reply?.(vite, message);

  return vite;
};

test('the root counts as allowed once Vite acknowledges it', async () => {
  const vite = fakeVite((child, { root }) =>
    setTimeout(() => child.emit('message', { type: 'studio:design-root-ready', root }), 10),
  );
  await allowDesignRoot(vite, '/p', { timeoutMs: 500 });
  assert.equal(vite.listenerCount('message'), 0);
});

test('a silent Vite is an error, never a success', async () => {
  const vite = fakeVite();
  await assert.rejects(allowDesignRoot(vite, '/p', { timeoutMs: 30 }), /nicht freigegeben/);
  assert.equal(vite.listenerCount('message'), 0);
});

test('an acknowledgement for another root does not count', async () => {
  const vite = fakeVite((child) =>
    setTimeout(() => child.emit('message', { type: 'studio:design-root-ready', root: '/other' }), 5),
  );
  await assert.rejects(allowDesignRoot(vite, '/p', { timeoutMs: 40 }), /nicht freigegeben/);
});
