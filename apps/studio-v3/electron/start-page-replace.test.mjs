import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, posix, win32 } from 'node:path';
import { test } from 'node:test';
import { adoptOption } from './adopt.mjs';
import { useTextWriter } from './atomic-write.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { PRODUCTS } from './fixtures/split-page.mjs';
import { settledAtOf } from './page.mjs';
import { writeSources } from './product-state.mjs';
import { setShownCopyOf, syncShown } from './shown-copy.mjs';
import { finishReplaceFiles, isDrawn, isInside, replaceFiles, setLoadsEnded } from './start-page-replace.mjs';

const CASES = [
  { ...PRODUCTS[0], element: 'regal', component: 'angebot' },
  { ...PRODUCTS[1], element: 'kalender', component: 'verein' },
];
const PHOTO = Buffer.from([0x89, 0x50, 0xff, 0xfe, 0x00]);

const nextHtmlOf = (element) => `<main data-section="${element}" data-name="Neu"><p>Zweite Runde</p></main>\n`;

const productOf = async (t, { split, element, component }, more = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-replace-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(checkedInCase, dir, { recursive: true });
  const design = join(dir, '.ethlete/design');
  const [name] = Object.keys(JSON.parse(await readFile(join(design, 'config.json'), 'utf8')).products);
  const folder = join(design, name);
  for (const part of ['pages', 'elements', 'components'])
    await rm(join(folder, part), { recursive: true, force: true });
  const files = {
    ...split,
    'pages/start/page.css': '.alt { color: inherit; }',
    'start/adopted.json': JSON.stringify({ startseite: 1 }),
    'pages/start/changes.json': JSON.stringify({ settledAt: { [element]: 1 }, asked: [element] }),
    [`pages/start/${element}-round-1/a.json`]: '{}',
    [`pages/start/${element}-round-2/a.json`]: '{}',
    [`pages/start/new-sections-round-3/a.json`]: '{}',
    [`elements/${element}/foto.png`]: PHOTO,
    [`elements/${element}/previous/${element}.html`]: 'noch älter',
    'pages/start/layouts-round-2/neu.html': nextHtmlOf(element),
    'pages/start/layouts-round-2/neu.css': '',
    'pages/start/layouts-round-2/neu.json': '{ "name": "Neu", "why": "Ein Satz.", "recommended": true }',
    ...more,
  };
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }

  return {
    folder,
    component,
    pick: () => adoptOption(folder, { step: 'startseite', round: 2, id: 'neu' }),
    read: (path) => readFile(join(folder, path), 'utf8').catch(() => null),
    ids: (dir) => readdir(join(folder, dir)).catch(() => []),
  };
};

const assertNew = async ({ read, ids, folder }, { element, component, split }) => {
  assert.match(await read('pages/start/page.html'), new RegExp(`studio-element-${element}[ >]`, 'u'));
  assert.match(await read(`elements/${element}/${element}.html`), /^\s*<p>Zweite Runde<\/p>\s*$/u);
  assert.deepEqual([await ids('elements'), await ids('components')], [[element], []]);
  assert.deepEqual(settledAtOf(JSON.parse(await read('pages/start/changes.json'))), {
    [element]: 2,
    'new:new-sections': 3,
  });
  assert.equal(JSON.parse(await read('pages/start/changes.json')).asked, undefined);
  assert.equal(await read('start/replacing.json'), null);
  const previous = 'pages/start/previous';
  assert.equal(await read(`${previous}/page.html`), split['pages/start/page.html']);
  const markup = `elements/${element}/${element}.html`;
  assert.equal(await read(`${previous}/${markup}`), split[markup]);
  assert.equal(await read(`${previous}/elements/${element}/previous/${element}.html`), null);
  assert.ok(await read(`${previous}/components/${component}/${component}.html`));
  assert.deepEqual(await readFile(join(folder, previous, `elements/${element}/foto.png`)), PHOTO);
};

