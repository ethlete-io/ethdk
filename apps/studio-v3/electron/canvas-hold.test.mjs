import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawsRoundOn, middleHoldOf, placedRowOn } from '../src/app/canvas-hold.ts';
import { pageVariantsLayoutOf } from '../src/app/canvas-layout.ts';

const SCALE = 0.5;
const HEIGHT = 900;
const KEYS = ['a', 'b', 'c'];

const layoutOf = (done = [], heights = {}) =>
  pageVariantsLayoutOf({
    zoom: SCALE,
    heights,
    rounds: [
      {
        number: 1,
        note: '',
        title: 'Startseite',
        plural: 'Aufbauten',
        replies: [],
        options: KEYS.map((id) => ({ id, name: id, page: { sections: [] }, inWork: !done.includes(id) })),
      },
    ],
  });

const measured = (key, height) => ({ [`r1:${key}:desktop`]: height, [`r1:${key}:phone`]: height });
const topOf = (layout, key) => layout.frames.find(({ id }) => id === `r1:${key}:desktop`).y;
const screenY = (layout, { key, ty }) => ty + topOf(layout, key) * SCALE;
const viewAt = (layout, { key, inside }) => ({
  ty: HEIGHT / 2 - (topOf(layout, key) + inside) * SCALE,
  scale: SCALE,
  height: HEIGHT,
});

/** The held view after every step from the first of `layouts` to the last. */
const run = (layouts, view) =>
  layouts.slice(1).reduce(
    ({ last, ty }, to, at) => {
      const hold = middleHoldOf({ from: layouts[at], to, view: { ...view, ty }, last });

      return { last: hold, ty: hold.ty };
    },
    { last: null, ty: view.ty },
  ).ty;

test('a variant above that is finished and measured leaves the variant at the middle where it is', () => {
  const layouts = [layoutOf(), layoutOf(['a']), layoutOf(['a'], measured('a', 3000))];
  const view = viewAt(layouts[0], { key: 'c', inside: 200 });

  assert.equal(screenY(layouts[2], { key: 'c', ty: view.ty }) - screenY(layouts[0], { key: 'c', ty: view.ty }), 1100);
  assert.equal(
    screenY(layouts[2], { key: 'c', ty: run(layouts, view) }),
    screenY(layouts[0], { key: 'c', ty: view.ty }),
  );
});

test('the variant at the middle keeps its top while it shrinks past the middle and grows again', () => {
  const layouts = [layoutOf(), layoutOf(['b']), layoutOf(['b'], measured('b', 3000))];
  const view = viewAt(layouts[0], { key: 'b', inside: 780 });

  assert.equal(run(layouts, view), view.ty);
});

test('a view the person moved between two changes holds what is at its middle then', () => {
  const [drawing, first, second] = [
    layoutOf(),
    layoutOf(['a'], measured('a', 3000)),
    layoutOf(['a', 'b'], { ...measured('a', 3000), ...measured('b', 2000) }),
  ];
  const last = middleHoldOf({
    from: drawing,
    to: first,
    view: viewAt(drawing, { key: 'a', inside: 100 }),
    last: null,
  });
  const view = viewAt(first, { key: 'c', inside: 100 });
  const { ty } = middleHoldOf({ from: first, to: second, view, last });

  assert.equal(screenY(second, { key: 'c', ty }), screenY(first, { key: 'c', ty: view.ty }));
});

test('a round counts as drawn once every other frame is measured', () => {
  assert.equal(drawsRoundOn(layoutOf(), {}), true);
  assert.equal(drawsRoundOn(layoutOf(['a']), {}), false);
  assert.equal(drawsRoundOn(layoutOf(['a']), measured('a', 3000)), true);
  assert.equal(drawsRoundOn(layoutOf(KEYS), {}), false);
});

test('a row Studio put in view stays there when what stands above it is measured, until the view is moved', () => {
  const layoutAt = (height) => {
    const layout = layoutOf([], measured('a', height));
    const row = { ...layout.rows[0], id: 'below', y: topOf(layout, 'c') };

    return { ...layout, rows: [...layout.rows, row] };
  };
  const [from, to] = [layoutAt(3000), layoutAt(400)];
  const view = { ty: 72 - topOf(from, 'c') * SCALE, scale: SCALE };
  const row = { id: 'below', ...view };
  const held = placedRowOn(row, { from, to, view });

  assert.equal(screenY(to, { key: 'c', ty: held.ty }), 72);
  assert.notEqual(held.ty, view.ty);
  assert.equal(placedRowOn(row, { from, to, view: { ...view, ty: view.ty + 10 } }), null);
  assert.equal(placedRowOn(row, { from, to: layoutOf(), view }), null);
});
