import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pendingUsesOf } from '../src/app/pending-uses.mts';

const sketches = [
  { product: 'site', id: 'components-site-header', change: { part: 'components/site-header' } },
  { product: 'other', id: 'components-nav-link', change: { part: 'components/nav-link' } },
  { product: 'site', id: 'pages-preise', change: null },
];

test('a used part with an open edit sketch names that sketch', () => {
  assert.deepEqual(pendingUsesOf(['components/site-header', 'components/nav-link'], sketches, 'site'), [
    { part: 'components/site-header', sketch: 'components-site-header' },
  ]);
});

test('without an open edit sketch of a used part there is nothing pending', () => {
  assert.deepEqual(pendingUsesOf(['components/footer'], sketches, 'site'), []);
  assert.deepEqual(pendingUsesOf([], sketches, 'site'), []);
});
