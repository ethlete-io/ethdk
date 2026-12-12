import type { DirectionSwitches, SwitchValues } from './direction-switches.ts';
import type { PartTheme } from './part-cases.types.ts';
import type { GridColumn, GridRow } from './round-grid.component.ts';
import type { ThemeSet } from './theme-exports.mts';

/** The key of the theme axis; `@` keeps it apart from every input name. */
export const THEME_AXIS = '@theme';

/** The key of the product width axis of a page work-out. */
export const WIDTH_AXIS = '@width';

export type AxisWidth = { name: string; width: number; height: number };

/** `frame` is the product width a value of the width axis draws its cell in. */
export type AxisValue = { label: string; values: SwitchValues; theme: PartTheme | null; frame?: AxisWidth };

/** `baseForms`: how many base forms set the input when it comes from them, 0 for a switch or the theme. */
export type AxisChoice = { key: string; label: string; values: AxisValue[]; baseForms: number };

/** Without `columns`, the `rows` axis fans out in one row. */
export type AxisPick = { rows: string; columns?: string };

export type AxisGridRow = GridRow & AxisValue;

export type AxisGridColumn = GridColumn & AxisValue;

export type AxisCell = {
  row: AxisGridRow;
  column: AxisGridColumn;
  fixedValues: SwitchValues;
  fixedTheme: PartTheme | null;
  fixedWidth: number | null;
  fixedWidthName: string | null;
  /** False when the width is the fallback for a fluid part: the row scrolls sideways instead of shrinking it. */
  fitsStage: boolean;
};

export type AxisGrid = { rows: AxisGridRow[]; columns: AxisGridColumn[]; cells: AxisCell[]; problem: string | null };

export const SAMPLE_LABELS = new WeakMap<object, string>();

export const sampleLabelOf = (value: unknown) =>
  typeof value === 'object' && value !== null ? SAMPLE_LABELS.get(value) : undefined;

/** A sampled record named by its `title` (else `name`) field, else by its record name; a list keeps its name. */
export const sampleCaseLabelOf = (value: unknown) => {
  const name = sampleLabelOf(value);
  if (name === undefined || Array.isArray(value)) return name;

  const { title, name: ownName } = value as { title?: unknown; name?: unknown };
  const text = [title, ownName].find((field) => typeof field === 'string' && field.trim());

  return typeof text === 'string' ? text.trim() : name;
};

const valueLabelOf = (value: unknown) => {
  if (value === undefined) return 'unbekannt';

  const sample = sampleLabelOf(value);
  if (sample !== undefined) return sample;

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
  const values = new Map<string, { known: unknown[]; forms: number }>();

  for (const form of forms)
    for (const [key, value] of Object.entries(form)) {
      if (skipped.includes(key)) continue;

      const seen = values.get(key) ?? { known: [], forms: 0 };
      const known = seen.known.some((other) => JSON.stringify(other) === JSON.stringify(value))
        ? seen.known
        : [...seen.known, value];

      values.set(key, { known, forms: seen.forms + 1 });
    }

  return [...values].filter(([, { known }]) => known.length > 1);
};

const valuesChoiceOf = (key: string, values: readonly unknown[], baseForms: number): AxisChoice => ({
  key,
  label: key,
  values: values.map((value) => ({ label: valueLabelOf(value), values: { [key]: value }, theme: null })),
  baseForms,
});

const widthChoiceOf = (widths: AxisWidth[]): AxisChoice => ({
  key: WIDTH_AXIS,
  label: 'Breite',
  values: widths.map((frame) => ({ label: frame.name, values: {}, theme: null, frame })),
  baseForms: 0,
});

/** A surface a part sits on: the named one (`null`: the base), `raise` elevation steps higher within its type. */
export type SurfaceUse = { name: string | null; raise: number };

/**
 * The themes a part is used in, or every theme of the kind. `colorTypes` are the `type`s of the semantic colour themes
 * the part injects.
 */
export type ThemeUse = { surfaces: SurfaceUse[] | 'all'; colors: string[] | 'all'; colorTypes?: string[] };

type NamedTheme = { name: string; isDefault?: boolean; type?: string; elevation?: number };

const usedThemeValuesOf = (themes: ThemeSet<NamedTheme, NamedTheme> | null, use: ThemeUse | null) => {
  if (!use) return themeValuesOf(themes);

  const surfaces = themes?.surfaceThemes ?? [];
  const colors = themes?.colorThemes ?? [];
  const base = (surfaces.find(({ isDefault }) => isDefault) ?? surfaces[0])?.name ?? null;
  const surfaceOf = ({ name, raise }: SurfaceUse) => {
    const theme = surfaces.find((entry) => entry.name === (name ?? base));
    const raised =
      raise && theme?.elevation !== undefined
        ? surfaces.find((entry) => entry.type === theme.type && entry.elevation === (theme.elevation ?? 0) + raise)
        : theme;

    return (raised ?? theme)?.name ?? null;
  };
  const usedSurfaces =
    use.surfaces === 'all' ? surfaces.map(({ name }) => name) : [...new Set(use.surfaces.map(surfaceOf))];
  const pickedColors = new Set([
    ...(use.colors === 'all' ? colors.map(({ name }) => name) : use.colors),
    ...colors.filter(({ type }) => !!type && use.colorTypes?.includes(type)).map(({ name }) => name),
  ]);
  const accent = colors.find(({ isDefault }) => isDefault)?.name;
  if (pickedColors.size && accent) pickedColors.add(accent);

  const colorSurface = usedSurfaces.find((name) => name !== base) ?? base;
  const kept = [
    ...surfaces
      .filter(({ name }) => name === base || usedSurfaces.includes(name))
      .map(({ name }): AxisValue => ({ label: name, values: {}, theme: { surface: name, color: null } })),
    ...colors
      .filter(({ name }) => pickedColors.has(name))
      .map(({ name }): AxisValue => ({ label: name, values: {}, theme: { surface: colorSurface, color: name } })),
  ];

  return kept.length > 1 ? kept : [];
};

