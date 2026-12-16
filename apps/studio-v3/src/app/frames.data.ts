export type FrameId = 'preview' | 'explorer' | 'board';

export type FlowId = 'start' | 'startseite' | 'aenderungen';

export type FlowStep = {
  id: string;
  title: string;
  question: string;
  options: string[];
};

export type Flow = {
  id: FlowId;
  title: string;
  summary: string;
  steps: FlowStep[];
};

export type Product = {
  id: string;
  name: string;
  status: string;
};

export type Round = {
  label: string;
  variants: string[];
};

export const FRAMES: { id: FrameId; label: string }[] = [
  { id: 'preview', label: 'b · Vorschau' },
  { id: 'explorer', label: 'd · Explorer' },
  { id: 'board', label: 'e · Board' },
];

const step = (fields: Omit<FlowStep, 'options'> & { options?: string[] }): FlowStep => ({
  ...fields,
  options: fields.options ?? ['A', 'B', 'C'],
});

export const START_FLOW: Flow = {
  id: 'start',
  title: 'Start',
  summary: 'Vom ersten Satz bis zum fertigen Grundgerüst',
  steps: [
    step({
      id: 'start',
      title: 'Start',
      question: 'Worum geht es in deinem Produkt?',
      options: ['Beschreibung eingeben'],
    }),
    step({
      id: 'fragen',
      title: 'Ein paar Fragen',
      question: 'Wer nutzt es, und wo?',
      options: ['Vor allem am Handy', 'Vor allem am Desktop', 'Beides'],
    }),
    step({
      id: 'richtung',
      title: 'Richtung',
      question: 'Welche Richtung passt?',
      options: ['Ruhig', 'Kräftig', 'Verspielt'],
    }),
    step({ id: 'farben', title: 'Farben', question: 'Welche Farben?' }),
    step({ id: 'schrift', title: 'Schrift', question: 'Welche Schrift?' }),
    step({ id: 'logo', title: 'Logo', question: 'Welches Logo?' }),
    step({ id: 'form', title: 'Form', question: 'Wie rund, wie dicht?' }),
    step({ id: 'icons', title: 'Icons', question: 'Welche Icons?' }),
    step({ id: 'fertig', title: 'Fertig', question: 'Das Grundgerüst steht.', options: [] }),
  ],
};

export const FLOWS: Flow[] = [
  START_FLOW,
  {
    id: 'startseite',
    title: 'Startseite',
    summary: 'Die erste Seite aus dem Grundgerüst',
    steps: [
      step({ id: 'aufbau', title: 'Aufbau', question: 'Wie ist die Seite aufgebaut?' }),
      step({ id: 'inhalte', title: 'Inhalte', question: 'Was steht oben?' }),
      step({ id: 'feinschliff', title: 'Feinschliff', question: 'Welche Fassung nehmen wir?' }),
      step({ id: 'fertig', title: 'Fertig', question: 'Die Startseite steht.', options: [] }),
    ],
  },
  {
    id: 'aenderungen',
    title: 'Änderungen',
    summary: 'Etwas Bestehendes anders machen',
    steps: [
      step({ id: 'wunsch', title: 'Wunsch', question: 'Was soll sich ändern?', options: ['Wunsch eingeben'] }),
      step({ id: 'vorschlag', title: 'Vorschlag', question: 'Welcher Vorschlag passt?' }),
      step({
        id: 'vergleich',
        title: 'Vergleich',
        question: 'Vorher und nachher: übernehmen?',
        options: ['Übernehmen', 'Verwerfen'],
      }),
      step({ id: 'fertig', title: 'Fertig', question: 'Die Änderung ist übernommen.', options: [] }),
    ],
  },
];

export const PRODUCTS: Product[] = [
  { id: 'laufclub', name: 'Laufclub', status: 'Startseite in Arbeit' },
  { id: 'baeckerei', name: 'Bäckerei', status: 'Start fertig' },
  { id: 'werkstatt', name: 'Werkstatt', status: '2 Änderungen offen' },
];

export const COMMENTS: { author: string; text: string }[] = [
  { author: 'Du', text: 'Die Kopfzeile wirkt zu schwer.' },
  { author: 'Agent', text: 'Runde 2 hat eine leichtere Kopfzeile.' },
];

export const roundsOf = (flowStep: FlowStep): Round[] =>
  flowStep.options.length < 2
    ? []
    : [
        { label: 'Runde 1', variants: flowStep.options.map((option) => `${flowStep.title} ${option}`) },
        { label: 'Runde 2', variants: [`${flowStep.title} B + C`, `${flowStep.title} B, leichter`] },
      ];

export const flowOf = (id: FlowId) => FLOWS.find((flow) => flow.id === id) ?? START_FLOW;

