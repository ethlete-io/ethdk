import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutChangeNeedsFit } from '../src/app/canvas-layout.ts';

test('a layout change while the canvas has zero height keeps a manual zoom', () => {
  const layout = {
    rows: [],
    frames: [{ id: 'f', selectId: 'f', x: 600, y: 0, w: 100, h: 100 }],
    bounds: { width: 700, height: 100 },
    zoom: 1,
  };
  const view = { scale: 2, tx: 0, ty: 0, width: 400 };

  assert.equal(layoutChangeNeedsFit(layout, { ...view, height: 0 }), false);
  assert.equal(layoutChangeNeedsFit(layout, { ...view, height: 400 }), true);
});
