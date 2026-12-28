import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { designTemplateTransform } from '../design-source-fence.mts';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { orderWishOf } from '../src/app/piece-move.ts';
import { reorderedOf, writePieceOrder } from './piece-order.mjs';
import { startStateOf } from './product-state.mjs';
import { historyOf, stateSince, statesDirOf } from './states.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const element = (id, html, kind = 'element') => ({
  [`${kind}s/${id}/${id}.json`]: JSON.stringify({ name: id, page: 'start', tag: 'section' }),
  [`${kind}s/${id}/${id}.html`]: html,
  [`${kind}s/${id}/${id}.css`]: ':host { display: block; }',
});

const SHOP = {
  'pages/start/page.html': `<main>
  <!-- Oben -->
  <section studio-element-regal data-section="regal" data-name="Regal"></section>

  <section class="b" data-section="post" data-name="Post">
    <p>Post</p>
  </section> <!-- Ende Post -->


  <!-- Unten -->
  <section data-section="kasse" data-name="Kasse"><p>Kasse</p></section>
</main>
`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  ...element('regal', '<ul>\n  <li>Tee</li>\n\n  <li class="x">Brot</li>\n  <li>Salz</li>\n</ul>\n'),
};
const CLUB = {
  'pages/start/page.html': `<header data-section="kopf" data-shared data-name="Kopf"><b>Verein</b><i>1900</i></header>
<section data-section="spieltag" data-name="Spieltag"><h1>Spieltag</h1></section>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
  'pages/team/page.json': '{ "free": true, "split": true, "name": "Team" }',
  'pages/team/content.html': `
<section data-section="kader" data-name="Kader"><h1>Kader</h1></section>

<section studio-element-trainer data-section="trainer" data-name="Trainer"></section>
`,
  ...element('trainer', '<h2>Trainer</h2>'),
};
const TOOL = {
  'pages/start/page.html': `<div data-section="leiste" data-name="Leiste" class="leiste">Heute: <b>Offen</b>, <i>Fertig</i> <u>Alle</u>.</div>
<div data-section="liste" data-name="Liste"><p>Liste</p></div>`,
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
};

const productOf = async (t, files) => {
  const root = await mkdtemp(join(tmpdir(), 'piece-order-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const folder = join(root, '.ethlete', 'design', 'produkt');
  await writeSplitPage(folder, files);

  return { root, folder, read: (path) => readFile(join(folder, path), 'utf8') };
};

/** `file` as the canvas marks it. */
const drawnOf = async (folder, file) => {
  const path = join(folder, file);

  return new JSDOM(designTemplateTransform(await readFile(path, 'utf8'), path)).window.document;
};

const requestOf = (parent, { from, to }) => ({
  pieces: [...parent.children].map((one) => one.getAttribute('data-studio-at')),
  text: parent.children[from].getAttribute('data-studio-text'),
  from,
  to,
});

const shownOf = (parent) =>
  [...parent.children].map((one) => one.outerHTML.replace(/ data-studio-[a-z]+="[^"]*"/gu, ''));

const moveIn = (parent, { from, to }) => {
  const piece = parent.children[from];
  const others = [...parent.children].filter((one) => one !== piece);
  parent.insertBefore(piece, others[to] ?? others.at(-1).nextSibling);
};

const MOVES = [
  {
    name: 'shop, sections with comments and blank lines',
    files: SHOP,
    file: 'pages/start/page.html',
    parent: 'main',
    move: { from: 0, to: 2 },
    text: `<main>
  <section class="b" data-section="post" data-name="Post">
    <p>Post</p>
  </section> <!-- Ende Post -->

  <!-- Unten -->
  <section data-section="kasse" data-name="Kasse"><p>Kasse</p></section>


  <!-- Oben -->
  <section studio-element-regal data-section="regal" data-name="Regal"></section>
</main>
`,
  },
  {
    name: "shop, inside a component's own file",
    files: SHOP,
    file: 'elements/regal/regal.html',
    parent: 'ul',
    move: { from: 2, to: 0 },
    text: '<ul>\n  <li>Salz</li>\n\n  <li>Tee</li>\n  <li class="x">Brot</li>\n</ul>\n',
  },
  {
    name: 'club, the own sections of a further page',
    files: CLUB,
    file: 'pages/team/page.html',
    own: 'pages/team/content.html',
    parent: 'body',
    pick: (one) => one.dataset.section !== 'kopf',
    move: { from: 0, to: 1 },
    text: `
<section studio-element-trainer data-section="trainer" data-name="Trainer"></section>

<section data-section="kader" data-name="Kader"><h1>Kader</h1></section>
`,
  },
  {
    name: 'tool, plain pieces between words',
    files: TOOL,
    file: 'pages/start/page.html',
    parent: '.leiste',
    move: { from: 0, to: 1 },
    text: TOOL['pages/start/page.html'].replace('<b>Offen</b>, <i>Fertig</i>', ', <i>Fertig</i> <b>Offen</b>'),
  },
];

for (const { name, files, file, own = file, parent, pick = () => true, move, text } of MOVES) {
  test(`${name}: the file takes the order the canvas showed`, async (t) => {
    const { folder, read } = await productOf(t, files);
    assert.deepEqual((await startStateOf(folder, { pageId: file.split('/')[1] })).errors ?? [], []);
    const drawn = (await drawnOf(folder, file)).querySelector(parent);
    for (const one of [...drawn.children]) if (!pick(one)) one.remove();

    const { place, reason } = await writePieceOrder(folder, { ...requestOf(drawn, move) });
    assert.equal(reason, undefined);

    assert.equal(await read(own), text);
    await startStateOf(folder, { pageId: file.split('/')[1] });
    moveIn(drawn, move);
    const now = (await drawnOf(folder, file)).querySelector(parent);
    for (const one of [...now.children]) if (!pick(one)) one.remove();
    assert.deepEqual(shownOf(now), shownOf(drawn));
    assert.equal(now.children[move.to].getAttribute('data-studio-at'), place, 'the place names the moved piece');
  });
}

const orderOf = (html, tags, from, to) =>
  reorderedOf(html, { pieces: tags.map((tag) => html.indexOf(tag)), from, to }).html;

test('a piece no parent draws in its row stays where it is', () => {
  assert.equal(
    orderOf('<a></a><s hidden></s><b></b><i></i>', ['<a', '<b', '<i'], 0, 1),
    '<s hidden></s><b></b><a></a><i></i>',
  );
});

test('words between the pieces keep their space', () => {
  const html = '<p>Ab <b>1</b> bis <i>2</i> <u>3</u></p>';
  assert.equal(orderOf(html, ['<b', '<i', '<u'], 2, 0), '<p>Ab <u>3</u> <b>1</b> bis <i>2</i> </p>');
  assert.equal(orderOf(html, ['<b', '<i', '<u'], 1, 0), '<p>Ab <i>2</i> <b>1</b> bis  <u>3</u></p>');
});

test('a condition around one piece moves with it and can be passed', () => {
  const html = '<a></a>\n@if (x) {\n  <b></b>\n} @else {\n  <u></u>\n}\n<i></i>';
  assert.equal(
    orderOf(html, ['<a', '<b', '<i'], 1, 0),
    '@if (x) {\n  <b></b>\n} @else {\n  <u></u>\n}\n<a></a>\n<i></i>',
  );
  assert.equal(
    orderOf(html, ['<a', '<b', '<i'], 0, 1),
    '@if (x) {\n  <b></b>\n} @else {\n  <u></u>\n}\n<a></a>\n<i></i>',
  );
  assert.equal(orderOf('@if (x) { <a></a> <b></b> }', ['<a', '<b'], 0, 1), '@if (x) { <b></b> <a></a> }');
});

for (const [name, html, tags, move, reason] of [
  ['rows out of a loop', '@for (x of y; track x) { <a></a> }', ['<a', '<a'], [0, 1], /Zeilen einer Schleife/u],
  ['parts of one row', '@for (x of y; track x) { <a></a><b></b> }', ['<a', '<b'], [0, 1], /Zeilen einer Schleife/u],
  [
    'a piece between rows',
    '<b></b>@for (x of y; track x) { <a></a> }',
    ['<b', '<a', '<a'],
    [0, 1],
    /Zeilen einer Schleife/u,
  ],
  ['rows of an ngFor', '<a *ngFor="let x of y"></a>', ['<a', '<a'], [0, 1], /Zeilen einer Schleife/u],
  [
    'one of two under an @if',
    '<b></b>@if (x) { <a></a><i></i> }',
    ['<b', '<a', '<i'],
    [1, 0],
    /unter einer Bedingung/u,
  ],
  ['a place inside an @if', '<b></b>@if (x) { <a></a><i></i> }', ['<b', '<a', '<i'], [0, 1], /unter einer Bedingung/u],
  ['pieces of two parents', '<p><a></a></p><b></b>', ['<a', '<b'], [0, 1], /nicht nebeneinander/u],
  ['a @let between', '<a></a>@let n = 1;<b>{{ n }}</b>', ['<a', '<b'], [1, 0], /@let/u],
  ['a mark that meets no element', '<a></a><b></b>', ['<a', '></b'], [0, 1], /geändert/u],
  ['a place outside of the row', '<a></a><b></b>', ['<a', '<b'], [0, 2], /nicht bekannt/u],
]) {
  test(`not clear: ${name}`, () => {
    assert.throws(() => orderOf(html, tags, ...move), reason);
  });
}

test('not clear: a file changed since the mark, the frame of a further page and a file of a round write nothing', async (t) => {
  const { folder, read } = await productOf(t, CLUB);
  await startStateOf(folder, { pageId: 'team' });
  const drawn = await drawnOf(folder, 'pages/team/page.html');
  const frame = requestOf(drawn.querySelector('header'), { from: 0, to: 1 });
  assert.match((await writePieceOrder(folder, { ...frame })).reason, /Rahmen aller Seiten/u);
  assert.match(
    (
      await writePieceOrder(folder, {
        ...frame,
        pieces: ['pages/start/kopf-round-1/a.html:0', 'pages/start/kopf-round-1/a.html:9'],
        change: null,
      })
    ).reason,
    /schreibt Studio nicht selbst/u,
  );

  const start = 'pages/start/page.html';
  const kopf = requestOf((await drawnOf(folder, start)).querySelector('header'), { from: 0, to: 1 });
  const changed = (await read(start)).replace('Verein', 'Verbad');
  await writeFile(join(folder, start), changed);
  assert.match((await writePieceOrder(folder, { ...kopf })).reason, /geändert/u);
  assert.match((await writePieceOrder(folder, { ...frame })).reason, /geändert|Rahmen/u);
  assert.equal(await read(start), changed);
});

test('through the IPC a new order is one step with a name, which undo takes back and redo brings again', async (t) => {
  const { root, folder, read } = await productOf(t, SHOP);
  const bin = join(root, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), `#!${process.execPath}\nprocess.stdin.resume();\n`, { mode: 0o755 });
  await writeFile(join(root, 'studio-v3-agent.json'), JSON.stringify({ cli: 'claude' }));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    STUDIO_V3_PROJECT: root,
    STUDIO_V3_RECORD: '',
    STUDIO_V3_AGENT_LOG: '',
    CLAUDE_CONFIG_DIR: join(root, 'claude-config'),
  });
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => root },
    window: { isDestroyed: () => false, webContents: { on: () => undefined, send: (_, event) => events.push(event) } },
  });
  t.after(async () => {
    await stop();
    process.env = previous;
  });
  const call = (channel, more) => handlers.get(channel)({}, { key: 'produkt', productId: 'produkt', ...more });
  await call('product:watch');
  const file = 'pages/start/page.html';
  const before = await read(file);
  const request = requestOf((await drawnOf(folder, file)).querySelector('main'), { from: 0, to: 2 });

  const { isWritten, place } = await call('pieces:order', request);
  assert.equal(isWritten, true);
  assert.match(place, /:\d+$/u);
  const after = await read(file);
  assert.notEqual(after, before);
  const steps = () => events.findLast(({ type, steps: known }) => type === 'start' && known).steps;
  assert.deepEqual(steps(), { undo: true, redo: false });
  assert.deepEqual(
    events.filter(({ type }) => type === 'noted'),
    [],
  );
  const dir = statesDirOf(root, root, 'produkt');
  const { states, current } = await historyOf(dir);
  assert.equal(states.find(({ id }) => id === current).isOrder, true);
  const { difference } = stateSince(dir, { id: states[0].id, steps: 0 });
  assert.deepEqual(difference.changed, [file], 'the agent hears of it');

  const again = await call('pieces:order', request);
  assert.equal(again.isWritten, false);
  assert.match(again.reason, /geändert/u);
  assert.equal(await read(file), after);

  await call('state:undo');
  assert.equal(await read(file), before);
  await call('state:redo');
  assert.equal(await read(file), after);

  await call('state:undo');
  const [ordered, undone] = await Promise.all([call('pieces:order', request), call('state:undo')]);
  assert.equal(ordered.isWritten, true);
  assert.deepEqual(undone, { undo: false, redo: true });
  assert.equal(await read(file), before, 'an undo asked for while the order is written takes back that order');
});

test('the wish for an unclear place tells the person the place, and only the agent the reason and the order', () => {
  const reason = 'Die Stücke sind Zeilen einer Schleife: ihre Reihenfolge steht in den Daten.';
  const wish = (names) =>
    orderWishOf({ move: { pieces: ['a.html:3', 'a.html:9', ''], names, from: 0, to: 1 }, reason });
  const order = (first, second, third) =>
    `${reason}\nDie neue Reihenfolge, mit Datei und Stelle vor der Änderung:\n1. ${first}\n2. ${second}\n3. ${third}`;

  assert.deepEqual(wish(['Hobel', 'Leim', '']), {
    text: 'Setze „Hobel“ an Platz 2 von 3.',
    lead: order('„Leim“ (a.html:9)', '„Hobel“ (a.html:3)', 'bisher Platz 3'),
  });
  assert.deepEqual(wish(['', '', 'Säge']), {
    text: 'Setze das markierte Stück an Platz 2 von 3.',
    lead: order('(a.html:9)', '(a.html:3)', '„Säge“'),
  });
});
