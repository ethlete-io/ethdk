import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentTreeOf, flatComponentRowsOf, usedRowsOf } from '../src/app/component-tree.ts';
import { explorerSourcesOf } from '../src/app/explorer-sources.ts';
import { explorerOf } from '../src/app/explorer-tree.ts';
import { componentFramesOf } from '../src/app/sdk-screen.ts';
import { canvasOf, layoutAtOf } from '../src/app/shell-canvas.ts';

const part = (id, name, more) => ({ id, name, pages: ['start'], isPlaced: true, within: [], ...more });
const page = {
  split: true,
  component: { file: '/p/page.component.ts' },
  sections: [
    { id: 'kopf', name: 'Kopf' },
    { id: 'liste', name: 'Liste' },
  ],
  components: [
    part('karte', 'Karte', {
      elements: ['liste'],
      places: [['liste', [], [0], 2]],
      alone: { desktop: 'k-d', phone: 'k-p' },
    }),
    part('punkt', 'Punkt', { isPlaced: false, within: ['karte'] }),
  ],
};
const adopted = { id: 'a', round: 1, name: 'Ruhig' };
const design = {
  key: 'p',
  pageId: 'start',
  step: 'startseite',
  adopted,
  colors: null,
  typography: null,
  spacing: null,
  icons: null,
  iconSvgs: {},
  logo: null,
  logoSvgs: {},
  rounds: [{ number: 1, note: null, replies: [], directions: [adopted, { id: 'b', name: 'Laut' }] }],
  layoutRounds: [],
  sectionRounds: [],
  adoptedUpTo: {},
  dataSets: [{ id: 'preise', name: 'Preise', uses: [{ page: 'start' }] }],
  principles: ['Kurze Wege'],
  page,
  pages: [{ id: 'start', name: 'Startseite', page }],
};
const componentTree = componentTreeOf(design.pages);
const explorer = explorerOf('startseite', design);
const [karte] = componentTree;
const use = { value: 'kopf>titel', label: 'Titel', children: [] };
const outlineTree = [
  { value: 'kopf', label: 'Kopf', disabled: false, children: [use] },
  { value: 'liste', label: 'Liste', disabled: false, children: [] },
];

const readsOf = (state) => Object.fromEntries(Object.entries(state).map(([name, value]) => [name, () => value]));
const explorerInput = (state = {}) =>
  readsOf({
    selectedNode: 'startseite',
    chat: design,
    board: null,
    componentRowValue: null,
    foldedByHand: new Map(),
    markedSection: null,
    explorer,
    shownPage: explorer.flatMap(({ nodes }) => nodes).find(({ step }) => step === 'startseite'),
    outlineTree,
    outlineValue: null,
    aloneSdkRow: null,
    componentTree,
    componentRows: flatComponentRowsOf(componentTree),
    usedRows: [],
    ...state,
  });
const rowsIn = (source, parent = null) =>
  source.loadChildren(parent).map((row) => (row.isLeaf ? row.label : [row.label, ...rowsIn(source, row)]));
const groupsOf = (state) =>
  Object.fromEntries(
    explorerSourcesOf(explorerInput(state)).map(({ id, source, value, expanded }) => [
      id,
      { rows: rowsIn(source), value, expanded },
    ]),
  );
const marksOf = (state) =>
  Object.fromEntries(
    Object.entries(groupsOf(state)).flatMap(([id, { value }]) => (value === null ? [] : [[id, value]])),
  );

const layoutInput = (state = {}) => {
  const step = state.step ?? 'startseite';

  return readsOf({
    canvasState: canvasOf(state.design ?? design, { step, roundSection: null, roundComponent: null, askedAt: null }),
    aloneSdkRow: null,
    sdkFrames: null,
    design,
    heights: {},
    aloneComponent: null,
    aloneFrames: null,
    pageTrial: {},
    expanded: new Set(),
    markedSection: null,
    step,
    adoptedUpTo: null,
    ...state,
  });
};
const framesOf = (state) => layoutAtOf(layoutInput(state))(1).frames.map(({ id }) => id);

test('the explorer lists the rows of every group and opens the components that hold others', () => {
  const group = (rows, value = null, expanded = []) => ({ rows, value, expanded });

  assert.deepEqual(groupsOf({ usedRows: usedRowsOf(design.pages, { kind: 'product', id: 'karte' }) }), {
    foundations: group(['Richtung', 'Logo', 'Farben', 'Schrift', 'Abstände', 'Icons']),
    pages: group(['Startseite'], 'startseite'),
    komponenten: group([['Karte', 'Punkt']], null, [karte.value]),
    daten: group(['Preise']),
    grundsaetze: group(['Kurze Wege']),
    aufbau: group([['Kopf', 'Titel'], 'Liste']),
    verwendet: group(['Startseite · Liste']),
  });
  assert.deepEqual(groupsOf({ foldedByHand: new Map([[karte.value, false]]) }).komponenten.expanded, []);
});

test('one explorer group holds the marked row: the step, the section, the component or the board item', () => {
  assert.deepEqual(marksOf({ selectedNode: 'farben' }), { foundations: 'farben' });
  assert.deepEqual(marksOf({ markedSection: 'liste', outlineValue: 'liste' }), { aufbau: 'liste' });
  assert.deepEqual(marksOf({ componentRowValue: karte.value }), { komponenten: karte.value });
  assert.deepEqual(marksOf({ board: { view: 'daten', id: 'preise' } }), { daten: 'board:daten/preise' });
});

test('the canvas shows the page, the open component alone, or the rounds of a step', () => {
  const [{ id, name }] = page.components;

  assert.deepEqual(framesOf(), ['page:desktop', 'page:phone']);
  const aloneFrames = componentFramesOf(design.pages, { id, pickedId: id, openPageId: 'start', drawn: {} });
  assert.deepEqual(framesOf({ aloneComponent: { id, pickedId: id, name }, aloneFrames }), [
    'component-karte:desktop',
    'component-karte:phone',
  ]);
  assert.deepEqual(framesOf({ step: 'richtung', adoptedUpTo: 1 }), ['current']);
  assert.deepEqual(framesOf({ step: 'startseite', design: { ...design, page: null, adopted: null } }), [
    'r1:a:desktop',
    'r1:a:phone',
    'r1:b:desktop',
    'r1:b:phone',
  ]);
});
