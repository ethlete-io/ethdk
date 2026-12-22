import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { whenFolderAppears } from '../design-root-wait.mts';

const waitingIn = async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'studio-root-wait-'));
  const root = join(project, '.ethlete', 'design');
  const seen = [];
  const stop = whenFolderAppears(root, () => seen.push(root));
  t.after(async () => {
    stop();
    await rm(project, { recursive: true, force: true });
  });

  return { project, root, seen, stop };
};

test('a design folder made later is reported once, and waiting creates nothing', async (t) => {
  const { project, root, seen } = await waitingIn(t);
  await assert.rejects(mkdir(join(project, '.ethlete', 'design')), { code: 'ENOENT' });
  await mkdir(join(project, '.ethlete'));
  await pause(100);
  assert.deepEqual(seen, []);
  await mkdir(root);
  await pause(100);
  assert.deepEqual(seen, [root]);
});

test('folders made in one step are not missed', async (t) => {
  const { root, seen } = await waitingIn(t);
  await mkdir(root, { recursive: true });
  await pause(100);
  assert.deepEqual(seen, [root]);
});

test('a stopped wait reports nothing', async (t) => {
  const { root, seen, stop } = await waitingIn(t);
  stop();
  await mkdir(root, { recursive: true });
  await pause(100);
  assert.deepEqual(seen, []);
});
