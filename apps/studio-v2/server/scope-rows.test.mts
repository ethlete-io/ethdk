import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scopeRowsOf } from '../src/app/scope-rows.mts';
import type { SketchScope } from '../src/app/sketch.types.ts';

const form = {
  inputs: { label: 'Drama', selected: true },
  caseId: 'hover-dark',
  theme: { surface: 'dark', color: null },
};
const scope: SketchScope = {
  note: 'n-1',
  caseId: 'hover-dark',
  theme: { surface: 'dark', color: null },
  forms: [
    form,
    { inputs: { label: 'Drama', selected: false }, caseId: 'delete-hover', theme: { surface: 'dark', color: 'error' } },
  ],
  touches: ['interaction:hover', 'surface:dark'],
};

test('every base form is a row at the noted interaction in the theme of its own case, labelled by its inputs', () => {
  assert.deepEqual(scopeRowsOf(scope), [
    {
      key: '0',
      label: 'label=Drama, selected=true',
      inputs: { label: 'Drama', selected: true },
      interaction: 'hover',
      theme: { surface: 'dark', color: null },
    },
    {
      key: '1',
      label: 'label=Drama, selected=false',
      inputs: { label: 'Drama', selected: false },
      interaction: 'hover',
      theme: { surface: 'dark', color: 'error' },
    },
  ]);
});

test('a form without inputs and a scope without a noted interaction still make a row', () => {
  const theme = { surface: null, color: null };
  assert.deepEqual(scopeRowsOf({ ...scope, forms: [{ inputs: {}, caseId: 'rest', theme }], touches: [] }), [
    { key: '0', label: 'ohne Eingaben', inputs: {}, interaction: null, theme },
  ]);
});

test('an object or long input value is shortened in the label', () => {
  const [row] = scopeRowsOf({
    ...scope,
    forms: [{ ...form, inputs: { movie: { title: 'x' }, text: 'y'.repeat(41) } }],
  });

  assert.equal(row?.label, 'movie={"title":"x"}, text=…');
});
