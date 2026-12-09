import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scopeRowsOf } from '../src/app/scope-rows.mts';

const scope = {
  note: 'n-1',
  caseId: 'hover-dark',
  theme: { surface: 'dark', color: null },
  forms: [{ inputs: { label: 'Drama', selected: true } }, { inputs: { label: 'Drama', selected: false } }],
  touches: ['interaction:hover', 'surface:dark'],
};

test('every base form is a row at the noted interaction, labelled by its inputs', () => {
  assert.deepEqual(scopeRowsOf(scope), [
    { key: '0', label: 'label=Drama, selected=true', inputs: { label: 'Drama', selected: true }, interaction: 'hover' },
    {
      key: '1',
      label: 'label=Drama, selected=false',
      inputs: { label: 'Drama', selected: false },
      interaction: 'hover',
    },
  ]);
});

test('a form without inputs and a scope without a noted interaction still make a row', () => {
  assert.deepEqual(scopeRowsOf({ ...scope, forms: [{ inputs: {} }], touches: [] }), [
    { key: '0', label: 'ohne Eingaben', inputs: {}, interaction: null },
  ]);
});

test('an object or long input value is shortened in the label', () => {
  const [row] = scopeRowsOf({ ...scope, forms: [{ inputs: { movie: { title: 'x' }, text: 'y'.repeat(41) } }] });

  assert.equal(row?.label, 'movie={"title":"x"}, text=…');
});
