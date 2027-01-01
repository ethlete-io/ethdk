import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { rowCountLabelOf } from '../src/app/row-count-label.ts';
import { dataSetOf, lackingFieldsOf, readDataSets, roundDataOf, writeDataRow } from './data-sets.mjs';
import { writeSplitSections } from './fixtures/split-parts-page.mjs';
import { startStateOf } from './product-state.mjs';
import { pickedSetsOf } from './round-sets.mjs';
import { lackingInVariantOf } from './set-readers.mjs';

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
const MATCH_LOOP =
  '<ul class="list">@for (one of spieleHeute(); track one.home) {<li class="match"><strong>{{ one.home }} – {{ one.away }}</strong><time datetime="18:30">{{ one.kickoff }}</time></li>}</ul>';
const homeLoop = (member, field = 'home') =>
  `<div>@for (one of ${member}(); track $index) {<span>{{ one.${field} }}</span>}</div>`;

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

test('a row name in a list without entries is taken as it is, never shown as a field, and stays through an edit', async () => {
  const written = {
    name: 'Kreis',
    fields: { name: 'Name' },
    rows: [
      { id: 'anna', name: 'Anna' },
      { id: 'bert', name: 'Bert' },
    ],
  };
  const loop = '<ul>@for (one of kreis(); track one.id) {<li [attr.data-key]="one.id">{{ one.name }}</li>}</ul>';
  const { dataSets, sets, errors } = roundDataOf(json({ sets: { kreis: written } }));
  assert.deepEqual(errors, []);
  assert.deepEqual(dataSets[0].fields, written.fields);
  assert.deepEqual(dataSets[0].rows, written.rows);
  assert.deepEqual(sets.kreis.rows, written.rows);
  assert.deepEqual(lackingFieldsOf(loop, dataSets), []);

  const folder = product('row-names', { sections: [], data: { kreis: written } });
  const rowsNow = async () => (await readDataSets(folder)).kreis.rows;
  await writeDataRow(folder, { id: 'kreis', shown: written.rows, at: 0, fields: { name: 'Anne' } });
  await writeDataRow(folder, { id: 'kreis', shown: await rowsNow(), at: null, fields: { name: 'Cem' } });
  assert.deepEqual(await rowsNow(), [{ id: 'anna', name: 'Anne' }, written.rows[1], { id: 'kreis-1', name: 'Cem' }]);

  const unknown = { ...written, rows: [{ id: 'anna', name: 'Anna', alter: '7' }] };
  assert.throws(() => dataSetOf(json(unknown), 'kreis'), /^Error: rows: Zeile 1 hat das unbekannte Feld "alter"$/);
  assert.match(lackingFieldsOf(loop, [dataSetOf(json({ ...written, rows: [{ name: 'A' }] }), 'kreis')])[0], /"id"/);
});

test('a class and the loop over what it hands on may read the row name of a list without entries', () => {
  const folder = product('row-name-class', { sections: [] });
  const source = `export class Page {
    kreis = injectStudioRows('kreis');
    shown = computed(() => this.kreis().filter((one) => one.id !== 'anna'));
  }`;
  writeFileSync(join(folder, 'page.component.ts'), source);
  const html = '<ul>@for (one of shown(); track one.id) {<li>{{ one.name }}</li>}</ul>';
  const found = (rows) => {
    const { dataSets } = roundDataOf(json({ sets: { kreis: { name: 'Kreis', fields: { name: 'Name' }, rows } } }));

    return lackingInVariantOf(folder, { file: 'page.html', html, sets: dataSets });
  };

  assert.deepEqual(found([{ id: 'anna', name: 'Anna' }]), []);
  assert.deepEqual([...new Set(found([{ name: 'Anna' }]))], ['liest das Feld "id", data/kreis.json hat es nicht']);
});

test('editing the rows of a data set updates every section that repeats over it', async () => {
  const folder = splitProduct('edit', [
    section('heute', 'Spiele heute', MATCH_LOOP),
    section('kurz', 'Kurzliste', homeLoop('spieleHeute')),
  ]);
  const rows = MATCHES.rows.map((row, index) => (index === 1 ? { ...row, home: 'Werder Mitte' } : row));
  const edit = (fields) => writeDataRow(folder, { id: 'spiele-heute', shown: MATCHES.rows, at: 1, fields });
  await edit({ home: 'Werder Mitte' });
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
  await assert.rejects(edit({ score: '1' }), /unbekannte Feld/);
});

