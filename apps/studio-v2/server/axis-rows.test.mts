import assert from 'node:assert/strict';
import { test } from 'node:test';
import { axisChoicesOf, axisGridOf, defaultAxesOf, THEME_AXIS } from '../src/app/axis-rows.mts';

const switches = { variant: ['filled', 'outline', 'ghost'], size: ['sm', 'md'] };
const themes = { surfaceThemes: [{ name: 'dark' }], colorThemes: [{ name: 'error' }] };
const choices = axisChoicesOf(switches, themes);

test('every input of the part and the theme are axis choices, the theme holding each surface and colour theme', () => {
  assert.deepEqual(
    choices.map(({ key, label }) => [key, label]),
    [
      ['variant', 'variant'],
      ['size', 'size'],
      [THEME_AXIS, 'Thema'],
    ],
  );
  assert.deepEqual(
    choices.find(({ key }) => key === THEME_AXIS)?.values.map(({ label, theme }) => [label, theme]),
    [
      ['dark', { surface: 'dark', color: null }],
      ['error', { surface: null, color: 'error' }],
    ],
  );
});

test('an input as rows and the theme as columns yields one cell per pair with both fixedValues', () => {
  const grid = axisGridOf(choices, { rows: 'variant', columns: THEME_AXIS });

  assert.equal(grid.problem, null);
  assert.deepEqual(
    grid.columns.map(({ label }) => label),
    ['dark', 'error'],
  );
  assert.equal(grid.cells.length, 3 * 2);
  assert.deepEqual(
    grid.cells.find(({ row, column }) => row.label === 'outline' && column.label === 'error'),
    {
      row: grid.rows[1],
      column: grid.columns[1],
      fixedValues: { variant: 'outline' },
      fixedTheme: { surface: null, color: 'error' },
    },
  );
});

test('two inputs give cells with the value of each', () => {
  const grid = axisGridOf(choices, { rows: 'size', columns: 'variant' });

  assert.deepEqual(grid.cells.map(({ fixedValues, fixedTheme }) => [fixedValues, fixedTheme]).slice(0, 2), [
    [{ size: 'sm', variant: 'filled' }, null],
    [{ size: 'sm', variant: 'outline' }, null],
  ]);
});

test('the same axis twice is refused', () => {
  const grid = axisGridOf(choices, { rows: 'variant', columns: 'variant' });

  assert.equal(grid.problem, 'Zeilen und Spalten brauchen verschiedene Achsen.');
  assert.deepEqual([grid.rows, grid.columns, grid.cells], [[], [], []]);
});

test('an axis the part does not have is refused', () => {
  assert.equal(
    axisGridOf(choices, { rows: 'tone', columns: THEME_AXIS }).problem,
    'Die Achse tone gibt es in diesem Teil nicht.',
  );
});

test('an input with N values gives N rows', () => {
  const grid = axisGridOf(choices, { rows: 'variant', columns: 'size' });

  assert.deepEqual(
    grid.rows.map(({ key, label }) => [key, label]),
    [
      ['0', 'filled'],
      ['1', 'outline'],
      ['2', 'ghost'],
    ],
  );
  assert.deepEqual(
    grid.columns.map(({ width }) => width),
    [null, null],
  );
});

test('an input whose value differs between the base forms is an axis when the part has no switch for it', () => {
  const forms = [
    { variant: 'tonal', label: 'Save' },
    { variant: 'filled', label: 'Save', size: 'sm' },
    { variant: 'filled', label: 'Save', size: 'lg', pressed: undefined },
  ];
  const fromForms = axisChoicesOf({ size: ['md'] }, null, forms);

  assert.deepEqual(
    fromForms.map(({ key, values }) => [key, values.map(({ label }) => label)]),
    [
      ['size', ['md']],
      ['variant', ['tonal', 'filled']],
    ],
  );
  assert.deepEqual(
    axisChoicesOf({ pressed: [undefined, true] }, null)[0]?.values.map(({ label }) => label),
    ['unbekannt', 'true'],
  );
});

test('a grid starts with the base form input as rows and the theme as columns, without themes the next input', () => {
  const forms = [{ label: 'One' }, { label: 'Two' }];

  assert.deepEqual(defaultAxesOf(axisChoicesOf(switches, themes, forms)), { rows: 'label', columns: THEME_AXIS });
  assert.deepEqual(defaultAxesOf(axisChoicesOf(switches, null, forms)), { rows: 'label', columns: 'variant' });
  assert.deepEqual(defaultAxesOf(axisChoicesOf(switches, null)), { rows: 'variant', columns: 'size' });
  assert.equal(defaultAxesOf(axisChoicesOf(null, themes)), null);
});

test('the base forms of the button take variant as rows, not the label each form sets on its own', () => {
  const forms = [
    { label: 'Save', variant: 'filled' },
    { label: 'Cancel', variant: 'outline' },
    { label: 'Filter', variant: 'tonal' },
    { label: 'More', variant: 'transparent' },
    { label: 'Grid', variant: 'outline', pressed: true },
    { label: 'Delete', variant: 'filled', color: 'danger' },
    { label: 'Save', variant: 'filled', size: 'sm' },
    { label: 'Add', variant: 'filled', size: 'md' },
    { label: 'Add', variant: 'filled', size: 'lg' },
    { iconOnly: true, ariaLabel: 'Add', variant: 'filled' },
    { iconOnly: true, ariaLabel: 'Add', variant: 'tonal' },
  ];

  assert.deepEqual(defaultAxesOf(axisChoicesOf(null, themes, forms)), { rows: 'variant', columns: THEME_AXIS });
});
