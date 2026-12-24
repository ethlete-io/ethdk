import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { MAX_FILES, readTextFile, storeFiles } from './chat-files.mjs';
import { readPictures } from './chat-pictures.mjs';

const dirWith = async (t, files) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-files-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [path, bytes] of Object.entries(files)) {
    await mkdir(join(dir, path, '..'), { recursive: true });
    await writeFile(join(dir, path), bytes);
  }

  return dir;
};

test('a file is taken by its content: text in any common encoding, never a secret', async (t) => {
  const dir = await dirWith(t, {
    ohneendung: 'Größe',
    'alt.csv': Buffer.from('Größe;1', 'latin1'),
    'weit.txt': Buffer.from('\ufeffGröße', 'utf16le'),
    'ton.txt': Buffer.from([1, 0, 2]),
    'leer.txt': '',
    'gross.csv': 'x'.repeat(1024 * 1024 + 1),
    'server.key': 'x',
    'zugang.json': '{"k":"-----BEGIN PRIVATE KEY-----"}',
    '.env.local': 'A=1',
  });
  await symlink(join(dir, '.env.local'), join(dir, 'harmlos.txt'));
  const read = async (name) => readTextFile(join(dir, name));

  assert.deepEqual(await read('ohneendung'), { text: 'Größe' });
  assert.deepEqual(await read('alt.csv'), { text: 'Größe;1' });
  assert.deepEqual(await read('weit.txt'), { text: 'Größe' });
  assert.deepEqual(await read('ton.txt'), { fault: 'Format nicht lesbar' });
  assert.deepEqual(await read('leer.txt'), { fault: 'leer' });
  assert.deepEqual(await read('gross.csv'), { fault: 'größer als 1 MB' });
  for (const name of ['server.key', 'zugang.json', '.env.local', 'harmlos.txt'])
    assert.deepEqual(await read(name), { fault: 'sieht nach Zugangsdaten aus' }, name);
});

test('two files of one name are both kept, the same text once', async (t) => {
  const dir = await dirWith(t, { 'a/Liste 1.CSV': 'eins', 'b/Liste 1.CSV': 'zwei' });
  const files = ['a', 'b', 'a'].map((at) => ({ path: join(dir, at, 'Liste 1.CSV'), name: `${at}/Liste 1.CSV` }));
  const stored = await storeFiles(join(dir, 'produkt'), files);

  assert.deepEqual(
    stored.files.map(({ file }) => file),
    ['start/files/liste-1.csv', 'start/files/liste-1-2.csv', 'start/files/liste-1.csv'],
  );
  assert.equal(await readFile(join(dir, 'produkt/start/files/liste-1-2.csv'), 'utf8'), 'zwei');
});

test('a link in a folder and the files past the limit are named', async (t) => {
  const many = Object.fromEntries(Array.from({ length: MAX_FILES + 1 }, (_, at) => [`viel/${at}.txt`, 'x']));
  const dir = await dirWith(t, { ...many, 'mappe/a.txt': 'x', 'mappe/Thumbs.db': 'x' });
  await symlink(join(dir, 'viel'), join(dir, 'mappe/verweis'));

  assert.equal((await readPictures([join(dir, 'mappe')])).refused, 'Nicht dabei: mappe/verweis (Verknüpfung).');
  const read = await readPictures([join(dir, 'viel')]);
  assert.equal(read.pictures.length, MAX_FILES);
  assert.equal(read.refused, `Nicht dabei: viel/${MAX_FILES}.txt (mehr als ${MAX_FILES} Dateien).`);
});
