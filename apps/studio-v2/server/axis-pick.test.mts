import assert from 'node:assert/strict';
import { test } from 'node:test';
import { axisPickAfter, axisSelectsOf } from '../src/app/axis-pick.mts';
import { partAxesOf, THEME_AXIS, WIDTH_AXIS } from '../src/app/axis-rows.mts';

test('a pick of one axis shows one "Achse" select and stays one axis', () => {
  const pick = { rows: WIDTH_AXIS };

  assert.deepEqual(axisSelectsOf(pick), [{ key: 'rows', label: 'Achse' }]);
  assert.deepEqual(axisPickAfter(pick, 'rows', THEME_AXIS), { rows: THEME_AXIS });
});

test('a pick of two axes shows rows and columns and swaps them on the other side', () => {
  const pick = { rows: 'variant', columns: THEME_AXIS };

  assert.deepEqual(
    axisSelectsOf(pick).map(({ label }) => label),
    ['Zeilen', 'Spalten'],
  );
  assert.deepEqual(axisPickAfter(pick, 'rows', THEME_AXIS), { rows: THEME_AXIS, columns: 'variant' });
  assert.deepEqual(axisPickAfter(pick, 'columns', 'size'), { rows: 'variant', columns: 'size' });
});

test('a part with no axis shows no select, as the merged components/toolbar of the sdk product has none', () => {
  assert.deepEqual(axisSelectsOf(partAxesOf([])), []);
});