let count = 0;
const PLAIN = {
  werkstatt: {
    fields: { arbeit: 'Arbeit', dauer: 'Dauer' },
    rows: [
      { arbeit: 'Hobeln', dauer: '2 Tage' },
      { arbeit: 'Leimen', dauer: '1 Tag' },
      { arbeit: 'Ölen', dauer: '3 Tage' },
    ],
    added: { arbeit: 'Sägen', dauer: '1 Tag' },
  },
  vereinsheim: {
    fields: { name: 'Name' },
    rows: [{ name: 'Nord' }, { name: 'Süd' }, { name: 'West' }],
    added: { name: 'Ost' },
  },
};

for (const [name, { fields, rows, added }] of Object.entries(PLAIN)) {
  const [one, two, three] = rows;
  const key = Object.keys(fields)[0];
  const last = Object.keys(fields).at(-1);
  const edited = async (now, edits, shown = rows) => {
    const folder = product(`${name}-${count++}`, {
      sections: [],
      data: { liste: { name: 'Liste', fields, rows: now } },
    });
    for (const [at, change] of edits) await writeDataRow(folder, { id: 'liste', shown, at, fields: change });

    return (await readDataSets(folder)).liste.rows;
  };

  test(`${name}: a full list says to the person that no row fits any more`, async () => {
    const full = Array.from({ length: 100 }, () => one);
    await assert.rejects(edited(full, [[null, {}]], full), {
      name: 'RefusalError',
      message: 'In „Liste“ passen höchstens 100 Zeilen.',
    });
    assert.equal((await edited(full, [[0, null]], full)).length, 99);
  });

  test(`${name}: an edit of a plain list keeps what the agent wrote since the person saw it`, async () => {
    const change = [[1, { [key]: 'Neu' }]];
    const isNew = { ...two, [key]: 'Neu' };

    assert.deepEqual(await edited([added, ...rows], change), [added, one, isNew, three]);
    assert.deepEqual(await edited([two, three], change), [isNew, three]);
    assert.deepEqual(await edited([three, two, one], change), [three, isNew, one]);
    assert.deepEqual(await edited([one, two, added], change), [one, isNew, added]);
    assert.deepEqual(await edited([added, ...rows], [[1, null]]), [added, one, three]);
    assert.deepEqual(
      (await edited([added, ...rows], [[null, {}]])).at(-1),
      Object.fromEntries(Object.keys(fields).map((field) => [field, ''])),
    );
    await assert.rejects(edited([one, three], change), /„Liste“ ist nicht gespeichert/u);
    await assert.rejects(edited([one, three, added], [[1, null]]), /„Liste“ ist nicht gespeichert/u);
  });

  test(`${name}: two edits of one row in quick succession both stand, also among equal rows`, async () => {
    const twice = [
      [0, { [key]: 'Neu' }],
      [0, { [last]: 'Danach' }],
    ];
    const result = { ...one, [key]: 'Neu', [last]: 'Danach' };

    assert.deepEqual(await edited(rows, twice), [result, two, three]);
    assert.deepEqual(await edited([one, one], twice, [one, one]), [result, one]);
    assert.deepEqual(
      await edited(
        [one, one, two],
        [
          [0, null],
          [1, null],
        ],
        [one, one, two],
      ),
      [two],
    );
  });
}

test('the agent prompt makes server lists data sets, never fixed copy', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');
  assert.match(prompt, /Lists that come from a server are data sets, never fixed copy/);
  assert.match(prompt, /`data\/<id>\.json`/);
  assert.match(prompt, /@for \(one of <setId>\(\); track one\.<feld>\)/);
  assert.match(prompt, /\{\{ one\.<feld> \}\}/);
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
  const state = await startStateOf(freeStart('free-row', html));
  assert.deepEqual(state.errors, []);
  assert.equal(state.page.component.error, undefined);
  assert.equal(state.page.component.refusals, undefined);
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
    state.errors.includes(
      'Seite "Startseite", pages/start/page.html: liest das Feld "score", data/titel.json hat es nicht',
    ),
    state.errors.join('\n'),
  );
});

test('a row template over a set without a file names the set, on an unsplit and on a split page', async () => {
  const carousel =
    '<et-carousel><ng-template [etCarouselSlide]="offeneKurse()" let-one><p>{{ one.titel }}</p></ng-template></et-carousel>';
  const unsplit = await startStateOf(freeStart('rows-missing', `<main data-section="list">${carousel}</main>`));
  const split = await startStateOf(
    splitProduct('split-rows-missing', [section('kurse', 'Kurse', `<section>${carousel}</section>`)]),
  );
  for (const state of [unsplit, split]) {
    assert.match(state.page.component.refusals.join('\n'), /Datensatz "offene-kurse"/u);
    assert.match(state.page.component.error, /Datensatz "offene-kurse"/u);
  }
});

