import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { designTemplateTransform } from '../design-source-fence.mts';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { writePieceOrder } from './piece-order.mjs';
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
  const pull = async (file, tag, { count, from, to, before = [], shown = [...Array(count).keys()], space = null }) => {
    const html = await read(file);
    const mark = `${file}:${html.indexOf(tag, html.indexOf('@for'))}`;
    const loop = html.indexOf('@for');

    return writePieceOrder(folder, {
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
    const { reason } = await pull('elements/filter/filter.html', '<label>', { count: 3, from: 2, to: 0 });
    const names = [...(await read('pages/start/page.component.ts')).matchAll(/name: '([^']+)'/gu)].map(
      ([, one]) => one,
    );
    assert.equal(!reason, isWritten);
    assert.deepEqual(names, isWritten ? ['Preis', 'Holz', 'Maß'] : ['Holz', 'Maß', 'Preis']);
  });

const UNCLEAR = {
  'a computed list': ["liste = computed(() => ['a', 'b', 'c'].toSorted());", 'liste()'],
  'a sorted list': ["liste = ['a', 'b', 'c'];", 'liste.toSorted()'],
  'a list the class changes': ["liste = signal(['a', 'b', 'c']); um() { this.liste.update((all) => all); }", 'liste()'],
  'a list with rows from elsewhere': ["liste = ['a', ...MEHR, 'c'];", 'liste'],
  'a list that shows fewer rows than it has': ["liste = ['a', 'b', 'c', 'd'];", 'liste'],
  'a data set': ["liste = injectStudioRows('liste');", 'liste()'],
};
for (const [what, [member, read]] of Object.entries(UNCLEAR))
  test(`${what} stays as it is and goes to the agent`, async (t) => {
    const source = `export class Teil { ${member} }`;
    const product = await productOf(t, {
      'pages/start/page.html': '<section studio-element-teil data-section="teil" data-name="Teil"></section>',
      ...element('teil', `@for (one of ${read}; track $index) {<p>{{ one }}</p>}`, source),
    });
    const { reason } = await product.pull('elements/teil/teil.html', '<p>', { count: 3, from: 0, to: 1 });
    assert.match(reason, /Zeilen einer Schleife/u);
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
