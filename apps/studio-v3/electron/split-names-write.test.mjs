import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { serialized } from './queue.mjs';
import { adoptOption } from './adopt.mjs';
import { useTextWriter } from './atomic-write.mjs';
import { checkedInCase } from './fixtures/case-dir.mjs';
import { PICKS, writeComponentPick, writeFiles } from './fixtures/section-pick.mjs';
import { isGeneratedDrawing } from './page-files.mjs';
import { startStateOf } from './product-state.mjs';
import { standingSplitOf, writeNames } from './split-names-write.mjs';
import { finishedSplitOf, splitOf } from './split-start-page.mjs';
import { finishReplaceFiles, replaceFiles } from './start-page-replace.mjs';

const card = (name, text) => `<li class="${name}"><h3>${text}</h3><p>${text} it</p></li>`;
const sectionOf = (name, body) => `<section data-section="${name}" data-name="${name}">${body}</section>`;
const listOf = (name) => `<ul>${card(name, `${name} a`)}${card(name, `${name} b`)}</ul>`;
const PAGE = {
  html: sectionOf('one', listOf('tile')) + sectionOf('two', listOf('box')),
  css: '.tile { color: red; } .box { color: blue; }',
};
const NAMES = {
  'components/tile': 'Angebot',
  'components/tile.titel': 'Preis',
  'elements/one': 'Auswahl',
  'elements/two': 'Zwei & mehr',
};
const PAGE_HTML = 'pages/start/page.html';
const COMMENT = { id: 'c1', step: 'startseite', round: null, option: 'aktuell', text: 'Größer' };

const productOf = async (t, { names = NAMES, same = [], round = 2 } = {}) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-names-write-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const split = splitOf(PAGE);
  const answer = { names, same };
  const finished = finishedSplitOf(split, answer);
  const write = async (path, text) => {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  };
  for (const [path, text] of Object.entries(split.files)) await write(path, text);
  await write('start/adopted.json', JSON.stringify({ startseite: round }));
  await mkdir(join(folder, 'pages/start/layouts-round-2'));

  return {
    folder,
    split,
    finished,
    write,
    read: (path) => readFile(join(folder, path), 'utf8'),
    named: () => writeNames(folder, { split, answer, round }),
  };
};

const filesIn = async (folder) => {
  const names = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = names.filter((one) => one.isFile()).map((one) => join(one.parentPath, one.name));

  return Object.fromEntries(
    await Promise.all(paths.sort().map(async (path) => [path.slice(folder.length + 1), await readFile(path, 'utf8')])),
  );
};

const splitFilesIn = async (folder) =>
  Object.fromEntries(
    Object.entries(await filesIn(folder)).filter(([path]) => !path.startsWith('start/') && !isGeneratedDrawing(path)),
  );

const drawingsIn = async (folder) =>
  Object.fromEntries(
    Object.entries(await filesIn(folder)).filter(
      ([path]) => isGeneratedDrawing(path) && !path.endsWith('.component.ts'),
    ),
  );

const KEPT_IDS = ['components/box', 'components/tile', 'elements/one', 'elements/two'];
/** Only the visible names of the product changed: every id and every other text is the one before. */
const assertLabelsOnly = async ({ folder, named }, labels) => {
  const before = await filesIn(folder);
  const { state, renamed } = await named();
  assert.deepEqual([state, renamed], ['labels', {}]);
  const after = await filesIn(folder);
  assert.deepEqual(Object.keys(after), Object.keys(before));
  for (const key of KEPT_IDS.filter((one) => existsSync(join(folder, one)))) {
    const path = `${key}/${key.split('/')[1]}.json`;
    const old = JSON.parse(before[path]);
    assert.deepEqual(JSON.parse(after[path]), { ...old, name: labels[key] ?? old.name });
  }
  const plain = (text) => text.replace(/ data-name="[^"]*"/gu, '');
  for (const path of Object.keys(after))
    if (!path.endsWith('.json')) assert.equal(plain(after[path]), plain(before[path]), path);

  return after;
};
const ALL_LABELS = { 'components/tile': 'Angebot', 'elements/one': 'Auswahl', 'elements/two': 'Zwei & mehr' };

