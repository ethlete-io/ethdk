import type { DirectionSwitches, SwitchValues } from './direction-switches.ts';
import type { PartTheme } from './part-cases.types.ts';
import type { GridColumn, GridRow } from './round-grid.component.ts';
import type { ThemeSet } from './theme-exports.mts';

/** The key of the theme axis; `@` keeps it apart from every input name. */
export const THEME_AXIS = '@theme';

export type AxisValue = { label: string; values: SwitchValues; theme: PartTheme | null };

export type AxisChoice = { key: string; label: string; values: AxisValue[] };

export type AxisPick = { rows: string; columns: string };

export type AxisGridRow = GridRow & AxisValue;

export type AxisGridColumn = GridColumn & AxisValue;

export type AxisCell = {
  row: AxisGridRow;
  column: AxisGridColumn;
  fixedValues: SwitchValues;
  fixedTheme: PartTheme | null;
};

export type AxisGrid = { rows: AxisGridRow[]; columns: AxisGridColumn[]; cells: AxisCell[]; problem: string | null };

const valueLabelOf = (value: unknown) => {
  const text = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);

  return text.length > 40 || text.includes('\n') ? '…' : text;
};

const themeValuesOf = (themes: ThemeSet<{ name: string }, { name: string }> | null): AxisValue[] => [
  ...(themes?.surfaceThemes ?? []).map(({ name }) => ({
    label: name,
    values: {},
    theme: { surface: name, color: null },
  })),
  ...(themes?.colorThemes ?? []).map(({ name }) => ({
    label: name,
    values: {},
    theme: { surface: null, color: name },
  })),
];

/** Every input of the part's `switches` and, when the product has themes, the theme, as axes for rows or columns. */
export const axisChoicesOf = (
  switches: DirectionSwitches | null,
  themes: ThemeSet<{ name: string }, { name: string }> | null,
): AxisChoice[] => {
  const themeValues = themeValuesOf(themes);

  return [
    ...Object.entries(switches ?? {}).map(([key, values]) => ({
      key,
      label: key,
      values: values.map((value) => ({ label: valueLabelOf(value), values: { [key]: value }, theme: null })),
    })),
    ...(themeValues.length ? [{ key: THEME_AXIS, label: 'Thema', values: themeValues }] : []),
  ];
};

const refused = (problem: string): AxisGrid => ({ rows: [], columns: [], cells: [], problem });

/** The grid of a row axis and a column axis: one cell per pair, its fixedValues and theme from both. */
export const axisGridOf = (choices: AxisChoice[], { rows, columns }: AxisPick): AxisGrid => {
  if (rows === columns) return refused('Zeilen und Spalten brauchen verschiedene Achsen.');

  const rowAxis = choices.find(({ key }) => key === rows);
  const columnAxis = choices.find(({ key }) => key === columns);
  const missing = rowAxis ? (columnAxis ? null : columns) : rows;

  if (!rowAxis || !columnAxis) return refused(`Die Achse ${missing} gibt es in diesem Teil nicht.`);

  const gridRows = rowAxis.values.map((value, index) => ({ key: String(index), ...value }));
  const gridColumns = columnAxis.values.map((value, index) => ({ key: String(index), width: null, ...value }));

  return {
    rows: gridRows,
    columns: gridColumns,
    cells: gridRows.flatMap((row) =>
      gridColumns.map((column) => ({
        row,
        column,
        fixedValues: { ...row.values, ...column.values },
        fixedTheme: row.theme ?? column.theme,
      })),
    ),
    problem: null,
  };
};
