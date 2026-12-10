export type SingleDestination = { kind: 'sub-part'; part: string } | { kind: 'switch'; switch: string; value: unknown };
export type DrawingDestination =
  SingleDestination | { kind: 'combination'; of: SingleDestination[] } | { kind: 'base' } | { kind: 'own' };

/** Whether the merge review has nothing to sort: every drawing is its own value, or the one drawing is the base case. */
export const hasNothingToSort = (rows: readonly { destination: DrawingDestination | null }[]) =>
  rows.every(({ destination }) => destination?.kind === 'own') ||
  (rows.length === 1 && rows[0]?.destination?.kind === 'base');

/** What the merge review of a page change says above its drawing list; null when it has nothing to sort. */
export const drawingMergeSummaryOf = <Row extends { destination: DrawingDestination | null }>(rows: readonly Row[]) => {
  if (hasNothingToSort(rows)) return null;
  const singles = rows.flatMap(({ destination }) =>
    !destination || destination.kind === 'base' || destination.kind === 'own'
      ? []
      : destination.kind === 'combination'
        ? destination.of
        : [destination],
  );

  const switches = new Set(singles.flatMap((single) => (single.kind === 'switch' ? [single.switch] : []))).size;
  const today = `Heute ${rows.length} ${rows.length === 1 ? 'Zeichnung' : 'Zeichnungen'}`;
  const unsorted = rows.filter(({ destination }) => !destination);

  const subject = rows.length === 1 ? 'Die alte Zeichnung' : `Jede der ${rows.length} alten Zeichnungen`;

  return {
    headline:
      rows.length > 1 || switches ? `${today} · Neu 1 Zeichnung${switches ? `, ${switches} Schalter` : ''}` : null,
    verdict: unsorted.length ? null : `${subject} hat ihr Ziel: ein Schalterwert oder ein Zustand im Unterteil.`,
    unsorted,
  };
};
