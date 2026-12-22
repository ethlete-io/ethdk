import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { freeRefsOf, freeTreeOf, rowCountLabelOf, withDataRowsOf } from '../src/app/free-section.ts';
import { pagesWithBausteine } from './bausteine.mjs';
import { dataSetOf, writeDataRows } from './data-sets.mjs';
import { writeSplitSections } from './fixtures/split-parts-page.mjs';
import { freePageTreeOf } from './page.mjs';
import { startStateOf } from './product-state.mjs';

const root = mkdtempSync(join(tmpdir(), 'studio-v3-data-'));
after(() => rmSync(root, { recursive: true, force: true }));

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const MATCHES = {
  name: 'Spiele heute',
  source: 'Spielplan-API',
  fields: { home: 'Heim', away: 'Gast', kickoff: 'Anstoß' },
  rows: [
    { home: 'FC Nord', away: 'SV Süd', kickoff: '18:30' },
    { home: 'TSV Ost', away: 'VfB West', kickoff: '19:00' },
    { home: 'Hafen 09', away: 'Eintracht Berg', kickoff: '20:15' },
    { home: 'SC Tal', away: 'Union Feld', kickoff: '20:45' },
  ],
};
const LIST =
  '<ul class="list"><studio-repeat set="spiele-heute" class="rows"><li class="match"><strong><studio-field name="home"> – <studio-field name="away"></strong><time datetime="18:30"><studio-field name="kickoff"></time></li></studio-repeat></ul>';
const textOf = (nodes) =>
  nodes.map((node) => (node.kind === 'text' ? node.text : textOf(node.children ?? []))).join('');

const product = (name, { sections, data = { 'spiele-heute': MATCHES } }) => {
  const folder = join(root, name);
  mkdirSync(join(folder, 'pages', 'start'), { recursive: true });
  mkdirSync(join(folder, 'data'), { recursive: true });
  writeFileSync(join(folder, 'pages', 'start', 'page.json'), json({ sections, replies: ['Mehr'] }));
  for (const [id, set] of Object.entries(data)) writeFileSync(join(folder, 'data', `${id}.json`), json(set));

  return folder;
};
const section = (id, name, html) => ({ id, name, purpose: `${name} zeigen`, why: 'Weil.', html, css: '' });

const splitProduct = (name, sections) => {
  const folder = join(root, name);
  writeSplitSections(folder, sections);
  mkdirSync(join(folder, 'data'), { recursive: true });
  writeFileSync(join(folder, 'data', 'spiele-heute.json'), json(MATCHES));

  return folder;
};

test('a repeat over a data set is parsed with its set id and the fields it reads', () => {
  const [list] = freeTreeOf(LIST);
  const [repeat] = list.children;
  assert.equal(repeat.kind, 'repeat');
  assert.equal(repeat.set, 'spiele-heute');
  assert.equal(repeat.className, 'rows');
  assert.deepEqual(repeat.children[0].children[0].children[0], { kind: 'field', name: 'home' });
});

test('a field outside a repeat, a nested repeat, a repeat without field or an invented set id is refused', () => {
  assert.throws(() => freeTreeOf('<p><studio-field name="home"></p>'), /nur in einem <studio-repeat>/);
  assert.throws(
    () =>
      freeTreeOf(
        '<studio-repeat set="a"><studio-repeat set="b"><studio-field name="x"></studio-repeat></studio-repeat>',
      ),
    /nicht in einem <studio-repeat>/,
  );
  assert.throws(() => freeTreeOf('<studio-repeat set="a"><p>FC Nord</p></studio-repeat>'), /mindestens ein/);
  assert.throws(
    () => freeTreeOf('<studio-repeat set="https://api"><studio-field name="x"></studio-repeat>'),
    /keine id/,
  );
  assert.throws(() => freeTreeOf('<template></template>'), /<studio-repeat set=/);
});

test('a repeat renders its block once per row with each row’s text', () => {
  const [list] = withDataRowsOf(freeTreeOf(LIST), { 'spiele-heute': MATCHES.rows });
  const [repeat] = list.children;
  assert.equal(repeat.rows, 4);
  assert.equal(repeat.children.length, 4);
  assert.equal(textOf([repeat.children[2]]), 'Hafen 09 – Eintracht Berg20:15');
  assert.equal(withDataRowsOf(freeTreeOf(LIST), {})[0].children[0].children.length, 0);
});

