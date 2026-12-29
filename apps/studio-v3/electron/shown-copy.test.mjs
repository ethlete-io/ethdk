import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs';
import promises, { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import {
  changedAheadOf,
  copyWritten,
  pathsAheadOf,
  setShownCopyOf,
  shownPathsOf,
  shownProjectOf,
  syncShown,
} from './shown-copy.mjs';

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

test('the copy follows the config.json that names the base of its product', async (t) => {
  const { product, shown, write, read } = await foldersOf(t, { 'page.html': 'eins', '../config.json': '{"a":1}' });
  await syncShown(product, shown);
  assert.equal(await read('../config.json'), '{"a":1}');
  await write('../config.json', '{"a":2}');
  await syncShown(product, shown);
  assert.equal(await read('../config.json'), '{"a":2}');
  await rm(join(product, '../config.json'));
  await syncShown(product, shown);
  assert.equal(existsSync(join(shown, '../config.json')), false);
});

test('a file written again with the same text is not copied', async (t) => {
  const { product, shown, write } = await foldersOf(t, { 'page.html': 'eins' });
  await syncShown(product, shown);
  await write('page.html', 'eins');
  assert.deepEqual(await syncShown(product, shown), []);
});

test('a landing a sync already copied is not written into the copy again', async (t) => {
  const { product, shown, write, read } = await foldersOf(t, {
    'elements/a/a.html': 'alt',
    'elements/b/b.html': 'b',
    'elements/alt/alt.html': 'geht',
  });
  await syncShown(product, shown);
  setShownCopyOf((folder) => (folder === product ? shown : null));
  t.after(() => setShownCopyOf(() => null));
  await mkdir(join(shown, 'start'), { recursive: true });
  const paths = ['elements/a/a.html', 'elements/b/b.html', 'elements/alt'];
  const timesOf = () =>
    Promise.all(
      ['elements/a/a.html', 'elements/b/b.html', 'start'].map(
        async (path) => (await stat(join(shown, path), { bigint: true })).ctimeNs,
      ),
    );

  await write('elements/a/a.html', 'neu');
  await rm(join(product, 'elements/alt'), { recursive: true });
  await syncShown(product, shown);
  await mkdir(join(shown, 'start'), { recursive: true });
  const landed = await timesOf();
  await copyWritten(product, paths);
  assert.deepEqual(await timesOf(), landed, 'neither a file nor the journal is written again');

  await write('elements/a/a.html', 'neuer');
  await copyWritten(product, paths);
  assert.equal(await read('elements/a/a.html'), 'neuer');
  assert.equal((await timesOf())[1], landed[1], 'only the changed file is written');
});

test('a source generated in the copy stays until the product changes it', async (t) => {
  const { product, shown, write, read } = await foldersOf(t, {
    'page.component.ts': 'vom Agenten',
    'weitere/page.json': '{}',
  });
  await syncShown(product, shown);
  await write('page.component.ts', 'erzeugt', shown);
  await write('weitere/page.html', 'erzeugt', shown);
  assert.deepEqual(await syncShown(product, shown), []);
  assert.equal(await read('page.component.ts'), 'erzeugt');
  assert.equal(await read('weitere/page.html'), 'erzeugt');

  await write('page.component.ts', 'neu vom Agenten');
  assert.deepEqual(await syncShown(product, shown), ['page.component.ts']);
  assert.deepEqual(await readdir(join(product, 'weitere')), ['page.json']);
});

for (const [id, drawing, markup] of [
  ['zeile', 'langer-titel', '<div studio-component-zeile titel="Ausziehbarer Esstisch"></div>'],
  ['auftrag', 'leer', '<p studio-component-auftrag [nr]="0"></p>'],
]) {
  test(`${id}: a drawing generated in the copy before the product has it is not written again`, async (t) => {
    const component = `components/${id}`;
    const own = `${component}/drawings/${drawing}/${drawing}`;
    const files = [`${own}.html`, `${own}.component.ts`];
    const { product, shown, write } = await foldersOf(t, { [`${component}/${id}.json`]: '{}' });
    const standing = () =>
      Promise.all(
        files.map((path) =>
          stat(join(shown, path)).then(
            ({ ino }) => ino,
            () => 'gone',
          ),
        ),
      );
    await syncShown(product, shown);
    for (const path of files) await write(path, markup, shown);
    const generated = await standing();

    assert.deepEqual(await syncShown(product, shown), []);
    assert.deepEqual(await standing(), generated);

    for (const path of files) await write(path, markup);
    assert.deepEqual(await syncShown(product, shown), []);
    assert.deepEqual(await standing(), generated);

    await rm(join(product, component), { recursive: true });
    await syncShown(product, shown);
    assert.deepEqual(await readdir(join(shown, 'components')), []);
  });

  test(`${id}: a drawing is copied although a state read clears its empty folder during the write`, async (t) => {
    const file = `components/${id}/drawings/${drawing}/${drawing}.html`;
    const { product, shown, write, read } = await foldersOf(t, { [`components/${id}/${id}.json`]: '{}' });
    await syncShown(product, shown);
    await write(file, markup);
    const own = promises.writeFile;
    let cleared = 0;
    const mocked = t.mock.method(promises, 'writeFile', (path, ...more) => {
      if (!cleared && String(path).startsWith(join(shown, file))) {
        cleared++;
        rmdirSync(dirname(path));
      }

      return own(path, ...more);
    });
    syncBuiltinESMExports();
    t.after(() => {
      mocked.mock.restore();
      syncBuiltinESMExports();
    });

    assert.deepEqual(await syncShown(product, shown), [file]);
    assert.equal(cleared, 1);
    assert.equal(await read(file), markup);
  });
}

test('the journal of a write and files still being written are not copied', async (t) => {
  const { product, shown } = await foldersOf(t, { 'start/replacing.json': '{}', 'page.html.tmp': 'halb' });
  assert.deepEqual(await syncShown(product, shown), []);
});

test('each project has a copy of its own', () => {
  assert.equal(shownProjectOf('/u', '/p/a'), shownProjectOf('/u', '/p/a/'));
  assert.notEqual(shownProjectOf('/u', '/p/a'), shownProjectOf('/u', '/p/b'));
});

test('calls that overlap never take a file out of the copy that stands in the product', async (t) => {
  const paths = Array.from({ length: 60 }, (_, index) => `pages/start/${index}.html`);
  const { product, shown, write, read } = await foldersOf(t, Object.fromEntries(paths.map((path) => [path, 'eins'])));
  for (const text of ['zwei', 'drittens', 'viertes Mal']) {
    for (const path of paths) await write(path, text);
    await Promise.all([1, 2, 3].map(() => syncShown(product, shown)));
    for (const path of paths) assert.equal(await read(path), text);
  }
});

test('a call sees what was written while an earlier one ran', async (t) => {
  const { product, shown, write, read } = await foldersOf(t, { 'a.html': 'eins' });
  const first = syncShown(product, shown);
  await write('b.html', 'zwei');
  await Promise.all([first, syncShown(product, shown)]);
  assert.equal(await read('b.html'), 'zwei');
});

test('a journal an ended Studio left in the copy goes when the next sync starts', async (t) => {
  const { product, shown, write } = await foldersOf(t, { 'a.html': 'eins' });
  await syncShown(product, shown);
  await write('start/replacing.json', '{"writer":1}', shown);
  await syncShown(product, shown);
  assert.equal(existsSync(join(shown, 'start/replacing.json')), false);
});

test('a replacement in the product is copied once it is whole', async (t) => {
  const { product, shown, write, read } = await foldersOf(t, { 'a.html': 'eins', 'b.html': 'eins' });
  await syncShown(product, shown);
  await write('start/replacing.json', JSON.stringify({ writer: process.pid }));
  await write('a.html', 'zweites');
  assert.deepEqual(await syncShown(product, shown), []);
  assert.equal(await read('a.html'), 'eins');
  await write('b.html', 'zweites');
  await rm(join(product, 'start/replacing.json'));
  assert.deepEqual(await syncShown(product, shown), ['a.html', 'b.html']);
});

test('a replacement that begins while the product is read leaves the copy as it was', async (t) => {
  const { product, shown, write, read } = await foldersOf(t, { 'a.html': 'eins', 'b.html': 'eins' });
  await syncShown(product, shown);
  const onRead = () => {
    writeFileSync(join(product, 'start/replacing.json'), JSON.stringify({ writer: process.pid }));
    writeFileSync(join(product, 'a.html'), 'zweites');
  };
  await mkdir(join(product, 'start'));
  assert.deepEqual(await syncShown(product, shown, { onRead }), []);
  assert.equal(await read('a.html'), 'eins');
  await write('b.html', 'zweites');
  await rm(join(product, 'start/replacing.json'));
  assert.deepEqual(await syncShown(product, shown), ['a.html', 'b.html']);
});

test('a folder that went goes with what was generated in it, an empty one comes along', async (t) => {
  const { product, shown, write } = await foldersOf(t, { 'pages/start/round-1/a.html': 'eins' });
  await mkdir(join(product, 'start'));
  await syncShown(product, shown);
  await write('pages/start/round-1/a.page.component.ts', 'erzeugt', shown);
  await rm(join(product, 'pages/start/round-1'), { recursive: true });
  await syncShown(product, shown);
  assert.deepEqual(await readdir(join(shown, 'pages/start')), []);
  assert.deepEqual(await readdir(join(shown, 'start')), []);
});

test('the list carries the content hash of each file', async (t) => {
  const { product, shown } = await foldersOf(t, { 'a.html': 'eins' });
  await syncShown(product, shown);
  const list = JSON.parse(await readFile(`${shown}.copied.json`, 'utf8'));
  assert.equal(list['a.html'].hash, createHash('sha256').update('eins').digest('hex'));
});

test('a message names the copy to the window and the product to Studio', () => {
  const { toShown, toProduct } = shownPathsOf('/p', '/u/shown/1');
  const [own, copy] = ['/p/.ethlete/design/x/a.ts', '/u/shown/1/.ethlete/design/x/a.ts'];
  const bytes = new Uint8Array(2);
  assert.deepEqual(toShown({ page: { file: own }, urls: [`/@fs${own}`], text: `in ${own}`, bytes }), {
    page: { file: copy },
    urls: [`/@fs${copy}`],
    text: `in ${own}`,
    bytes,
  });
  assert.deepEqual(toProduct({ [copy]: `Fehler in ${copy}: ${copy}` }), { [own]: `Fehler in ${own}: ${own}` });
});

test('the paths ahead of the copy are the files written, added and lost since the last sync', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-ahead-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const [from, to] = [join(dir, 'product'), join(dir, 'copy')];
  const write = async (path, text, root = from) => {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  };
  await write('elements/hof/hof.css', 'eins');
  await write('elements/hof/hof.html', 'eins');
  await write('components/tor/tor.css', 'eins');
  assert.deepEqual(await pathsAheadOf(from, to), [], 'nothing is ahead of a copy that does not stand yet');
  await syncShown(from, to);
  await write('data/typen.ts', 'von Studio', to);
  assert.deepEqual(await pathsAheadOf(from, to), []);

  await write('elements/hof/hof.css', 'zwei');
  await write('elements/hof/hof.html', 'eins');
  await write('pages/start/hof-round-1/a.html', 'neu');
  await rm(join(from, 'components/tor/tor.css'));
  assert.deepEqual((await pathsAheadOf(from, to)).sort(), [
    'components/tor/tor.css',
    'elements/hof/hof.css',
    'pages/start/hof-round-1/a.html',
  ]);
  await syncShown(from, to);
  assert.deepEqual(await pathsAheadOf(from, to), []);
});

