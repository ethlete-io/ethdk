import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  drawsRoundOn,
  handMoveOnLanding,
  handMoveOnMove,
  handMoveOnWork,
  isClosedByLanding,
  middleHoldOf,
  NO_HAND_MOVE,
  placedRowOn,
  showsOneOf,
  stepViewsOn,
} from '../src/app/canvas-hold.ts';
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

const roundsOf = (count, { expanded = [], height = 1000 } = {}) => {
  const rounds = Array.from({ length: count }, (_, at) => ({
    number: at + 1,
    note: '',
    title: 'Startseite',
    plural: 'Aufbauten',
    replies: [],
    options: KEYS.map((id) => ({ id, name: id, page: { sections: [] } })),
  }));
  const ids = rounds.flatMap(({ number }) =>
    KEYS.flatMap((key) => [`r${number}:${key}:desktop`, `r${number}:${key}:phone`]),
  );

  return pageVariantsLayoutOf({
    zoom: SCALE,
    heights: Object.fromEntries(ids.map((id) => [id, height])),
    expanded: new Set(expanded),
    rounds,
  });
};
const rowTop = (layout, id) => layout.rows.find((row) => row.id === id).y;
const placedOn = (layout, id) => ({ id, ty: 72 - rowTop(layout, id) * SCALE, scale: SCALE });

test('a round Studio put in view is held no more once a new round closes it, and the view stays', () => {
  const [from, to] = [roundsOf(1), roundsOf(2)];
  const row = placedOn(from, 'round-1');

  assert.ok(rowTop(to, 'round-1') > rowTop(from, 'round-1'));
  assert.equal(placedRowOn(row, { from, to, view: row }), null);
  assert.equal(middleHoldOf({ from, to, view: { ...row, height: HEIGHT }, last: null }).ty, row.ty);
});

test('a round that still stands open keeps its place when a new round lands above it or one there grows', () => {
  const steps = [roundsOf(1), roundsOf(2, { expanded: [1] }), roundsOf(2, { expanded: [1], height: 1600 })];
  const row = placedOn(steps[0], 'round-1');
  const held = steps.slice(1).reduce((last, to, at) => placedRowOn(last, { from: steps[at], to, view: last }), row);

  assert.equal(held.ty + rowTop(steps[2], 'round-1') * SCALE, 72);
  assert.notEqual(held.ty, row.ty);
});

test('a new round closes the newest one only: a round the person closes keeps its heading in place', () => {
  const closes = (from, to) => isClosedByLanding('round-1', { from, to });

  assert.equal(closes(roundsOf(1), roundsOf(2)), true);
  assert.equal(closes(roundsOf(1), roundsOf(2, { expanded: [1] })), false);
  assert.equal(closes(roundsOf(2, { expanded: [1] }), roundsOf(2)), false);
  assert.equal(closes(roundsOf(2), roundsOf(3)), false);
});

const workOn = (move, ...states) => states.reduce((last, state) => handMoveOnWork(last, state), move);
const OPENED = { begun: 0, busy: false };
const BEGUN = { begun: 1, busy: true };
const IDLE = { begun: 1, busy: false };

test('a move by hand counts from the beginning of the work to the landing shown, also after its turn ended', () => {
  assert.equal(handMoveOnMove(workOn(NO_HAND_MOVE, OPENED, BEGUN, IDLE)).isMoved, true);
  assert.equal(workOn(handMoveOnMove(workOn(NO_HAND_MOVE, BEGUN)), IDLE, BEGUN).isMoved, true);
  assert.equal(handMoveOnMove(workOn(NO_HAND_MOVE, { begun: 0, busy: true })).isMoved, true);
});

test('a move after opening a chat, before a newer beginning or after the landing does not count', () => {
  assert.equal(workOn(handMoveOnMove(workOn(NO_HAND_MOVE, OPENED)), BEGUN).isMoved, false);
  assert.equal(workOn(handMoveOnMove(workOn(NO_HAND_MOVE, BEGUN, IDLE)), { begun: 2, busy: true }).isMoved, false);
  assert.equal(handMoveOnMove(workOn(handMoveOnLanding(workOn(NO_HAND_MOVE, BEGUN)), IDLE)).isMoved, false);
});

test('a turn nobody set going, such as an undo, ends without a move after it counting', () => {
  const turn = workOn(NO_HAND_MOVE, { begun: 0, busy: true });
  assert.equal(handMoveOnMove(workOn(turn, OPENED)).isMoved, false);
  assert.equal(workOn(handMoveOnMove(turn), OPENED).isMoved, true);
});

test('opening a chat whose work began earlier keeps what the person moved', () => {
  const moved = handMoveOnMove(workOn(NO_HAND_MOVE, { begun: 3, busy: true }));
  assert.equal(workOn(moved, { begun: 2, busy: false }, { begun: 3, busy: true }).isMoved, true);
});

test('a step that takes the last one back returns to its view, any other step keeps the view it left', () => {
  const [page, round] = [
    { key: '', scale: 1, tx: 0, ty: 0 },
    { key: 'section:a:1', scale: 1, tx: 0, ty: -900 },
  ];
  const { views, back } = stepViewsOn([], { key: round.key, left: page });

  assert.deepEqual([views, back], [[page], null]);
  assert.deepEqual(stepViewsOn(views, { key: '', left: round }), { views: [], back: page });
  assert.deepEqual(stepViewsOn(views, { key: 'section:b:1', left: round }), { views: [page, round], back: null });
});

test('a frame shows once it is whole or a quarter of the viewport in view', () => {
  const view = { scale: 0.5, tx: 0, ty: 0, width: 800, height: 800 };
  const shows = (frame) => showsOneOf([{ x: 0, w: 400, ...frame }], view);

  assert.equal(shows({ y: 1400, h: 100 }), true);
  assert.equal(shows({ y: 1300, h: 2000 }), false);
  assert.equal(shows({ y: 1200, h: 2000 }), true);
  assert.equal(shows({ y: 1700, h: 100 }), false);
  assert.equal(shows({ y: 0, h: 100, x: 1700 }), false);
});