/**
 * Every input of the part's `switches`, every input whose value differs between the base `forms`, when the
 * product has themes, the theme, and with two or more page `widths`, the width, as axes for rows or columns.
 * With `use`, the theme holds the base surface and the themes the part is used in, and is left out when that is one.
 */
export const axisChoicesOf = (
  switches: DirectionSwitches | null,
  themes: ThemeSet<NamedTheme, NamedTheme> | null,
  forms: SwitchValues[] = [],
  widths: AxisWidth[] = [],
  use: ThemeUse | null = null,
): AxisChoice[] => {
  const themeValues = usedThemeValuesOf(themes, use);
  const switchEntries = Object.entries(switches ?? {});

  return [
    ...switchEntries.map(([key, values]) => valuesChoiceOf(key, values, 0)),
    ...formValuesOf(
      forms,
      switchEntries.map(([key]) => key),
    ).map(([key, { known, forms: count }]) => valuesChoiceOf(key, known, count)),
    ...(themeValues.length ? [{ key: THEME_AXIS, label: 'Thema', values: themeValues, baseForms: 0 }] : []),
    ...(widths.length > 1 ? [widthChoiceOf(widths)] : []),
  ];
};

const baseFormInputOf = (inputs: AxisChoice[]) =>
  inputs
    .filter(({ baseForms }) => baseForms > 0)
    .reduce<AxisChoice | undefined>(
      (best, choice) =>
        !best ||
        choice.baseForms > best.baseForms ||
        (choice.baseForms === best.baseForms && choice.values.length < best.values.length)
          ? choice
          : best,
      undefined,
    );

/**
 * The axes a grid starts with before Tom picks: the width alone when the choices hold it, else the base form input as
 * rows and the theme (else the next input) as columns. The base form input is the input that differs between the base
 * forms which most forms set, with the fewest values on a tie; without one, the first input.
 */
export const defaultAxesOf = (choices: AxisChoice[]): AxisPick | null => {
  if (choices.some(({ key }) => key === WIDTH_AXIS)) return { rows: WIDTH_AXIS };

  const inputs = choices.filter(({ key }) => key !== THEME_AXIS && key !== WIDTH_AXIS);
  const rows = baseFormInputOf(inputs) ?? inputs[0];
  const columns = choices.find(({ key }) => key === THEME_AXIS) ?? inputs.find((choice) => choice !== rows);

  return rows && columns ? { rows: rows.key, columns: columns.key } : null;
};

/** The input a merged part's cells keep as a switch instead of fanning it out. */
export const STATE_INPUT = 'interaction';

/** The axes a merged part starts with: its first input as rows, the width (else the theme) as columns. */
export const partAxesOf = (choices: AxisChoice[]): AxisPick | null => {
  const inputs = choices.filter(({ key }) => key !== THEME_AXIS && key !== WIDTH_AXIS);
  const columns =
    choices.find(({ key }) => key === WIDTH_AXIS) ?? choices.find(({ key }) => key === THEME_AXIS) ?? inputs[1];
  const rows = inputs[0];

  if (rows && columns) return { rows: rows.key, columns: columns.key };

  const single = rows ?? columns;

  return single ? { rows: single.key } : null;
};

const refused = (problem: string): AxisGrid => ({ rows: [], columns: [], cells: [], problem });

const singleRow: AxisGridRow = { key: '0', label: '', values: {}, theme: null };

/**
 * The grid of a row axis and a column axis: one cell per pair, its fixedValues, theme and width from both. Without
 * `columns`, the `rows` axis becomes the columns of a single row. When neither axis is the width, every cell takes the
 * widest of `widths`, so a fluid part keeps a real width.
 */
export const axisGridOf = (
  choices: AxisChoice[],
  { rows, columns }: AxisPick,
  widths: readonly AxisWidth[] = [],
): AxisGrid => {
  if (rows === columns) return refused('Zeilen und Spalten brauchen verschiedene Achsen.');

  const axisOf = (axis: string) => choices.find(({ key }) => key === axis);
  const rowAxis = columns === undefined ? null : axisOf(rows);
  const columnAxis = axisOf(columns ?? rows);
  const missing = rowAxis === undefined ? rows : columnAxis ? null : (columns ?? rows);

  if (missing || !columnAxis) return refused(`Die Achse ${missing} gibt es in diesem Teil nicht.`);

  const gridRows = rowAxis ? rowAxis.values.map((value, index) => ({ key: String(index), ...value })) : [singleRow];
  const gridColumns = columnAxis.values.map((value, index) => ({ key: String(index), width: null, ...value }));
  const widest = widths.reduce<AxisWidth | null>((max, width) => (max && max.width >= width.width ? max : width), null);

  return {
    rows: gridRows,
    columns: gridColumns,
    cells: gridRows.flatMap((row) =>
      gridColumns.map((column) => ({
        row,
        column,
        fixedValues: { ...row.values, ...column.values },
        fixedTheme: row.theme ?? column.theme,
        fixedWidth: (column.frame ?? row.frame ?? widest)?.width ?? null,
        fixedWidthName: (column.frame ?? row.frame ?? widest)?.name ?? null,
        fitsStage: !!(column.frame ?? row.frame) || !widest,
      })),
    ),
    problem: null,
  };
};
