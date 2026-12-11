import assert from 'node:assert/strict';
import { test } from 'node:test';
import { axisChoicesOf, axisGridOf, defaultAxesOf, partAxesOf, THEME_AXIS, WIDTH_AXIS } from '../src/app/axis-rows.mts';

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
      fixedWidth: null,
      fixedWidthName: null,
      fitsStage: true,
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

test('width is the default single axis: N widths -> N cells with fixedWidth, no row axis', () => {
  const widths = [
    { name: 'phone', width: 390, height: 844 },
    { name: 'desktop', width: 1440, height: 900 },
  ];
  const pageChoices = axisChoicesOf({ films: ['few', 'many'] }, themes, [], widths);
  const axes = defaultAxesOf(pageChoices);

  assert.deepEqual(axes, { rows: WIDTH_AXIS });
  const grid = axisGridOf(pageChoices, axes ?? { rows: '' });

  assert.equal(grid.problem, null);
  assert.equal(grid.rows.length, 1);
  assert.deepEqual(grid.rows[0]?.values, {});
  assert.deepEqual(
    grid.cells.map(({ column, fixedWidth, fixedWidthName, fixedValues }) => [
      column.label,
      fixedWidth,
      fixedWidthName,
      fixedValues,
    ]),
    [
      ['phone', 390, 'phone', {}],
      ['desktop', 1440, 'desktop', {}],
    ],
  );
  assert.deepEqual(
    axisGridOf(pageChoices, { rows: 'films' }).cells.map(({ fixedValues, fixedWidth }) => [fixedValues, fixedWidth]),
    [
      [{ films: 'few' }, null],
      [{ films: 'many' }, null],
    ],
  );
  assert.deepEqual(
    axisGridOf(pageChoices, { rows: THEME_AXIS }, [...widths].reverse()).cells.map(
      ({ fixedWidth, fixedWidthName, fitsStage }) => [fixedWidth, fixedWidthName, fitsStage],
    ),
    [
      [390, 'phone', false],
      [390, 'phone', false],
    ],
  );
  assert.deepEqual(
    axisGridOf(pageChoices, { rows: 'films', columns: WIDTH_AXIS }).cells.map(({ fixedWidth }) => fixedWidth),
    [390, 1440, 390, 1440],
  );
  assert.equal(
    axisChoicesOf(null, null, [], widths.slice(0, 1)).some(({ key }) => key === WIDTH_AXIS),
    false,
  );
});

test('a merged part starts with its first input as rows and the width as columns, else one fanned axis', () => {
  const widths = [
    { name: 'phone', width: 390, height: 844 },
    { name: 'desktop', width: 1440, height: 900 },
  ];

  assert.deepEqual(partAxesOf(axisChoicesOf({ current: ['start', 'preise'] }, themes, [], widths)), {
    rows: 'current',
    columns: WIDTH_AXIS,
  });
  assert.deepEqual(partAxesOf(axisChoicesOf(null, null, [], widths)), { rows: WIDTH_AXIS });
  assert.equal(partAxesOf(axisChoicesOf(null, null)), null);
});

const siteHeaderStyles = [
  `[_nghost-%COMP%] {
      display: block;
      container-type: inline-size;
      background: var(--et-surface-background-solid);
      color: var(--et-surface-color-solid);
      font-family: var(--et-font-family);
      border-bottom: 1px solid var(--et-surface-border-solid);
    }
    .strip[_ngcontent-%COMP%] {
      display: flex;
      border-bottom: 1px solid var(--et-surface-border-solid);
      color: var(--et-surface-color-muted-solid);
    }
    @container (max-width: 760px) {
      .bar[_ngcontent-%COMP%] {
        padding: calc(var(--et-spacing) * 3) calc(var(--et-spacing) * 4);
      }
    }`,
];
const priceListStyles = [
  `[_nghost-%COMP%] {
      display: grid;
      color: var(--et-surface-color-solid);
      font-family: var(--et-font-family);
    }
    .group[_ngcontent-%COMP%] { background: var(--et-surface-background-muted-solid); }`,
];
const priceBundleStyles = [
  `[_nghost-%COMP%] {
      border: 1px solid var(--et-surface-border-solid);
      background: var(--et-surface-background-solid);
    }`,
];
const themeKeysOf = (ownStyles: string[][]) =>
  axisChoicesOf(null, themes, [], [], ownStyles)
    .map(({ key }) => key)
    .filter((key) => key === THEME_AXIS);

test('a part whose own component paints its host background (saitenatelier site-header) gets no theme axis', () => {
  assert.deepEqual(themeKeysOf([siteHeaderStyles]), []);
});

test('a part that sits on the surrounding surface keeps the theme axis, also beside a card that paints its own', () => {
  assert.deepEqual(themeKeysOf([priceListStyles]), [THEME_AXIS]);
  assert.deepEqual(themeKeysOf([priceListStyles, priceBundleStyles]), [THEME_AXIS]);
  assert.deepEqual(themeKeysOf([[`[_nghost-%COMP%] { background: transparent; }`]]), [THEME_AXIS]);
  assert.deepEqual(themeKeysOf([]), [THEME_AXIS]);
});
