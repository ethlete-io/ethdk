import assert from 'node:assert/strict';
import { test } from 'node:test';
import { userWidthsOf } from '../src/app/user-widths.mts';

// Tom 10.12. (B1501): a user at the phone width cut its desktop header, so the change showed a cut both sides.
test('a user with no known container width is drawn at the widest product width', () => {
  const sketch = {
    productWidths: [390, 1440, 768],
    containers: [
      { user: 'components/site-header', width: null },
      { user: 'components/card', width: 320 },
    ],
  };

  assert.deepEqual(userWidthsOf(sketch, 'components/site-header'), [1440]);
  assert.deepEqual(userWidthsOf(sketch, 'components/card'), [320]);
  assert.deepEqual(userWidthsOf(sketch, 'pages/start'), [1440]);
  assert.deepEqual(userWidthsOf({ productWidths: [], containers: [] }, 'pages/start'), [null]);
});
