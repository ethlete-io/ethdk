import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gridOf, iconBoardOf, strokeOf, strokePxOf } from '../src/app/icon-board.mts';

const stroked = (width: string, box = 16) =>
  `<svg viewBox="0 0 ${box} ${box}" stroke="currentColor" stroke-width="${width}"><path d="M1 1h4"/></svg>`;
const filled = '<svg viewBox="0 0 448 512"><path fill="currentColor" d="M0 0h1"/></svg>';

test('reads the grid from the larger viewBox side', () => {
  assert.equal(gridOf(filled), 512);
  assert.equal(gridOf('<svg/>'), 24);
});

test('reads the stroke width, null for a filled icon', () => {
  assert.equal(strokeOf(stroked('1.4')), 1.4);
  assert.equal(strokeOf(filled), null);
  assert.equal(strokePxOf({ stroke: 1.4, grid: 16 }), 2.1);
});

test('a product file replaces the SDK icon of its name and is marked as its own', () => {
  const board = iconBoardOf(
    [
      { name: 'et-check', data: stroked('1.4') },
      { name: 'et-plus', data: stroked('1.4') },
    ],
    [
      { name: 'et-check', svg: stroked('2', 24) },
      { name: 'sa-phone', svg: stroked('2', 24) },
    ],
  );

  assert.deepEqual(
    board.icons.map(({ name, own, grid }) => [name, own, grid]),
    [
      ['et-check', true, 24],
      ['et-plus', false, 16],
    ],
  );
  assert.deepEqual(board.unmatched, ['sa-phone']);
});

test('names the icons whose stroke differs from the common one, and the filled ones', () => {
  const board = iconBoardOf(
    [
      { name: 'a', data: stroked('1.4') },
      { name: 'b', data: stroked('1.4') },
      { name: 'c', data: stroked('2') },
      { name: 'd', data: filled },
    ],
    [],
  );

  assert.equal(board.commonStroke, 2.1);
  assert.deepEqual(
    board.strokeOutliers.map(({ name }) => name),
    ['c'],
  );
  assert.deepEqual(
    board.filled.map(({ name }) => name),
    ['d'],
  );
});
