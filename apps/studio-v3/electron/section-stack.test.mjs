import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SECTION_HEAD,
  SECTION_MIN,
  keptViews,
  movedBorder,
  sectionHeightsOf,
  stackMinHeightOf,
} from '../src/app/section-stack.ts';

const sections = (...entries) => entries.map(([id, content, more]) => ({ id, content, ...more }));
const sum = (heights) => Object.values(heights).reduce((total, height) => total + height, 0);

test('sections nobody resized take what they hold, the last open one takes the rest', () => {
  const stack = sections(['a', 100], ['b', 80], ['c', 2000]);

  assert.deepEqual(sectionHeightsOf(stack, 900), {
    a: 100 + SECTION_HEAD,
    b: 80 + SECTION_HEAD,
    c: 900 - 180 - 2 * SECTION_HEAD,
  });
  assert.deepEqual(sectionHeightsOf(sections(['a', 100], ['b', 80]), 900), {
    a: 100 + SECTION_HEAD,
    b: 900 - 100 - SECTION_HEAD,
  });
});

test('no section scrolls while the contents of all fit, however little some of them hold', () => {
  const stack = sections(['a', 196], ['b', 36], ['c', 132], ['d', 36], ['e', 100], ['f', 36]);

  assert.deepEqual(sectionHeightsOf(stack, 784), { a: 228, b: 68, c: 164, d: 68, e: 132, f: 68 + 56 });
});

test('a section that holds less than two rows keeps the height a drag gave it', () => {
  const stack = sections(['a', 196], ['b', 36], ['c', 300]);
  const heights = sectionHeightsOf(stack, 700);
  const moved = movedBorder(stack, { heights, below: 'b', by: -10 });
  const views = keptViews(stack, { heights, moved, views: {} });
  const resized = stack.map((section) => ({ ...section, ...views[section.id] }));

  assert.deepEqual(moved, { a: 218, b: 78, c: 404 });
  assert.deepEqual(sectionHeightsOf(resized, 700), moved);
});

test('a drag takes nothing from a section below the smallest height and goes on to the next', () => {
  const stack = sections(['a', 196], ['b', 36], ['c', 300]);

  assert.deepEqual(movedBorder(stack, { heights: { a: 228, b: 68, c: 404 }, below: 'b', by: 40 }), {
    a: 268,
    b: 68,
    c: 364,
  });
});

test('dragged sections fill the height when a small one holds more than before', () => {
  const stack = sections(['a', 196, { height: SECTION_MIN }], ['b', 300, { height: 78 }], ['c', 300]);

  assert.deepEqual(sectionHeightsOf(stack, 700), { a: SECTION_MIN, b: SECTION_MIN, c: 700 - 2 * SECTION_MIN });
});

test('long sections share the height evenly beside a short one', () => {
  const heights = sectionHeightsOf(sections(['a', 80], ['b', 3000], ['c', 3000]), 800);

  assert.equal(heights.a, 80 + SECTION_HEAD);
  assert.equal(heights.b, heights.c);
  assert.equal(sum(heights), 800);
});

test('a folded section is its head alone and gives its height to the open ones, unfolded the picture is the old one', () => {
  const stack = sections(['a', 9, { height: 200 }], ['b', 9, { height: 300 }], ['c', 9, { height: 300 }]);
  const before = sectionHeightsOf(stack, 800);
  const folded = sectionHeightsOf([stack[0], { ...stack[1], folded: true }, stack[2]], 800);

  assert.deepEqual(before, { a: 200, b: 300, c: 300 });
  assert.equal(folded.b, SECTION_HEAD);
  assert.ok(folded.a > before.a && folded.c > before.c);
  assert.equal(sum(folded), 800);
  assert.deepEqual(sectionHeightsOf(stack, 800), before);
});

test('all folded sections are heads', () => {
  const heights = sectionHeightsOf(sections(['a', 90, { folded: true }], ['b', 90, { folded: true }]), 800);

  assert.deepEqual(heights, { a: SECTION_HEAD, b: SECTION_HEAD });
});

