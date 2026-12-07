import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergedPartFileOf } from './merged-parts.mts';

test('resolves @design/<layer>/<part> to the merged part of the importing product', () => {
  const designRoot = '/project/.ethlete/design';

  assert.equal(
    mergedPartFileOf(
      designRoot,
      '@design/foundations/logo',
      `${designRoot}/tomflix/sketches/elements-header/a/direction.component.ts?t=1`,
    ),
    `${designRoot}/tomflix/foundations/logo/direction.component.ts`,
  );
  assert.equal(
    mergedPartFileOf(
      designRoot,
      '@design/foundations/logo',
      `${designRoot}/tomflix/elements/header/direction.component.ts`,
    ),
    `${designRoot}/tomflix/foundations/logo/direction.component.ts`,
  );
  assert.equal(mergedPartFileOf(designRoot, '@design/foundations/logo', '/project/src/main.ts'), null);
  assert.equal(mergedPartFileOf(designRoot, '@ethlete/core', `${designRoot}/tomflix/a.ts`), null);
});
