import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repeatedClickTargetsOf } from './click-targets.mts';
import { type DirectionFacts, runReadyChecks } from './ready-checks.mts';
import {
  ownSectionsOf,
  partBlocksOf,
  repeatedItemHintsOf,
  repeatedItemsOf,
  sectionHeadsOf,
  subSketchCandidatesOf,
} from './sub-sketch-candidates.mts';

const componentOf = (template: string, styles = '') =>
  `@Component({ selector: 'et-x', template: \`${template}\`, styles: \`${styles}\` })\nexport class X {}\n`;

const richOf = (template: string, styles = '') =>
  repeatedItemsOf(componentOf(template, styles))
    .filter(({ rich }) => rich)
    .map(({ name }) => name);

test('a card and an entry repeated in a loop are rich items', () => {
  assert.deepEqual(
    richOf(
      '<section class="wrap"><div class="tile-grid">@for (t of tiles; track t.id) {' +
        '<a class="tile" href="/x"><img [src]="t.img" alt="" /><div class="tile-body"><h3>{{ t.title }}</h3>' +
        '<p>{{ t.text }}</p></div></a>}</div>' +
        '<div class="question-list">@for (q of questions; track q.q) {<details><summary>{{ q.q }}</summary>' +
        '<p>{{ q.a }}</p></details>}</div></section>',
      '.tile { display: block; }',
    ),
    ['tile', 'question-entry'],
  );
});

test('three same-shaped siblings written by hand are an item, two or differing shapes are not', () => {
  const link = (label: string) => `<a href="#${label}"><i etIcon="app-a-icon"></i> ${label}</a>`;

  assert.deepEqual(richOf(`<nav class="jump">${link('one')}${link('two')}${link('three')}</nav>`), ['nav-item']);
  assert.deepEqual(richOf(`<nav class="jump">${link('one')}${link('two')}</nav>`), []);
  assert.deepEqual(
    richOf(
      '<div class="sec"><h2>A</h2><p>a</p></div><div class="sec"><h2>B</h2><p>b</p><p>c</p></div>' +
        '<div class="sec"><h2>C</h2></div>',
    ),
    [],
  );
});

test('plain text links, single elements, label rows, groups and SDK buttons are no rich item', () => {
  const items = repeatedItemsOf(
    componentOf(
      '<nav>@for (l of links; track l) {<a [href]="l.href">{{ l.label }}</a>}</nav>' +
        '<div class="photos">@for (p of photos; track p) {<img [src]="p" alt="" />}</div>' +
        '<dl>@for (h of hours; track h) {<div><dt>{{ h.days }}</dt><dd>{{ h.time }}</dd></div>}</dl>' +
        '@for (g of groups; track g) {<div class="group"><h3>{{ g.title }}</h3>@for (i of g.items; track i) {<span>{{ i }}</span>}</div>}' +
        '<div class="actions"><a et-button href="/a"><i etIcon="a"></i> A</a><a et-button href="/b"><i etIcon="b"></i> B</a>' +
        '<a et-button href="/c"><i etIcon="c"></i> C</a></div>',
    ),
  );

  assert.deepEqual(
    items.filter(({ rich }) => rich),
    [],
  );
  assert.equal(items.find(({ name }) => name === 'nav-item')?.signature, 'nav>a[text]');
});

test('a hand-written link list and a looped one share a signature', () => {
  const looped = repeatedItemsOf(componentOf('<nav>@for (l of links; track l) {<a [href]="l">{{ l }}</a>}</nav>'));
  const hand = repeatedItemsOf(
    componentOf('<footer><nav><a href="/a">A</a><a href="/b">B</a><a href="/c">C</a></nav></footer>'),
  );

  assert.equal(looped[0]?.signature, hand[0]?.signature);
});

