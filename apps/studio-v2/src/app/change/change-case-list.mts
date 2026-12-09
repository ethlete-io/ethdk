export type ChangeCaseValues = Record<string, unknown>;
export type ChangeCaseDrawing = {
  id: string;
  label: string;
  inputs: ChangeCaseValues;
  width: { name: string; width: number } | null;
};
export type ChangeCaseDrawings = { source: string | null; drawings: readonly ChangeCaseDrawing[] };
export type ChangeCaseEntry = { key: string; label: string; values: ChangeCaseValues; width: number | null };

const valuesLabelOf = (values: ChangeCaseValues) =>
  Object.entries(values)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(', ');

/**
 * The cases a change compares before and after: each old drawing of a page drawn from a case inventory (`cases.json`
 * or a legacy board) with its inputs and width, else each combination of the changed direction's switches.
 */
export const changeCaseListOf = (
  combinations: readonly ChangeCaseValues[],
  listed: ChangeCaseDrawings | null,
): ChangeCaseEntry[] =>
  listed && (listed.source === 'cases' || listed.source === 'legacy-board') && listed.drawings.length
    ? listed.drawings.map(({ id, label, inputs, width }) => ({
        key: id,
        label,
        values: inputs,
        width: width?.width ?? null,
      }))
    : combinations.map((values) => {
        const label = valuesLabelOf(values) || 'Grundfall';

        return { key: label, label, values, width: null };
      });
