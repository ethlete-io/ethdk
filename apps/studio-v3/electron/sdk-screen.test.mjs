import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  areFramesAnswered,
  componentFramesOf,
  drawnUsesWith,
  measureFrameOf,
  placelessFrameOf,
  sdkFramesOf,
} from '../src/app/sdk-screen.ts';

const place = (pageId, { only = null, offset = 0, openers } = {}) => ({
  pageId,
  only,
  path: [{ file: `pages/${pageId}/page.html`, offset }],
  inputs: [],
  ...(openers && { openers }),
});
const use = (...places) => ({ preview: places[0], places, isResolved: true });
const bound = (...places) => ({ ...use(...places), isResolved: false });

/** The frame ids once the canvas answered every frame with what `settingsOf` gives for it. */
const settledIdsOf = (uses, settingsOf) => {
  let drawn = {};
  for (let round = 0; round < 10; round++) {
    const frames = sdkFramesOf(uses, { part: 'teil', drawn });
    const open = frames.filter(({ id }) => !(id in drawn));
    if (!open.length) return frames.map(({ id }) => id);
    drawn = {
      ...drawn,
      ...Object.fromEntries(open.map((one) => [one.id, { key: one.key, settings: settingsOf(one) }])),
    };
  }
  throw new Error('the frames never settle');
};

test('each use has one frame, on the phone when it exists only there', () => {
  const uses = [use(place('start'), place('zwei')), use(place('start', { only: 'phone', offset: 5 }))];
  assert.deepEqual(
    sdkFramesOf(uses, { part: 'teil', drawn: {} }).map(({ id, pageId, places }) => [id, pageId, places.length]),
    [
      ['sdk-teil-0-0:desktop', 'start', 1],
      ['sdk-teil-1-0:phone', 'start', 1],
    ],
  );
});

test('the frames are answered once the canvas said for each of them, at its places of now, what it draws', () => {
  const frames = sdkFramesOf([use(place('start')), use(place('start', { offset: 5 }))], { part: 'teil', drawn: {} });
  const [first, second] = frames.map(({ id, key }) => ({ [id]: { key, settings: null } }));
  assert.equal(areFramesAnswered(frames, first), false);
  assert.equal(areFramesAnswered(frames, { ...first, ...second }), true);
  assert.equal(areFramesAnswered(frames, { ...first, [frames[1].id]: { key: 'older', settings: '' } }), false);
});

test('a use the page does not draw moves on to the phone, then to its next page', () => {
  const uses = [use(place('start'), place('zwei'))];
  assert.deepEqual(
    settledIdsOf(uses, ({ device }) => (device === 'phone' ? 'a' : null)),
    ['sdk-teil-0-1:phone'],
  );
  assert.deepEqual(
    settledIdsOf(uses, ({ pageId }) => (pageId === 'zwei' ? 'a' : null)),
    ['sdk-teil-0-2:desktop'],
  );
});

test('after an edit a use stays at the size it was drawn at, and is asked anew once that size draws none', () => {
  const uses = [use(place('start'))];
  const old = { 'sdk-teil-0-0:desktop': { key: 'alt', settings: null } };
  const [phone] = sdkFramesOf(uses, { part: 'teil', drawn: old });
  assert.equal(phone.id, 'sdk-teil-0-1:phone');
  const drawn = { ...old, [phone.id]: { key: phone.key, settings: null } };
  assert.equal(sdkFramesOf(uses, { part: 'teil', drawn })[0].id, 'sdk-teil-0-0:desktop');
});

test('a component without a place has one frame: of the page that failed, else of the open one', () => {
  const alone = { desktop: 'studio-component-teil', phone: 'studio-component-teil' };
  const pages = ['zwei', 'start'].map((id) => ({ id, page: { split: true, components: [{ id: 'teil', alone }] } }));
  const sought = { id: 'teil', pickedId: 'teil', attempt: 0 };
  const settle = (failing) => {
    const drawn = {};
    for (let frame; (frame = measureFrameOf(pages, { ...sought, drawn }));)
      drawn[frame.id] = { key: frame.key, settings: null, ...(frame.pageId === failing && { isFailed: true }) };

    return placelessFrameOf(pages, { ...sought, openPageId: 'start', drawn }).id;
  };
  assert.equal(settle(null), 'placeless-teil@start:desktop');
  assert.equal(settle('zwei'), 'placeless-teil@zwei:desktop');
});

test('a component alone comes from the page of its drawing, and from the open page once that place is gone', () => {
  const alone = { desktop: 'studio-component-teil', phone: 'studio-component-teil' };
  const pagesWith = (drawing) =>
    ['start', 'zwei'].map((id) => ({
      id,
      page: { split: true, components: [{ id: 'teil', alone, drawings: [{ page: 'zwei', ...drawing }] }] },
    }));
  const pageIdWith = (drawing) =>
    componentFramesOf(pagesWith(drawing), { id: 'teil', pickedId: 'teil', openPageId: 'start' }).desktop.pageId;
  assert.equal(pageIdWith({}), 'zwei');
  assert.equal(pageIdWith({ isPlaceGone: true }), 'start');
});

test('an answer that says nothing new changes nothing', () => {
  const current = { a: { key: 'k', settings: 'x' }, b: { key: 'l', settings: null } };
  assert.equal(drawnUsesWith(current, { a: { key: 'k', settings: 'x' } }), current);
  assert.deepEqual(drawnUsesWith(current, { a: { key: 'k', settings: 'y' } }), {
    ...current,
    a: { key: 'k', settings: 'y' },
  });
});

test('uses with bound values that render alike show once, uses with fixed settings always show', () => {
  const uses = [
    bound(place('start', { offset: 1 })),
    bound(place('start', { offset: 2 })),
    use(place('start', { offset: 3 })),
  ];
  assert.deepEqual(
    settledIdsOf(uses, () => 'a'),
    ['sdk-teil-2-0:desktop'],
  );
  assert.deepEqual(
    settledIdsOf(uses.slice(0, 2), () => 'a'),
    ['sdk-teil-0-0:desktop'],
  );
  assert.equal(settledIdsOf(uses, () => '').length, 3);
  assert.equal(
    settledIdsOf([use(place('start', { offset: 1 })), use(place('start', { offset: 2 }))], () => 'a').length,
    2,
  );
});

test('one element placed many times with other values has one frame', () => {
  const uses = Array.from({ length: 40 }, () => use(place('start', { offset: 7 })));
  assert.deepEqual(
    settledIdsOf(uses, () => 'a'),
    ['sdk-teil-0-0:desktop'],
  );
});

test('a use drawn nowhere leaves the screen, but the screen is never empty', () => {
  const uses = [use(place('start', { only: 'phone', offset: 1 })), use(place('start', { offset: 2 }))];
  assert.deepEqual(
    settledIdsOf(uses, ({ places }) => (places[0].only ? null : 'a')),
    ['sdk-teil-1-0:desktop'],
  );
  assert.deepEqual(
    settledIdsOf(uses.slice(0, 1), () => null),
    ['sdk-teil-0-0:phone'],
  );
});

test('uses behind the same opener show once, a use behind another one has its own frame', () => {
  const behind = (offset, opener) =>
    use(place('start', { offset, openers: [[{ file: 'pages/start/page.html', offset: opener }]] }));
  assert.deepEqual(
    settledIdsOf([behind(1, 10), behind(2, 10), behind(3, 90)], () => 'a'),
    ['sdk-teil-0-0:desktop', 'sdk-teil-2-0:desktop'],
  );
});
