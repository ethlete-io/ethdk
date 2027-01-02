import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openedScrollKeyOf } from '../src/app/canvas-layout.ts';
import {
  deviceBoxesOf,
  framesMostInView,
  heightsOfPage,
  pageHeightsWith,
  pageMeasureWith,
  placeBoxesOf,
  placeScrollsOf,
  standScrollsOf,
  revealPlanOf,
  roundBoxOf,
  sectionBoxesOf,
  seenBoxOf,
  sectionScrollsOf,
  unmeasuredPage,
} from '../src/app/canvas-reveal.ts';

const frame = (id, device, at) => ({ id, device, variant: false, inWork: false, x: 0, y: 0, w: 1000, h: 800, ...at });
const variant = (id, round, at) =>
  frame(id, 'desktop', {
    variant: true,
    kind: 'section',
    targetId: 'regal',
    section: 'regal',
    optionId: 'a',
    round,
    ...at,
  });
const PAGES = [frame('page:desktop', 'desktop'), frame('page:phone', 'phone', { x: 1100, w: 390 })];
const ROUND = [variant('old', 1, { y: 900 }), variant('new', 2, { y: 2000 })];
const layoutOf = (frames) => ({ frames, rows: [{ y: 0 }, { y: 1900 }] });
const tops = { 'page:desktop': { kopf: 0, regal: 400 }, 'page:phone': { regal: 300 }, new: { regal: 1200 } };
const heights = { 'page:desktop': 800, 'page:phone': 900, new: 1600 };
const asked = { request: { section: 'regal' }, heights, sectionTops: tops, reach: {}, scrolls: () => false };

test('a section waits until every page frame is measured and one of them has it', () => {
  const layout = layoutOf(PAGES);

  assert.equal(revealPlanOf(layout, { ...asked, sectionTops: { 'page:phone': tops['page:phone'] } }), null);
  assert.equal(revealPlanOf(layout, { ...asked, request: { section: 'fuss' } }), null);
  assert.equal(revealPlanOf(layoutOf([]), asked), null);
  assert.equal(revealPlanOf(layout, { ...asked, scrolls: ({ device }) => device === 'phone' }), null);
  assert.equal(revealPlanOf(layout, { ...asked, heights: {} }), null);
  assert.deepEqual(revealPlanOf(layout, asked), { kind: 'section', section: 'regal', frames: PAGES, round: [] });
});

test('a section does not wait for a frame that shows an error', () => {
  const layout = layoutOf([...PAGES, frame('page-drawing-leer:desktop', 'desktop', { y: 1200 })]);

  assert.equal(revealPlanOf(layout, asked), null);
  assert.deepEqual(revealPlanOf(layout, { ...asked, errors: { 'page-drawing-leer:desktop': { text: 'kaputt' } } }), {
    kind: 'section',
    section: 'regal',
    frames: PAGES,
    round: [],
  });
});

test('the newest open round of a section is what is revealed, and a round only request leaves other sections', () => {
  const layout = layoutOf([...PAGES, ...ROUND]);

  assert.deepEqual(revealPlanOf(layout, asked), {
    kind: 'section',
    section: 'regal',
    frames: [ROUND[1]],
    round: [ROUND[1]],
  });
  assert.equal(revealPlanOf(layout, { ...asked, sectionTops: { ...tops, new: undefined } }), null);
  assert.equal(revealPlanOf(layout, { ...asked, heights: { ...heights, new: undefined } }), null);
  assert.deepEqual(revealPlanOf(layout, { ...asked, request: { section: 'kopf', roundOnly: true } }), { kind: 'none' });
});