test('ready names a rich repeated item as its own part and a link list two parts repeat as a shared part', () => {
  const createSub = 'create --product app-a --parent components-teaser --layer components';
  const teaser = componentOf(
    '<div class="tile-grid">@for (t of tiles; track t.id) {<a class="tile" href="/x"><img [src]="t.img" alt="" />' +
      '<h3>{{ t.title }}</h3></a>}</div><nav>@for (l of links; track l) {<a [href]="l">{{ l }}</a>}</nav>',
    '.tile { display: block; }',
  );
  const footer = componentOf('<nav><a href="/a">A</a><a href="/b">B</a><a href="/c">C</a></nav>');

  assert.deepEqual(
    repeatedItemHintsOf([{ key: 'a', source: teaser }], {
      known: new Set(),
      createSub,
      others: [{ part: 'components/footer', source: footer }],
    }),
    [
      'Wiederholter Eintrag mit eigenem Inhalt: tile (a: in @for; Bild, Überschrift) - Kandidat für ein eigenes Teil: ' +
        `${createSub} --name tile; dieses Teil nutzt es dann für jeden Eintrag.`,
      'Gleicher Eintrag in mehreren Teilen: nav-item (a: in @for; Text; auch in components/footer) - Kandidat für ein ' +
        'gemeinsames Teil: create --product app-a --layer components --name nav-item; alle diese Teile nutzen es dann.',
    ],
  );
  assert.deepEqual(
    repeatedItemHintsOf([{ key: 'a', source: teaser }], { known: new Set(['tile']), createSub, others: [] }),
    [],
    'a merged item and a link list no other part repeats are no candidate',
  );
});

