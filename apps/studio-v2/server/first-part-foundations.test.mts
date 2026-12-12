import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changedFixedValuesOf, firstPartSeedStylesOf } from './first-part-foundations.mts';

test('a part may not change a value a merged foundation fixed', () => {
  const scale = { '--et-spacing': '0.4rem', '--et-font-family': 'Inter' };
  assert.deepEqual(
    changedFixedValuesOf([':host { --et-spacing: 0.5rem; --et-font-family: Inter; --et-radius-sm: 4px; }'], scale),
    [{ name: '--et-spacing', value: '0.5rem', fixed: '0.4rem', foundation: 'foundations/spacing' }],
  );
});

test('a typography seed sets both families when the picked part declares one', () => {
  assert.match(
    firstPartSeedStylesOf({ part: 'foundations/typography', values: { '--et-font-family': "'Fraunces', serif" } }),
    /--et-font-family: 'Fraunces', serif; --et-font-family-heading: 'Fraunces', serif;/u,
  );
});