test('a round waits at its heading for its first alternative, then shows what that one changes', () => {
  const first = variant('new', 2, { y: 2000, section: 'dazu', kind: 'new' });
  const other = variant('other', 2, { y: 2000, section: 'danach', kind: 'new', optionId: 'b', inWork: true });
  const row = { ...asked, request: { row: 'round-new-2', device: 'desktop' } };
  const planOf = (frame, extra) => revealPlanOf(layoutOf([...PAGES, frame, other]), { ...row, ...extra });
  const inWork = { ...first, inWork: true };

  assert.deepEqual(planOf(inWork), { kind: 'round', frames: [inWork, other], settled: false });
  assert.deepEqual(planOf(first), { kind: 'round', frames: [first, other], settled: true });
  for (const notDrawn of [
    { sectionTops: { ...tops, new: {} } },
    { sectionTops: { ...tops, new: { dazu: 900 } }, heights: { ...heights, new: 52 } },
  ])
    assert.deepEqual(planOf(first, notDrawn), { kind: 'round', frames: [first, other], settled: false });
  assert.deepEqual(planOf(first, { sectionTops: { ...tops, new: { dazu: 900 } } }), {
    kind: 'section',
    section: 'dazu',
    frames: [first],
    round: [first, other],
  });
  assert.deepEqual(revealPlanOf(layoutOf(PAGES), row), { kind: 'none' });
});

const view = { left: 100, top: 50, tx: 10, ty: -20, scale: 0.5 };

test('the box of a round starts at its heading row and holds the alternatives of the shown device', () => {
  const phone = variant('new:phone', 2, { y: 2000, x: 1100, w: 390, device: 'phone' });

  const layout = layoutOf([...PAGES, ROUND[1], phone]);
  const boxOn = (device, frames = [ROUND[1], phone]) => roundBoxOf(layout, { frames, view, device });

  assert.deepEqual(boxOn('desktop'), { left: 110, right: 610, top: 980, bottom: 1430 });
  assert.deepEqual(boxOn('phone'), { left: 660, right: 855, top: 980, bottom: 1430 });
  assert.deepEqual(boxOn('phone', [ROUND[1]]), boxOn('desktop'));
});

test('only the boxes on frames of the shown device count, unless none of them shows the section', () => {
  const desktop = { frameId: 'page:desktop', top: 900 };
  const phone = { frameId: 'page:phone', top: 100 };
  const other = { frameId: 'new', top: 2000 };
  const boxesOn = (device, boxes) => deviceBoxesOf(boxes, { frames: PAGES, device });

  assert.deepEqual(boxesOn('desktop', [phone, desktop, other]), [desktop]);
  assert.deepEqual(boxesOn('phone', [phone, desktop, other]), [phone]);
  assert.deepEqual(boxesOn('desktop', [phone, other]), [phone]);
});

test('the frames in view go first, however little of them is, and all of them where none is in view', () => {
  const frames = [...PAGES, frame('page:wide', 'desktop', { x: 1600, w: 2000 })];
  const seenAt = (tx, scale = 1, ty = 0, of = frames) =>
    framesMostInView(of, { view: { tx, ty, scale }, size: { width: 800, height: 600 } }).map(({ id }) => id);

  assert.deepEqual(seenAt(0), ['page:desktop']);
  assert.deepEqual(seenAt(-900), ['page:phone']);
  assert.deepEqual(seenAt(-1700), ['page:wide']);
  assert.deepEqual(seenAt(-790), ['page:desktop', 'page:phone']);
  assert.deepEqual(seenAt(0, 0.2), ['page:desktop', 'page:phone', 'page:wide']);
  assert.deepEqual(seenAt(-1300, 1, 0, PAGES), ['page:phone']);
  assert.deepEqual(seenAt(790, 1, 0, PAGES), ['page:desktop']);
  assert.deepEqual(seenAt(0, 1, 5000), ['page:desktop', 'page:phone', 'page:wide']);
});

const measureOf = (heights, sectionTops, reach = null) => ({ heights, sectionTops, reach, pinned: {} });

