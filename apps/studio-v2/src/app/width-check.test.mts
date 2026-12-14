import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkWidthsOf } from './width-check.mts';

test('a part is checked at each product width and at 320, once each, narrowest first', () => {
  assert.deepEqual(checkWidthsOf([1440, 390]), [320, 390, 1440]);
  assert.deepEqual(checkWidthsOf([320, 1024]), [320, 1024]);
  assert.deepEqual(checkWidthsOf([]), [320]);
});
