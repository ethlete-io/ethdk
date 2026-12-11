import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitScaleOf, MIN_STAGE_FIT } from '../src/app/stage-scale.mts';

test('a fitted cell scales to the stage while the stage is wide enough', () => {
  assert.equal(fitScaleOf(720, 1440), 0.5);
  assert.equal(fitScaleOf(2000, 1440), 1);
});

test('a stage below the floor keeps the cell at the floor instead of shrinking to zero', () => {
  assert.equal(fitScaleOf(0, 1440), MIN_STAGE_FIT / 1440);
  assert.equal(fitScaleOf(40, 1440), MIN_STAGE_FIT / 1440);
});
