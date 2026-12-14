/** The line a checking sketch shows: which merged parts it is compared against and what happens next. */
export const checkingLineOf = (parts: readonly string[]) =>
  `prüft: ${parts.join(', ')} ${parts.length === 1 ? 'wurde' : 'wurden'} gemergt, der Agent passt an`;

export type HeaderState = {
  isChange: boolean;
  roundOpen: boolean;
  hasNotes: boolean;
  widthPicksMissing: boolean;
  status: string | null;
  awaits: string | null;
  openChildren: readonly string[];
  checkingFor: readonly string[];
  adapted: boolean;
  workingOut: boolean;
  comparing: boolean;
  pickedInLastRound: boolean;
  changePairsComplete: boolean;
  drawing: readonly string[];
};

export type BlockReason = {
  kind:
    | 'awaits'
    | 'drawing'
    | 'open-children'
    | 'checking'
    | 'working-out'
    | 'not-ready'
    | 'comparing'
    | 'no-pick'
    | 'change-pictures'
    | 'round-open'
    | 'no-note'
    | 'width-picks';
  text: string;
};

const awaitsReason = (awaits: string): BlockReason => ({ kind: 'awaits', text: awaits });
const childrenReason = (children: readonly string[]): BlockReason => ({
  kind: 'open-children',
  text: `Erst die Teile mergen: ${children.join(', ')}`,
});
const adaptedLine = 'prüft: der Agent hat angepasst, dein Schritt: „Gesehen, wieder bereit“';
const checkingReason = (parts: readonly string[], adapted: boolean): BlockReason => ({
  kind: 'checking',
  text: adapted ? adaptedLine : checkingLineOf(parts),
});
const drawingReason = (directions: readonly string[]): BlockReason => ({
  kind: 'drawing',
  text: `zeichnet ${directions.join(', ')}`,
});
const workingOutReason: BlockReason = { kind: 'working-out', text: 'Der Agent arbeitet den Sketch aus' };

const statusReasonOf = (state: HeaderState): BlockReason => {
  if (state.checkingFor.length) return checkingReason(state.checkingFor, state.adapted);
  if (state.workingOut) return workingOutReason;

  return { kind: 'not-ready', text: 'Wartet, bis der Agent ready meldet' };
};

/** Why Mergen is disabled, or null when it is enabled. */
export const mergeBlockOf = (state: HeaderState): BlockReason | null => {
  if (state.isChange) {
    if (state.awaits) return awaitsReason(state.awaits);
    if (state.status !== 'ready') return statusReasonOf(state);
    if (state.drawing.length) return drawingReason(state.drawing);
    if (!state.changePairsComplete) return { kind: 'change-pictures', text: 'Studio zeichnet vorher und nachher' };

    return null;
  }

  if (state.awaits) return awaitsReason(state.awaits);
  if (state.openChildren.length) return childrenReason(state.openChildren);
  if (state.workingOut || state.status !== 'ready') return statusReasonOf(state);
  if (state.drawing.length) return drawingReason(state.drawing);
  if (state.comparing) return { kind: 'comparing', text: 'Studio vergleicht vorher und nachher' };
  if (!state.pickedInLastRound) return { kind: 'no-pick', text: 'Erst eine Richtung wählen' };

  return null;
};

/** Why "Neue Runde" or "Aus den Wahlen eine Richtung" is disabled, or null when it is enabled. */
export const roundBlockOf = (state: HeaderState): BlockReason | null => {
  if (state.roundOpen) return { kind: 'round-open', text: 'Die Runde läuft noch' };
  if (!state.hasNotes) return { kind: 'no-note', text: 'Erst eine Notiz speichern' };
  if (state.widthPicksMissing) return { kind: 'width-picks', text: 'Erst je Breite eine Richtung wählen' };

  return null;
};

/** Why "Noch eine Runde" on a combined sketch is disabled, or null when it is enabled. */
export const combinedRoundBlockOf = (state: HeaderState): BlockReason | null => {
  if (state.roundOpen) return { kind: 'round-open', text: 'Die Runde läuft noch' };
  if (!state.hasNotes) return { kind: 'no-note', text: 'Erst eine Notiz speichern' };

  return null;
};

const toldByProgressLine: readonly BlockReason['kind'][] = ['not-ready', 'round-open'];

export type HeaderReasons = { round: BlockReason | null; merge: BlockReason | null; info: BlockReason | null };

/** The muted lines of the header: each disabled button's reason next to it, then what the sketch waits for. */
export const headerReasonsOf = (state: HeaderState): HeaderReasons => {
  const info = state.awaits
    ? awaitsReason(state.awaits)
    : state.openChildren.length
      ? childrenReason(state.openChildren)
      : state.checkingFor.length
        ? checkingReason(state.checkingFor, state.adapted)
        : state.workingOut
          ? workingOutReason
          : null;
  const shown = (reason: BlockReason | null) =>
    reason && !toldByProgressLine.includes(reason.kind) && reason.text !== info?.text ? reason : null;

  return { round: state.isChange ? null : shown(roundBlockOf(state)), merge: shown(mergeBlockOf(state)), info };
};
