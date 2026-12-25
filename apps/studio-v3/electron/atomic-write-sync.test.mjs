import assert from 'node:assert/strict';
import fsPromises, { mkdtemp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';

const calls = [];
let failingSync = null;
/** `calls` with the syncs of one step sorted: they run at the same time. New files are one step, folders another. */
const steps = () => {
  const kindOf = (call) => (call.startsWith('sync ') ? (call.endsWith('.tmp') ? 'files' : 'folders') : null);
  const runs = [];
  for (const call of calls) {
    const kind = kindOf(call);
    if (kind && runs.at(-1)?.kind === kind) runs.at(-1).calls.push(call);
    else runs.push({ kind, calls: [call] });
  }

  return runs.flatMap((run) => run.calls.sort());
};
const nameOf = (path) => basename(String(path)).replace(/\.\d+\.\d+\.tmp$/u, '.tmp');
const realOpen = fsPromises.open;
const realRename = fsPromises.rename;
fsPromises.open = async (path, ...rest) => {
  const handle = await realOpen(path, ...rest);
  const realSync = handle.sync.bind(handle);
  handle.sync = async () => {
    if (nameOf(path) === failingSync) throw new Error('sync refused');
    await realSync();
    calls.push(`sync ${nameOf(path)}`);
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

const { useTextWriter, writeAllAtomic, writeAtomic } = await import('./atomic-write.mjs');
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

  assert.deepEqual(steps(), [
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

  assert.deepEqual(steps(), [
    'sync replacing.json.tmp',
    'rename replacing.json.tmp replacing.json',
    'sync start',
    'sync a.txt.tmp',
    'sync b.txt.tmp',
    'sync c.txt.tmp',
    'rename a.txt.tmp a.txt',
    'rename b.txt.tmp b.txt',
    'rename c.txt.tmp c.txt',
    'sync notes',
    'sync texts',
    'remove old.txt',
    'remove replacing.json',
  ]);
});

test('a write that fails beside others leaves the old files and no temporary file, and its error is the one reported', async (t) => {
  const dir = await folderIn(t);
  const names = ['a.txt', 'b.txt', 'c.txt', 'd.txt', 'e.txt'];
  for (const name of names) await writeFile(join(dir, name), 'old');
  const failed = Promise.withResolvers();
  const writes = [];
  const write = async (path, text) => {
    if (nameOf(path) === 'b.txt.tmp') {
      failed.resolve();
      throw new Error('disk full');
    }
    await failed.promise;
    await new Promise((resolve) => setTimeout(resolve, 20));
    await writeFile(path, text);
    if (nameOf(path) === 'a.txt.tmp') throw new Error('a later error');
  };
  t.after(
    useTextWriter((path, text) => {
      writes.push(write(path, text));

      return writes.at(-1);
    }),
  );

  await assert.rejects(writeAllAtomic(names.map((name) => [join(dir, name), 'new'])), /disk full/u);
  await Promise.allSettled(writes);

  assert.deepEqual((await readdir(dir)).sort(), names);
  for (const name of names) assert.equal(await readFile(join(dir, name), 'utf8'), 'old');
});

test('a sync that fails beside others keeps every old file', async (t) => {
  const dir = await folderIn(t);
  const names = ['a.txt', 'b.txt', 'c.txt', 'd.txt'];
  for (const name of names) await writeFile(join(dir, name), 'old');
  failingSync = 'd.txt.tmp';
  t.after(() => (failingSync = null));

  await assert.rejects(writeAllAtomic(names.map((name) => [join(dir, name), 'new'])), /sync refused/u);

  assert.deepEqual((await readdir(dir)).sort(), names);
  for (const name of names) assert.equal(await readFile(join(dir, name), 'utf8'), 'old');
});
