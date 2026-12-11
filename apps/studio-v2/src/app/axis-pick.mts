import type { AxisPick } from './axis-rows.mts';

export type AxisSelect = { key: keyof AxisPick; label: string };

const TWO_AXES: AxisSelect[] = [
  { key: 'rows', label: 'Zeilen' },
  { key: 'columns', label: 'Spalten' },
];
const ONE_AXIS: AxisSelect[] = [{ key: 'rows', label: 'Achse' }];

/** No select without a pick, one "Achse" select for a pick of one axis, else one for the rows and one for the columns. */
export const axisSelectsOf = (pick: AxisPick | null): AxisSelect[] =>
  !pick ? [] : !pick.columns ? ONE_AXIS : TWO_AXES;

/** The pick after `side` is set to `value`; picking the other side's axis swaps rows and columns. */
export const axisPickAfter = (pick: AxisPick, side: keyof AxisPick, value: string): AxisPick => {
  if (!pick.columns) return { rows: value };

  const other = side === 'rows' ? 'columns' : 'rows';

  return pick[other] === value ? { rows: pick.columns, columns: pick.rows } : { ...pick, [side]: value };
};