for (const [name, part, code] of [
  ['shop', 'elements/regal', '{ public titel = input.required<string>(); }'],
  ['club', 'components/spiel', '{}'],
])
  test(`a class file of which only the head differs is no change of the part (${name})`, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-changed-ahead-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const [from, to] = ['product', 'copy'].map((one) => join(dir, one));
    const path = `${part}/teil.component.ts`;
    const write = (text) => writeFile(join(from, path), text);
    const classOf = (body, { names = 'Component', head = '' } = {}) =>
      `import { ${names} } from '@angular/core';\n\n@Component({\n  selector: 'x',${head}\n})\nexport class Teil ${body}`;
    await mkdir(join(from, part), { recursive: true });
    await write(classOf(code));
    await syncShown(from, to);

    const eager = {
      names: 'ChangeDetectionStrategy, Component',
      head: '\n  changeDetection: ChangeDetectionStrategy.Eager,',
    };
    await write(classOf(code, eager));
    assert.deepEqual(await pathsAheadOf(from, to), [path]);
    assert.deepEqual(await changedAheadOf(from, to), []);

    await write(classOf('{ protected readonly neu = 1; }', eager));
    assert.deepEqual(await changedAheadOf(from, to), [path]);
    await write('export cla');
    assert.deepEqual(await changedAheadOf(from, to), [path]);

    const hostOf = (host) => ({ head: `\n  host: { ${host} },` });
    await write(classOf(code, hostOf("class: 'flex  p-4'")));
    assert.deepEqual(await changedAheadOf(from, to), [path]);
    await syncShown(from, to);
    await write(classOf(code, { ...eager, head: `${eager.head}${hostOf('class: "flex p-4"').head}` }));
    assert.deepEqual(await changedAheadOf(from, to), []);
    await write(classOf(code, hostOf("class: 'flex p-8'")));
    assert.deepEqual(await changedAheadOf(from, to), [path]);
    await write(classOf(code, hostOf("'[class]': 'groesse()'")));
    await syncShown(from, to);
    await write(classOf(code, hostOf("'[class]': 'abstand()'")));
    assert.deepEqual(await changedAheadOf(from, to), [path]);
    await rm(join(from, path));
    assert.deepEqual(await changedAheadOf(from, to), [path]);
  });

