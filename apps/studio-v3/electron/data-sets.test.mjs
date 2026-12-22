import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { freeRefsOf, withDataRowsOf } from '../src/app/free-section.ts';
import { rowCountLabelOf } from '../src/app/row-count-label.ts';
import { dataSetOf, writeDataRows } from './data-sets.mjs';
import { writeSplitSections } from './fixtures/split-parts-page.mjs';
import { freePageErrorsOf, freePageTreeOf } from './page.mjs';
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
  '<ul class="list"><studio-repeat set="spiele-heute" class="rows"><li class="match"><strong><studio-field name="home"></studio-field> – <studio-field name="away"></studio-field></strong><time datetime="18:30"><studio-field name="kickoff"></studio-field></time></li></studio-repeat></ul>';
const MATCH_LOOP =
  '<ul class="list">@for (one of spieleHeute(); track one.home) {<li class="match"><strong>{{ one.home }} – {{ one.away }}</strong><time datetime="18:30">{{ one.kickoff }}</time></li>}</ul>';
const homeLoop = (member, field = 'home') =>
  `<div>@for (one of ${member}(); track $index) {<span>{{ one.${field} }}</span>}</div>`;
const errorsOf = (html) => freePageErrorsOf(html).join('\n');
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
  const [list] = freePageTreeOf(LIST);
  const [repeat] = list.children;
  assert.equal(repeat.kind, 'repeat');
  assert.equal(repeat.set, 'spiele-heute');
  assert.equal(repeat.className, 'rows');
  assert.deepEqual(repeat.children[0].children[0].children[0], { kind: 'field', name: 'home' });
});

test('a repeat without field or with an invented set id is refused', () => {
  assert.match(errorsOf('<studio-repeat set="a"><p>FC Nord</p></studio-repeat>'), /mindestens ein/);
  assert.match(
    errorsOf('<studio-repeat set="https://api"><studio-field name="x"></studio-field></studio-repeat>'),
    /keine id/,
  );
});

test('a repeat renders its block once per row with each row’s text', () => {
  const [list] = withDataRowsOf(freePageTreeOf(LIST), { 'spiele-heute': MATCHES.rows });
  const [repeat] = list.children;
  assert.equal(repeat.rows, 4);
  assert.equal(repeat.children.length, 4);
  assert.equal(textOf([repeat.children[2]]), 'Hafen 09 – Eintracht Berg20:15');
  assert.equal(withDataRowsOf(freePageTreeOf(LIST), {})[0].children[0].children.length, 0);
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
  const folder = splitProduct('uses', [
    section('heute', 'Spiele heute', MATCH_LOOP),
    section('kurz', 'Kurzliste', homeLoop('spieleHeute')),
    section('news', 'News', homeLoop('news', 'title')),
    section('falsch', 'Falsch', homeLoop('spieleHeute', 'score')),
  ]);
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
  assert.ok(
    state.errors.some((error) => /"news\(\)": dafür fehlt der Datensatz "news" \(data\/news\.json\)/.test(error)),
  );
  assert.ok(state.errors.some((error) => /liest das Feld "score"/.test(error)));
});

test('a free page that repeats over a missing constructor data set still refreshes', async () => {
  const folder = freeStart(
    'missing-constructor',
    '<main data-section="list">@for (one of constructor(); track $index) {<p>{{ one.title }}</p>}</main>',
  );

  const state = await startStateOf(folder);
  assert.match([...state.errors, ...(state.page.component?.refusals ?? [])].join('\n'), /data\/constructor\.json/u);
  assert.equal(Object.hasOwn(state.dataRows, 'constructor'), false);
});

test('editing the rows of a data set updates every section that repeats over it', async () => {
  const folder = splitProduct('edit', [
    section('heute', 'Spiele heute', MATCH_LOOP),
    section('kurz', 'Kurzliste', homeLoop('spieleHeute')),
  ]);
  const rows = MATCHES.rows.map((row, index) => (index === 1 ? { ...row, home: 'Werder Mitte' } : row));
  await writeDataRows(folder, { id: 'spiele-heute', rows });
  const stored = JSON.parse(readFileSync(join(folder, 'data', 'spiele-heute.json'), 'utf8'));
  assert.equal(stored.name, 'Spiele heute');
  assert.deepEqual(stored.fields, MATCHES.fields);
  const state = await startStateOf(folder);
  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.dataRows['spiele-heute'], rows);
  assert.deepEqual(
    state.dataSets[0].uses.map((use) => use.sectionId),
    ['heute', 'kurz'],
  );
  await assert.rejects(writeDataRows(folder, { id: 'spiele-heute', rows: [{ score: '1' }] }), /unbekannte Feld/);
});

