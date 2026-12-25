import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  deviceBoxesOf,
  heightsOfPage,
  pageHeightsWith,
  pageMeasureWith,
  placeBoxesOf,
  placeScrollsOf,
  revealPlanOf,
  roundBoxOf,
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

  const view = { left: 10, top: 20, tx: 0, ty: 0, scale: 0.5 };
  const scrolls = placeScrollsOf([desktop, placed], () => 0);
  assert.deepEqual(scrolls, { 'new-phone': 900 });
  const boxesOf = (frames, device) => placeBoxesOf(frames, { view, device, offsetOf: ({ id }) => scrolls[id] ?? 0 });
  assert.deepEqual(boxesOf([desktop, placed], 'phone'), [{ left: 560, right: 755, top: 1370, bottom: 1420 }]);
  assert.deepEqual(boxesOf([desktop], 'phone'), [{ left: 10, right: 510, top: 1370, bottom: 1410 }]);
});
