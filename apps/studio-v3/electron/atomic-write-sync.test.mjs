import assert from 'node:assert/strict';
import fsPromises, { mkdtemp, mkdir, readFile } from 'node:fs/promises';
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
const realRm = fsPromises.rm;
fsPromises.rm = async (path, options) => {
  if (!nameOf(path).endsWith('.tmp')) calls.push(`remove ${nameOf(path)}`);
  await realRm(path, options);
};
syncBuiltinESMExports();

const { writeAllAtomic, writeAtomic } = await import('./atomic-write.mjs');
const { replaceFiles } = await import('./start-page-replace.mjs');

const folderIn = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-atomic-sync-'));
  t.after(() => realRm(dir, { recursive: true, force: true }));
  calls.length = 0;

  return dir;
};

test('a single file is synced before its rename and its folder after it', async (t) => {
  const dir = await folderIn(t);

  await writeAtomic(join(dir, 'page.html'), '<main></main>');

  assert.deepEqual(calls, ['sync page.html.tmp', 'rename page.html.tmp page.html', `sync ${basename(dir)}`]);
});

test('several files are synced before the first rename and their folder once after the last', async (t) => {
  const dir = await folderIn(t);

  await writeAllAtomic([
    [join(dir, 'page.html'), '<main></main>'],
    [join(dir, 'page.json'), '{}'],
  ]);

  assert.deepEqual(calls, [
    'sync page.html.tmp',
    'sync page.json.tmp',
    'rename page.html.tmp page.html',
    'rename page.json.tmp page.json',
    `sync ${basename(dir)}`,
  ]);
  assert.equal(await readFile(join(dir, 'page.json'), 'utf8'), '{}');
});

test('the journal is on disk before the first rename of a change and goes only after every folder is synced', async (t) => {
  const dir = await folderIn(t);
  await mkdir(join(dir, 'start'));

  await replaceFiles(dir, {
    next: { 'texts/a.txt': 'a', 'texts/b.txt': 'b', 'notes/c.txt': 'c' },
    remove: ['texts/old.txt'],
  });

  assert.deepEqual(calls, [
    'sync replacing.json.tmp',
    'rename replacing.json.tmp replacing.json',
    'sync start',
    'sync a.txt.tmp',
    'sync b.txt.tmp',
    'sync c.txt.tmp',
    'rename a.txt.tmp a.txt',
    'rename b.txt.tmp b.txt',
    'rename c.txt.tmp c.txt',
    'sync texts',
    'sync notes',
    'remove old.txt',
    'remove replacing.json',
  ]);
});
