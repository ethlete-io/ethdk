import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellDirectionOf } from './grid-head-hints.mts';

const direction = {
  key: 'a',
  description: 'd',
  cost: 'c',
  readyHints: ['Text läuft über', 'Text läuft über', 'Kontrast'],
  drawnProblems: ['<aside> hat etAutoSurface, malt aber den Hintergrund der Eltern-Fläche'],
};

test('a cell direction carries no description, cost, ready hints or drawn problems', () => {
  const cell = cellDirectionOf(direction);

  assert.deepEqual(cell.readyHints, []);
  assert.deepEqual(cell.drawnProblems, []);
  assert.equal(cell.description, null);
  assert.equal(cell.cost, null);
  assert.equal(cell.key, 'a');
});