test('the agent prompt makes server lists data sets, never fixed copy', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');
  assert.match(prompt, /Lists that come from a server .* are data sets, never fixed copy/);
  assert.match(prompt, /`data\/<id>\.json`/);
  assert.match(prompt, /@for \(one of offeneTermine\(\); track one\.<feld>\)/);
  assert.match(prompt, /\{\{ one\.<feld> \}\}/);
  assert.match(prompt, /\[etCarouselSlide\]="offeneTermine\(\)" let-one/);
  assert.doesNotMatch(prompt, /studio-repeat|studio-field/);
  assert.match(prompt, /„Daten“/);
});

const source = (file) => readFileSync(new URL(`../src/app/${file}`, import.meta.url), 'utf8');

test('the data table uses SDK inputs, and a data entry names its dummy status once', () => {
  const board = source('part-board.component.ts');
  const data = board.slice(board.indexOf('data-data-list'), board.indexOf('encapsulation:'));

  assert.doesNotMatch(data, /<input/);
  assert.match(data, /<et-input/);
  assert.match(board, /FORM_FIELD_IMPORTS/);
  assert.doesNotMatch(data, /data-data-badge/);
});

test('a row of a loop carries its field as data-row, so one row can look different', async () => {
  const html =
    '<main data-section="list"><ul>@for (one of titel(); track one.name) {<li [attr.data-row]="one.name">{{ one.name }}</li>}</ul></main>';
  assert.deepEqual(freePageErrorsOf(html), []);
  const state = await startStateOf(freeStart('free-row', html));
  assert.deepEqual(state.errors, []);
  assert.equal(state.page.component.error, undefined);
  assert.equal(state.page.component.refusals, undefined);
});

test('a part inside a loop counts once per row of its data set', () => {
  const tree = freePageTreeOf(
    '@for (one of spieleHeute(); track one.home) {<studio-part ref="match-card">{{ one.home }}</studio-part>}<studio-part ref="match-card">x</studio-part>',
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

test('a free page that loops over a data set renders on the design component and lists its use', async () => {
  const state = await startStateOf(
    freeStart(
      'free-angular',
      '<main data-section="list">@for (one of titel(); track one.name) {<p>{{ one.name }}</p>}</main>',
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
      '<main data-section="list">@for (one of weg(); track $index) {<p>{{ one.name }}</p>}@for (one of titel(); track $index) {<p>{{ one.score }}</p>}</main>',
    ),
  );
  assert.deepEqual(state.page.component.refusals, [
    'Studio kann diese Seite nicht aufbauen. Der Datensatz "weg" fehlt (data/weg.json). Grund: Eine Schleife liest "weg()": dafür fehlt der Datensatz "weg" (data/weg.json), und die Klasse hat kein "weg"',
  ]);
  assert.ok(
    state.errors.includes('Seite "Startseite" liest das Feld "score", data/titel.json hat es nicht'),
    state.errors.join('\n'),
  );
});

test('a row template over a set without a file names the set, on an unsplit and on a split page', async () => {
  const carousel =
    '<et-carousel><ng-template [etCarouselSlide]="offeneKurse()" let-one><p>{{ one.titel }}</p></ng-template></et-carousel>';
  const unsplit = await startStateOf(freeStart('rows-missing', `<main data-section="list">${carousel}</main>`));
  const split = await startStateOf(
    splitProduct('split-rows-missing', [
      section('kurse', 'Kurse', `<section>${carousel}</section>`),
    ]),
  );
  for (const state of [unsplit, split]) {
    assert.match(state.page.component.refusals.join('\n'), /Datensatz "offene-kurse"/u);
    assert.match(state.page.component.error, /Datensatz "offene-kurse"/u);
  }
});
