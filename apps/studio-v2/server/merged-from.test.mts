import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergedFromOf } from '../src/app/merged-from.mts';

test('a merge names its direction and round', () => {
  assert.equal(mergedFromOf({ variant: 'b', round: 'r2' }), 'Gemergt aus Richtung b, Runde r2');
});

test('a merge that stored no round names the direction alone', () => {
  assert.equal(mergedFromOf({ variant: 'a' }), 'Gemergt aus Richtung a');
});

test('a legacy merge without a direction says so instead of ending on an empty name', () => {
  assert.equal(mergedFromOf({ variant: null }), 'Gemergt, die Richtung ist nicht festgehalten');
});
