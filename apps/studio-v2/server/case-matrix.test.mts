import assert from 'node:assert/strict';
import { test } from 'node:test';
import { interactionFoldOf } from '../src/app/case-matrix.mts';

const theme = { surface: null, color: null };
const caseOf = (row: string, column: string, interaction: string, label = row) => ({
  id: `${row}-${column}`,
  row,
  column,
  inputs: { label },
  interaction,
  theme,
});

test('columns that differ only by interaction fold into one switch, in case order', () => {
  const cases = ['filled', 'ghost'].flatMap((row) => [
    caseOf(row, 'Rest', 'rest'),
    caseOf(row, 'Hover', 'hover'),
    caseOf(row, 'Fokus', 'focus-visible'),
  ]);

  assert.deepEqual(interactionFoldOf(cases), ['rest', 'hover', 'focus-visible']);
});

test('columns with their own inputs, or one interaction only, stay columns', () => {
  assert.equal(interactionFoldOf([caseOf('v', 'Fokus', 'focus-visible', 'a'), caseOf('v', 'Rest', 'rest', 'b')]), null);
  assert.equal(interactionFoldOf([caseOf('v', 'sm', 'rest'), caseOf('v', 'md', 'rest')]), null);
  assert.equal(interactionFoldOf([caseOf('v', 'Rest', 'rest'), caseOf('v', 'Rest 2', 'rest')]), null);
});
