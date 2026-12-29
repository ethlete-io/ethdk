import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openPinsOf, pageLayoutOf, pinPlaceOf, pinsOnCanvasOf } from '../src/app/canvas-layout.ts';
import { layoutAtOf } from '../src/app/shell-canvas.ts';
import { sdkLayoutOf } from '../src/app/sdk-layout.ts';
import {
  addComment,
  commentOf,
  draftsAgain,
  messageWithCommentsOf,
  readComments,
  sendDrafts,
  targetOf,
} from './comments.mjs';

const pinOf = (fields = {}) => ({
  id: 'pin',
  step: 'startseite',
  round: null,
  option: 'desktop',
  optionName: 'Desktop',
  section: 'Karte',
  componentId: 'karte',
  x: 40,
  y: 30,
  text: 'Größer',
  sentAt: null,
  afterRound: null,
  ...fields,
});

const page = { sections: [], free: { html: '', css: '' } };
const option = { id: 'seite', name: 'Seite', page };
const wholePage = pageLayoutOf({ option });
const aloneOf = (component) =>
  pageLayoutOf({ option, idBase: `component-${component?.id ?? 'top'}`, fit: true, component });
const shownOn = (layout, pins) => pinsOnCanvasOf(layout, { pins }).map(({ id }) => id);

test('a comment on a component shown alone stores it, and the agent hears the component', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'component-pins-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const [frame] = aloneOf({ id: 'karte', name: 'Karte' }).frames;
  const place = pinPlaceOf({ frame, sectionId: 'liste', sectionY: 12 });
  assert.deepEqual(place, { componentId: 'karte', width: 1280 });

  await addComment(folder, pinOf({ ...place, pageId: 'kontaktseite' }));
  const { comments, errors } = await readComments(folder);
  assert.deepEqual(errors, []);
  assert.equal(comments[0].componentId, 'karte');
  assert.deepEqual(targetOf(comments[0]), { kind: 'component', id: 'karte' });
  assert.match(
    messageWithCommentsOf('', comments),
    /, Seite kontaktseite, Komponente karte, Breite 1280, Bereich Karte, Punkt x 40/u,
  );
});

test('a comment beside a component names none', () => {
  const [frame] = wholePage.frames;
  assert.deepEqual(pinPlaceOf({ frame, sectionId: 'liste', sectionY: 12 }), {
    sectionId: 'liste',
    sectionY: 12,
    width: 1280,
  });
  assert.equal('componentId' in commentOf(pinOf({ componentId: undefined })), false);
  assert.doesNotMatch(messageWithCommentsOf('', [commentOf(pinOf({ componentId: undefined }))]), /Komponente/u);
});

test('a comment inside a component place on the page stores the component beside its section', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'component-pins-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const [frame] = wholePage.frames;
  const place = pinPlaceOf({ frame, componentId: 'karte', sectionId: 'liste', sectionY: 12 });
  assert.deepEqual(place, { componentId: 'karte', sectionId: 'liste', sectionY: 12, width: 1280 });

  await addComment(folder, pinOf({ ...place }));
  const { comments } = await readComments(folder);
  assert.deepEqual(targetOf(comments[0]), { kind: 'component', id: 'karte' });
  assert.match(
    messageWithCommentsOf('', comments),
    /, Komponente karte, Abschnitt liste, Breite 1280, Bereich Karte,/u,
  );
});

test('outside a section the page names no component, and a round keeps its own target', () => {
  const [frame] = wholePage.frames;
  assert.deepEqual(pinPlaceOf({ frame, componentId: 'karte', sectionId: null }), { width: 1280 });
  const round = { w: 1280, round: 2, kind: 'section', targetId: 'liste' };
  assert.deepEqual(pinPlaceOf({ frame: round, componentId: 'karte', sectionId: 'liste' }), {
    sectionId: 'liste',
    width: 1280,
  });
});

test('the pin of a component on a section shows on the page, not where the component stands alone', () => {
  const pins = [pinOf({ sectionId: 'liste' })];
  const withSection = pageLayoutOf({ option: { ...option, page: { ...page, sections: [{ id: 'liste' }] } } });

  assert.deepEqual(shownOn(withSection, pins), ['pin']);
  assert.deepEqual(shownOn(aloneOf({ id: 'karte', name: 'Karte' }), pins), []);
});

test('the pin of a component shows only where that component stands alone', () => {
  const pins = [pinOf(), pinOf({ id: 'on-page', componentId: undefined })];

  assert.deepEqual(shownOn(wholePage, pins), ['on-page']);
  assert.deepEqual(shownOn(aloneOf({ id: 'karte', name: 'Karte' }), pins), ['pin']);
  assert.deepEqual(shownOn(aloneOf({ id: 'zeile', name: 'Zeile' }), pins), []);
});

