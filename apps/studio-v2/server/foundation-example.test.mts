import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clampedRadiusLabel, spacingExampleStepsOf, spacingMeasureLabel } from '../src/app/foundation-example.mts';

test('saitenatelier uses distinct measured distances from its merged 4px ladder', () => {
  const steps = spacingExampleStepsOf([1, 2, 3, 4, 6, 8, 12, 16, 24, 32]);

  assert.deepEqual(steps, { padding: 4, entryGap: 2, fieldGap: 3 });
  assert.equal(spacingMeasureLabel('4px', '16px'), '16px · ×4');
  assert.equal(spacingMeasureLabel('4px', '8px'), '8px · ×2');
  assert.equal(spacingMeasureLabel('4px', '12px'), '12px · ×3');
});

test('measurements use the resolved unit and available ladder steps', () => {
  assert.deepEqual(spacingExampleStepsOf([1, 2, 4, 8]), { padding: 4, entryGap: 2, fieldGap: 2 });
  assert.equal(spacingMeasureLabel('6px', '24px'), '24px · ×4');
  assert.equal(spacingMeasureLabel('4px', '6px'), '6px · ×1.5');
  assert.equal(spacingMeasureLabel('0px', '8px'), null);
});

test('saitenatelier’s full radius reports where the drawn arc is clamped', () => {
  assert.equal(clampedRadiusLabel('12px', '80px'), null);
  assert.equal(clampedRadiusLabel('9999px', '80px'), '40px');
});
