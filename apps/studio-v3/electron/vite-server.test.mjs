import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createStudioServer } from './vite-server.mjs';

const fileOf = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

test('the server stays when a file of its own setup changes, so an open window can always load', async (t) => {
  process.env.STUDIO_V3_PORT = '0';
  const server = await createStudioServer();
  t.after(() => server.close());
  const restarts = [];
  let changing;
  server.restart = async () => void restarts.push(changing);
  const { hot } = server.environments.client;
  const change = (path) =>
    new Promise((resolve) => {
      changing = path;
      hot.send = (message) => message.type === 'full-reload' && resolve();
      server.watcher.emit('change', fileOf(path));
      server.watcher.emit('change', fileOf('index.html'));
    });

  for (const path of ['vite.config.mts', 'design-components.vite.mts', 'src/canvas/source-mark.ts', '.env'])
    await change(path);

  assert.deepEqual(restarts, []);
});