for (const product of CASES) {
  const { name, element, component } = product;

  test(`${name}: a whole-page pick over a split page leaves no old Baustein and settles every old section round`, async (t) => {
    const made = await productOf(t, product);
    await made.pick();
    await assertNew(made, product);
  });

  test(`${name}: a Baustein another page reaches stays, with the ones inside it`, async (t) => {
    const made = await productOf(t, product, {
      'pages/zweite/page.html': `<main><div studio-component-${component}></div></main>`,
    });
    await made.pick();
    assert.deepEqual([await made.ids('elements'), await made.ids('components')], [[element], [component]]);
  });

  test(`${name}: a page Studio generates from the start page keeps no Baustein of the old one`, async (t) => {
    const place = `<section studio-element-${element} data-section="${element}" data-name="Alt"></section>`;
    const { pick, read, ids } = await productOf(t, product, {
      'pages/team/page.json': '{ "free": true, "split": true, "name": "Team" }',
      'pages/team/content.html': '<section data-section="leute" data-name="Leute"><p>Leute</p></section>',
      'pages/team/page.html': place,
      'pages/team/leute-round-1/a.page.html': place,
    });
    await pick();
    assert.deepEqual(await ids('elements'), [element]);
    assert.match(await read(`elements/${element}/${element}.html`), /Zweite Runde/u);
  });

  test(`${name}: a pick that stops half way is the whole old page before the journal and the whole new one after recovery`, async (t) => {
    const made = await productOf(t, product);
    const failingAt = async (pattern) => {
      const restore = useTextWriter((path, text) => {
        if (pattern.test(path)) throw new Error('Platte voll');

        return writeFile(path, text);
      });
      await assert.rejects(made.pick(), /Platte voll/u);
      restore();
    };

    await failingAt(/replacing\.json/u);
    await finishReplaceFiles(made.folder);
    assert.equal(await made.read('pages/start/page.html'), product.split['pages/start/page.html']);
    assert.deepEqual([await made.ids('elements'), await made.ids('components')], [[element], [component]]);

    await failingAt(/start\/page\.html/u);
    await finishReplaceFiles(made.folder);
    await assertNew(made, product);
  });
}

for (const { name, split, element, component } of CASES)
  test(`${name}: a replaced folder that gets new files loses only its old ones, also when Studio stops at any write`, async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-replace-same-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const [own, gone] = [`elements/${element}`, `components/${component}`];
    const next = {
      [`${own}/${element}.html`]: '<p>Neu</p>',
      [`${own}/teil/neu.css`]: 'p { color: red; }',
      'pages/start/page.html': '<main>Neu</main>',
    };
    const previous = 'pages/start/previous';
    const treeOf = async (folder) => {
      const entries = await readdir(folder, { recursive: true, withFileTypes: true });
      const paths = entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));

      return Object.fromEntries(
        await Promise.all(
          paths.sort().map(async (path) => [path.slice(folder.length + 1), await readFile(path, 'utf8')]),
        ),
      );
    };
    const replacedWith = async (id, failAt) => {
      const folder = join(root, id);
      const old = { ...split, [`${own}/foto.txt`]: 'alt', [`${own}/teil/alt.css`]: 'alt' };
      for (const [path, text] of Object.entries(old)) {
        await mkdir(dirname(join(folder, path)), { recursive: true });
        await writeFile(join(folder, path), text);
      }
      let writes = 0;
      const restore = useTextWriter((path, text) => {
        if (++writes === failAt) throw new Error('Strom weg');

        return writeFile(path, text);
      });
      await replaceFiles(folder, { next, remove: [own, gone], previous }).catch(() => undefined);
      restore();
      if (failAt === 1) assert.deepEqual(await treeOf(folder), old);
      else await finishReplaceFiles(folder);

      return { writes, tree: await treeOf(folder) };
    };

    const { writes, tree } = await replacedWith('whole', 0);
    for (const [path, text] of Object.entries(next)) assert.equal(tree[path], text, path);
    for (const path of [`${own}/foto.txt`, `${own}/teil/alt.css`, `${gone}/${component}.html`]) {
      assert.equal(tree[path], undefined, path);
      assert.ok(tree[`${previous}/${path}`], `${path} is kept`);
    }
    assert.equal(tree[`${previous}/${own}/${element}.html`], split[`${own}/${element}.html`]);
    assert.ok(writes > 3);
    for (let failAt = 2; failAt <= writes; failAt++)
      assert.deepEqual((await replacedWith(`stopped-${failAt}`, failAt)).tree, tree, `stopped at write ${failAt}`);
    await replacedWith('before', 1);
  });

