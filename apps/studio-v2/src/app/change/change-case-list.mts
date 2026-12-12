export type ChangeCaseValues = Record<string, unknown>;
export type ChangeCaseDrawing = {
  id: string;
  label: string;
  inputs: ChangeCaseValues;
  width: { name: string; width: number } | null;
};
export type ChangeCaseDrawings = { source: string | null; drawings: readonly ChangeCaseDrawing[] };
export type ChangeCaseEntry = {
  key: string;
  group: string;
  label: string;
  values: ChangeCaseValues;
  width: number | null;
};

const uniqueLabels = (labels: readonly string[]) => {
  const seen = new Map<string, number>();

  return labels.map((label) => {
    const count = (seen.get(label) ?? 0) + 1;
    seen.set(label, count);

    return count === 1 ? label : `${label} (${count})`;
  });
};

/**
 * The cases a change compares before and after: each old drawing of a page drawn from a case inventory (`cases.json`
 * or a legacy board) with its inputs and width, else each combination of the changed direction's switches, once per
 * container width its users draw it in (`containerWidths`), or once without a width when no user sets one or `part` is a
 * foundation, whose board has no container width.
 */
export const changeCaseListOf = (
  combinations: readonly ChangeCaseValues[],
  listed: ChangeCaseDrawings | null,
  containerWidths: readonly number[] = [],
  part: string | null = null,
  valuesLabelOf: (values: ChangeCaseValues) => string = (values) =>
    Object.entries(values)
      .map(([key, value]) => `${key}=${typeof value === 'object' && value !== null ? '…' : String(value)}`)
      .join(', '),
): ChangeCaseEntry[] => {
  const widths = part?.startsWith('foundations/') ? [] : containerWidths;

  const labels = uniqueLabels(combinations.map((values) => valuesLabelOf(values) || 'Grundfall'));

  return listed && (listed.source === 'cases' || listed.source === 'legacy-board') && listed.drawings.length
    ? listed.drawings.map(({ id, label, inputs, width }) => ({
        key: id,
        group: label,
        label: width ? `${width.width}px` : label,
        values: inputs,
        width: width?.width ?? null,
      }))
    : combinations.flatMap((values, index): ChangeCaseEntry[] => {
        const label = labels[index] as string;

        return widths.length
          ? [...new Set(widths)].map((width) => ({
              key: `${label}@${width}`,
              group: label,
              label: `${width}px`,
              values,
              width,
            }))
          : [{ key: label, group: label, label, values, width: null }];
      });
};

export const onePerState = <T extends { state: string }>(interactions: readonly T[]) =>
  interactions.filter(
    (interaction, index) => interactions.findIndex(({ state }) => state === interaction.state) === index,
  );
