import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commentBoxPlacementOf } from '../src/app/canvas-layout.ts';

const BOX = { width: 320, height: 150 };
const VIEWPORT = { width: 800, height: 796 };
const inside = ({ left, top }) =>
  left >= 0 && top >= 0 && left + BOX.width <= VIEWPORT.width && top + BOX.height <= VIEWPORT.height;

test('a pin near the right edge of the phone frame at 36 % opens its box inside the canvas, left of the pin', () => {
  const anchor = { left: 542, top: 154 };
  const placed = commentBoxPlacementOf({ anchor, box: BOX, viewport: VIEWPORT });

  assert.ok(inside(placed), JSON.stringify(placed));
  assert.ok(placed.left + BOX.width <= anchor.left, 'box is left of the pin');
});

test('a pin with room on the right keeps the box right of it and below its tip', () => {
  const placed = commentBoxPlacementOf({ anchor: { left: 100, top: 100 }, box: BOX, viewport: VIEWPORT });

  assert.deepEqual(placed, { left: 112, top: 100 });
});

test('a pin near the bottom edge opens the box above it', () => {
  const anchor = { left: 100, top: 760 };
  const placed = commentBoxPlacementOf({ anchor, box: BOX, viewport: VIEWPORT });

  assert.ok(inside(placed), JSON.stringify(placed));
  assert.ok(placed.top + BOX.height <= anchor.top, 'box is above the pin tip');
});

test('a pin in the bottom right corner opens the box left of and above it', () => {
  const placed = commentBoxPlacementOf({ anchor: { left: 790, top: 790 }, box: BOX, viewport: VIEWPORT });

  assert.ok(inside(placed), JSON.stringify(placed));
});

test('a viewport narrower than the box still keeps the box on its left edge', () => {
  const placed = commentBoxPlacementOf({
    anchor: { left: 100, top: 100 },
    box: BOX,
    viewport: { width: 300, height: 796 },
  });

  assert.equal(placed.left, 8);
});
