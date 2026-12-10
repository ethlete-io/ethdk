import type { PartCase } from './part-cases.types.ts';

/** The rows a case matrix shows before the rest folds under "Weitere Fälle (n)". */
export const MATRIX_ROW_LIMIT = 6;

/**
 * The interactions of `cases` when its columns differ only by interaction: every row holds one case per column, with
 * the same inputs and theme and a different interaction each. Null otherwise; a fold needs two interactions.
 */
export const interactionFoldOf = (cases: PartCase[]): string[] | null => {
  const rows = new Map<string, PartCase[]>();
  for (const cell of cases) rows.set(cell.row, [...(rows.get(cell.row) ?? []), cell]);

  const interactions = [...new Set(cases.map(({ interaction }) => interaction))];
  if (interactions.length < 2) return null;

  const folds = [...rows.values()].every((row) => {
    const same = JSON.stringify([row[0]?.inputs, row[0]?.theme]);

    return (
      new Set(row.map(({ interaction }) => interaction)).size === row.length &&
      new Set(row.map(({ column }) => column)).size === row.length &&
      row.every(({ inputs, theme }) => JSON.stringify([inputs, theme]) === same)
    );
  });

  return folds ? interactions : null;
};