test('a missing field is reported where a loop reads the rows, never where a function makes rows of its own', async () => {
  const errorsOf = async (name, loop) =>
    (
      await startStateOf(
        freeStart(
          name,
          `<main data-section="list">@for (one of ${loop}; track $index) {<p>{{ one.woche }}</p>}</main>`,
        ),
      )
    ).errors.filter((error) => /liest das Feld/u.test(error));
  assert.deepEqual(await errorsOf('derived', 'wochenAus(titel(), 3)'), []);
  assert.equal((await errorsOf('rows', 'titel().slice(0, 2)')).length, 1);
});

const REPEATS = [
  {
    product: 'a library',
    kind: 'werke',
    fields: { titel: 'Titel', bild: 'Bild' },
    images: ['bild'],
    entry: { titel: 'Der Hafen', bild: 'bild-hafen' },
    own: { stand: 'Stand' },
    ownRow: { stand: 'Halb gelesen' },
    other: 'Der Berg',
  },
  {
    product: 'a joinery',
    kind: 'hoelzer',
    fields: { name: 'Holzart', foto: 'Foto' },
    images: ['foto'],
    entry: { name: 'Eiche', foto: 'foto-eiche' },
    own: { lager: 'Lagerplatz' },
    ownRow: { lager: 'Regal 4' },
    other: 'Buche',
  },
];

const repeatingOf = ({ kind, fields, images, entry, own, ownRow }) => {
  const [first] = Object.keys(fields);

  return {
    entries: { [kind]: { fields, images, entries: { eins: entry } } },
    sets: {
      auswahl: { name: 'Auswahl', entries: kind, fields, images, rows: [{ id: 'eins' }] },
      liste: {
        name: 'Liste',
        entries: kind,
        fields: { [first]: fields[first], ...own },
        images,
        rows: [{ id: 'eins', [first]: entry[first], ...ownRow }],
      },
    },
  };
};

const repeatingFolder = (name, { entries, sets }) => {
  const folder = join(root, name);
  mkdirSync(join(folder, 'data', 'entries'), { recursive: true });
  for (const [id, set] of Object.entries(sets)) writeFileSync(join(folder, 'data', `${id}.json`), json(set));
  for (const [id, kind] of Object.entries(entries))
    writeFileSync(join(folder, 'data', 'entries', `${id}.json`), json(kind));

  return folder;
};

