const spanOf = (minutes: number) => {
  if (minutes < 60) return `${minutes} Min`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} Std`;

  const days = Math.floor(minutes / 1440);

  return days === 1 ? '1 Tag' : `${days} Tagen`;
};

const AUTO_MERGE = 'Automatisch';

const countOf = (count: number, [one, many]: readonly [string, string]) => `${count} ${count === 1 ? one : many}`;

type MigrationCountsLabel = { today: number; switches: number; subParts: number; checker: number; unsorted: number };

type MigrationTarget =
  { kind: 'sub-part'; part: string } | { kind: 'switch'; name: string; value: string } | { kind: 'checker' };

export const SKETCHES_LABELS = {
  none: 'Noch keine Skizzen.',
  emptyTitle: 'Keine offenen Skizzen',
  emptyText: 'Skizzen deines Agenten erscheinen hier, sobald er einen Entwurf zeichnet.',
  loading: 'Lädt',
  discard: 'Verwerfen',
  editOld: 'Zuletzt gemergter Stand',
  editNew: 'Änderung behalten',
  discardConfirm: {
    label: 'Skizze verwerfen',
    question: (part: string) => `Skizze ${part} verwerfen?`,
    note: 'Alle Varianten der Skizze gehen verloren.',
    confirm: 'Verwerfen',
    reasonLabel: 'Grund',
    reasonPlaceholder: 'Warum wird die Skizze verworfen?',
  },
  mergeConfirm: {
    label: 'Variante übernehmen',
    question: (variant: string, part: string) => `${variant} in ${part} übernehmen?`,
    note: 'Nur dieser Sketch wird übernommen; die übrigen Varianten gehen verloren.',
    confirm: 'Übernehmen',
  },
  confirm: { cancel: 'Abbrechen' },
  merge: 'Übernehmen',
  waitsOn: (names: readonly string[]) => `Wartet auf ${names.join(', ')}`,
  subSketchDiscarded: (name: string) => `${name} verworfen`,
  dropSubSketch: (name: string) => `Ohne ${name} weiter`,
  seedFrom: (parent: string, variant: string) => `So wie in ${parent} · Richtung ${variant}`,
  seedWork: 'So ausarbeiten',
  seedExplore: 'Erst 3 Richtungen',
  seedWorkTaken: 'Wird so ausgearbeitet',
  seedExploreTaken: '3 Richtungen angefragt',
  chooseDirection: 'Diese Richtung',
  workedMark: 'Wird ausgearbeitet',
  rejectedFold: (letters: string[]) => `${letters.join(', ')} verworfen`,
  variant: (label: string) => `Variante ${label}`,
  fitHint: 'Doppelklick zum Einpassen',
  current: 'Aktuell',
  unchanged: 'unverändert',
  fromSdk: 'vom SDK',
  stateSeparator: ' · ',
  comparing: 'vergleicht …',
  compareFailed: (message: string) => `Vergleich fehlgeschlagen: ${message}`,
  reload: 'Erneut laden',
  sameVariants: (names: string[]) => `Unverändert: ${names.map((name) => name.replace(/ /g, '\u00A0')).join(', ')}`,
  sameChangeIn: (count: number) => `gleiche Änderung in ${count} Zuständen`,
  newInSketch: 'neu in der Skizze',
  missingInVariant: 'fehlt in dieser Variante',
  removedIn: (variant: string) => `entfällt in ${variant}`,
  removed: 'entfällt',
  wholeScreen: 'Ganze Ansicht zeigen',
  cropScreen: 'Nur die Änderung zeigen',
  drawingMark: 'zeichnet',
  untouchedMark: 'noch leer',
  commentSketch: 'Sketch kommentieren',
  commentRound: 'Runde kommentieren',
  newRound: 'Neue Runde',
  roundRequested: 'Neue Runde angefragt',
  untouchedPart: (part: string) => `${part}: noch keine Variante gezeichnet`,
  drawingPart: (part: string) => `zeichnet ${part}`,
  drawingVariant: 'zeichnet diese Variante',
  drawingHint: 'Der Rahmen füllt sich, sobald die erste Ansicht steht.',
  mergePort: (merged: readonly string[]) => `Agent portiert nach Merge von ${merged.join(', ')}`,
  migration: {
    today: ({ today }: MigrationCountsLabel) => `Heute ${countOf(today, ['Zeichnung', 'Zeichnungen'])}`,
    after: 'danach 1 Zeichnung',
    sorted: ({ switches, subParts, checker }: MigrationCountsLabel) =>
      switches + subParts + checker > 0
        ? `${switches + subParts + checker} sortiert: ` +
          [
            switches > 0 ? `${switches} Schalter` : '',
            subParts > 0 ? countOf(subParts, ['Unterteil', 'Unterteile']) : '',
            checker > 0 ? `${checker} an den Checker` : '',
          ]
            .filter(Boolean)
            .join(', ')
        : '',
    went: (to: MigrationTarget | null) => {
      if (to === null) return 'noch nicht sortiert';
      if (to.kind === 'sub-part') return `Unterteil ${to.part}`;
      if (to.kind === 'switch') return `Schalter ${to.name} auf ${to.value}`;

      return 'an den Checker';
    },
    repeatsDrawing: (label: string, drawing: string) => label.split(/[\s/]+/).includes(drawing),
    kind: (to: MigrationTarget | null) => {
      if (to === null) return '';
      if (to.kind === 'sub-part') return 'Unterteil';
      if (to.kind === 'switch') return 'Schalter';

      return 'Checker';
    },
    wentShort: (to: MigrationTarget | null) => {
      if (to === null) return 'noch nicht sortiert';
      if (to.kind === 'sub-part') return to.part;
      if (to.kind === 'switch') return `${to.name} auf ${to.value}`;

      return 'prüft der Checker';
    },
  },
  autoMerge: AUTO_MERGE,
  status: {
    drawing: 'zeichnet',
    waiting: 'Wahl',
    paused: 'Pausiert',
    failed: 'Fehler',
    merging: 'Übernahme',
    autoMerge: AUTO_MERGE,
  },
  statusTip: {
    drawing: { label: 'Agent zeichnet', detail: 'Der Agent zeichnet gerade eine Variante.' },
    waiting: {
      label: 'Richtung wählen oder übernehmen',
      detail: 'Die Runde steht. Wähle eine Richtung zum Ausarbeiten, oder übernimm die ausgearbeitete Variante.',
    },
    paused: { label: 'Pausiert', detail: 'Der Agent macht weiter, sobald andere Arbeit fertig ist.' },
    failed: { label: 'Fehler prüfen', detail: 'Der Render ist fehlgeschlagen. Prüfe den Fehler.' },
    merging: { label: 'Variante wird übernommen', detail: 'Die gewählte Variante wird gerade übernommen.' },
    autoMerge: { label: 'Wird automatisch übernommen', detail: 'Die Skizze wird ohne dein Zutun übernommen.' },
    inProgress: { label: 'In Arbeit', detail: 'Die Skizze ist offen, aber gerade zeichnet niemand daran.' },
  },
  holdUntil: (until: string) => `Wartet auf ${until}`,
  reviewPassed: 'Frische Prüfung bestanden',
  reviewRefused: (refusal: string) => `Frische Prüfung abgelehnt: ${refusal}`,
  rowFailed: (reason: string) => `Render fehlgeschlagen: ${reason}`,
  since: (minutes: number) => `seit ${spanOf(minutes)}`,
  agentRun: {
    failed: (round: number | null) => (round === null ? 'Runde fehlgeschlagen' : `Runde ${round} fehlgeschlagen`),
    ago: (minutes: number) => `vor ${spanOf(minutes)}`,
  },
  roundSelect: 'Runde',
  toolbar: 'Sketch',
  round: (number: number, title: string) => [`Runde ${number}`, title].filter(Boolean).join(' · '),
} as const;

export const MERGE_LABELS = {
  needsRebase: (parts: readonly string[]) =>
    parts.length === 0
      ? 'Der Sketch hat keine Baseline. Lass deinen Agent den Sketch rebasen.'
      : `${parts.join(', ')} hat sich seit dem Sketch geändert. Lass deinen Agent den Sketch rebasen.`,
} as const;
