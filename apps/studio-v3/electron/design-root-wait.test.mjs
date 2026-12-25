import assert from 'node:assert/strict';
import fs, { mkdirSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { followFolder } from '../design-root-wait.mts';

const waitingIn = async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'studio-root-wait-'));
  const root = join(project, '.ethlete', 'design');
  const seen = [];
  const stop = followFolder(root, { appeared: () => seen.push(root), gone: () => seen.push('gone') });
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

const withoutWatches = (t, onWatch = () => undefined) => {
  const watch = t.mock.method(fs, 'watch', (folder) => {
    onWatch(folder);
    throw Object.assign(new Error('System limit for number of file watchers reached'), { code: 'ENOSPC' });
  });
  syncBuiltinESMExports();
  t.after(() => {
    watch.mock.restore();
    syncBuiltinESMExports();
  });
};

test('without a free watch the standing design folder is still reported', async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'studio-root-wait-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  withoutWatches(t);
  const seen = [];
  const events = { appeared: () => seen.push('appeared'), gone: () => seen.push('gone') };
  followFolder(join(project, 'design'), events)();
  assert.deepEqual(seen, []);
  mkdirSync(join(project, 'design'));
  followFolder(join(project, 'design'), events)();
  assert.deepEqual(seen, ['appeared']);
});

test('a parent deleted just before its watch starts leads to the next parent', async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'studio-root-wait-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const parent = join(project, '.ethlete');
  mkdirSync(parent);
  const asked = [];
  withoutWatches(t, (folder) => {
    asked.push(folder);
    rmSync(parent, { recursive: true, force: true });
  });
  followFolder(join(parent, 'design'), { appeared: () => undefined, gone: () => undefined })();
  assert.deepEqual(asked, [parent, project]);
});

for (const [name, deletedOf] of [
  ['the design folder', (root) => root],
  ['its parent', (root) => join(root, '..')],
]) {
  test(`a design folder is reported again when ${name} was deleted and made again before anyone looked`, async (t) => {
    const { root, seen } = await waitingIn(t);
    await mkdir(root, { recursive: true });
    await pause(100);
    rmSync(deletedOf(root), { recursive: true });
    mkdirSync(root, { recursive: true });
    await pause(100);
    assert.deepEqual(seen, [root, 'gone', root]);
    rmSync(deletedOf(root), { recursive: true });
    await pause(100);
    assert.deepEqual(seen, [root, 'gone', root, 'gone']);
  });
}
