import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markReduce } from '../src/app/shell-mark.ts';

const page = { key: 'p', pageId: 'start' };
const section = { ...page, section: 'liste', components: [{ id: 'karte', at: 0 }] };
const component = { ...page, id: 'karte', renamesBefore: 0 };
const node = { key: 'p', current: 'startseite', step: 'startseite' };
const full = {
  place: section,
  shownSection: section,
  selection: { id: 'page:desktop', label: 'Seite', step: 'startseite' },
  seen: [{ kind: 'section', targetId: 'liste', number: 1 }],
  nodePick: { key: 'p', current: 'startseite', step: 'farben' },
  board: { view: 'daten', id: 'preise' },
  outlinePick: { section: 'startseite/liste', value: 'aufbau:startseite/liste>titel' },
  componentRowPick: 'komponente:karte',
  replacing: { key: 'p', section: 'liste' },
};
const variantOf = (kind) => ({ id: 'v', label: 'A', variant: { round: 1, id: 'a', label: 'A', kind, targetId: 'x' } });

const reduced = ({ place, shownSection, selection, seen, ...picks }, event) => {
  const state = markReduce({ canvas: { place, shownSection, selection, seen }, picks }, event);

  return { ...state.canvas, ...state.picks };
};

const rows = [
  [{ type: 'projectChanged' }, { place: null, shownSection: null, selection: null, nodePick: null }],
  [{ type: 'productStarted' }, { selection: null, board: null }],
  [
    { type: 'productSelected', node },
    { selection: null, board: null, nodePick: node },
  ],
  [
    { type: 'productSelected', node: null },
    { selection: null, board: null, nodePick: null },
  ],
  [{ type: 'deviceShown', keepsOutlinePick: true }, {}],
  [
    { type: 'deviceShown', place: null, keepsOutlinePick: false },
    { place: null, outlinePick: null },
  ],
  [{ type: 'rowPicked' }, { outlinePick: null }],
  [{ type: 'boardShown', board: { view: 'bilder', id: 'b' } }, { board: { view: 'bilder', id: 'b' } }],
  [{ type: 'boardShown', board: null }, { board: null }],
  [
    { type: 'placeOpened', place: component, node },
    { place: component, shownSection: null, selection: null, board: null, nodePick: node },
  ],
  [{ type: 'pageOpened' }, { place: null, selection: null, board: null }],
  [
    { type: 'pageOpened', node },
    { place: null, selection: null, board: null, nodePick: node },
  ],
  [{ type: 'outlineRowMarked', row: { section: 's', value: 'w' } }, { outlinePick: { section: 's', value: 'w' } }],
  [{ type: 'componentRowPicked', value: 'komponente:punkt' }, { componentRowPick: 'komponente:punkt' }],
  [{ type: 'usesMarked', used: { key: 'u' } }, { place: { ...section, used: { key: 'u' } } }],
  [
    { type: 'sectionPicked', place: { ...page, section: 'kopf' } },
    {
      place: { ...page, section: 'kopf' },
      selection: null,
      outlinePick: null,
      replacing: null,
    },
  ],
  [
    { type: 'sectionPicked', place: { ...page, section: 'kopf' }, selection: { id: 'page-drawing-a', label: 'A' } },
    {
      place: { ...page, section: 'kopf' },
      selection: { id: 'page-drawing-a', label: 'A' },
      outlinePick: null,
      replacing: null,
    },
  ],
  [
    { type: 'placeMarked', place: null },
    { place: null, selection: null },
  ],
  [
    { type: 'pageOpened', node: { ...node, step: 'farben' } },
    { place: null, shownSection: null, selection: null, board: null, nodePick: { ...node, step: 'farben' } },
  ],
  [{ type: 'pageRoundsOpened' }, { shownSection: null }],
  [
    { type: 'variantChosen', selection: null, changeMode: true },
    { place: null, selection: null },
  ],
  [{ type: 'variantChosen', selection: null, changeMode: false }, { selection: null }],
  [{ type: 'variantChosen', selection: variantOf('section'), changeMode: true }, { selection: variantOf('section') }],
  ...[null, 'page', 'new'].map((kind) => [
    { type: 'variantChosen', selection: variantOf(kind), changeMode: true },
    { place: null, selection: variantOf(kind) },
  ]),
  [{ type: 'selectionCleared' }, { selection: null }],
  [{ type: 'escaped' }, { selection: null, replacing: null }],
  [
    { type: 'escaped', place: null },
    { place: null, selection: null, replacing: null },
  ],
  [{ type: 'replaceStarted', replacing: { key: 'p', section: 'kopf' } }, { replacing: { key: 'p', section: 'kopf' } }],
  [{ type: 'replaceEnded' }, { replacing: null }],
];

test('each event changes only its own fields of what is marked', () => {
  for (const [event, changed] of rows)
    assert.deepEqual(reduced(full, event), { ...full, ...changed }, JSON.stringify(event));
});

test('an open component has no marked uses and stays open when the selection is taken back', () => {
  const open = { ...full, place: component };

  assert.deepEqual(reduced(open, { type: 'usesMarked', used: { key: 'u' } }), open);
  assert.deepEqual(reduced(open, { type: 'variantChosen', selection: null, changeMode: true }), {
    ...open,
    selection: null,
  });
});

test('Escape leaves the section first and then the condition it is marked in', () => {
  const selection = { id: 'page-drawing-a', label: 'A' };
  const inCondition = { ...full, selection };
  const once = reduced(inCondition, { type: 'escaped', place: null });

  assert.deepEqual(once, { ...inCondition, place: null, replacing: null });
  assert.deepEqual(reduced(once, { type: 'escaped' }), { ...once, selection: null });
});

test('a variant of the rounds still shown marks their section again', () => {
  const cleared = { ...full, place: null };

  assert.deepEqual(reduced(cleared, { type: 'variantChosen', selection: variantOf('section'), changeMode: true }), {
    ...full,
    selection: variantOf('section'),
  });
});

test('a marked section shows its own rounds, one without rounds leaves the shown ones', () => {
  const kopf = { ...page, section: 'kopf' };
  const mark = (place, state = full) => reduced(state, { type: 'sectionPicked', place });
  const seen = [...full.seen, { kind: 'section', targetId: 'kopf', number: 1 }];

  assert.equal(mark(kopf).shownSection, section);
  assert.equal(mark(kopf, { ...full, seen }).shownSection, kopf);
  assert.equal(mark(kopf, { ...full, seen: [{ ...seen[1], kind: 'component' }] }).shownSection, section);
});

test('a variant chosen while another section is marked marks its own section', () => {
  const elsewhere = { ...full, place: { ...page, section: 'kopf' } };
  const chosen = { type: 'variantChosen', selection: variantOf('section'), changeMode: true };

  assert.equal(reduced(elsewhere, chosen).place, section);
  assert.equal(reduced({ ...full, place: component, shownSection: null }, chosen).place, component);
});
