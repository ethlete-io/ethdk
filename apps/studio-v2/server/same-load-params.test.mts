import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pairParamsOf, sameLoadParams } from '../src/app/same-load-params.mts';

const merged = {
  entry: '/p/.ethlete/design/tomflix/foundations/logo/direction.component.ts',
  changedAt: '2026-12-12T00:03:57.992Z',
  themes: ['/p/.ethlete/design/tomflix/foundations/colors/direction.component.ts'],
};
const sketchA = {
  entry: '/p/.ethlete/design/tomflix/sketches/foundations-logo/a/direction.component.ts',
  changedAt: '2026-12-12T00:03:33.478Z',
  themes: ['/p/.ethlete/design/tomflix/foundations/colors/direction.component.ts'],
};

test('a logo change pair keeps its load when the parts list hands fresh copies of the same summaries', () => {
  const first = pairParamsOf({ ...merged, themes: [...merged.themes] }, { ...sketchA }, 1797033813478);
  const again = pairParamsOf({ ...merged, themes: [...merged.themes] }, { ...sketchA }, 1797033813478);

  assert.ok(sameLoadParams(first, again));
});

test('a pair loads again when the after side changes on disk', () => {
  const first = pairParamsOf(merged, sketchA, 1797033813478);
  const changed = pairParamsOf(merged, sketchA, 1797033830000);

  assert.ok(!sameLoadParams(first, changed));
  assert.ok(!sameLoadParams(first, undefined));
});