test('a data set file is checked: name, fields with labels, rows with only known fields', () => {
  assert.deepEqual(dataSetOf(json(MATCHES), 'spiele-heute').rows[0], MATCHES.rows[0]);
  assert.throws(() => dataSetOf(json({ ...MATCHES, name: '' }), 'spiele-heute'), /"name" fehlt/);
  assert.throws(() => dataSetOf(json({ ...MATCHES, fields: [] }), 'spiele-heute'), /"fields"/);
  assert.throws(
    () => dataSetOf(json({ ...MATCHES, rows: [{ home: 'A', score: '2:1' }] }), 'spiele-heute'),
    /unbekannte Feld "score"/,
  );
  assert.throws(() => dataSetOf(json(MATCHES), 'Spiele Heute'), /keine Datensatz-id/);
});

test('Studio lists each data set as dummy server data with its uses and reports a missing set or field', async () => {
  const folder = product('uses', {
    sections: [
      section('heute', 'Spiele heute', LIST),
      section(
        'kurz',
        'Kurzliste',
        '<div><studio-repeat set="spiele-heute"><span><studio-field name="home"></span></studio-repeat></div>',
      ),
      section(
        'news',
        'News',
        '<div><studio-repeat set="news"><p><studio-field name="title"></p></studio-repeat></div>',
      ),
      section(
        'falsch',
        'Falsch',
        '<div><studio-repeat set="spiele-heute"><p><studio-field name="score"></p></studio-repeat></div>',
      ),
    ],
  });
  const state = await startStateOf(folder);
  assert.equal(state.dataSets.length, 1);
  const [set] = state.dataSets;
  assert.equal(set.name, 'Spiele heute');
  assert.equal(set.source, 'Spielplan-API');
  assert.deepEqual(
    set.uses.map((use) => use.sectionId),
    ['heute', 'kurz', 'falsch'],
  );
  assert.equal(state.dataRows['spiele-heute'].length, 4);
  assert.ok(state.errors.some((error) => /Datensatz "news", es fehlt data\/news\.json/.test(error)));
  assert.ok(state.errors.some((error) => /liest das Feld "score"/.test(error)));
});

test('a free page that repeats over a missing constructor data set still refreshes', async () => {
  const folder = product('missing-constructor', { sections: [] });
  const start = join(folder, 'pages', 'start');
  const html =
    '<main data-section="list"><studio-repeat set="constructor"><studio-field name="title"></studio-field></studio-repeat></main>';
  writeFileSync(join(start, 'page.json'), json({ free: true }));
  writeFileSync(join(start, 'page.html'), html);
  writeFileSync(join(start, 'page.css'), '');

  const state = await startStateOf(folder);
  assert.ok(state.errors.some((error) => /Datensatz "constructor", es fehlt data\/constructor\.json/u.test(error)));
  assert.equal(Object.hasOwn(state.dataRows, 'constructor'), false);
  const ownRows = { ...state.dataRows, constructor: [{ title: 'Eins' }] };
  const repeat = freeTreeOf('<studio-repeat set="constructor"><studio-field name="title"></studio-repeat>');
  assert.equal(textOf(withDataRowsOf(repeat, state.dataRows)), '');
  assert.equal(textOf(withDataRowsOf(repeat, ownRows)), 'Eins');
});

test('editing the rows of a data set updates every section that repeats over it', async () => {
  const folder = splitProduct('edit', [
    section('heute', 'Spiele heute', LIST),
    section(
      'kurz',
      'Kurzliste',
      '<div><studio-repeat set="spiele-heute"><span><studio-field name="home"></span></studio-repeat></div>',
    ),
  ]);
  const rows = MATCHES.rows.map((row, index) => (index === 1 ? { ...row, home: 'Werder Mitte' } : row));
  await writeDataRows(folder, { id: 'spiele-heute', rows });
  const stored = JSON.parse(readFileSync(join(folder, 'data', 'spiele-heute.json'), 'utf8'));
  assert.equal(stored.name, 'Spiele heute');
  assert.deepEqual(stored.fields, MATCHES.fields);
  const state = await startStateOf(folder);
  for (const { free: shown } of pagesWithBausteine(folder, state.pages).map(({ page }) => page)) {
    assert.match(textOf(withDataRowsOf(freePageTreeOf(shown.html), state.dataRows)), /Werder Mitte/);
    assert.doesNotMatch(textOf(withDataRowsOf(freePageTreeOf(shown.html), state.dataRows)), /TSV Ost/);
  }
  await assert.rejects(writeDataRows(folder, { id: 'spiele-heute', rows: [{ score: '1' }] }), /unbekannte Feld/);
});

test('the agent prompt makes server lists data sets, never fixed copy', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');
  assert.match(prompt, /Lists that come from a server .* are data sets, never fixed copy/);
  assert.match(prompt, /`data\/<id>\.json`/);
  assert.match(prompt, /<studio-repeat set="<id>"/);
  assert.match(prompt, /<studio-field name="<feld>">/);
  assert.match(prompt, /„Daten“/);
});

