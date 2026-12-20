import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { startXvfb } from './xvfb-display.mjs';

test('Xvfb servers started at once each get a display of their own', { timeout: 60_000 }, async (t) => {
  const started = await Promise.all(Array.from({ length: 8 }, () => startXvfb()));
  t.after(async () => {
    for (const { server } of started) {
      if (server.exitCode !== null || server.signalCode !== null) continue;
      server.kill('SIGTERM');
      await once(server, 'exit');
    }
  });

  assert.equal(new Set(started.map(({ display }) => display)).size, started.length);
  await new Promise((resolve) => setTimeout(resolve, 1000));
  assert.deepEqual(
    started.map(({ server }) => server.exitCode ?? server.signalCode),
    started.map(() => null),
  );
});