test('a measure of another page keeps nothing of the page before', () => {
  const REACH = { 'page:phone': { regal: { top: 300, height: 100, above: 0, below: 0 } } };
  const start = pageMeasureWith(unmeasuredPage(''), {
    scope: 'start',
    measure: measureOf({ 'page:desktop': 872, 'page:phone': 916 }, { 'page:desktop': { regal: 400 } }, REACH),
  });
  const zoomed = pageMeasureWith(start, {
    scope: 'start',
    measure: measureOf(null, { 'page:desktop': { regal: 401 } }),
  });

  assert.deepEqual(zoomed.heights, { 'page:desktop': 872, 'page:phone': 916 });
  assert.deepEqual(zoomed.reach, REACH);
  assert.deepEqual(zoomed.sectionTops, { 'page:desktop': { regal: 401 } });
  assert.deepEqual(pageMeasureWith(zoomed, { scope: 'team', measure: measureOf(null, {}) }), unmeasuredPage('team'));
});

test('the layout reads only heights measured on its own page', () => {
  const start = pageHeightsWith(
    { scope: 'start', heights: { 'page:phone': 916 } },
    { scope: 'start', heights: { 'page:desktop': 872 } },
  );

  assert.deepEqual(heightsOfPage(start, 'start'), { 'page:phone': 916, 'page:desktop': 872 });
  assert.deepEqual(heightsOfPage(start, 'team'), {});
  assert.deepEqual(pageHeightsWith(start, { scope: 'team', heights: { 'page:desktop': 2857 } }), {
    scope: 'team',
    heights: { 'page:desktop': 2857 },
  });
});

test('the measured place of the first alternative wins over its section, on the asked device or the one that has it', () => {
  const desktop = variant('new', 2, { y: 2000, place: { top: 700, bottom: 780 } });
  const phone = variant('new-phone', 2, { y: 2000, x: 1100, w: 390, h: 800, contentH: 1700, device: 'phone' });
  const placed = { ...phone, place: { top: 1600, bottom: 1700 } };
  const all = {
    ...asked,
    heights: { ...heights, 'new-phone': 1700 },
    sectionTops: { ...tops, 'new-phone': { regal: 0 } },
  };
  const planOf = (frames) => revealPlanOf(layoutOf([...PAGES, ...frames]), all);
  assert.equal(planOf([{ ...desktop, place: undefined }, phone]).kind, 'section');
  assert.deepEqual(planOf([desktop, phone]), { kind: 'place', frames: [desktop], round: [desktop, phone] });
  const waiting = { kind: 'round', frames: [desktop, placed], settled: false };
  const scrolling = { ...all, scrolls: ({ id }) => id === 'new-phone' };
  const scrollingPlanOf = (more) => revealPlanOf(layoutOf([...PAGES, desktop, placed]), { ...scrolling, ...more });
  assert.deepEqual(scrollingPlanOf(), waiting);
  assert.equal(scrollingPlanOf({ reach: { 'new-phone': {} } }).kind, 'place');
  assert.equal(scrollingPlanOf({ errors: { 'new-phone': { text: 'kaputt' } } }).kind, 'place');

  const view = { left: 10, top: 20, tx: 0, ty: 0, scale: 0.5 };
  const scrolls = placeScrollsOf([desktop, placed], { offsetOf: () => 0 });
  assert.deepEqual(scrolls, { 'new-phone': 900 });
  const boxesOf = (frames, device) => placeBoxesOf(frames, { view, device, offsetOf: ({ id }) => scrolls[id] ?? 0 });
  assert.deepEqual(boxesOf([desktop, placed], 'phone'), [{ left: 560, right: 755, top: 1370, bottom: 1420 }]);
  assert.deepEqual(boxesOf([desktop], 'phone'), [{ left: 10, right: 510, top: 1370, bottom: 1410 }]);
});

const covered = { top: 2000, height: 300, coverTop: 60, coverBottom: 90 };

