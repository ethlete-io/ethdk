import assert from 'node:assert/strict';
import fsPromises, { mkdtemp, readFile, rm } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';

const calls = [];
const nameOf = (path) => basename(String(path)).replace(/\.\d+\.\d+\.tmp$/u, '.tmp');
const realOpen = fsPromises.open;
const realRename = fsPromises.rename;
fsPromises.open = async (path, ...rest) => {
  const handle = await realOpen(path, ...rest);
  const realSync = handle.sync.bind(handle);
  handle.sync = async () => {
    calls.push(`sync ${nameOf(path)}`);
    await realSync();
  };

  return handle;
};
fsPromises.rename = async (from, to) => {
  calls.push(`rename ${nameOf(from)} ${nameOf(to)}`);
  await realRename(from, to);
};
syncBuiltinESMExports();

const { writeAllAtomic } = await import('./atomic-write.mjs');

test('every file is synced before its rename and its folder after it, in write order', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-atomic-sync-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const folder = basename(dir);
  calls.length = 0;

  await writeAllAtomic([
    [join(dir, 'page.html'), '<main></main>'],
    [join(dir, 'page.json'), '{}'],
  ]);

  assert.deepEqual(calls, [
    'sync page.html.tmp',
    'sync page.json.tmp',
    'rename page.html.tmp page.html',
    `sync ${folder}`,
    'rename page.json.tmp page.json',
    `sync ${folder}`,
  ]);
  assert.equal(await readFile(join(dir, 'page.json'), 'utf8'), '{}');
});
