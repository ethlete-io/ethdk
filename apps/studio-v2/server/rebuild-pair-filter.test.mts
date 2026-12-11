import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lanesOf, pairsOfQuery } from '../src/app/rebuild-pair-filter.mts';

const pairs = ['a', 'b', 'c', 'd'].map((id) => ({ id }));

test('shows every pair when the query names none', () => {
  assert.deepEqual(pairsOfQuery(pairs, '?consumer=tomflix'), pairs);
});

test('shows only the named pairs, in rebuild order', () => {
  assert.deepEqual(pairsOfQuery(pairs, '?consumer=x&pair=c&pair=a&pair=zzz'), [{ id: 'a' }, { id: 'c' }]);
});

test('splits ids into lanes that together hold each id once', () => {
  const ids = Array.from({ length: 65 }, (_, index) => `id-${index}`);
  const lanes = lanesOf(ids, 4);

  assert.equal(lanes.length, 4);
  assert.deepEqual(lanes.flat(), ids);
  assert.ok(Math.max(...lanes.map((lane) => lane.length)) <= 17);
  assert.deepEqual(lanesOf(['x'], 4), [['x']]);
  assert.deepEqual(lanesOf([], 4), []);
});
