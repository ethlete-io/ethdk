import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sameTreeGroups, treeSourceKeeper } from '../src/app/tree-sources.ts';

const group = (over = {}) => ({ id: 'a', key: 'rows', value: null, source: {}, ...over });

test('a group keeps its source while only the mark moves, and gets the new one with new rows', () => {
  const keep = treeSourceKeeper();
  const first = keep(group());
  const marked = keep(group({ value: 'x' }));
  assert.equal(marked.source, first.source);
  assert.equal(marked.value, 'x');
  assert.notEqual(keep(group({ id: 'b' })).source, first.source);
  assert.notEqual(keep(group({ key: 'other rows' })).source, first.source);
});

test('groups differ by their rows, their mark and their number', () => {
  assert.ok(sameTreeGroups([group()], [group()]));
  assert.ok(!sameTreeGroups([group()], [group({ value: 'x' })]));
  assert.ok(!sameTreeGroups([group()], [group({ key: 'other rows' })]));
  assert.ok(!sameTreeGroups([group()], [group(), group({ id: 'b' })]));
});
