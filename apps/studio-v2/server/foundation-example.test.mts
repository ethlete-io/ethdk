import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  clampedRadiusLabel,
  spacingExampleStepsOf,
  spacingMeasureLabel,
  typeScaleOf,
} from '../src/app/foundation-example.mts';
import { cssOf } from './source-css.mts';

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

const saitenatelierTypography = readFileSync(
  new URL('./__fixtures__/saitenatelier-typography.direction.component.ts.txt', import.meta.url),
  'utf8',
);

test('saitenatelier’s typography example names every step its direction defines, largest first', () => {
  const { steps, vars } = typeScaleOf(cssOf(saitenatelierTypography));

  assert.deepEqual(
    steps.map(({ name }) => name),
    ['Display', 'H2', 'H3', 'Lead', 'Body', 'Small', 'Eyebrow', 'Tag'],
  );
  assert.equal(vars['--display'], '64px');
  assert.deepEqual(steps[0]?.style, {
    color: 'var(--et-surface-color-solid)',
    'font-family': 'var(--et-font-family-heading)',
    'font-size': 'var(--display)',
    'line-height': '1.1',
    'font-weight': 'var(--heading-weight)',
    'letter-spacing': 'var(--heading-tracking)',
  });
  assert.equal(steps.find(({ name }) => name === 'Eyebrow')?.style['text-transform'], 'uppercase');
});

test('a direction cell reads the same steps from Angular’s compiled styles', () => {
  const compiled = [
    '[_nghost-%COMP%] { --lead: 20px; font-family: var(--et-font-family); font-size: 16px; }',
    'h2[_ngcontent-%COMP%], .s-h2[_ngcontent-%COMP%] { font-size: 2.4rem; font-weight: 600; }',
    '.lead[_ngcontent-%COMP%] { font-size: var(--lead); } h2[_ngcontent-%COMP%] em[_ngcontent-%COMP%] { color: red; }',
    '@media (max-width: 600px) { h2[_ngcontent-%COMP%] { font-size: 1.8rem; } }',
  ];
  const { steps, base } = typeScaleOf(compiled);

  assert.deepEqual(base, { 'font-family': 'var(--et-font-family)', 'font-size': '16px' });
  assert.deepEqual(
    steps.map(({ name, style }) => [name, style['font-size'], style['font-weight']]),
    [
      ['H2', '2.4rem', '600'],
      ['Lead', 'var(--lead)', undefined],
    ],
  );
});