/** `files` without what Studio itself writes around a component source: imports, decorator, class name, sources of its own. */
const ownFilesOf = (files) =>
  Object.fromEntries(
    Object.entries(files)
      .map(([path, text]) => [
        path,
        path.endsWith('.component.ts')
          ? text.slice(text.indexOf('export class')).replace(/^export class \w+/u, 'export class Baustein')
          : text,
      ])
      .filter(([, text]) => text.trim() !== 'export class Baustein {}')
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );

test('the names replace the split in one write, the folders of the old ids are gone', async (t) => {
  const product = await productOf(t, { same: [['components/tile', 'components/box']] });
  const { state, renamed } = await product.named();
  assert.deepEqual([state, renamed], ['named', product.finished.renamed]);
  const files = await splitFilesIn(product.folder);
  assert.deepEqual(ownFilesOf(files), ownFilesOf(product.finished.files));
  assert.deepEqual((await readdir(join(product.folder, 'components'))).sort(), ['angebot']);
});

test('the drawings Studio made go with the old id, a file it did not write stays where it is', async (t) => {
  for (const foreign of [null, 'components/tile/drawings/skizze.txt']) {
    const product = await productOf(t);
    for (const ending of ['html', 'css', 'component.ts'])
      await product.write(`components/tile/drawings/tile/tile.${ending}`, '');
    if (foreign) await product.write(foreign, 'eine Skizze');
    await product.named();
    const isThere = (path) => existsSync(join(product.folder, path));
    assert.equal(isThere('components/angebot'), !foreign);
    assert.equal(isThere('components/tile'), !!foreign);
    if (foreign) assert.equal(await product.read(foreign), 'eine Skizze');
  }
});

