export type SingleDestination = { kind: 'sub-part'; part: string } | { kind: 'switch'; switch: string; value: unknown };
export type DrawingDestination =
  SingleDestination | { kind: 'combination'; of: SingleDestination[] } | { kind: 'base' } | { kind: 'own' };

/** What the merge review of a page change says above its drawing list; null when every drawing is its own value. */
export const drawingMergeSummaryOf = <Row extends { destination: DrawingDestination | null }>(rows: readonly Row[]) => {
  if (!rows.some(({ destination }) => destination?.kind !== 'own')) return null;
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
