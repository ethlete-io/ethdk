import assert from 'node:assert/strict';
import { test } from 'node:test';
import { destinationTextOf, parseDestination } from './drawing-destination.mts';

test('--to reads a sub-part, a switch, a combination and none', () => {
  assert.deepEqual(parseDestination('sub-part elements/filter-bar'), { kind: 'sub-part', part: 'elements/filter-bar' });
  assert.deepEqual(parseDestination('switch films=0'), { kind: 'switch', switch: 'films', value: 0 });
  assert.deepEqual(parseDestination('switch state=loading'), { kind: 'switch', switch: 'state', value: 'loading' });
  assert.deepEqual(parseDestination('sub-part elements/filter-bar+switch filter=true'), {
    kind: 'combination',
    of: [
      { kind: 'sub-part', part: 'elements/filter-bar' },
      { kind: 'switch', switch: 'filter', value: true },
    ],
  });
  assert.equal(parseDestination('none'), null);
});

test('a --to that names no destination throws with the grammar', () => {
  for (const bad of ['', 'sub-part', 'switch films', 'switch =1', 'page elements/x', 'sub-part a/b+none'])
    assert.throws(() => parseDestination(bad), /sub-part <layer>\/<name> \| switch <name>=<value>/u, bad);
});

test('the text of a destination reads back as the same destination', () => {
  for (const text of ['sub-part elements/filter-bar', 'switch films=0', 'switch state=loading', 'none'])
    assert.equal(destinationTextOf(parseDestination(text)), text);
  assert.equal(
    destinationTextOf(parseDestination('sub-part elements/filter-bar + switch filter=true')),
    'sub-part elements/filter-bar+switch filter=true',
  );
});