test('a changed place comes clear of the bars fixed to the edges, on every alternative at the same offset', () => {
  const placed = variant('a', 1, { contentH: 3000, place: { top: 730, bottom: 790 } });
  const other = variant('b', 1, { contentH: 2900, optionId: 'b', place: { top: 1500, bottom: 1600 } });
  const short = variant('c', 1, { contentH: 1300, optionId: 'c' });

  assert.deepEqual(
    placeScrollsOf([placed], { offsetOf: () => 0, reach: { a: { regal: covered } }, round: [placed, other, short] }),
    { a: 670, b: 670, c: 500 },
  );
});

test('every drawn alternative stands at the changed section until someone scrolls it', () => {
  const frames = [
    variant('a', 1, { contentH: 3000 }),
    variant('b', 1, { contentH: 3000, optionId: 'b' }),
    variant('undrawn', 1, { contentH: 3000 }),
    frame('page', 'desktop', { contentH: 3000, section: 'regal' }),
  ];
  const each = (value) => Object.fromEntries(frames.map(({ id }) => [id, value]));

  assert.deepEqual(
    standScrollsOf(frames, {
      heights: { ...each(3000), undrawn: 600 },
      sectionTops: each({ regal: 2000 }),
      reach: each({ regal: covered }),
      scrolls: { b: 40 },
    }),
    { a: 1940 },
  );
});

test('an alternative with something open over it shows its changed section whole when the screen has room for it', () => {
  const standOf = ({ opened, at = {}, frames = [variant('a', 1, { contentH: 3000 })], scrolls = {} }) =>
    standScrollsOf(frames, {
      heights: { a: 3000, [openedScrollKeyOf('a')]: opened },
      sectionTops: { a: { regal: 2000 } },
      reach: { a: { regal: { ...covered, ...at } } },
      scrolls,
    }).a;

  assert.equal(standOf({ opened: 1951 }), 1940);
  assert.equal(standOf({ opened: 1900 }), 1900);
  assert.equal(standOf({ opened: 1951, at: { height: 700 } }), 1951);
  assert.equal(standOf({ opened: 1200, at: { height: 0 } }), 1200);
  assert.equal(standOf({ opened: 1200, frames: [frame('a', 'desktop', { contentH: 3000, section: 'regal' })] }), 1200);
  assert.equal(standOf({ opened: 1951, scrolls: { a: 40 } }), undefined);
});

test('a changed bar at the edge of the screen leaves the frame where it stands and is looked for at that edge', () => {
  const bar = variant('a', 1, { contentH: 3000, place: { top: 2910, bottom: 3000 } });
  const reach = { a: { regal: covered } };
  const view = { left: 0, top: 0, tx: 0, ty: 0, scale: 1 };

  assert.deepEqual(placeScrollsOf([bar], { offsetOf: () => 1940, reach }), {});
  assert.deepEqual(placeBoxesOf([bar], { view, device: 'desktop', offsetOf: () => 1940, reach }), [
    { left: 0, right: 1000, top: 710, bottom: 800 },
  ]);
});

test('a section taller than its screen scrolls to the span asked for, and its box stands there', () => {
  const phone = frame('page:phone', 'phone', { contentH: 3000, y: 50 });
  const desktop = frame('page:desktop', 'desktop', { contentH: 3000 });
  const at = { top: 0, height: 3000, coverTop: 0, coverBottom: 0 };
  const asked = {
    section: 'regal',
    reach: { 'page:phone': { regal: at }, 'page:desktop': { regal: at } },
    pinned: {},
    offsetOf: () => 0,
  };
  const jump = { ...asked, span: { from: 0.5, to: 0.6 }, device: 'phone' };
  const scrolls = sectionScrollsOf([phone, desktop], jump);
  assert.deepEqual(scrolls, { 'page:phone': 1500 });
  assert.deepEqual(sectionScrollsOf([phone, desktop], { ...jump, offsetOf: () => 1500 }), { 'page:phone': 1500 });
  assert.deepEqual(sectionScrollsOf([phone], { ...jump, pinned: { 'page:phone': ['regal'] } }), {});
  const [box] = sectionBoxesOf(
    { section: 'regal', frames: [phone] },
    {
      view: { left: 0, top: 0, tx: 0, ty: 10, scale: 0.5 },
      sectionBoxes: { 'page:phone': { regal: { left: 100, right: 300, top: 0, bottom: 3000 } } },
      offsetOf: ({ id }) => scrolls[id],
    },
  );
  assert.deepEqual([box.left, box.right], [(phone.x + 100) * 0.5, (phone.x + 300) * 0.5]);
  assert.deepEqual([box.top, box.bottom], [10 + (50 - 1500) * 0.5, 10 + (50 + 1500) * 0.5]);
});