test('a component on two pages keeps one pin, on the page the comment was made on', () => {
  const pins = [pinOf(), pinOf({ id: 'further', pageId: 'kontaktseite' })];
  const alone = aloneOf({ id: 'karte', name: 'Karte' });
  const shownOf = (pageId) => shownOn(alone, openPinsOf(pins, { step: 'startseite', rounds: [], pageId }));

  assert.deepEqual(shownOf('start'), ['pin']);
  assert.deepEqual(shownOf('kontaktseite'), ['further']);
});

const sdkFrameOf = ({ pageId = 'start', sections = ['kopf'], at = 0 } = {}) => ({
  id: `sdk-teil-${at}-0:desktop`,
  pageId,
  device: 'desktop',
  places: sections.map((section) => ({ pageId, section, path: [{ file: 'pages/page.html', offset: at }] })),
  show: null,
});
const sdkLayoutIn = (fields, ...frames) =>
  sdkLayoutOf({
    part: { id: 'teil', name: 'Teil' },
    frames,
    current: option,
    pageOf: (pageId) => ({ name: pageId, page }),
    heights: {},
    zoom: 1,
    room: null,
    labelWidthOf: () => 75,
    ...fields,
  });
const sdkLayout = (...frames) => sdkLayoutIn({}, ...frames);
const sdkPinOf = (frame, fields = {}) =>
  pinOf({
    componentId: undefined,
    section: 'Teil',
    option: frame.optionId,
    device: frame.device,
    ...pinPlaceOf({ frame, componentId: 'karte', sectionId: 'liste', sectionY: 12 }),
    ...fields,
  });

test('a comment on an SDK component names it with the page and sections of its use, never a component of the product', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'component-pins-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const { frames } = sdkLayout(sdkFrameOf(), sdkFrameOf({ pageId: 'zwei', sections: ['liste', 'fuss'], at: 1 }));
  const asked = [];
  for (const frame of frames) await addComment(folder, sdkPinOf(frame));
  const drafts = (await readComments(folder)).comments;
  await sendDrafts(
    folder,
    drafts.map(({ id }) => id),
    {
      newestRoundOf: async (_step, target, pageId) => {
        asked.push([target.kind, pageId]);

        return 3;
      },
    },
  );
  const { comments, errors } = await readComments(folder);

  assert.deepEqual(errors, []);
  assert.ok(comments.every((comment) => !('componentId' in comment) && !('sectionId' in comment)));
  assert.deepEqual(
    comments.map(({ afterRound }) => afterRound),
    [3, 3],
  );
  assert.deepEqual(
    asked.sort(),
    [
      ['step', 'zwei'],
      ['step', undefined],
    ].sort(),
  );
  const text = messageWithCommentsOf('', comments);
  assert.match(text, /, Seite start, SDK-Komponente teil \(Abschnitt kopf\), Breite 1280, Bereich Teil, Punkt x 40/u);
  assert.match(text, /, Seite zwei, SDK-Komponente teil \(Abschnitte liste, fuss\), Breite 1280,/u);
  assert.doesNotMatch(text, /, Komponente|ganze Seite/u);
});

test('the frame of an SDK component is titled with its page, only when its uses stand on more than one', () => {
  const titlesOf = (...frames) => sdkLayout(...frames).frames.map(({ label, selectLabel }) => [label, selectLabel]);
  assert.deepEqual(titlesOf(sdkFrameOf(), sdkFrameOf({ at: 1 })), [
    ['', 'Teil'],
    ['', 'Teil'],
  ]);
  assert.deepEqual(titlesOf(sdkFrameOf(), sdkFrameOf({ pageId: 'zwei', at: 1 })), [
    ['start', 'start · Teil'],
    ['zwei', 'zwei · Teil'],
  ]);
});

test('the pin of an SDK component shows on its use only, whatever page is open', () => {
  const layout = sdkLayout(sdkFrameOf(), sdkFrameOf({ pageId: 'zwei', at: 1 }));
  const [first, second] = layout.frames;
  const pins = [sdkPinOf(first, { id: 'first' }), sdkPinOf(second, { id: 'second', adoptedRound: 2 })];

  const open = openPinsOf(pins, { step: 'startseite', pageId: 'start', rounds: [] });
  assert.deepEqual(
    pinsOnCanvasOf(layout, { pins: open }).map(({ id, frameId }) => [id, frameId]),
    [
      ['first', first.id],
      ['second', second.id],
    ],
  );
  assert.deepEqual(shownOn(wholePage, pins), []);
  assert.deepEqual(shownOn(aloneOf({ id: 'teil', name: 'Teil' }), pins), []);
  assert.deepEqual(shownOn(layout, [pinOf({ option: first.optionId, componentId: 'teil' })]), []);
  assert.deepEqual(shownOn(sdkLayout(sdkFrameOf({ sections: ['fuss'] })), pins.slice(0, 1)), []);
});

const usesOf = (sizes) => sizes.map((_, at) => sdkFrameOf({ at, pageId: at % 2 ? 'zwei' : 'start' }));
const sizesOf = (sizes) =>
  Object.fromEntries(
    sizes.flatMap(([w, h], at) => [
      [`sdk-teil-${at}-0:desktop:width`, w],
      [`sdk-teil-${at}-0:desktop`, h],
    ]),
  );
