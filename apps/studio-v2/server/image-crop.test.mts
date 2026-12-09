import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isCroppedByFrame } from '../src/app/image-crop.mts';

test('an image alone in an overflow-hidden frame is a crop, not a cut', () => {
  const frame = { childElementCount: 1 };

  assert.equal(isCroppedByFrame({ localName: 'img', parentElement: frame }, frame), true);
});

test('an image next to other content in a clipping frame still counts as cut', () => {
  const frame = { childElementCount: 2 };

  assert.equal(isCroppedByFrame({ localName: 'img', parentElement: frame }, frame), false);
});

test('text leaves are never crops', () => {
  const frame = { childElementCount: 1 };

  assert.equal(isCroppedByFrame({ localName: 'span', parentElement: frame }, frame), false);
});
