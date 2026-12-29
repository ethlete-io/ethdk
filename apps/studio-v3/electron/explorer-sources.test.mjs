import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentTreeOf, flatComponentRowsOf, usedRowsOf } from '../src/app/component-tree.ts';
import { explorerSourcesOf } from '../src/app/explorer-sources.ts';
import { explorerOf } from '../src/app/explorer-tree.ts';
import { componentFramesOf } from '../src/app/sdk-screen.ts';
import { canvasOf, layoutAtOf } from '../src/app/shell-canvas.ts';

const part = (id, name, more) => ({ id, name, pages: ['start'], chains: [[]], ...more });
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
    part('punkt', 'Punkt', { chains: [[{ kind: 'product', id: 'karte' }]] }),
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
    selectedId: null,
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

  const reads = readsOf({
    canvasState: canvasOf(state.design ?? design, { step, roundSection: null, roundComponent: null, askedAt: null }),
    aloneSdkRow: null,
    sdkFrames: null,
    sdkDrawn: null,
    design,
    heights: {},
    aloneComponent: null,
    aloneFrames: null,
    measureFrame: null,
    placelessFrame: null,
    repeatedErrors: null,
    pageTrial: {},
    expanded: new Set(),
    markedSection: null,
    step,
    adoptedUpTo: null,
    ...state,
  });

  return { ...reads, labelWidthOf: () => 0 };
};
const framesOf = (state) => layoutAtOf(layoutInput(state))(1).frames.map(({ id }) => id);

test('the explorer lists the rows of every group and opens the components that hold others', () => {
  const group = (rows, value = null, expanded = []) => ({ rows, value, expanded });

  assert.deepEqual(groupsOf({ usedRows: usedRowsOf(design.pages, { kind: 'product', id: 'karte' }) }), {
    foundations: group(['Logo', 'Farben', 'Schrift', 'Abstände', 'Icons']),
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

const LAYOUT_ROUND = {
  number: 1,
  note: null,
  replies: [],
  variants: ['a', 'b'].map((id) => ({ id, name: id, page })),
};

test('the canvas shows the page, the open component alone, or the rounds of a step', () => {
  const [{ id, name }] = page.components;

  assert.deepEqual(framesOf(), ['page:desktop', 'page:phone']);
  const aloneFrames = componentFramesOf(design.pages, { id, pickedId: id, openPageId: 'start' });
  assert.deepEqual(framesOf({ aloneComponent: { id, pickedId: id, name }, aloneFrames }), [
    'component-karte:desktop',
    'component-karte:phone',
  ]);
  assert.deepEqual(
    framesOf({ step: 'startseite', design: { ...design, page: null, adopted: null, layoutRounds: [LAYOUT_ROUND] } }),
    ['r1:a:desktop', 'r1:a:phone', 'r1:b:desktop', 'r1:b:phone'],
  );
});

test('a round of a component shows only the component when it was asked for in its own view, else the whole page', () => {
  const [{ id }] = page.components;
  const file = '/p/a.page.component.ts';
  const places = { desktop: { top: 900, bottom: 1000 }, phone: { top: 900, bottom: 1000 } };
  const sectionRounds = [
    {
      section: id,
      component: true,
      number: 1,
      replies: [],
      alternatives: [{ id: 'a', name: 'A', recommended: true, places, component: { file, unknownElements: [] } }],
    },
  ];
  const ids = ['desktop', 'phone'].map((device) => `component:${id}:r1:a:${device}`);
  const heights = {
    'page:desktop': 4000,
    'page:phone': 5000,
    ...Object.fromEntries(
      ids.flatMap((frame, index) => [
        [frame, [1200, 1900][index]],
        [`${frame}:width`, 300],
      ]),
    ),
  };
  const variantsOf = (isOwnView, { alone = page.components[0].alone, from = 'start' } = {}) => {
    const shown = { ...page, components: [{ ...page.components[0], alone }] };
    const state = { ...design, page: shown, sectionRounds };
    const frameOf = (device) => alone[device] && { id: 'x', key: 'k', pageId: from, page: shown, alone: alone[device] };
    const canvasState = canvasOf(state, {
      step: 'startseite',
      roundSection: null,
      roundComponent: id,
      ownView: isOwnView ? Object.fromEntries(['desktop', 'phone'].map((device) => [device, frameOf(device)])) : null,
      askedAt: null,
    });

    return layoutAtOf(layoutInput({ canvasState, heights }))(1)
      .frames.filter(({ round }) => round === 1)
      .map((frame) => ({
        id: frame.id,
        file: frame.page.component.file,
        alone: frame.page.alone,
        w: frame.w,
        h: frame.h,
        section: frame.section,
        place: frame.place,
      }));
  };

  assert.deepEqual(variantsOf(true), [
    { id: ids[0], file, alone: 'k-d', w: 300, h: 1200, section: undefined, place: undefined },
    { id: ids[1], file, alone: 'k-p', w: 300, h: 1900, section: undefined, place: undefined },
  ]);
  assert.deepEqual(
    variantsOf(true, { alone: { desktop: null, phone: 'k-p' } }).map((frame) => frame.id),
    [ids[1]],
  );
  const drawn = { file: '/p/a.drawing.karte.page.component.ts', unknownElements: [] };
  sectionRounds[0].alternatives[0].drawn = drawn;
  assert.deepEqual(
    variantsOf(true, { from: 'kontakt' }).map((frame) => [frame.file, frame.alone]),
    ids.map(() => [drawn.file, 'data-drawing']),
  );
  delete sectionRounds[0].alternatives[0].drawn;
  assert.deepEqual(variantsOf(false), [
    { id: ids[0], file, alone: undefined, w: 1280, h: 800, section: 'liste', place: places.desktop },
    { id: ids[1], file, alone: undefined, w: 390, h: 844, section: 'liste', place: places.phone },
  ]);
});

test('a page unfolds into its drawings in their order; the mark stands on the page again once a drawing is gone', () => {
  const drawn = (names) =>
    explorer.map((entry) => ({
      ...entry,
      nodes: entry.nodes.map((node) =>
        node.step === 'startseite'
          ? { ...node, drawings: names.map((name) => ({ id: name.toLowerCase(), name })) }
          : node,
      ),
    }));
  const pageOf = (names, state) => groupsOf({ explorer: drawn(names), ...state }).pages;
  const plain = groupsOf({}).pages;
  const shown = pageOf(['Zu', 'Auf'], { selectedId: 'page-drawing-auf', foldedByHand: new Map([[plain.value, true]]) });
  assert.ok(shown.rows.some((row) => Array.isArray(row) && row.slice(1).join() === 'Zu,Auf'));
  assert.deepEqual(shown.expanded, [plain.value]);
  assert.match(shown.value, /\/auf$/u);
  assert.equal(pageOf(['Zu'], { selectedId: 'page-drawing-auf' }).value, plain.value);
});
