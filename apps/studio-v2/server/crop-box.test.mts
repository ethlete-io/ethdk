import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cropBoxOf } from '../src/app/crop-box.mts';

test('the crop of a part with a fractional edge ends at that edge, not in the next slot', () => {
  const top = 793 / 64;
  const bottom = 2214 / 64;

  assert.deepEqual(cropBoxOf([{ x: 0.0000001, y: top + 1e-9, width: 320, height: bottom - top + 1e-9 }]), {
    left: 0,
    top,
    width: 320,
    height: bottom - top,
  });
});