test('the tag and the section paths of the agent prompt hold on a page with its better names', async (t) => {
  const { folder, named, read } = await productOf(t);
  await named();
  const prompt = await readFile(new URL('./agent-prompt.md', import.meta.url), 'utf8');
  const [, changes] = prompt.split('### Changes to the page');
  const [split] = changes.split('- Two or three alternatives');
  const [, element, section] = /<section studio-element-<(\w+)> data-section="<(\w+)>"/u.exec(split);
  const paths = [...new Set(split.match(/elements\/<[^`]*/gu))];
  assert.ok(paths.includes(`elements/<${element}>/<${element}>.html`), paths.join(', '));
  const tags = [...(await read(PAGE_HTML)).matchAll(/ studio-element-([\w-]+) data-section="([^"]+)"/gu)];
  assert.deepEqual(
    tags.map(([, , id]) => id),
    ['one', 'two'],
  );
  for (const [, name, id] of tags) {
    const values = { [element]: name, [section]: id };
    for (const path of paths.filter((one) => !one.endsWith('.component.ts'))) {
      const real = path.replace(/<(\w+)>/gu, (_, key) => values[key]);
      assert.ok(existsSync(join(folder, real)), `${path} is ${real}`);
    }
  }
  assert.ok(!paths.some((path) => path.includes(`<${section}>`)), 'no path is built from the section id');
});

test('a write that stops in the middle is completed by the next one', async (t) => {
  const { folder, finished, named } = await productOf(t);
  let count = 0;
  const restore = useTextWriter(async (path, text) => {
    if (++count === 4) throw new Error('disk full');
    await writeFile(path, text);
  });
  t.after(restore);
  await assert.rejects(named(), /disk full/u);
  restore();
  await serialized(folder, () => finishReplaceFiles(folder));
  const files = await splitFilesIn(folder);
  assert.deepEqual(ownFilesOf(files), ownFilesOf(finished.files));
  const whole = await productOf(t);
  await whole.named();
  assert.deepEqual(await drawingsIn(folder), await drawingsIn(whole.folder));
});

test('a page Studio cannot read does not keep the journal, which would hold the canvas', async (t) => {
  const { folder } = await productOf(t);
  await rm(join(folder, PAGE_HTML));
  await mkdir(join(folder, PAGE_HTML));
  await replaceFiles(folder, { next: { 'elements/neu/neu.html': '<p>neu</p>' }, remove: [] });
  assert.ok(!(await readdir(join(folder, 'start'))).includes('replacing.json'));
});

test('a changed file: every id stays, the names change where the label is still the one of the split', async (t) => {
  const product = await productOf(t);
  await product.write(PAGE_HTML, (await product.read(PAGE_HTML)).replace('data-name="two"', 'data-name="Mein Teil"'));
  const after = await assertLabelsOnly(product, ALL_LABELS);
  assert.match(after[PAGE_HTML], /studio-element-one [^>]*data-name="Auswahl"/u);
  assert.match(after[PAGE_HTML], /studio-element-two [^>]*data-name="Mein Teil"/u);
});

test('a changed label is kept, a name another Baustein has now is not given twice', async (t) => {
  const product = await productOf(t);
  await product.write('elements/one/one.json', JSON.stringify({ name: 'Meine Wahl', tag: 'section' }));
  await product.write('components/box/box.json', JSON.stringify({ name: 'angebot', tag: 'li' }));
  const after = await assertLabelsOnly(product, { 'elements/two': 'Zwei & mehr' });
  assert.match(after[PAGE_HTML], /studio-element-one [^>]*data-name="one"/u);
  assert.match(after[PAGE_HTML], /studio-element-two [^>]*data-name="Zwei &amp; mehr"/u);
});

test('a removed section takes only its own name with it', async (t) => {
  const product = await productOf(t);
  await rm(join(product.folder, 'elements/one'), { recursive: true });
  await product.write(
    PAGE_HTML,
    (await product.read(PAGE_HTML)).replace(/<section studio-element-one.*?<\/section>/u, ''),
  );
  await assertLabelsOnly(product, ALL_LABELS);
});

for (const [what, kept, path, text] of [
  ['a comment on a section', 'elements/one', 'comments/c1.json', JSON.stringify({ ...COMMENT, sectionId: 'one' })],
  ['a round of a section', 'elements/one', 'pages/start/one-round-1/a.html', '<p>x</p>'],
  [
    'a proposal of a new section that follows one',
    'elements/one',
    'pages/start/new-sections-round-1/a.json',
    JSON.stringify({ name: 'A', section: { id: 'neu', name: 'Neu', after: 'one' } }),
  ],
  [
    'a round that places a component',
    'components/tile',
    'pages/start/hero-round-1/a.html',
    '<li studio-component-tile titel="x"></li>',
  ],
  [
    'a settled round of a section',
    'elements/one',
    'pages/start/changes.json',
    JSON.stringify({ settledAt: { 'new:one': 1 } }),
  ],
  [
    'another page that places a component',
    'components/tile',
    'pages/shop/content.html',
    '<li studio-component-tile titel="x"></li>',
  ],
  ['a file of somebody beside a Baustein', 'components/tile', 'components/tile/notes.md', 'x'],
  ['a Baustein that has the new id', 'components/tile', 'components/angebot/angebot.html', '<p>x</p>'],
])
  test(`${what} keeps the id it names, the rest gets its names`, async (t) => {
    const product = await productOf(t);
    const ids = { 'components/tile': 'angebot', 'elements/one': 'auswahl', 'elements/two': 'zwei-mehr' };
    await product.write(path, text);
    const { state, renamed } = await product.named();
    assert.equal(state, 'labels');
    const changed = Object.entries(renamed).filter(([key]) => key in ids);
    const others = Object.entries(ids).filter(([key]) => key !== kept);
    assert.deepEqual(Object.fromEntries(changed), Object.fromEntries(others));
    assert.ok(!(kept in renamed));
    assert.equal(await product.read(path), text.replace('titel=', 'preis='));
    for (const key of Object.keys(ids)) {
      const id = key === kept ? key.split('/')[1] : ids[key];
      const base = `${dirname(key)}/${id}`;
      assert.equal(JSON.parse(await product.read(`${base}/${id}.json`)).name, ALL_LABELS[key]);
      if (key !== kept) assert.ok(!existsSync(join(product.folder, key)), key);
    }
    if (!kept.startsWith('elements/')) return;
    assert.match(await product.read(PAGE_HTML), /studio-element-one [^>]*data-name="Auswahl"/u);
  });

test('a comment or a round on what keeps its id does not hold the names back', async (t) => {
  const product = await productOf(t, { names: { 'components/tile': 'Angebot', 'elements/one': 'One' } });
  await product.write('comments/c1.json', JSON.stringify({ ...COMMENT, sectionId: 'one' }));
  await product.write('pages/start/one-round-1/a.html', '<p>x</p>');
  assert.equal((await product.named()).state, 'named');
  assert.ok(existsSync(join(product.folder, 'components/angebot/angebot.html')));
});

test('a comment on a component follows it to its new id and name, a draft and a sent one', async (t) => {
  const product = await productOf(t);
  const nameOf = async (id) => JSON.parse(await product.read(`components/${id}/${id}.json`)).name;
  const onTile = { ...COMMENT, optionName: 'Desktop', section: await nameOf('tile'), componentId: 'tile', x: 4, y: 5 };
  await product.write('comments/c1.json', JSON.stringify({ ...onTile, sentAt: null }));
  await product.write('comments/c2.json', JSON.stringify({ ...onTile, id: 'c2', sentAt: '2026-12-16T20:00:00.000Z' }));
  await product.write('comments/c3.json', JSON.stringify({ ...onTile, id: 'c3', section: 'Box', componentId: 'box' }));
  assert.equal((await product.named()).state, 'named');
  const renamed = { ...onTile, section: await nameOf('angebot'), componentId: 'angebot' };
  assert.deepEqual(JSON.parse(await product.read('comments/c1.json')), { ...renamed, sentAt: null });
  assert.deepEqual(JSON.parse(await product.read('comments/c2.json')), {
    ...renamed,
    id: 'c2',
    sentAt: '2026-12-16T20:00:00.000Z',
  });
  assert.equal(JSON.parse(await product.read('comments/c3.json')).componentId, 'baustein-2');
});

for (const [what, act] of [
  ['a new pick', ({ write }) => write('start/adopted.json', JSON.stringify({ startseite: 3 }))],
  ['a new round of the page', ({ write }) => write('pages/start/layouts-round-3/a.html', '<p>x</p>')],
])
  test(`${what} drops a late answer whole`, async (t) => {
    const product = await productOf(t);
    await act(product);
    const before = await filesIn(product.folder);
    const { state, renamed } = await product.named();
    assert.deepEqual([state, renamed], ['dropped', {}]);
    assert.deepEqual(await filesIn(product.folder), before);
  });

test('an act of the person that is queued first counts', async (t) => {
  const product = await productOf(t);
  const act = serialized(product.folder, async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await product.write('comments/c1.json', JSON.stringify({ ...COMMENT, sectionId: 'one' }));
  });
  assert.equal((await serialized(product.folder, product.named)).state, 'labels');
  await act;
});

test('the rows of a data set, which Studio moves to the section that reads them, are no touch of the person', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-names-rows-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const write = async (path, text) => {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  };
  const ROWS = "  protected readonly preisListe = injectStudioRows('preis-liste');\n";
  const split = splitOf(
    {
      html: sectionOf(
        'one',
        '<ul>@for (one of preisListe(); track $index) {<li class="tile">{{ one.titel }}</li>}</ul>',
      ),
      css: '',
      source: `import { Component } from '@angular/core';\nimport { injectStudioRows } from 'studio:design';\n\n@Component({ selector: 'a-page', templateUrl: './page.html' })\nexport class Page {\n${ROWS}}\n`,
    },
    { sets: ['preis-liste'] },
  );
  const answer = { names: { 'elements/one': 'Preise' }, same: [] };
  const section = 'elements/one/one.component.ts';
  const written = split.files[section] ?? 'export class Element {}\n';
  assert.ok(!written.includes('injectStudioRows'));
  for (const [path, text] of Object.entries(split.files)) await write(path, text);
  await write('start/adopted.json', JSON.stringify({ startseite: 1 }));
  await write('pages/start/page.component.ts', split.files['pages/start/page.component.ts'].replace(ROWS, ''));
  const moved = written.replace(/\{\s*/u, `{\n${ROWS}`);
  const named = () => writeNames(folder, { split, answer, round: 1 });

  await write(section, moved.replace("('preis-liste')", "('preis-liste').slice(1)"));
  assert.equal((await named()).state, 'labels');
  for (const [path, text] of Object.entries(split.files)) if (path.endsWith('.json')) await write(path, text);
  await write('pages/start/page.html', split.files['pages/start/page.html']);
  await write(section, moved);
  assert.equal((await named()).state, 'named');
});

const PAGES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'split-pages');
const REAL_NAMES = {
  lagerleitstand: { 'components/kennzahl': 'Tageswert', 'components/kennzahl.text': 'Bezeichnung' },
  tischlerei: { 'components/frage': 'Häufige Frage', 'components/frage.text': 'Frage' },
};

for (const [id, names] of Object.entries(REAL_NAMES))
  test(`${id}: the names land whole on a page that was opened, not on one whose code somebody changed`, async (t) => {
    const folder = await mkdtemp(join(tmpdir(), 'studio-names-open-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    await cp(join(PAGES, id), folder, { recursive: true });
    await cp(join(checkedInCase, '.ethlete/design/tomflix/start'), join(folder, 'start'), { recursive: true });
    const read = (type) => readFile(join(folder, `pages/start/layouts-round-1/seite.${type}`), 'utf8');
    const page = { html: await read('html'), css: await read('css'), source: await read('component.ts') };
    const split = splitOf(page);
    await writeFile(join(folder, 'start/adopted.json'), JSON.stringify({ startseite: 1 }));
    const open = async () => {
      for (const [path, text] of Object.entries(split.files)) {
        await mkdir(dirname(join(folder, path)), { recursive: true });
        await writeFile(join(folder, path), text);
      }
      assert.deepEqual((await startStateOf(folder, { pageId: 'start' })).errors, []);
    };
    const [key] = Object.keys(names);
    const source = join(folder, key, `${key.split('/')[1]}.component.ts`);
    const write = () => writeNames(folder, { split, answer: { names }, round: 1 });

    await open();
    const opened = await readFile(source, 'utf8');
    assert.match(opened, /@Component/u);
    await writeFile(source, opened.replace(/\}\s*$/u, '  readonly mine = 1;\n}\n'));
    assert.equal((await write()).state, 'labels');

    await open();
    await writeFile(source, opened);
    assert.equal((await write()).state, 'named');
    assert.ok(!existsSync(join(folder, key)));
    assert.deepEqual((await startStateOf(folder, { pageId: 'start' })).errors, []);
  });

for (const one of PICKS) {
  test(`${one.name}: a picked component without css stays when the names turn brings nothing`, async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'studio-names-empty-css-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const product = join(root, '.ethlete', 'design', 'produkt-a');
    const { dir } = await writeComponentPick(product, one);
    await writeFiles(product, { [`${dir}/nested.css`]: '' });
    const pick = { step: 'startseite', section: one.piece, component: true, round: 1, id: 'nested', pageId: 'start' };
    const { picked } = await adoptOption(product, pick);
    const split = await standingSplitOf(product, { written: picked.written, open: new Map() });
    await writeNames(product, { split, answer: { names: {} } });
    const { errors, page } = await startStateOf(product);
    assert.deepEqual([errors, page.component.error], [[], undefined]);
    const placed = /studio-component-([\w-]+)/u.exec(
      await readFile(join(product, `elements/${one.section}/${one.section}.html`), 'utf8'),
    )[1];
    for (const ending of ['html', 'json', 'component.ts'])
      assert.ok(existsSync(join(product, `components/${placed}/${placed}.${ending}`)), `${placed}.${ending}`);
  });
}

/** A product whose component `id` is placed by a drawing, a round of a section and a round of its own, each with the input `old`. */
const placedOutside = async (t, { id, tag, old, texts }) => {
  const list = tag === 'li' ? 'ul' : 'div';
  const rows = texts.map((text) => `<${tag} class="${id}"><h3>${text}</h3><p>${text} it</p></${tag}>`).join('');
  const split = splitOf({ html: sectionOf('one', `<${list}>${rows}</${list}>`), css: `.${id} { color: red; }` });
  const folder = await mkdtemp(join(tmpdir(), 'studio-names-outside-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const base = `components/${id}/${id}`;
  const place = `<${tag} studio-component-${id} ${old}="${texts[0]}" [text]="'x'"></${tag}>`;
  const outside = {
    [`${base}.drawings.html`]: place,
    'pages/start/one-round-1/a.html': `<h2>${old}</h2>${place}`,
    [`${base}-round-1/a.html`]: `<b>${old}</b>${split.files[`${base}.html`]}`,
    [`${base}-round-1/a.component.ts`]: split.files[`${base}.component.ts`],
  };
  const write = (files) => writeFiles(folder, files);
  await write({ ...split.files, ...outside });

  return { folder, split, base, outside, write, read: (path) => readFile(join(folder, path), 'utf8') };
};

for (const [product, { id, tag, old, texts, name, next }] of Object.entries({
  'test-17': {
    id: 'plakat',
    tag: 'li',
    old: 'titel',
    texts: ['Das Schloss', 'Der Spiegel'],
    name: 'Poster',
    next: 'poster',
  },
  workshop: {
    id: 'auftrag',
    tag: 'div',
    old: 'titel',
    texts: ['Dach decken', 'Rinne'],
    name: 'Arbeit',
    next: 'arbeit',
  },
  tool: { id: 'job', tag: 'article', old: 'titel', texts: ['Import', 'Backup'], name: 'Task name', next: 'taskName' },
})) {
  test(`${product}: a component used outside the split keeps its id, its input gets the name in every file`, async (t) => {
    const { folder, split, base, outside, read } = await placedOutside(t, { id, tag, old, texts });
    const answer = { names: { [`components/${id}`]: 'Neuer Name', [`components/${id}.${old}`]: name } };
    const { renamed, wrote } = await writeNames(folder, { split, answer });
    assert.equal(renamed[`components/${id}.${old}`], next);
    assert.ok(!(`components/${id}` in renamed));
    assert.equal(JSON.parse(await read(`${base}.json`)).name, 'Neuer Name');
    for (const [path, text] of Object.entries(outside)) {
      const uses = (word) => new RegExp(`\\b${word}(?:=|\\(\\)| = input)`, 'u');
      assert.match(text, uses(old), path);
      assert.match(await read(path), uses(next), path);
      assert.doesNotMatch(await read(path), uses(old), path);
      assert.ok(path in wrote.next, path);
    }
    assert.match(await read('pages/start/one-round-1/a.html'), new RegExp(`<h2>${old}</h2>`, 'u'));
  });

  test(`${product}: an input stays everywhere when one file outside cannot take its name`, async (t) => {
    for (const [path, text] of [
      ['pages/shop/content.html', `<${tag} studio-component-${id} ${old}="x" ${next}="y"></${tag}>`],
      ['pages/start/two-round-1/a.html', `<${tag} studio-component-${id} ${old}="x">@if (</${tag}>`],
      [`components/${id}/${id}-round-2/a.html`, `@let ${next} = 1; {{ ${old}() }}`],
    ]) {
      const { folder, split, base, outside, write, read } = await placedOutside(t, { id, tag, old, texts });
      await write({ [path]: text });
      const { renamed } = await writeNames(folder, { split, answer: { names: { [`components/${id}.${old}`]: name } } });
      assert.ok(!(`components/${id}.${old}` in renamed), text);
      for (const [one, before] of Object.entries({ ...outside, [path]: text })) assert.equal(await read(one), before);
      assert.equal(await read(`${base}.component.ts`), split.files[`${base}.component.ts`]);
    }
  });
}
