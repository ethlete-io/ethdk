import assert from 'node:assert/strict';
import { test } from 'node:test';
import { elementCasesOf } from '../src/app/element-cases.mts';
import type { PartCase } from '../src/app/part-cases.types.ts';

const theme = { surface: null, color: null };
const caseOf = (id: string, row: string, column: string): PartCase => ({
  id,
  row,
  column,
  inputs: {},
  interaction: column,
  theme,
});

test('an element shows each named case once across product widths, but keeps every interaction of a row', () => {
  const cases = [
    caseOf('small-phone', 'klein', 'phone'),
    caseOf('small-desktop', 'klein', 'desktop'),
    caseOf('big-rest', 'groß', 'rest'),
    caseOf('big-hover', 'groß', 'hover'),
  ];

  assert.deepEqual(
    elementCasesOf(cases, [{ name: 'phone' }, { name: 'desktop' }]).map(({ cell, label }) => [cell.id, label]),
    [
      ['small-phone', 'klein'],
      ['big-rest', 'groß rest'],
      ['big-hover', 'groß hover'],
    ],
  );
});
