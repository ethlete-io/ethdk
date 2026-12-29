import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { designTemplateTransform } from '../design-source-fence.mts';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { fixedPieceOrderOf, writePieceOrder } from './piece-order.mjs';
import { JOURNAL } from './start-page-replace.mjs';
import { sourceTextMarkOf } from './source-text-mark.mjs';

const PAGE = {
  'pages/start/page.css': '',
  'pages/start/page.component.ts': 'export class Seite {}',
};
const element = (id, html, source) => ({
  [`elements/${id}/${id}.json`]: JSON.stringify({ name: id, page: 'start', tag: 'section' }),
  [`elements/${id}/${id}.html`]: html,
  [`elements/${id}/${id}.css`]: '',
  [`elements/${id}/${id}.component.ts`]: source,
});

const productOf = async (t, files) => {
  const root = await mkdtemp(join(tmpdir(), 'row-order-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const folder = join(root, '.ethlete', 'design', 'produkt');
  await writeSplitPage(folder, { ...PAGE, ...files });
  const read = (path) => readFile(join(folder, path), 'utf8');
  const pull = async (
    file,
    tag,
    { count, from, to, before = [], shown = [...Array(count).keys()], space = null, order = writePieceOrder },
  ) => {
    const html = await read(file);
    const mark = `${file}:${html.indexOf(tag, html.indexOf('@for'))}`;
    const loop = html.indexOf('@for');

    return order(folder, {
      pieces: [...before.map((one) => `${file}:${html.indexOf(one)}`), ...shown.map(() => mark)],
      rows: [...before.map(() => ''), ...shown.map((index) => `${loop}:${index}`)],
      text: sourceTextMarkOf(html),
      from,
      to,
      space,
    });
  };

  return { folder, read, pull };
};

const STEPS = `import { Component } from '@angular/core';
export class Ablauf {
  protected readonly schritte = [
    { titel: 'Messen', text: 'a, b' },
    // Dauert am längsten
    { titel: 'Nähen', text: '[c]' },
    { titel: 'Liefern', text: 'd' },
  ] as const;
  protected readonly breiten = [8, 5, 6];
}
`;
const LIST =
  '<h2>Ablauf</h2>\n<ol>\n  <li>Zuerst</li>\n  @for (one of schritte; track one.titel) {\n    <li class="r">{{ one.titel }}</li>\n  }\n</ol>\n';

test('a workshop: the row moves in the list of its class, its comment goes with it', async (t) => {
  const { read, pull } = await productOf(t, {
    'pages/start/page.html': '<section studio-element-ablauf data-section="ablauf" data-name="Ablauf"></section>',
    ...element('ablauf', LIST, STEPS),
  });
  const file = 'elements/ablauf/ablauf.html';
  const { place, reason } = await pull(file, '<li class="r"', { count: 3, before: ['<li>Zuerst'], from: 2, to: 1 });
  assert.equal(reason, undefined);
  assert.equal(place, `${file}:${LIST.indexOf('<li class="r"')}`);
  assert.equal(await read(file), LIST);
  const [first, second] = [
    "{ titel: 'Messen', text: 'a, b' }",
    "// Dauert am längsten\n    { titel: 'Nähen', text: '[c]' }",
  ];
  assert.equal(
    await read('elements/ablauf/ablauf.component.ts'),
    STEPS.replace(first, '#').replace(second, first).replace('#', second),
  );
});

test('a club: a signal over a constant of another file', async (t) => {
  const { read, pull } = await productOf(t, {
    'pages/start/page.html': '<header data-section="kopf" data-name="Kopf"><b>Verein</b></header>',
    ...element(
      'trainer',
      '@for (one of trainer(); track $index) {<p>{{ one }}</p>}',
      "import { signal } from '@angular/core';\nimport { LEUTE } from '../../leute';\nexport class Trainer { public trainer = signal<string[]>(LEUTE); }",
    ),
    'leute.ts': "export const LEUTE: string[] = ['Ada', 'Ben', 'Cem'];\n",
  });
  const { reason } = await pull('elements/trainer/trainer.html', '<p>', { count: 3, from: 0, to: 2 });
  assert.equal(reason, undefined);
  assert.equal(await read('leute.ts'), "export const LEUTE: string[] = ['Ben', 'Cem', 'Ada'];\n");
});

test('an internal tool: a list written in the template of the page', async (t) => {
  const html = `<nav data-section="stand" data-name="Stand">@for (one of ['Offen', 'In Arbeit', 'Fertig']; track one) {<b>{{ one }}</b>}</nav>`;
  const { read, pull } = await productOf(t, { 'pages/start/page.html': html });
  const { reason } = await pull('pages/start/page.html', '<b>', { count: 3, from: 2, to: 0 });
  assert.equal(reason, undefined);
  assert.equal(
    await read('pages/start/page.html'),
    html.replace("'Offen', 'In Arbeit', 'Fertig'", "'Fertig', 'Offen', 'In Arbeit'"),
  );
});

const FIELDS = `import { Component, computed, signal } from '@angular/core';
export class Seite {
  protected wahl = signal('');
  protected felder = computed(() => [
    { name: 'Holz', wert: this.wahl },
    { name: 'Maß', wert: this.wahl },
    { name: 'Preis', wert: this.wahl },
  ]);
  protected sortiert = computed(() => [...this.felder()].sort());
}
`;
const TAKES = `@Component({ selector: 'section[studio-element-filter]', templateUrl: './filter.html' })
export class Filter { felder = input.required<Feld[]>(); }`;
const FILTER = '@for (one of felder(); track one.name) {<label>{{ one.name }}</label>}';
const filterPage = (...lists) =>
  lists
    .map(
      (list, at) => `<section studio-element-filter [felder]="${list}" data-section="f${at}" data-name="F"></section>`,
    )
    .join('\n');

for (const [what, lists, isWritten] of [
  ['one place', ['felder()'], true],
  ['two places with the same list', ['felder()', 'felder()'], true],
  ['two places with different lists', ['felder()', 'sortiert()'], false],
  ['a sorted list', ['sortiert()'], false],
])
  test(`a computed list handed to a part, ${what}: ${isWritten ? 'its entries move' : 'it stays'}`, async (t) => {
    const { read, pull } = await productOf(t, {
      'pages/start/page.html': filterPage(...lists),
      'pages/start/page.component.ts': FIELDS,
      ...element('filter', FILTER, TAKES),
    });
    const { place } = await pull('elements/filter/filter.html', '<label>', { count: 3, from: 2, to: 0 });
    const names = [...(await read('pages/start/page.component.ts')).matchAll(/name: '([^']+)'/gu)].map(
      ([, one]) => one,
    );
    assert.equal(Boolean(place), isWritten);
    assert.deepEqual(names, isWritten ? ['Preis', 'Holz', 'Maß'] : ['Holz', 'Maß', 'Preis']);
  });

const PASSED_ON = `@Component({ selector: 'nav[studio-element-stationen]', templateUrl: './stationen.html' })
export class Stationen {
  haltIn = input.required<Halt[]>();
  get halt() { return this.haltIn(); }
}`;

test('a list handed to a part and read through a getter: its entries move', async (t) => {
  const { read, pull } = await productOf(t, {
    'pages/start/page.html': '<nav studio-element-stationen [haltIn]="halt" data-section="s" data-name="S"></nav>',
    'pages/start/page.component.ts':
      "export class Seite { halt = [{ ort: 'Hafen' }, { ort: 'Markt' }, { ort: 'Berg' }]; }",
    ...element('stationen', '@for (one of halt; track one.ort) {<a>{{ one.ort }}</a>}', PASSED_ON),
  });
  const { reason } = await pull('elements/stationen/stationen.html', '<a>', { count: 3, from: 0, to: 2 });
  assert.equal(reason, undefined);
  assert.match(await read('pages/start/page.component.ts'), /'Markt'.*'Berg'.*'Hafen'/u);
});

const wordsIn = (text, words) => [...text.matchAll(words)].map(([, word]) => word).join();
const linesOf = (text, words) => text.split('\n').map((line) => wordsIn(line, words));

test('a team: the drawings that hand the same entries get the order of the page, through two parts', async (t) => {
  const { read, pull } = await productOf(t, {
    'pages/start/page.html': '<section studio-element-kader [leute]="leute" data-section="k" data-name="K"></section>',
    'pages/start/page.component.ts':
      "export class Seite { leute = [{ name: 'Ada', tor: 1 }, { name: 'Bo', tor: 2 }, { name: 'Cem', tor: 3 }]; }",
    ...element(
      'kader',
      '<ul studio-component-reihe [wer]="leute()"></ul>',
      "@Component({ selector: '[studio-element-kader]' })\nexport class Kader { leute = input.required<any[]>(); }",
    ),
    'elements/kader/kader.drawings.html': `<section data-drawing="Voll" studio-element-kader [leute]="$any([{ name: 'Ada' }, { name: 'Bo' }, { name: 'Cem' }])"></section>
<section data-drawing="Leer" studio-element-kader [leute]="[]"></section>`,
    'components/reihe/reihe.json': '{ "name": "Reihe", "tag": "ul" }',
    'components/reihe/reihe.css': '',
    'components/reihe/reihe.html': '@for (one of wer(); track one.name) {<li>{{ one.name }}</li>}',
    'components/reihe/reihe.component.ts':
      "@Component({ selector: '[studio-component-reihe]' })\nexport class Reihe { wer = input.required<any[]>(); }",
    'components/reihe/reihe.drawings.html': `<ul data-drawing="Andere Folge" studio-component-reihe [wer]="[{ name: 'Cem' }, { name: 'Ada' }, { name: 'Bo' }]"></ul>
<ul data-drawing="Andere Leute" studio-component-reihe [wer]="[{ name: 'Ada' }, { name: 'Bo' }, { name: 'Dana' }]"></ul>`,
  });
  const { reason } = await pull('components/reihe/reihe.html', '<li>', { count: 3, from: 0, to: 2 });
  assert.equal(reason, undefined);
  const names = /name: '(\w+)'/gu;
  assert.equal(wordsIn(await read('pages/start/page.component.ts'), names), 'Bo,Cem,Ada');
  assert.deepEqual(linesOf(await read('elements/kader/kader.drawings.html'), names), ['Bo,Cem,Ada', '']);
  assert.deepEqual(linesOf(await read('components/reihe/reihe.drawings.html'), names), ['Bo,Cem,Ada', 'Ada,Bo,Dana']);
});

test('a workshop: the order comes from the drawing that was pulled', async (t) => {
  const page = "export class Seite { arten = [{ art: 'Holz' }, { art: 'Stein' }, { art: 'Glas' }]; }";
  const { read, pull } = await productOf(t, {
    'pages/start/page.html': '<nav studio-element-auswahl [arten]="arten" data-section="a" data-name="A"></nav>',
    'pages/start/page.component.ts': page,
    ...element(
      'auswahl',
      '@for (one of arten(); track one.art) {<b>{{ one.art }}</b>}',
      "@Component({ selector: '[studio-element-auswahl]' })\nexport class Auswahl { arten = input.required<any[]>(); }",
    ),
    'elements/auswahl/auswahl.drawings.html': `<nav data-drawing="Alle" studio-element-auswahl [arten]="[{ art: 'Glas' }, { art: 'Holz' }, { art: 'Stein' }]"></nav>
<nav data-drawing="Zwei" studio-element-auswahl [arten]="[{ art: 'Holz' }, { art: 'Stein' }]"></nav>`,
  });
  const arts = /art: '(\w+)'/gu;
  const file = 'elements/auswahl/auswahl.html';
  const drawings = async () => linesOf(await read('elements/auswahl/auswahl.drawings.html'), arts);
  const pullIn = (drawing, places) =>
    pull(file, '<b>', { ...places, order: (folder, request) => writePieceOrder(folder, { ...request, drawing }) });

  assert.equal((await pullIn('zwei', { count: 2, from: 0, to: 1 })).reason, undefined);
  assert.equal(await read('pages/start/page.component.ts'), page, 'a drawing with fewer entries moves alone');
  assert.deepEqual(await drawings(), ['Glas,Holz,Stein', 'Stein,Holz']);

  assert.equal((await pullIn('alle', { count: 3, from: 0, to: 1 })).reason, undefined);
  assert.equal(wordsIn(await read('pages/start/page.component.ts'), arts), 'Holz,Glas,Stein');
  assert.deepEqual(await drawings(), ['Holz,Glas,Stein', 'Stein,Holz']);

  assert.match((await pullIn('weg', { count: 3, from: 0, to: 1 })).reason, /Zeilen einer Schleife/u);
});

const UNCLEAR = {
  'a computed list': ["liste = computed(() => ['a', 'b', 'c'].toSorted());", 'liste()', 'sort'],
  'a sorted list': ["liste = ['a', 'b', 'c'];", 'liste.toSorted()', 'sort'],
  'a list the class changes': ["liste = signal(['a', 'b', 'c']); um() { this.liste.update((all) => all); }", 'liste()'],
  'a list with rows from elsewhere': ["liste = ['a', ...MEHR, 'c'];", 'liste'],
  'a list that shows fewer rows than it has': ["liste = ['a', 'b', 'c', 'd'];", 'liste'],
  'a getter that reads itself': ['get liste() { return this.liste; }', 'liste'],
  'a data set': ["liste = injectStudioRows('liste');", 'liste()', 'server'],
};
for (const [what, [member, read, fixed]] of Object.entries(UNCLEAR))
  test(`${what} stays as it is${fixed ? '' : ' and goes to the agent'}`, async (t) => {
    const source = `export class Teil { ${member} }`;
    const product = await productOf(t, {
      'pages/start/page.html': '<section studio-element-teil data-section="teil" data-name="Teil"></section>',
      ...element('teil', `@for (one of ${read}; track $index) {<p>{{ one }}</p>}`, source),
    });
    const answer = await product.pull('elements/teil/teil.html', '<p>', { count: 3, from: 0, to: 1 });
    assert.equal(answer.fixed, fixed);
    if (!fixed) assert.match(answer.reason, /Zeilen einer Schleife/u);
    assert.equal(await product.read('elements/teil/teil.component.ts'), source);
  });

test('rows out of their own order, and a place outside of the list, go to the agent', async (t) => {
  const { read, pull } = await productOf(t, {
    'pages/start/page.html': '<section studio-element-ablauf data-section="ablauf" data-name="Ablauf"></section>',
    ...element('ablauf', LIST, STEPS),
  });
  const file = 'elements/ablauf/ablauf.html';
  for (const move of [
    { count: 3, shown: [1, 0, 2], from: 0, to: 1 },
    { count: 3, before: ['<li>Zuerst'], from: 2, to: 0 },
  ])
    assert.ok((await pull(file, '<li class="r"', move)).reason);
  assert.equal(await read('elements/ablauf/ablauf.component.ts'), STEPS);
});

const margin = (piece) => ({ piece, side: 'right' });
for (const [what, held, moves, isWritten] of [
  ['beside the rows', [margin(0)], [], true],
  ['at every row', [margin(1), margin(2), margin(3)], [], true],
  ['at one of the rows', [margin(1)], [], false],
  ['at a place it has to leave', [margin(0)], [{ from: margin(0), to: null }], false],
])
  test(`free space ${what}: the data ${isWritten ? 'takes the order' : 'stays, and the agent is asked'}`, async (t) => {
    const { read, pull } = await productOf(t, {
      'pages/start/page.html': '<section studio-element-ablauf data-section="ablauf" data-name="Ablauf"></section>',
      ...element('ablauf', LIST, STEPS),
    });
    const space = { open: [], held, moves, isClear: true };
    const move = { count: 3, before: ['<li>Zuerst'], from: 1, to: 2, space };
    const { reason } = await pull('elements/ablauf/ablauf.html', '<li class="r"', move);
    if (isWritten) assert.equal(reason, undefined);
    else assert.match(reason, /freie Platz der Reihe hängt an einer/u);
    assert.equal((await read('elements/ablauf/ablauf.component.ts')) !== STEPS, isWritten);
  });

test('the canvas marks the rows of a data set, and only them', async (t) => {
  const { folder } = await productOf(t, {
    'pages/start/page.html': '<p></p>',
    'data/waren.json': JSON.stringify({ name: 'Waren', fields: { name: 'Name' }, rows: [{ name: 'Tee' }] }),
  });
  const markup = designTemplateTransform(
    '@for (one of waren(); track $index) {<p>x</p>} @for (one of fest; track $index) {<b>y</b>}',
    join(folder, 'pages/start/page.html'),
  );
  assert.match(markup, /<p[^>]* data-set="waren"/u);
  assert.doesNotMatch(/<b[^>]*>/u.exec(markup)[0], /data-set/u);
});

for (const { name, list, source, fixed } of [
  {
    name: 'a list the page filters from a data set',
    list: 'offene()',
    source: `protected readonly alle = injectStudioRows('auftraege');
  protected offene = computed(() => { const alle = this.alle(); return alle.filter((one) => one.offen); });`,
    fixed: 'server',
  },
  {
    name: 'a list the class sorts',
    list: 'offene()',
    source: "protected offene = computed(() => ['Bass', 'Alt'].toSorted());",
    fixed: 'sort',
  },
  ...[
    ['a workshop', 'this.vonHand() ? this.alle : this.alle.toSorted()'],
    ['a club', '{ if (this.vonHand()) return this.alle; return this.alle.toSorted(); }'],
  ].map(([name, made]) => ({
    name: `${name}: a list sorted in one mode only`,
    list: 'offene()',
    source: `vonHand = signal(true); alle = ['Bass', 'Alt'];\n  protected offene = computed(() => ${made});`,
  })),
  ...[
    ['a workshop', 'this.ab() ? this.alle.toSorted().reverse() : this.alle.toSorted()'],
    ['a club', '{ if (!this.ab()) return []; return this.alle.toSorted(); }'],
  ].map(([name, made]) => ({
    name: `${name}: a list sorted in every mode that has rows`,
    list: 'offene()',
    source: `ab = signal(true); alle = ['Bass', 'Alt'];\n  protected offene = computed(() => ${made});`,
    fixed: 'sort',
  })),
  { name: 'a list the template sorts', list: 'alle.sort()', source: "alle = ['Bass', 'Alt'];", fixed: 'sort' },
  { name: 'a written list that is cut', list: 'alle.slice(0, 2)', source: "alle = ['Bass', 'Alt'];" },
])
  test(`${name}: ${fixed ? `the order is fixed by a ${fixed}` : 'the agent is asked'}, also through an input`, async (t) => {
    const loop = (rows) => `<ul>@for (one of ${rows}; track one) {<li>{{ one }}</li>}</ul>`;
    const { pull } = await productOf(t, {
      'pages/start/page.html': `${loop(list)}<section studio-element-liste data-section="liste" data-name="Liste" [zeilen]="${list}"></section>`,
      'pages/start/page.component.ts': `export class Seite {\n  ${source}\n}\n`,
      ...element(
        'liste',
        loop('zeilen()'),
        "@Component({ selector: '[studio-element-liste]' })\nexport class Liste { public zeilen = input.required<string[]>(); }",
      ),
    });
    for (const file of ['pages/start/page.html', 'elements/liste/liste.html']) {
      const answer = await pull(file, '<li>', { count: 2, from: 0, to: 1 });
      assert.equal(answer.fixed, fixed, file);
      assert.equal(Boolean(answer.reason), !fixed, file);
    }
  });

for (const { name, rows, fixed } of [
  { name: 'a workshop: sorted rows', rows: "['Eiche', 'Ahorn'].toSorted()", fixed: 'sort' },
  { name: 'a club: rows from a data set', rows: "injectStudioRows('spiele')", fixed: 'server' },
  { name: 'an internal tool: written rows', rows: "['Lager', 'Versand']" },
])
  test(`${name}: a lift only reads, also while a replacement waits`, async (t) => {
    const { folder, pull } = await productOf(t, {
      'pages/start/page.html': '<ul>@for (one of liste; track one) {<li>{{ one }}</li>}</ul>',
      'pages/start/page.component.ts': `export class Seite { liste = ${rows}; }`,
    });
    await mkdir(join(folder, 'start'), { recursive: true });
    await writeFile(
      join(folder, JOURNAL),
      JSON.stringify({ next: { 'pages/start/page.css': { text: 'li { color: red; }' } }, remove: [], writer: 0 }),
    );
    const filesOf = async () => {
      const files = (await readdir(folder, { recursive: true, withFileTypes: true })).filter((one) => one.isFile());
      const paths = files.map((one) => join(one.parentPath, one.name)).sort();

      return Promise.all(paths.map(async (path) => [path, await readFile(path, 'utf8')]));
    };
    const before = await filesOf();
    const answer = await pull('pages/start/page.html', '<li>', { count: 2, from: 0, to: 0, order: fixedPieceOrderOf });
    assert.deepEqual(answer, fixed ? { fixed } : {});
    assert.deepEqual(await filesOf(), before);
  });

const CONTACT = {
  'pages/kontakt/page.json': '{ "free": true, "split": true, "name": "Kontakt" }',
  'pages/kontakt/content.html': '<section data-section="weg" data-name="Weg"><h1>Weg</h1></section>',
};
const SORTS_IN =
  'export class Seite { sorten = [{ name: "A" }, { name: "B" }]; andere = [{ name: "A" }, { name: "B" }]; }';
const takes = (id) =>
  element(
    id,
    '@for (one of sorten(); track one.name) {<p>{{ one.name }}</p>}',
    `@Component({ selector: '[studio-element-${id}]' }) export class Teil { sorten = input.required<S[]>(); }`,
  );
const placed = (id, name, list) =>
  `<section studio-element-${id} data-section="${id}" data-name="${name}" [sorten]="${list}"></section>`;

for (const [what, files, asked, places] of [
  [
    'a shop: another section with the same list, not one with its own or a sorted one',
    {
      'pages/start/page.html': [
        placed('filter', 'Filter', 'sorten'),
        placed('regal', 'Regal', 'sorten'),
        placed('korb', 'Korb', 'andere'),
        placed('neu', 'Neu', 'sorten.toSorted()'),
      ].join(''),
      'pages/start/page.component.ts': SORTS_IN,
      ...Object.assign({}, ...['filter', 'regal', 'korb', 'neu'].map(takes)),
    },
    ['elements/korb/korb.html', 'korb'],
    undefined,
  ],
  [
    'a club: a list in the frame of every page',
    {
      ...CONTACT,
      'pages/start/page.html':
        '<header data-section="zeiten" data-shared data-name="Zeiten">@for (one of tage; track one) {<p>{{ one }}</p>}</header>',
      'pages/start/page.component.ts': "export class Seite { tage = ['Mo', 'Mi']; }",
    },
    ['pages/start/page.html', 'zeiten'],
    { sections: [], pages: ['Kontakt'] },
  ],
  [
    'two sections of one page',
    {
      ...CONTACT,
      'pages/start/page.html': placed('filter', 'Filter', 'sorten') + placed('regal', 'Regal', 'sorten'),
      'pages/start/page.component.ts': SORTS_IN,
      ...takes('filter'),
      ...takes('regal'),
    },
    ['elements/filter/filter.html', 'filter'],
    { sections: ['Regal'], pages: [] },
  ],
])
  test(`where else a pulled order holds, ${what}`, async (t) => {
    const { pull } = await productOf(t, files);
    const [file, section] = asked;
    const order = (folder, request) => fixedPieceOrderOf(folder, { ...request, pageId: 'start', section });
    assert.deepEqual((await pull(file, '<p>', { count: 2, from: 0, to: 0, order })).places, places);
  });
