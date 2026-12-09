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
  if (value === undefined) return 'unbekannt';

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

const formValuesOf = (forms: SwitchValues[], skipped: string[]) => {
  const values = new Map<string, unknown[]>();

  for (const form of forms)
    for (const [key, value] of Object.entries(form)) {
      if (skipped.includes(key)) continue;

      const known = values.get(key) ?? [];

      if (!known.some((seen) => JSON.stringify(seen) === JSON.stringify(value))) values.set(key, [...known, value]);
    }

  return [...values].filter(([, known]) => known.length > 1);
};

/**
 * Every input of the part's `switches`, every input whose value differs between the base `forms`, and, when the
 * product has themes, the theme, as axes for rows or columns.
 */
export const axisChoicesOf = (
  switches: DirectionSwitches | null,
  themes: ThemeSet<{ name: string }, { name: string }> | null,
  forms: SwitchValues[] = [],
): AxisChoice[] => {
  const themeValues = themeValuesOf(themes);
  const switchEntries = Object.entries(switches ?? {});

  return [
    ...[
      ...switchEntries,
      ...formValuesOf(
        forms,
        switchEntries.map(([key]) => key),
      ),
    ].map(([key, values]) => ({
      key,
      label: key,
      values: values.map((value) => ({ label: valueLabelOf(value), values: { [key]: value }, theme: null })),
    })),
    ...(themeValues.length ? [{ key: THEME_AXIS, label: 'Thema', values: themeValues }] : []),
  ];
};

/** The axes a grid starts with before Tom picks: the first input as rows, the theme (else the next input) as columns. */
export const defaultAxesOf = (choices: AxisChoice[]): AxisPick | null => {
  const inputs = choices.filter(({ key }) => key !== THEME_AXIS);
  const rows = inputs[0];
  const columns = choices.find(({ key }) => key === THEME_AXIS) ?? inputs[1];

  return rows && columns ? { rows: rows.key, columns: columns.key } : null;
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
