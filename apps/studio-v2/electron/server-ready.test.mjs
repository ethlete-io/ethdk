import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { isPortTaken, readPort, studioUrl, waitUntilReady } from './server-ready.mjs';

const url = studioUrl(4511);

test('reads the default port and allows an environment override', () => {
  assert.equal(readPort({}), 4510);
  assert.equal(readPort({ STUDIO_V2_PORT: '4511' }), 4511);
  assert.equal(url, 'http://127.0.0.1:4511/');
});

test('rejects invalid ports', () => {
  for (const value of ['', '0', '-1', '65536', '1.5', '4511x']) {
    assert.throws(() => readPort({ STUDIO_V2_PORT: value }), /STUDIO_V2_PORT/u);
  }
});

for (const host of ['::1', '127.0.0.1']) {
  test(`detects a port in use on ${host}`, async () => {
    const server = createServer();
    await once(server.listen(0, host), 'listening');
    const { port } = server.address();
    try {
      assert.equal(await isPortTaken(port), true);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
    assert.equal(await isPortTaken(port), false);
  });
}

test('retries failed and unsuccessful HTTP requests until Studio answers', async () => {
  let attempts = 0;
  await waitUntilReady(url, {
    request: async (target, options) => {
      assert.equal(target, url);
      assert.equal(options.redirect, 'manual');
      attempts++;
      if (attempts === 1) throw new Error('Connection refused');
      return new Response(null, { status: attempts === 2 ? 503 : 200 });
    },
  });
  assert.equal(attempts, 3);
});

test('the readiness deadline aborts an in-flight request', async () => {
  await assert.rejects(
    waitUntilReady(url, {
      timeout: 50,
      request: (_target, { signal }) => delay(5000, undefined, { signal }),
    }),
    /Timed out waiting for Studio Vite/u,
  );
});

test('shutdown cancels readiness polling', async () => {
  const controller = new AbortController();
  const reason = new Error('Studio is closing');
  const ready = waitUntilReady(url, {
    signal: controller.signal,
    request: (_target, { signal }) => delay(5000, undefined, { signal }),
  });
  controller.abort(reason);
  await assert.rejects(ready, reason);
});