const replaceInProcess = (folder, { writes, remove }, stopAt = null, occurrence = 1) =>
  spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import { writeSync } from 'node:fs';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { relative, sep } from 'node:path';
const folder = ${JSON.stringify(folder)};
let left = ${occurrence};
const step = (name, path) => {
  const file = relative(folder, path).split(sep).join('/').replace(/\\.\\d+\\.\\d+\\.tmp$/u, '.tmp');
  const event = file ? name + ' ' + file : name;
  writeSync(1, event + '\\n');
  if (event === ${JSON.stringify(stopAt)} && --left === 0) process.kill(process.pid, 'SIGKILL');
};
for (const name of ['mkdir', 'writeFile', 'rename', 'rm']) {
  const run = fs[name];
  fs[name] = async (...args) => {
    const result = await run(...args);
    step(name, args[name === 'rename' ? 1 : 0]);
    return result;
  };
}
const open = fs.open;
fs.open = async (path, ...args) => {
  const handle = await open(path, ...args);
  const sync = handle.sync.bind(handle);
  handle.sync = async () => {
    await sync();
    step('sync', path);
  };
  return handle;
};
syncBuiltinESMExports();
const { replaceFiles } = await import(${JSON.stringify(new URL('./start-page-replace.mjs', import.meta.url).href)});
const next = Object.fromEntries(${JSON.stringify(writes)}.map(([path, text]) => [
  path, typeof text === 'number' ? Buffer.alloc(text, 7) : text,
]));
await replaceFiles(folder, { next, remove: ${JSON.stringify(remove)}, beforeCommit: () => step('check', folder) });`,
    ],
    { encoding: 'utf8' },
  );

const smallWrites = [
  ['texts/a.txt', 'new a'],
  ['texts/b.txt', 'new b'],
];
const largeWrite = ['assets/film.bin', 9 * 1024 * 1024];
const removals = ['texts/first.txt', 'texts/second.txt'];

for (const [name, writes, remove] of [
  ['small files', smallWrites, []],
  ['a large file', [largeWrite], []],
  ['only removals', [], removals],
  ['small and large files with removals', [...smallWrites, largeWrite], removals],
])
  test(`a guarded replacement of ${name} is whole after a stop at each write step`, async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-replace-stops-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const files = [...writes.map(([path]) => path), ...remove, 'texts/kept.txt'];
    const prepare = async (id) => {
      const folder = join(root, String(id));
      for (const path of files) {
        await mkdir(dirname(join(folder, path)), { recursive: true });
        await writeFile(join(folder, path), `old ${path}`);
      }

      return folder;
    };
    const completed = replaceInProcess(await prepare('complete'), { writes, remove });
    assert.equal(completed.status, 0, completed.stderr);
    const steps = completed.stdout.trimEnd().split('\n');
    const journalStaged = steps.indexOf('writeFile start/replacing.json.tmp');
    const check = steps.indexOf('check');
    const published = steps.indexOf('rename start/replacing.json');
    assert.ok(journalStaged >= 0 && journalStaged < check);
    assert.equal(steps.filter((step) => step === 'check').length, 1);
    assert.equal(published, check + 1);
    for (const [index, [path, content]] of writes.entries()) {
      const staged = typeof content === 'number' ? `rename start/replacing-${index}.part` : `sync ${path}.tmp`;
      assert.ok(steps.slice(0, journalStaged).includes(staged), staged);
      assert.ok(steps.indexOf(`rename ${path}`) > published, path);
    }
    for (const path of remove) assert.ok(steps.indexOf(`rm ${path}`) > published, path);

    const next = new Map(writes.map(([path, text]) => [path, typeof text === 'number' ? Buffer.alloc(text, 7) : text]));
    const occurrences = new Map();
    for (const [index, step] of steps.entries()) {
      const folder = await prepare(index);
      const occurrence = (occurrences.get(step) ?? 0) + 1;
      occurrences.set(step, occurrence);
      const stopped = replaceInProcess(folder, { writes, remove }, step, occurrence);
      assert.equal(stopped.signal, 'SIGKILL', `${step}\n${stopped.stderr}`);
      assert.equal(stopped.stdout.trimEnd().split('\n').at(-1), step);
      await finishReplaceFiles(folder);
      for (const path of files) {
        const text =
          index < published ? `old ${path}` : remove.includes(path) ? null : (next.get(path) ?? `old ${path}`);
        const actual = await readFile(join(folder, path)).catch((error) => {
          if (error.code === 'ENOENT') return null;
          throw error;
        });
        assert.ok(text === null ? actual === null : actual?.equals(Buffer.from(text)), `${step}: ${path}`);
      }
      await assert.rejects(stat(join(folder, 'start/replacing.json')), { code: 'ENOENT' });
    }
  });

test('on Windows a journal path may stand with either separator, but never outside of the product', () => {
  for (const path of ['pages/start/page.html', 'pages\\start\\page.html', 'pages\\start/previous'])
    assert.equal(isInside(path, win32), true, path);
  for (const path of [
    '..',
    '../x',
    '..\\x',
    'pages/../../x',
    'pages\\..\\..\\x',
    '/x',
    '\\x',
    'C:/x',
    'C:\\x',
    'C:x',
    '//host/share/x',
  ])
    assert.equal(isInside(path, win32), false, path);
  assert.equal(isInside('../x', posix), false);
  assert.equal(isInside('pages/start/page.html', posix), true);
});

test('the canvas draws from a journal path with either separator on Windows', () => {
  for (const path of [win32.join('pages', 'start', 'page.html'), 'elements/knopf/part.html', 'components\\kopf'])
    assert.equal(isDrawn(path, win32), true, path);
  for (const path of [win32.join('start', 'chat.json'), 'assets/pages/a.png'])
    assert.equal(isDrawn(path, win32), false, path);
  assert.equal(isDrawn('pages\\start', posix), false);
});

test('what the canvas drew is deleted only once its loads ended, and a load that begins then reads none of it', async (t) => {
  const { folder, component, pick, read, ids } = await productOf(t, CASES[0]);
  const loads = [];
  setLoadsEnded(async () => {
    loads.push({ components: await ids('components'), source: await read('pages/start/page.component.ts') });
  });
  t.after(() => setLoadsEnded(async () => undefined));

  await replaceFiles(folder, { next: { 'start/note.json': '{}' }, remove: ['start/adopted.json'] });
  assert.equal(loads.length, 0, 'nothing the canvas draws is deleted');
  await pick();
  assert.equal(loads.length, 1);
  assert.ok(loads[0].components.includes(component));
  assert.equal(loads[0].source, await read('pages/start/page.component.ts'));
  assert.ok(!(await ids('components')).includes(component));
});

for (const { name, element, component, ...product } of CASES)
  test(`${name}: a section that places another component stands in the shown copy with its class, an unchanged class is not written again`, async (t) => {
    const [markup, source] = ['html', 'component.ts'].map((type) => `elements/${element}/${element}.${type}`);
    const { folder, read } = await productOf(t, { ...product, element, component }, { [markup]: '<p>Ohne</p>\n' });
    const copy = join(folder, '../../shown', basename(folder));
    const inCopy = (path) => readFile(join(copy, path), 'utf8').catch(() => null);
    const writtenAt = async () => (await stat(join(copy, source), { bigint: true })).mtimeNs;
    await writeSources(folder, { setsChange: true });
    await syncShown(folder, copy);
    setShownCopyOf((one) => (one === folder ? copy : null));
    t.after(() => setShownCopyOf(() => null));
    const before = await inCopy(source);
    assert.equal(before, await read(source));

    const html = `<div studio-component-${component}></div>\n`;
    await replaceFiles(folder, { next: { [markup]: html }, remove: [] });
    assert.notEqual(await read(source), before);
    assert.deepEqual([await inCopy(markup), await inCopy(source)], [html, await read(source)]);

    const at = await writtenAt();
    await replaceFiles(folder, { next: { [markup]: `${html}<p>Mehr</p>\n` }, remove: [] });
    assert.equal(await writtenAt(), at);
  });
