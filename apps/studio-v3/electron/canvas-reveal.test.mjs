import assert from 'node:assert/strict';
import { test } from 'node:test';
import { desktopBoxesOf, revealPlanOf, roundBoxOf } from '../src/app/canvas-reveal.ts';

const frame = (id, device, at) => ({ id, device, variant: false, inWork: false, x: 0, y: 0, w: 1000, h: 800, ...at });
const variant = (id, round, at) =>
  frame(id, 'desktop', { variant: true, kind: 'section', targetId: 'regal', round, ...at });
const PAGES = [frame('page:desktop', 'desktop'), frame('page:phone', 'phone', { x: 1100, w: 390 })];
const ROUND = [variant('old', 1, { y: 900 }), variant('new', 2, { y: 2000 })];
const layoutOf = (frames) => ({ frames, rows: [{ y: 0 }, { y: 1900 }] });
const tops = { 'page:desktop': { kopf: 0, regal: 400 }, 'page:phone': { regal: 300 }, new: {} };
const asked = { section: 'regal', sectionTops: tops, reach: {}, scrolls: () => false };

test('a section waits until every page frame is measured and one of them has it', () => {
  const layout = layoutOf(PAGES);

  assert.equal(revealPlanOf(layout, { ...asked, sectionTops: { 'page:phone': tops['page:phone'] } }), null);
  assert.equal(revealPlanOf(layout, { ...asked, section: 'fuss' }), null);
  assert.equal(revealPlanOf(layoutOf([]), asked), null);
  assert.equal(revealPlanOf(layout, { ...asked, scrolls: ({ device }) => device === 'phone' }), null);
  assert.deepEqual(revealPlanOf(layout, asked), { kind: 'section' });
});

test('the newest open round of a section is what is revealed, and a round only request leaves other sections', () => {
  const layout = layoutOf([...PAGES, ...ROUND]);

  assert.deepEqual(revealPlanOf(layout, asked), { kind: 'round', frames: [ROUND[1]] });
  assert.equal(revealPlanOf(layout, { ...asked, sectionTops: { ...tops, new: undefined } }), null);
  assert.deepEqual(revealPlanOf(layout, { ...asked, section: 'kopf', roundOnly: true }), { kind: 'none' });
});

const view = { left: 100, top: 50, tx: 10, ty: -20, scale: 0.5 };

test('the box of a round starts at its heading row and leaves the phone alternatives out', () => {
  const phone = variant('new:phone', 2, { y: 2000, x: 1100, w: 390, device: 'phone' });

  assert.deepEqual(roundBoxOf(layoutOf([...PAGES, ROUND[1], phone]), { frames: [ROUND[1], phone], view }), {
    left: 110,
    right: 610,
    top: 980,
    bottom: 1430,
  });
});

test('only the boxes on the desktop page count, unless no desktop page shows the section', () => {
  const desktop = { left: 130, right: 590, top: 900, bottom: 1000 };
  const phone = { left: 680, right: 840, top: 100, bottom: 200 };

  assert.deepEqual(desktopBoxesOf([phone, desktop], { layout: layoutOf(PAGES), view }), [desktop]);
  assert.deepEqual(desktopBoxesOf([phone], { layout: layoutOf(PAGES), view }), [phone]);
});
