import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { shownProjectOf, syncShown } from './shown-copy.mjs';

const foldersOf = async (t, files) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-shown-copy-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const [product, shown] = [join(dir, 'product'), join(dir, 'shown', 'product')];
  const write = async (path, text, folder = product) => {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  };
  for (const [path, text] of Object.entries(files)) await write(path, text);

  return { product, shown, write, read: (path) => readFile(join(shown, path), 'utf8') };
};

test('only what changed in the product is copied, and what is deleted there goes', async (t) => {
  const { product, shown, write, read } = await foldersOf(t, { 'pages/start/page.html': 'eins', 'assets/a.svg': 'a' });
  assert.deepEqual(await syncShown(product, shown), ['assets/a.svg', 'pages/start/page.html']);
  assert.deepEqual(await syncShown(product, shown), []);

  await write('pages/start/page.html', 'zwei Wörter');
  await rm(join(product, 'assets/a.svg'));
  assert.deepEqual(await syncShown(product, shown), ['assets/a.svg', 'pages/start/page.html']);
  assert.equal(await read('pages/start/page.html'), 'zwei Wörter');
  assert.deepEqual(await readdir(join(shown, 'assets')), []);
});

test('a file written again with the same text is not copied', async (t) => {
  const { product, shown, write } = await foldersOf(t, { 'page.html': 'eins' });
  await syncShown(product, shown);
  await write('page.html', 'eins');
  assert.deepEqual(await syncShown(product, shown), []);
});

test('a source generated in the copy stays until the product changes it', async (t) => {
  const { product, shown, write, read } = await foldersOf(t, { 'page.component.ts': 'vom Agenten' });
  await syncShown(product, shown);
  await write('page.component.ts', 'erzeugt', shown);
  await write('weitere/page.html', 'erzeugt', shown);
  assert.deepEqual(await syncShown(product, shown), []);
  assert.equal(await read('page.component.ts'), 'erzeugt');
  assert.equal(await read('weitere/page.html'), 'erzeugt');

  await write('page.component.ts', 'neu vom Agenten');
  assert.deepEqual(await syncShown(product, shown), ['page.component.ts']);
  assert.deepEqual(await readdir(product), ['page.component.ts']);
});

test('the journal of a write and files still being written are not copied', async (t) => {
  const { product, shown } = await foldersOf(t, { 'start/replacing.json': '{}', 'page.html.tmp': 'halb' });
  assert.deepEqual(await syncShown(product, shown), []);
});

test('each project has a copy of its own', () => {
  assert.equal(shownProjectOf('/u', '/p/a'), shownProjectOf('/u', '/p/a/'));
  assert.notEqual(shownProjectOf('/u', '/p/a'), shownProjectOf('/u', '/p/b'));
});
