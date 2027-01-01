import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempDir } from '../../../tools/scripts/temp-dir.mjs';
import { launchCanvasApp, waitFor } from './fixtures/canvas-app.mjs';

test(
  'an app that ends before CDP answers fails the launch with its last error lines',
  { timeout: 30_000 },
  async (t) => {
    const dir = tempDir('studio-v3-launch-');
    const launcher = join(dir, 'dies.mjs');
    await writeFile(launcher, "console.error('sandbox helper is not configured');\nprocess.exit(133);\n");

    await assert.rejects(
      launchCanvasApp(t, { dir, project: dir, launcher }),
      /ended with 133 before it answered:\nsandbox helper is not configured/u,
    );
  },
);

test('waitFor tries a check that throws before it returns a promise again', async () => {
  let tries = 0;
  const check = () => {
    tries += 1;
    if (tries < 3) throw new TypeError('no frame yet');

    return Promise.resolve('painted');
  };

  assert.equal(await waitFor(check, 'the third try', 5_000), 'painted');
  assert.equal(tries, 3);
});

test('waitFor ends with its message when a check never answers', { timeout: 10_000 }, async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const ended = assert.rejects(
    waitFor(() => new Promise(() => undefined), 'the held step', 5_000),
    /^Error: timed out: the held step$/u,
  );
  t.mock.timers.tick(60_000);

  await ended;
});

test('waitFor takes an answer that comes a little after its limit', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const late = () => new Promise((resolve) => setTimeout(resolve, 20_000, 'painted'));
  const answer = waitFor(late, 'the late step', 5_000);
  t.mock.timers.tick(20_000);

  assert.equal(await answer, 'painted');
});
