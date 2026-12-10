import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cropBoxOf, insideCropOf } from '../src/app/crop-box.mts';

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

test('a cropped user cell names only the elements inside its crop', () => {
  const crop = cropBoxOf([{ x: 900, y: 0, width: 200, height: 40 }]);
  const facts = [
    { label: 'Öffnungszeiten', x: 910, y: 10, width: 100, height: 20 },
    { label: 'Start', x: 20, y: 10, width: 60, height: 20 },
    { label: 'path', x: 1100, y: 0, width: 24, height: 24 },
  ];

  assert.deepEqual(
    insideCropOf(facts, crop).map(({ label }) => label),
    ['Öffnungszeiten'],
  );
  assert.equal(insideCropOf(facts, null).length, 3);
});
