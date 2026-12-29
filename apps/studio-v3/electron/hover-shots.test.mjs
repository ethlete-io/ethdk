import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOVER, hoverShotsOf } from './change-shots.mjs';

const PAGE = { width: 8, height: 1000 };

/** Shots of a `page` whose component paints `hovered`, rows by their value, only under the pointer. */
const shotsOf = async (hovered, { now = null } = {}) => {
  const saved = [];
  const renderBitmaps = async ({ layoutRounds }) => {
    const { component } = layoutRounds[0].variants[0].page;
    const bitmap = Buffer.alloc(PAGE.width * PAGE.height * 4, 10);
    if (component.condition?.when)
      for (const [row, value] of Object.entries(component.hovered))
        bitmap.fill(value, row * PAGE.width * 4, (Number(row) + 1) * PAGE.width * 4);

    return { shots: [{ ...PAGE, bitmap }] };
  };
  const { shots } = await hoverShotsOf({
    state: { page: { component: { hovered: now ?? {} } } },
    id: 'a',
    drawId: 'a',
    component: { hovered },
    pageNow: now && new Map(),
    dir: '/shots',
    renderBitmaps,
    savePng: async (path, { height }) => saved.push(height),
  });
  assert.ok(shots.every(({ state, device }) => state === HOVER && device === 'desktop'));

  return saved;
};

test('each place the pointer changes is a picture of its own, a page it leaves alone has none', async () => {
  assert.deepEqual(await shotsOf({ 100: 200, 110: 200, 800: 90 }), [171, 161]);
  assert.deepEqual(await shotsOf({}), []);
});

test('a change to a place shows only what the pointer does differently there', async () => {
  assert.deepEqual(await shotsOf({ 100: 200, 800: 90 }, { now: { 100: 200, 800: 90 } }), []);
  assert.deepEqual(await shotsOf({ 100: 200, 800: 90 }, { now: { 100: 200, 800: 40 } }), [161]);
});
