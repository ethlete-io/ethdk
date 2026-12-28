import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { initialOpenRows, nextOpenRows, openValuesOf } from '../src/app/open-rows.ts';
import {
  openRoundIn,
  openRoundKeysOf,
  roundsElsewhereOf,
  studioPointerOf,
  variantsValueOf,
  withVariantRowsOf,
} from '../src/app/open-variants.ts';
import { adoptOption } from './adopt.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { startStateOf } from './product-state.mjs';

const SECOND = {
  'pages/zweite/page.json': JSON.stringify({ free: true, split: true, name: 'Zweite' }),
  'pages/zweite/content.html': '<section data-section="dort" data-name="Dort"><h1>Dort</h1></section>',
  'pages/zweite/content.css': '',
};
const alternative = (id) => ({
  [`${id}.html`]: `<h2>Weg ${id}</h2>`,
  [`${id}.css`]: '',
  [`${id}.json`]: JSON.stringify({ name: id.toUpperCase(), why: 'Weil.' }),
});

test('each page lists the newest open round of its parts, until it is settled', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-open-rounds-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const product = join(dir, '.ethlete/design/produkt-a');
  await writeSplitPage(product, SECOND);
  const round = async (folder, ids) => {
    await mkdir(join(product, folder), { recursive: true });
    for (const id of ids)
      for (const [file, text] of Object.entries(alternative(id))) await writeFile(join(product, folder, file), text);
  };
  const openOf = async (pageId) =>
    Object.fromEntries((await startStateOf(product, { pageId })).pages.map(({ id, openRounds }) => [id, openRounds]));

  assert.deepEqual(await openOf('start'), { start: [], zweite: [] });

  await round('pages/start/liste-round-1', ['a', 'b']);
  const first = { kind: 'section', targetId: 'liste', number: 1, count: 2 };
  assert.deepEqual(await openOf('start'), { start: [first], zweite: [] });
  assert.deepEqual(await openOf('zweite'), { start: [first], zweite: [] }, 'also while another page is shown');

  await round('pages/start/liste-round-2', ['a', 'b', 'c']);
  assert.deepEqual((await openOf('start')).start, [{ ...first, number: 2, count: 3 }], 'the newer round replaces it');

  await adoptOption(product, { step: 'startseite', round: 2, id: 'a', section: 'liste' });
  assert.deepEqual((await openOf('start')).start, []);
});

const row = (value, children = [], more = {}) => ({ value, label: value, disabled: false, children, ...more });
const roundOf = (kind, targetId, count = 2) => ({ kind, targetId, number: 1, count });
const treeOf = (rows) => rows.map(({ label, children }) => (children.length ? [label, treeOf(children)] : label));
const rowsWith = (rows, rounds, alone = null) =>
  withVariantRowsOf(rows, {
    rounds,
    alone,
    nameOf: ({ targetId }) => `Name ${targetId}`,
    sectionValueOf: (id) => `section:${id}`,
  });

const PRODUCTS = [
  {
    section: 'preise',
    component: 'zeile',
    rows: [row('section:preise', [row('liste', [row('z', [], { component: 'zeile' })])])],
  },
  {
    section: 'plan',
    component: 'halle',
    rows: [row('section:kopf'), row('section:plan', [row('h', [], { component: 'halle' })])],
  },
];

