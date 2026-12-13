import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellDirectionOf } from '../src/app/grid-head-hints.mts';

const direction = {
  key: 'a',
  description: 'd',
  cost: 'c',
  readyHints: ['Text läuft über', 'Text läuft über', 'Kontrast'],
};

test('a cell direction carries no description, cost or ready hints', () => {
  const cell = cellDirectionOf(direction);

  assert.deepEqual(cell.readyHints, []);
  assert.equal(cell.description, null);
  assert.equal(cell.cost, null);
  assert.equal(cell.key, 'a');
});
