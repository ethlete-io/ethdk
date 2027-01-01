import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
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

test(
  'a real run whose Studio ends before CDP answers stops with its last error lines',
  { timeout: 30_000 },
  async (t) => {
    const dir = tempDir('studio-v3-run-launch-');
    const launcher = join(dir, 'dies.mjs');
    const [brief, out] = ['brief.txt', 'out'].map((name) => join(dir, name));
    await writeFile(launcher, "console.error('sandbox helper is not configured');\nprocess.exit(133);\n");
    await writeFile(brief, 'Eine Seite.');
    const script = fileURLToPath(new URL('../e2e/real-run.mjs', import.meta.url));
    const run = [script, '--brief', brief, '--out', out, '--record', join(dir, 'records'), '--launcher', launcher];
    const child = spawn(process.execPath, run, { stdio: 'ignore' });
    t.after(() => child.kill());
    const code = await new Promise((done) => child.once('exit', done));

    assert.equal(code, 1);
    assert.match(
      await readFile(join(out, 'summary.md'), 'utf8'),
      /ended with 133 before it answered:\nsandbox helper is not configured/u,
    );
  },
);

test('waitFor names the last error of its check when it ends', async () => {
  let tries = 0;
  const check = () => Promise.reject(new Error(`port refused ${++tries}`));

  await assert.rejects(waitFor(check, 'CDP', 120), (error) => {
    assert.equal(error.message, `timed out: CDP; last error: port refused ${tries}`);

    return tries > 1;
  });
});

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
