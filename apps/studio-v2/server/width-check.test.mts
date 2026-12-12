import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkWidthsOf, widthHintOf } from '../src/app/width-check.mts';

test('a part is checked at each product width and at 320, once each, narrowest first', () => {
  assert.deepEqual(checkWidthsOf([1440, 390]), [320, 390, 1440]);
  assert.deepEqual(checkWidthsOf([320, 1024]), [320, 1024]);
  assert.deepEqual(checkWidthsOf([]), [320]);
});

test('no hint when the drawing fits every checked width', () => {
  assert.equal(
    widthHintOf([
      { width: 320, contentWidth: 320 },
      { width: 1440, contentWidth: 180 },
    ]),
    null,
  );
  assert.equal(widthHintOf([]), null);
});

test('the hint names each width the drawing overflows, narrowest first, with the width it needs', () => {
  assert.equal(
    widthHintOf([
      { width: 1440, contentWidth: 1440 },
      { width: 390, contentWidth: 412 },
      { width: 320, contentWidth: 412 },
    ]),
    'Zu breit für 320 px (braucht 412 px), 390 px (braucht 412 px)',
  );
});
