import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cutEdgesOf } from '../src/app/cut-edge.mts';

test('a header link 10px past the right edge of a 390px phone frame is marked on that edge along its height', () => {
  assert.deepEqual(cutEdgesOf({ x: 320, y: 16, width: 80, height: 20 }, { x: 0, y: 0, width: 390, height: 800 }), [
    { side: 'right', x: 390, y: 16, length: 20 },
  ]);
});

test('a line hidden below a clipping card is marked on the card bottom across its width', () => {
  assert.deepEqual(cutEdgesOf({ x: 8, y: 40, width: 60, height: 17 }, { x: 8, y: 8, width: 200, height: 24 }), [
    { side: 'bottom', x: 8, y: 32, length: 60 },
  ]);
});

test('a box inside its clip within the tolerance has no cut edge', () => {
  assert.deepEqual(cutEdgesOf({ x: -0.5, y: 0, width: 391, height: 20 }, { x: 0, y: 0, width: 390, height: 800 }), []);
});
