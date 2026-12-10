import type { PartCase } from './part-cases.types.ts';

/** The cases an element shows at its own size: one per row across widths, every interaction kept. */
export const elementCasesOf = (cases: PartCase[], widths: { name: string }[] = []) => {
  const widthNames = new Set(widths.map(({ name }) => name));
  const shown = cases.filter(
    (cell, index) =>
      !widthNames.has(cell.column) ||
      cases.findIndex(({ row, column }) => row === cell.row && widthNames.has(column)) === index,
  );
  const rowSize = (row: string) => shown.filter((cell) => cell.row === row).length;

  return shown.map((cell) => ({ cell, label: rowSize(cell.row) > 1 ? `${cell.row} ${cell.column}` : cell.row }));
};
