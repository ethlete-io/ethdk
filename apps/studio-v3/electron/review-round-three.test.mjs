import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resizeNeedsFit } from '../src/app/canvas-layout.ts';

test('a canvas collapsed to zero width keeps a manual zoom', () => {
  const layout = {
    rows: [],
    frames: [{ id: 'f', selectId: 'f', x: 600, y: 0, w: 100, h: 100 }],
    bounds: { width: 700, height: 100 },
    zoom: 1,
  };
  const zoomed = { scale: 2, tx: 0, ty: 0, height: 400 };

  assert.equal(resizeNeedsFit(layout, { moved: true, ...zoomed, width: 0 }), false);
  assert.equal(resizeNeedsFit(layout, { moved: false, ...zoomed, width: 0 }), false);
});