test('a small window keeps the head and two rows, a smaller one every head', () => {
  const stack = sections(['a', 900, { height: 700 }], ['b', 900, { height: 100 }], ['c', 900, { height: 100 }]);
  const small = sectionHeightsOf(stack, 3 * SECTION_MIN + 30);

  assert.ok(Object.values(small).every((height) => height >= SECTION_MIN));
  assert.equal(sum(small), 3 * SECTION_MIN + 30);
  const smaller = sectionHeightsOf(stack, 2 * SECTION_MIN);
  assert.ok(Object.values(smaller).every((height) => height >= SECTION_HEAD));
  assert.equal(sum(smaller), 2 * SECTION_MIN);
  assert.deepEqual(sectionHeightsOf(stack, 10), { a: SECTION_HEAD, b: SECTION_HEAD, c: SECTION_HEAD });
  assert.equal(stackMinHeightOf(3), 3 * SECTION_HEAD);
});

test('a new section finds a place beside resized ones and leaves when it goes', () => {
  const stack = sections(['a', 9, { height: 300 }], ['b', 9, { height: 500 }]);
  const heights = sectionHeightsOf([...stack, { id: 'new', content: 4000 }], 800);

  assert.ok(heights.new >= SECTION_MIN && heights.new < 400);
  assert.ok(heights.a < heights.b);
  assert.equal(sum(heights), 800);
  assert.deepEqual(sectionHeightsOf(stack, 800), { a: 300, b: 500 });
});

test('a dragged section keeps its height when a section comes or goes', () => {
  const stack = sections(['a', 200, { height: 160 }], ['b', 60, { height: 200 }], ['c', 130]);

  assert.deepEqual(sectionHeightsOf(stack, 900), { a: 160, b: 200, c: 540 });
  assert.deepEqual(sectionHeightsOf([...stack, { id: 'new', content: 68 }], 900), {
    a: 160,
    b: 200,
    c: 130 + SECTION_HEAD,
    new: 900 - 360 - 130 - SECTION_HEAD,
  });
});

test('beside a dragged section the short ones are whole and the long ones share the rest', () => {
  const stack = sections(['a', 900, { height: 150 }], ['b', 100], ['c', 3000], ['d', 3000]);

  assert.deepEqual(sectionHeightsOf(stack, 900), { a: 150, b: 100 + SECTION_HEAD, c: 309, d: 309 });
});

test('dragged sections give way when a short new one has no room', () => {
  const heights = sectionHeightsOf(sections(['a', 9, { height: 300 }], ['b', 9, { height: 500 }], ['new', 100]), 800);

  assert.equal(heights.new, 100 + SECTION_HEAD);
  assert.equal(sum(heights), 800);
});

test('a drag gives a height to the sections it moved alone and changes no other', () => {
  const stack = sections(['a', 196], ['b', 68], ['c', 132], ['d', 68]);
  const heights = sectionHeightsOf(stack, 900);
  const moved = movedBorder(stack, { heights, below: 'b', by: -40 });
  const views = keptViews(stack, { heights, moved, views: { c: { folded: false } } });

  assert.deepEqual(views, { a: { height: heights.a - 40 }, b: { height: heights.b + 40 }, c: { folded: false } });
  assert.deepEqual(
    sectionHeightsOf(
      stack.map((section) => ({ ...section, ...views[section.id] })),
      900,
    ),
    moved,
  );
});

test('a border moves height between its two sections, past the smallest one into the next', () => {
  const stack = sections(['a', 9], ['b', 9], ['c', 9]);
  const heights = { a: 300, b: 300, c: 300 };

  assert.deepEqual(movedBorder(stack, { heights, below: 'b', by: 50 }), { a: 350, b: 250, c: 300 });
  assert.deepEqual(movedBorder(stack, { heights, below: 'b', by: 300 - SECTION_MIN + 40 }), {
    a: 640 - SECTION_MIN,
    b: SECTION_MIN,
    c: 260,
  });
  assert.deepEqual(movedBorder(stack, { heights, below: 'c', by: -9999 }), {
    a: SECTION_MIN,
    b: SECTION_MIN,
    c: 900 - 2 * SECTION_MIN,
  });
});

test('a border passes over a folded section', () => {
  const stack = sections(['a', 9], ['b', 9, { folded: true }], ['c', 9]);

  assert.deepEqual(movedBorder(stack, { heights: { a: 300, b: SECTION_HEAD, c: 300 }, below: 'c', by: -100 }), {
    a: 200,
    b: SECTION_HEAD,
    c: 400,
  });
});