test('a mark scrolls the page and the alternatives of that section, those of another place keep their offset', () => {
  const tall = { contentH: 3000 };
  const frames = [
    frame('page:phone', 'phone', tall),
    variant('same', 1, tall),
    variant('whole page', 1, { ...tall, kind: null, targetId: null, section: undefined }),
    variant('other', 1, { ...tall, targetId: 'fuss', section: 'fuss' }),
    variant('component', 1, { ...tall, kind: 'component', targetId: 'karte', section: 'fuss' }),
    variant('new', 1, { ...tall, kind: 'new', targetId: 'fuss', section: 'neu' }),
  ];
  const at = { top: 1000, height: 300, coverTop: 0, coverBottom: 0 };
  const reach = Object.fromEntries(frames.map(({ id }) => [id, { regal: at }]));
  const scrolls = sectionScrollsOf(frames, { section: 'regal', reach, pinned: {}, offsetOf: () => 0 });

  assert.deepEqual(Object.keys(scrolls), ['page:phone', 'same', 'whole page']);
});

test('a frame that shows what was clicked, or one the section fills, keeps its offset; a frame the section is out of view in scrolls', () => {
  const tall = { contentH: 3000 };
  const frames = [frame('page:desktop', 'desktop', tall), frame('page:phone', 'phone', tall)];
  const at = { top: 500, height: 400, coverTop: 0, coverBottom: 0 };
  const scrollsOf = (place, asked) =>
    sectionScrollsOf(frames, {
      section: 'regal',
      reach: { 'page:desktop': { regal: place }, 'page:phone': { regal: place } },
      pinned: {},
      offsetOf: () => 0,
      ...asked,
    });

  assert.deepEqual(scrollsOf(at), { 'page:desktop': 500, 'page:phone': 500 });
  assert.deepEqual(scrollsOf(at, { stays: ['page:desktop'] }), { 'page:phone': 500 });
  assert.deepEqual(scrollsOf(at, { stays: ['page:desktop', 'page:phone'] }), {});
  assert.deepEqual(scrollsOf({ ...at, top: 100 }), { 'page:desktop': 0, 'page:phone': 0 });
  assert.deepEqual(scrollsOf({ ...at, height: 2000 }, { offsetOf: () => 900 }), {});
});

test('the box of a section is what is seen of it: what stands outside it counts, what its frame cuts off does not', () => {
  const box = (left, right, top = 0, bottom = 50) => ({ left, right, top, bottom });
  const frame = { left: 0, right: 400 };
  const seen = (own, shown = [own]) => seenBoxOf(own, { shown, frame });

  assert.deepEqual(seen(box(100, 300)), box(100, 300));
  assert.deepEqual(seen(box(200, 200), [box(200, 200), box(200, 340, 10, 90)]), box(200, 340, 10, 90));
  assert.deepEqual(seen(box(100, 200), [box(100, 200), box(60, 340, 10, 90)]), box(60, 340, 0, 90));
  assert.deepEqual(seen(box(100, 1500)), box(100, 400));
  assert.deepEqual(seen(box(-300, 1500)), box(0, 400));
  assert.deepEqual(seen(box(450, 900)), box(450, 900), 'a section with nothing to see keeps its place');
  assert.deepEqual(seen(box(200, 200, 30, 30)), box(200, 200, 30, 30));
});