for (const [at, one] of REPEATS.entries()) {
  const [first] = Object.keys(one.fields);

  test(`a list that repeats a declaration of its entry holds the entry once (${one.product})`, () => {
    const { sets, dataSets } = roundDataOf(json(repeatingOf(one)));
    const [auswahl, liste] = dataSets;

    assert.deepEqual(sets.auswahl, { name: 'Auswahl', entries: one.kind, rows: [{ id: 'eins' }] });
    assert.deepEqual(sets.liste.fields, one.own);
    assert.equal(sets.liste.images, undefined);
    assert.deepEqual(sets.liste.rows, [{ id: 'eins', ...one.ownRow }]);
    assert.deepEqual(auswahl.images, one.images);
    assert.deepEqual(liste.rows, [{ ...one.entry, id: 'eins', ...one.ownRow }]);
  });

  test(`a row that says something other than its entry keeps its own words (${one.product})`, async () => {
    const data = repeatingOf(one);
    data.sets.auswahl.rows[0][first] = one.other;
    const { sets, dataSets, errors } = roundDataOf(json(data));

    assert.deepEqual(errors, []);
    assert.equal(dataSets[0].rows[0][first], one.other);
    assert.equal(dataSets[1].rows[0][first], one.entry[first]);

    const folder = repeatingFolder(`own-words-${at}`, { entries: data.entries, sets });
    const edit = async (id, text) =>
      writeDataRow(folder, { id, shown: (await readDataSets(folder))[id].rows, at: 0, fields: { [first]: text } });
    await edit('auswahl', 'Eigen');
    await edit('liste', 'Gemeinsam');
    const { auswahl, liste } = await readDataSets(folder);
    assert.equal(auswahl.rows[0][first], 'Eigen');
    assert.equal(liste.rows[0][first], 'Gemeinsam');

    await edit('auswahl', '');
    await edit('liste', 'Neu');
    const emptied = await readDataSets(folder);
    assert.equal(emptied.auswahl.rows[0][first], '');
    assert.equal(emptied.liste.rows[0][first], 'Neu');
  });

  test(`what a page cannot say about standing data leaves that data as it was (${one.product})`, async () => {
    const { entries, sets } = repeatingOf(one);
    const folder = repeatingFolder(`standing-${at}`, { entries, sets: { liste: sets.liste } });
    const round = join(folder, 'pages', 'start', 'layouts-round-1');
    mkdirSync(join(round, 'data'), { recursive: true });
    writeFileSync(
      join(round, 'data', 'neu.json'),
      json({
        entries: { [one.kind]: { images: 'x', entries: { eins: { [first]: ['x'] }, 'Kein Name': {} } } },
        sets: { neu: { entries: one.kind, rows: [{ id: 'eins', extra: 'Mehr' }, { id: 'fehlt' }, 'x'] }, leer: null },
      }),
    );
    const { files } = await pickedSetsOf(folder, {
      file: join(round, 'neu.html'),
      html: '@for (one of neu(); track $index) {<p></p>}',
      source: null,
    });
    for (const [path, text] of files) writeFileSync(path, text);

    const errors = [];
    const read = await readDataSets(folder, errors);
    assert.deepEqual(errors, []);
    assert.deepEqual(read.neu.rows, [{ ...one.entry, id: 'eins', extra: 'Mehr' }]);
    assert.deepEqual(read.liste.rows, [{ ...one.entry, id: 'eins', ...one.ownRow }]);
    assert.deepEqual(read.liste.images, one.images);
  });

  test(`an edit in a list whose files repeat the entry writes one place (${one.product})`, async () => {
    const folder = repeatingFolder(`repeat-${at}`, repeatingOf(one));
    const read = (path) => JSON.parse(readFileSync(join(folder, 'data', path), 'utf8'));
    const shown = (await readDataSets(folder)).auswahl.rows;

    await writeDataRow(folder, { id: 'auswahl', shown, at: 0, fields: { [first]: one.other } });

    const errors = [];
    const sets = await readDataSets(folder, errors);
    assert.deepEqual(errors, []);
    assert.equal(sets.liste.rows[0][first], one.other);
    assert.equal(read(`entries/${one.kind}.json`).entries.eins[first], one.other);
    assert.deepEqual(read('liste.json').rows, [{ id: 'eins', ...one.ownRow }]);
  });

  test(`a pick that changes an entry leaves the standing lists that repeated it valid (${one.product})`, async () => {
    const data = repeatingOf(one);
    const folder = repeatingFolder(`repeat-pick-${at}`, data);
    const round = join(folder, 'pages', 'start', 'layouts-round-1');
    mkdirSync(join(round, 'data'), { recursive: true });
    writeFileSync(
      join(round, 'data', 'neu.json'),
      json({
        entries: { [one.kind]: { entries: { eins: { [first]: one.other } } } },
        sets: { neu: data.sets.auswahl },
      }),
    );

    const { files } = await pickedSetsOf(folder, {
      file: join(round, 'neu.html'),
      html: '@for (one of neu(); track $index) {<p></p>}',
      source: null,
    });
    for (const [path, text] of files) writeFileSync(path, text);

    const errors = [];
    const sets = await readDataSets(folder, errors);
    assert.deepEqual(errors, []);
    assert.equal(sets.liste.rows[0][first], one.other);
  });
}

test('every error of every list is named at once, and every list Studio can read stands', () => {
  const data = repeatingOf(REPEATS[1]);
  data.sets.auswahl.images = ['fehlt'];
  data.sets.auswahl.rows.push({ id: 'zwei' });
  data.sets.drei = { fields: { a: 'A' }, rows: [{ b: '1' }, { a: ['x'], b: '2' }] };
  const { dataSets, errors } = roundDataOf(json(data));

  assert.deepEqual(errors, [
    '"auswahl": rows: Zeile 2 nennt den Eintrag "zwei", data/entries/hoelzer.json hat ihn nicht',
    '"auswahl": Bildfeld "fehlt" fehlt in "fields"',
    '"drei": "name" fehlt',
    '"drei": rows: Zeile 1 hat das unbekannte Feld "b"',
    '"drei": rows: Zeile 2 hat das unbekannte Feld "b"',
    '"drei": rows: Zeile 2, Feld "a" braucht Text',
  ]);
  assert.deepEqual(
    dataSets.map(({ rows }) => rows),
    [
      [{ ...REPEATS[1].entry, id: 'eins' }],
      [{ ...REPEATS[1].entry, id: 'eins', ...REPEATS[1].ownRow }],
      [
        { a: '', b: '1' },
        { a: '', b: '2' },
      ],
    ],
  );
});

test('lists that name the pictures of their entry keep every row and picture field', () => {
  const text = readFileSync(new URL('./fixtures/lists-of-one-entry.json', import.meta.url), 'utf8');
  const { entries, sets } = JSON.parse(text);
  const { dataSets, errors } = roundDataOf(text);

  assert.deepEqual(errors, []);
  for (const { id, images, rows } of dataSets) {
    assert.deepEqual(images, sets[id].images);
    assert.deepEqual(
      rows,
      sets[id].rows.map((row) => ({ ...entries.titel.entries[row.id], ...row })),
    );
  }
});