test('ready hints a rich looped item and a link list a merged part repeats, without blocking', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repeated-items-'));
  const footerFile = join(dir, 'footer.component.ts');
  writeFileSync(footerFile, componentOf('<nav><a href="/a">A</a><a href="/b">B</a><a href="/c">C</a></nav>'));
  const direction: DirectionFacts = {
    key: 'a',
    where: 'sketch/a/direction.component.ts',
    source: componentOf(
      '<section class="teaser"><div class="tile-grid">@for (t of tiles; track t.id) {<a class="tile" href="/x">' +
        '<img [src]="t.img" alt="" /><h3>{{ t.title }}</h3></a>}</div>' +
        '<nav>@for (l of links; track l) {<a [href]="l">{{ l }}</a>}</nav></section>',
      '.tile { display: block; }',
    ),
    css: [],
    typeError: undefined,
    templateErrors: [],
    unusedImports: [],
    layout: [],
    switchFailures: [],
    switchKeys: [],
    tokens: { undefinedVars: [], channelVars: [] },
  };

  try {
    const findings = runReadyChecks([direction], {
      mergedParts: [{ part: 'components/footer', file: footerFile, importPath: '', exports: [] }],
      productHasSpacing: true,
      productHasTheme: true,
      piece: null,
      part: 'components/teaser',
      subSketch: { isPage: false, known: new Set(), createSub: 'create --product app-a --parent components-teaser' },
    }).filter(({ message }) => message.includes('Kandidat für ein'));

    assert.deepEqual(
      findings.map(({ message, severity }) => `${severity}: ${message.split(' - ')[0]}`),
      [
        'hint: Wiederholter Eintrag mit eigenem Inhalt: tile (a: in @for; Bild, Überschrift)',
        'hint: Gleicher Eintrag in mehreren Teilen: nav-item (a: in @for; Text; auch in components/footer)',
      ],
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const BUNDLE =
  '<section class="wrap"><div class="intro"><span class="label">Topic</span><h2>Heading</h2><p>Lead</p></div>' +
  '<p class="remark" etProvideSurface="card"><strong>Note:</strong> Some longer remark text.</p>' +
  '@for (c of cards; track c.id) {<article class="card"><h3>{{ c.title }}</h3><p>{{ c.text }}</p></article>}' +
  '<div class="actions"><a et-button href="/one">One</a><a et-button href="/two">Two</a></div></section>';

test('a part bundling a head, a boxed notice, a loop and a button row names each block, two kinds do not', () => {
  assert.deepEqual(
    partBlocksOf(componentOf(BUNDLE)).map(({ kind, name }) => `${kind}:${name}`),
    ['head:section-head', 'notice:notice', 'collection:card-list', 'buttons:button-row'],
  );
  assert.deepEqual(
    partBlocksOf(
      componentOf(
        '<section><div class="intro"><span>Topic</span><h2>Heading</h2></div>' +
          '<ul>@for (c of cards; track c) {<li>{{ c }}</li>}</ul></section>',
      ),
    ),
    [],
  );
  assert.deepEqual(
    partBlocksOf(
      componentOf(
        '<span class="for">x</span><h3>Name</h3><ul>@for (i of items; track i) {<li>{{ i }}</li>}</ul>' +
          '<div class="price"><strong>9 €</strong> <span>extra</span></div>',
      ),
    ),
    [],
    'a lone heading and a bold price are no head and no notice',
  );
});

test('an eyebrow over a section heading is a section head, unless it is a part, in a loop or over an h1', () => {
  assert.deepEqual(
    sectionHeadsOf(
      componentOf(
        '<section><div class="intro"><span>Topic</span><h2>A</h2></div><p class="label">B</p><h3>B</h3>' +
          '<header><span>Page</span><h1>Title</h1></header><div><app-a-eyebrow>C</app-a-eyebrow><h2>C</h2></div>' +
          '@for (x of xs; track x) {<div><span>D</span><h3>{{ x }}</h3></div>}</section>',
      ),
    ),
    [{ name: undefined }, { name: 'intro' }],
  );
});

test('ready names the blocks of a bundling part and a section head other merged parts write by hand', () => {
  const dir = mkdtempSync(join(tmpdir(), 'part-blocks-'));
  const otherFile = join(dir, 'other.component.ts');
  writeFileSync(
    otherFile,
    componentOf(
      '<section><div class="intro"><span class="label">Other</span><h2>Other heading</h2></div>' +
        '<ol>@for (s of steps; track s) {<li>{{ s }}</li>}</ol></section>',
    ),
  );
  const direction: DirectionFacts = {
    key: 'a',
    where: 'sketch/a/direction.component.ts',
    source: componentOf(BUNDLE),
    css: [],
    typeError: undefined,
    templateErrors: [],
    unusedImports: [],
    layout: [],
    switchFailures: [],
    switchKeys: [],
    tokens: { undefinedVars: [], channelVars: [] },
  };
  const hintsWith = (mergedParts: Parameters<typeof runReadyChecks>[1]['mergedParts']) =>
    runReadyChecks([direction], {
      mergedParts,
      productHasSpacing: true,
      productHasTheme: true,
      piece: null,
      part: 'components/offer',
      subSketch: {
        isPage: false,
        known: new Set(['offer']),
        createSub: 'create --product app-b --parent components-offer',
      },
    })
      .filter(({ message }) => /Blöcke|Abschnittskopf/u.test(message))
      .map(({ message, severity }) => `${severity}: ${message.split(' - ')[0]}`);

  try {
    assert.deepEqual(hintsWith([]), [
      'hint: Teil bündelt eigenständige Blöcke: section-head (a: .intro Abschnittskopf „Topic“, „Heading“)',
      'hint: Teil bündelt eigenständige Blöcke: notice (a: .remark Hinweisbox „Note: Some longer remark text.“)',
      'hint: Teil bündelt eigenständige Blöcke: card-list (a: .card in @for Raster/Liste)',
      'hint: Teil bündelt eigenständige Blöcke: button-row (a: .actions Knopfzeile „One“, „Two“)',
    ]);
    assert.deepEqual(hintsWith([{ part: 'components/steps', file: otherFile, importPath: '', exports: [] }]), [
      'hint: Gleicher Abschnittskopf von Hand in mehreren Teilen: intro (a: Eyebrow über Überschrift; auch in components/steps)',
      'hint: Teil bündelt eigenständige Blöcke: notice (a: .remark Hinweisbox „Note: Some longer remark text.“)',
      'hint: Teil bündelt eigenständige Blöcke: card-list (a: .card in @for Raster/Liste)',
      'hint: Teil bündelt eigenständige Blöcke: button-row (a: .actions Knopfzeile „One“, „Two“)',
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const fixtureOf = (name: string) => readFileSync(join(import.meta.dirname, 'fixtures', name), 'utf8');

test('a ready hint names a sub-part like the required sub-part, never from a utility class: hoerbar-7, radwerk-5', () => {
  const episodes = fixtureOf('hoerbar-episode-list.fixture.txt');
  const orders = fixtureOf('radwerk-orders-table-looped.fixture.txt');
  const names = (source: string) => repeatedItemsOf(source).map(({ name }) => name);

  assert.deepEqual(names(episodes), ['episode-item', 'placeholder-item']);
  assert.deepEqual(names(orders), ['column-header', 'row']);
  assert.ok(names(episodes).includes(repeatedClickTargetsOf(episodes)[0]?.block.replace('components/', '') ?? ''));
  assert.ok(names(orders).includes(repeatedClickTargetsOf(orders)[0]?.block.replace('components/', '') ?? ''));
});

test('a page block with only a utility class is named by its tag or its loop, not by the class', () => {
  const page = componentOf(
    '<et-x></et-x><section class="mt-4"><h2>Titel</h2><p>Text</p></section>' +
      '<div class="flex"><h3>A</h3><p>a</p></div><div class="flex"><h3>B</h3><p>b</p></div>',
  );

  assert.deepEqual(
    ownSectionsOf(page, new Set()).map(({ name }) => name),
    ['section', 'div', 'div'],
  );
  assert.deepEqual(subSketchCandidatesOf(page, { isPage: true, known: new Set() }), []);
});