const source = (file) => readFileSync(new URL(`../src/app/${file}`, import.meta.url), 'utf8');

test('the server-data badge sits outside the repeat and out of the flow, so selecting never moves a row', () => {
  const template = source('free-section.component.ts');
  const repeat = template.slice(template.indexOf("@case ('repeat')"), template.indexOf("@case ('media')"));
  const badge = repeat.indexOf('data-set-badge');
  const list = repeat.indexOf('<ng-container');

  assert.ok(badge > -1 && list > -1);
  assert.ok(badge < repeat.indexOf('<div'), 'the badge comes before the list element, not inside it');
  assert.match(repeat.slice(badge - 200, badge), /absolute/);
});

test('the data table uses SDK inputs, and a data entry names its dummy status once', () => {
  const board = source('part-board.component.ts');
  const data = board.slice(board.indexOf('data-data-list'), board.indexOf('encapsulation:'));

  assert.doesNotMatch(data, /<input/);
  assert.match(data, /<et-input/);
  assert.match(board, /FORM_FIELD_IMPORTS/);
  assert.doesNotMatch(data, /data-data-badge/);
});

test('a repeat with "by" wraps each row in a row node carrying that field, so one row can look different', () => {
  const html =
    '<ul><studio-repeat set="spiele-heute" by="status" class="rows"><li><studio-field name="home"></li></studio-repeat></ul>';
  const rows = MATCHES.rows.map((row, index) => ({ ...row, status: index === 0 ? 'live' : '' }));
  const [list] = withDataRowsOf(freeTreeOf(html), { 'spiele-heute': rows });
  const [repeat] = list.children;
  assert.deepEqual(
    repeat.children.map((row) => [row.kind, row.value]),
    [
      ['row', 'live'],
      ['row', ''],
      ['row', ''],
      ['row', ''],
    ],
  );
  assert.equal(textOf([repeat.children[0]]), 'FC Nord');
  assert.throws(
    () => freeTreeOf('<studio-repeat set="a" by="x y"><studio-field name="x"></studio-repeat>'),
    /Feldname/,
  );
});

test('a part inside a repeat counts once per row of its data set', () => {
  const tree = freeTreeOf(
    '<studio-repeat set="spiele-heute"><studio-part ref="match-card"><studio-field name="home"></studio-part></studio-repeat><studio-part ref="match-card">x</studio-part>',
  );
  assert.deepEqual(freeRefsOf(tree, { 'spiele-heute': MATCHES.rows }).parts, { 'match-card': 5 });
  assert.deepEqual(freeRefsOf(tree).parts, { 'match-card': 2 });
});

test('a data set row count reads 1 Zeile, not 1 Zeilen', () => {
  assert.deepEqual([0, 1, 2, 4].map(rowCountLabelOf), ['0 Zeilen', '1 Zeile', '2 Zeilen', '4 Zeilen']);
});

const freeStart = (name, html) => {
  const folder = product(name, {
    sections: [],
    data: { titel: { name: 'Titel', fields: { name: 'Name' }, rows: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] } },
  });
  const start = join(folder, 'pages', 'start');
  writeFileSync(join(start, 'page.json'), json({ free: true }));
  writeFileSync(join(start, 'page.html'), html);
  writeFileSync(join(start, 'page.css'), '');

  return folder;
};

test('a free page that repeats over a data set renders on the design component and lists its use', async () => {
  const state = await startStateOf(
    freeStart(
      'free-angular',
      '<main data-section="list"><studio-repeat set="titel" by="name"><p><studio-field name="name" /></p></studio-repeat></main>',
    ),
  );
  assert.ok(state.page.component, 'the page renders on the design component, not the free page site');
  assert.equal(state.page.component.error, undefined);
  assert.deepEqual(
    state.dataSets.find((set) => set.id === 'titel').uses.map((use) => use.pageId),
    ['start'],
  );
});

test('a free page that repeats over a missing set or reads an unknown field is refused on the design component', async () => {
  const state = await startStateOf(
    freeStart(
      'free-angular-missing',
      '<main data-section="list"><studio-repeat set="weg"><p><studio-field name="name" /></p></studio-repeat><studio-repeat set="titel"><p><studio-field name="score" /></p></studio-repeat></main>',
    ),
  );
  assert.deepEqual(state.page.component.refusals, [
    '<studio-repeat> wiederholt den Datensatz "weg", es fehlt data/weg.json',
    '<studio-repeat set="titel"> liest das Feld "score", data/titel.json hat es nicht',
  ]);
});