for (const { section, component, rows } of PRODUCTS) {
  test(`the row stands under its part, else first (${section})`, () => {
    const at = rowsWith(rows, [roundOf('section', section), roundOf('component', component, 1)]);
    const part = at.find(({ value }) => value === `section:${section}`);
    assert.equal(part.children[0].label, '2 Varianten');
    assert.match(JSON.stringify(treeOf(part.children)), /\["(z|h)",\["1 Variante"\]\]/u);

    const whole = rowsWith(rows, [
      roundOf('page', 'start', 3),
      roundOf('new', 'new-sections'),
      roundOf('section', 'fort'),
    ]);
    assert.deepEqual(
      whole.slice(0, 3).map(({ label }) => label),
      ['3 Varianten', '2 neue Abschnitte', 'Name fort: 2 Varianten'],
    );
    assert.deepEqual(whole.slice(3), rows);
    assert.deepEqual(
      rowsWith([], [roundOf('page', 'neu')]).map(({ label }) => label),
      ['2 Varianten'],
      'a page nobody picked has only this row',
    );
    assert.deepEqual(
      rowsWith([row('x')], [roundOf('section', section), roundOf('component', component)], component).map(
        ({ label }) => label,
      ),
      ['2 Varianten', 'x'],
      'the component opened alone shows only its own',
    );
  });

  test(`the way to a new row opens, and stays closed once closed by hand (${section})`, () => {
    const rounds = [roundOf('component', component)];
    const source = { scope: 's', component: null, rows, value: null };
    const closed = nextOpenRows(source, undefined);
    const withRow = rowsWith(rows, rounds);
    const next = { ...source, rows: withRow };
    const state = nextOpenRows(next, { source, value: closed ?? initialOpenRows() });
    const open = openValuesOf(state, withRow);
    assert.ok(open.includes(`section:${section}`));

    const byHand = { ...state, closedByHand: new Set([`section:${section}`]) };
    const later = nextOpenRows({ ...next }, { source: next, value: byHand });
    assert.ok(!openValuesOf(later, withRow).includes(`section:${section}`));
    assert.equal(openRoundIn(rounds, variantsValueOf(rounds[0])), rounds[0]);
  });
}

const pageOf = (id, openRounds, page = {}) => ({ id, name: `Seite ${id}`, page, openRounds });

for (const { section, component } of PRODUCTS) {
  test(`only a round nobody sees on the shown page is told, a component once (${section})`, () => {
    const named = { sections: [{ id: section, name: 'Teil' }], components: [{ id: component, name: 'Stück' }] };
    const pages = [
      pageOf('start', [roundOf('section', section), { ...roundOf('section', 'kopf'), isShared: true }], named),
      pageOf('b', [roundOf('section', section), roundOf('component', component, 1)], named),
      pageOf('c', [roundOf('component', component, 1), roundOf('new', 'new-sections', 1), roundOf('page', 'c', 3)]),
    ];
    const told = (shown) => roundsElsewhereOf(pages, shown).map(({ pageId, text }) => [pageId, text]);
    const ofC = [
      ['c', '„Seite c“: 1 neuer Abschnitt'],
      ['c', '„Seite c“: 3 Varianten'],
    ];

    assert.deepEqual(told('start'), [
      ['b', '„Teil“ auf „Seite b“: 2 Varianten'],
      ['b', '„Stück“ auf „Seite b“: 1 Variante'],
      ...ofC,
    ]);
    assert.deepEqual(told('b'), [['start', '„Teil“ auf „Seite start“: 2 Varianten'], ...ofC]);
  });
}

for (const [name, kind, targetId] of [
  ['Nach Halle filtern', 'section', 'bestand'],
  ['Aufmaß anfragen', 'component', 'knopf'],
])
  test(`${name}: what comes as no page of its own leads to its round, and the note ends once it is built`, () => {
    const roundOf = (id, number) => ({ kind, targetId: id, number, count: 2 });
    const pagesWith = (...openRounds) => [{ id: 'start', name: 'Startseite', page: { sections: [] }, openRounds }];
    const older = roundOf('anderes', 1);
    const asked = { id: 'spaeter', name, section: null, known: openRoundKeysOf(pagesWith(older)) };
    const drawn = roundOf(targetId, 1);
    assert.deepEqual(studioPointerOf(asked, pagesWith(older)), { name, pageId: 'spaeter', round: null });
    const answered = { ...asked, isAnswered: true };
    assert.deepEqual(studioPointerOf(answered, pagesWith(older, drawn)), { name, pageId: 'start', round: drawn });
    assert.equal(studioPointerOf(answered, pagesWith(older)), null);
  });
