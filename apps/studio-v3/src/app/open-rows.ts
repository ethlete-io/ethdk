import { outlineSelectionWayOf } from './page-outline.ts';

type Rows = Parameters<typeof outlineSelectionWayOf>[0];

export type OpenRowsState = Readonly<{
  openedByHand: ReadonlySet<string>;
  closedByHand: ReadonlySet<string>;
  markWay: readonly string[];
}>;

export const initialOpenRows = (): OpenRowsState => ({
  openedByHand: new Set(),
  closedByHand: new Set(),
  markWay: [],
});

const wayOf = (rows: Rows, value: string | null) =>
  value === null ? [] : outlineSelectionWayOf(rows, { value }).map((row) => row.value);

const branchValuesOf = (rows: Rows): string[] =>
  rows.flatMap(({ value, children }) => (children.length ? [value, ...branchValuesOf(children)] : []));

export const markOpenRows = (
  state: OpenRowsState,
  { rows, value }: { rows: Rows; value: string | null },
): OpenRowsState => {
  const markWay = wayOf(rows, value);
  const closedByHand = new Set(state.closedByHand);
  for (const ancestor of markWay.slice(0, -1)) closedByHand.delete(ancestor);

  return { ...state, markWay, closedByHand };
};

export const foldOpenRows = (
  state: OpenRowsState,
  { rows, shown, opened }: { rows: Rows; shown: readonly string[]; opened: readonly string[] },
): OpenRowsState => {
  const before = new Set(shown);
  const after = new Set(opened);
  const openedByHand = new Set(state.openedByHand);
  const closedByHand = new Set(state.closedByHand);
  for (const value of branchValuesOf(rows)) {
    if (after.has(value) && !before.has(value)) {
      closedByHand.delete(value);
      openedByHand.add(value);
    } else if (before.has(value) && !after.has(value)) {
      openedByHand.delete(value);
      closedByHand.add(value);
    }
  }

  return { ...state, openedByHand, closedByHand };
};

export const reconcileOpenRows = (state: OpenRowsState, rows: Rows): OpenRowsState => {
  const branches = new Set(branchValuesOf(rows));

  return {
    openedByHand: new Set([...state.openedByHand].filter((value) => branches.has(value))),
    closedByHand: new Set([...state.closedByHand].filter((value) => branches.has(value))),
    markWay: wayOf(rows, state.markWay.at(-1) ?? null),
  };
};

export type OpenRowsSource = Readonly<{ scope: string; rows: Rows; value: string | null }>;

/** The open rows once `source` is what stands on the canvas: another scope starts fresh, a new mark opens its way. */
export const nextOpenRows = (
  { scope, rows, value }: OpenRowsSource,
  previous?: { source: OpenRowsSource; value: OpenRowsState },
): OpenRowsState => {
  if (previous?.source.scope !== scope) return markOpenRows(initialOpenRows(), { rows, value });

  const state = reconcileOpenRows(previous.value, rows);

  return value === previous.source.value && state.markWay.length ? state : markOpenRows(state, { rows, value });
};

export const openValuesOf = (state: OpenRowsState, rows: Rows): string[] => {
  const aroundMark = new Set(state.markWay.slice(0, -1));

  return branchValuesOf(rows).filter(
    (value) => !state.closedByHand.has(value) && (state.openedByHand.has(value) || aroundMark.has(value)),
  );
};