export type NodeKind = 'grundlage' | 'baustein' | 'seite';

export type NodeUsage = { id: string; count: number };

export type ProductNode = {
  id: string;
  kind: NodeKind;
  name: string;
  open: boolean;
  usage: NodeUsage[];
};

export const NODE_GROUPS: { kind: NodeKind; label: string; single: string }[] = [
  { kind: 'grundlage', label: 'Grundlagen', single: 'Grundlage' },
  { kind: 'baustein', label: 'Bausteine', single: 'Baustein' },
  { kind: 'seite', label: 'Seiten', single: 'Seite' },
];

const PAGE_PARTS: Record<string, NodeUsage[]> = {
  startseite: [
    { id: 'kopfzeile', count: 1 },
    { id: 'hero', count: 1 },
    { id: 'produktkarte', count: 3 },
    { id: 'knopf', count: 2 },
    { id: 'fusszeile', count: 1 },
  ],
  sorten: [
    { id: 'kopfzeile', count: 1 },
    { id: 'produktkarte', count: 8 },
    { id: 'knopf', count: 4 },
    { id: 'fusszeile', count: 1 },
  ],
  'ueber-uns': [
    { id: 'kopfzeile', count: 1 },
    { id: 'hero', count: 1 },
    { id: 'formularfeld', count: 3 },
    { id: 'knopf', count: 1 },
    { id: 'fusszeile', count: 1 },
  ],
};

const pageParts = (id: string): NodeUsage[] => PAGE_PARTS[id] ?? [];

const BAUSTEIN_IDS = ['kopfzeile', 'hero', 'produktkarte', 'knopf', 'formularfeld', 'fusszeile'];

const usageOfBaustein = (id: string): NodeUsage[] =>
  Object.entries(PAGE_PARTS)
    .map(([pageId, parts]) => ({ id: pageId, count: parts.find((part) => part.id === id)?.count ?? 0 }))
    .filter((usage) => usage.count > 0);

const usageOfGrundlage = (index: number): NodeUsage[] =>
  BAUSTEIN_IDS.map((id, position) => ({ id, count: ((position + index) % 4) + 1 }));

export const NODES: ProductNode[] = [
  { kind: 'grundlage', id: 'farben', name: 'Farben', open: false, usage: usageOfGrundlage(0) },
  { kind: 'grundlage', id: 'schrift', name: 'Schrift', open: true, usage: usageOfGrundlage(1) },
  { kind: 'grundlage', id: 'logo', name: 'Logo', open: true, usage: usageOfGrundlage(2) },
  { kind: 'grundlage', id: 'form', name: 'Form', open: true, usage: usageOfGrundlage(3) },
  { kind: 'grundlage', id: 'icons', name: 'Icons', open: true, usage: usageOfGrundlage(4) },
  { kind: 'baustein', id: 'kopfzeile', name: 'Kopfzeile', open: false, usage: usageOfBaustein('kopfzeile') },
  { kind: 'baustein', id: 'hero', name: 'Titelbereich', open: false, usage: usageOfBaustein('hero') },
  { kind: 'baustein', id: 'produktkarte', name: 'Produktkarte', open: true, usage: usageOfBaustein('produktkarte') },
  { kind: 'baustein', id: 'knopf', name: 'Knopf', open: false, usage: usageOfBaustein('knopf') },
  { kind: 'baustein', id: 'formularfeld', name: 'Formularfeld', open: true, usage: usageOfBaustein('formularfeld') },
  { kind: 'baustein', id: 'fusszeile', name: 'Fußzeile', open: false, usage: usageOfBaustein('fusszeile') },
  { kind: 'seite', id: 'startseite', name: 'Startseite', open: true, usage: pageParts('startseite') },
  { kind: 'seite', id: 'sorten', name: 'Sorten', open: false, usage: pageParts('sorten') },
  { kind: 'seite', id: 'ueber-uns', name: 'Über uns', open: false, usage: pageParts('ueber-uns') },
];

export const nodeById = (id: string) => NODES.find((candidate) => candidate.id === id) ?? (NODES[0] as ProductNode);

export const nodesOfKind = (kind: NodeKind) => NODES.filter((candidate) => candidate.kind === kind);

export const kindLabel = (kind: NodeKind) => NODE_GROUPS.find((group) => group.kind === kind)?.single ?? '';

export const USAGE_TITLE: Record<NodeKind, string> = {
  grundlage: 'Wird verwendet in',
  baustein: 'Kommt vor auf',
  seite: 'Enthält',
};

export const DATASETS = ['Normal', 'Leer', 'Lädt', 'Fehler'];

export const BOARD_STATES = ['Normal', 'Hover', 'Fokus', 'Deaktiviert'];

export const BOARD_VARIANTS = ['Standard', 'Betont', 'Dezent'];
