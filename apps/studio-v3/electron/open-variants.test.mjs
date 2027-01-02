import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { INITIAL, reduce } from '../src/app/chat-reduce.ts';
import { initialOpenRows, nextOpenRows, openValuesOf } from '../src/app/open-rows.ts';
import {
  isMessageOver,
  openRoundIn,
  pageRoundOfferOf,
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

test('a link to a page with open variants says how many wait, one in the singular', () => {
  const waiting = (count) => [
    { id: 'team', name: 'Unser Team', page: null, openRounds: [{ kind: 'page', targetId: 'team', number: 1, count }] },
  ];
  assert.equal(pageRoundOfferOf(waiting(1), 'team').text, 'Unser Team: 1 Variante steht zur Wahl');
  assert.equal(pageRoundOfferOf(waiting(3), 'team').text, 'Unser Team: 3 Varianten stehen zur Wahl');
  assert.equal(pageRoundOfferOf(waiting(3), 'start'), null);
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
  test(`${name}: the note leads to the round of its own message alone, and ends with it`, () => {
    const roundOf = (id, number) => ({ kind, targetId: id, number, count: 2 });
    const openedOf = ({ targetId: id, number }) => ({
      kind,
      targetId: id,
      number,
      pageId: kind === 'component' ? null : 'start',
    });
    const pagesWith = (...openRounds) => [{ id: 'start', name: 'Startseite', page: { sections: [] }, openRounds }];
    const actions = (state, ...all) => all.reduce((now, one) => reduce(now, { key: 'k', ...one }), state);
    const other = roundOf('anderes', 1);
    const drawn = roundOf(targetId, 1);
    const asked = { id: 'spaeter', name, section: null, messageId: 'y' };
    const pointerIn = ({ chats: { k } }, pages) =>
      studioPointerOf({ ...asked, isOver: isMessageOver(k, 'y') }, { ...k, pages });
    const inChat = { name, pageId: 'spaeter', round: null };

    const waiting = actions(
      INITIAL,
      { type: 'open', productId: 'p', step: 'startseite' },
      { type: 'sent', kind: 'user', id: 'x', text: 'X' },
      { type: 'delivered', ids: ['x'] },
      { type: 'sent', kind: 'user', id: 'y', text: 'Y' },
      { type: 'waiting', ids: ['y'] },
    );
    assert.deepEqual(pointerIn(waiting, pagesWith()), inChat);
    const working = actions(
      waiting,
      { type: 'rounds-opened', ids: ['x'], rounds: [openedOf(other)] },
      { type: 'delivered', ids: ['y'] },
    );
    assert.deepEqual(pointerIn(working, pagesWith(other)), inChat, 'the round of the message before is not its own');
    const over = actions(
      working,
      { type: 'rounds-opened', ids: ['y'], rounds: [openedOf(drawn)] },
      { type: 'busy', busy: false },
    );
    assert.deepEqual(pointerIn(over, pagesWith(other, drawn)), { name, pageId: 'start', round: drawn });
    assert.equal(pointerIn(over, pagesWith(other, roundOf('spaeteres', 1))), null, 'settled');
    assert.equal(pointerIn(actions(waiting, { type: 'taken-back', ids: ['y'] }), pagesWith(other)), null);
    const held = actions(
      INITIAL,
      { type: 'open', productId: 'p', step: 'startseite' },
      { type: 'sent', kind: 'user', id: 'y', text: 'Y', held: true },
      { type: 'busy', busy: false },
    );
    assert.deepEqual(pointerIn(held, pagesWith(other)), inChat, 'a message that waits for its files is not over');
  });