for (const [name, part] of [
  ['shop', 'elements/regal'],
  ['club', 'components/spiel'],
])
  test(`a page of the copy never asks for a part that is already gone (${name})`, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'studio-shown-order-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const [from, to] = ['product', 'copy'].map((one) => join(dir, one));
    const page = 'pages/start/page.component.ts';
    const others = Array.from({ length: 40 }, (_, at) => `pages/start/other-${at}.css`);
    await Promise.all(
      [page, `${part}/part.component.ts`].map((path) => mkdir(dirname(join(from, path)), { recursive: true })),
    );
    await writeFile(join(from, `${part}/part.component.ts`), 'export class Part {}');
    for (const path of [page, ...others]) await writeFile(join(from, path), `old ${part}`);
    await syncShown(from, to);
    await rm(join(from, part), { recursive: true });
    for (const path of [...others, page]) await writeFile(join(from, path), 'new');

    let isOver = false;
    const states = new Set();
    const sync = syncShown(from, to).finally(() => (isOver = true));
    while (!isOver) {
      const hasPart = existsSync(join(to, `${part}/part.component.ts`));
      states.add(`${readFileSync(join(to, page), 'utf8')}, part ${hasPart}`);
      await new Promise((done) => setImmediate(done));
    }
    await sync;
    assert.ok(!states.has(`old ${part}, part false`), [...states].join('; '));
    assert.equal(existsSync(join(to, part)), false);
    assert.equal(readFileSync(join(to, page), 'utf8'), 'new');
  });