const placedOf = (sizes, fields) => sdkLayoutIn({ heights: sizesOf(sizes), room: 750, ...fields }, ...usesOf(sizes));
const small = [
  [90, 44],
  [70, 36],
  [60, 28],
  [75, 36],
  [110, 36],
];

test('small uses of an SDK component stand close enough for the view to show them at full size', () => {
  const { frames, bounds } = placedOf(small);

  assert.ok(bounds.width <= 750, `${bounds.width}`);
  assert.equal(new Set(frames.map(({ y }) => y)).size, 1);
  assert.ok(frames.every(({ w, labelW }) => labelW === Math.max(w, 75)));
});

test('uses that do not fit in one row go on in the next one, below the titles', () => {
  const { frames, bounds } = placedOf([...small, ...small]);
  const tops = [...new Set(frames.map(({ y }) => y))];

  assert.ok(bounds.width <= 750);
  assert.equal(tops.length, 2);
  assert.ok(tops[1] - 28 > tops[0] + 44);
  assert.equal(bounds.height, tops[1] + 36);
});

test('uses too wide for the view stay in one row, as far apart as before', () => {
  const { frames, bounds } = placedOf([
    [1280, 300],
    [1280, 200],
    [390, 200],
  ]);

  assert.deepEqual(
    frames.map(({ x, y }) => [x, y - frames[0].y]),
    [
      [0, 0],
      [1400, 0],
      [2800, 0],
    ],
  );
  assert.equal(bounds.width, 3190);
});

test('a pin stands on its use in the second row', () => {
  const layout = placedOf([...small, ...small]);
  const last = layout.frames.at(-1);
  const [pin] = pinsOnCanvasOf(layout, { pins: [sdkPinOf(last, { x: 5, y: 6 })] });

  assert.equal(pin.frameId, last.id);
  assert.ok(pin.x >= last.x && pin.x <= last.x + last.w && pin.y >= last.y && pin.y <= last.y + last.h);
});

const drawnLayoutOf = (id, names) => {
  const drawings = names.map((name, at) => ({ id: `d${at}`, name, file: `d${at}.ts` }));
  const from = { ...page, component: { file: 'seite.ts' } };

  return layoutAtOf({
    canvasState: () => ({ current: option, rounds: [], adoptedRound: null }),
    aloneSdkRow: () => ({ value: `sdk:${id}`, label: 'Teil' }),
    sdkFrames: () => [],
    sdkDrawn: () => ({ part: { id, name: 'Teil', drawings }, page: from }),
    markedSdkDrawing: () => null,
    sdkTried: () => ({ values: {} }),
    heights: () => ({}),
    sdkRoom: () => null,
    labelWidthOf: () => 75,
    expanded: () => new Set(),
  })(1);
};

test('a comment on a drawing of an SDK component names that component and what is drawn there, on no page', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'component-pins-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const layout = drawnLayoutOf('teil', ['Voll', 'Leer']);
  const [first, second] = layout.frames;
  const placeOf = (frame, headings) => ({
    ...pinPlaceOf({ frame, headings, sectionId: null }),
    option: frame.optionId,
    optionName: frame.label,
    componentId: undefined,
    section: 'Teil',
  });
  const place = placeOf(second, ['Rot', 'Gedrückt']);
  assert.deepEqual(place.sdk, { part: 'teil', sections: [], drawn: ['Rot', 'Gedrückt'] });

  await addComment(folder, pinOf({ ...place, pageId: 'zwei' }));
  const ids = (await readComments(folder)).comments.map(({ id }) => id);
  await sendDrafts(folder, ids, { newestRoundOf: async () => 3 });
  const sent = (await readComments(folder)).comments;
  const told = messageWithCommentsOf('', sent);
  assert.match(told, /„Leer“, SDK-Komponente teil \(Rot · Gedrückt\), Breite 1280, Bereich Teil, Punkt x 40/u);
  assert.doesNotMatch(told, /, Komponente|, Seite/u);
  await draftsAgain(folder, ids);
  const drafts = (await readComments(folder)).comments;
  for (const pins of [sent, drafts]) {
    const open = openPinsOf(pins, { step: 'startseite', pageId: 'start', rounds: [] });
    assert.deepEqual(
      pinsOnCanvasOf(layout, { pins: open }).map(({ frameId }) => frameId),
      [second.id],
    );
    assert.deepEqual(shownOn(drawnLayoutOf('anderes', ['Voll', 'Leer']), open), []);
    assert.deepEqual(shownOn(wholePage, open), []);
  }

  const beside = commentOf(pinOf(placeOf(first, [])));
  assert.match(messageWithCommentsOf('', [beside]), /„Voll“, SDK-Komponente teil, Breite/u);
  assert.throws(() => commentOf(pinOf({ sdk: { part: 'teil', drawn: 'Rot' } })), /sdk ist ungültig/u);
});
