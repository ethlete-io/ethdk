export type Product = {
  id: string;
  name: string;
  status: string;
};

export type Round = {
  number: number;
  note: string;
  variants: string[];
};

export type NodeState = {
  current: boolean;
  rounds: Round[];
};

export const LETTERS = ['A', 'B', 'C'];

export const PRODUCTS: Product[] = [
  { id: 'laufclub', name: 'Laufclub', status: 'Startseite in Arbeit' },
  { id: 'baeckerei', name: 'Bäckerei', status: 'Start fertig' },
  { id: 'werkstatt', name: 'Werkstatt', status: '2 Änderungen offen' },
];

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
  { kind: 'baustein', id: 'knopf', name: 'Knopf', open: true, usage: usageOfBaustein('knopf') },
  { kind: 'baustein', id: 'formularfeld', name: 'Formularfeld', open: true, usage: usageOfBaustein('formularfeld') },
  { kind: 'baustein', id: 'fusszeile', name: 'Fußzeile', open: false, usage: usageOfBaustein('fusszeile') },
  { kind: 'seite', id: 'startseite', name: 'Startseite', open: true, usage: pageParts('startseite') },
  { kind: 'seite', id: 'sorten', name: 'Sorten', open: true, usage: pageParts('sorten') },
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

const FIRST_ROUND: Round = { number: 1, note: 'Erste Ideen', variants: LETTERS };

const STATE_BY_ID: Record<string, NodeState> = {
  startseite: {
    current: true,
    rounds: [FIRST_ROUND, { number: 2, note: 'Ruhigerer Titelbereich, größere Karten', variants: LETTERS }],
  },
  knopf: {
    current: true,
    rounds: [FIRST_ROUND, { number: 2, note: 'Rundere Ecken, mehr Abstand', variants: LETTERS }],
  },
};

export const nodeStateOf = (node: ProductNode): NodeState =>
  STATE_BY_ID[node.id] ?? (node.open ? { current: false, rounds: [FIRST_ROUND] } : { current: true, rounds: [] });

export const DATASETS = ['Normal', 'Leer', 'Lädt', 'Fehler'];

export const BOARD_STATES = ['Normal', 'Hover', 'Fokus', 'Deaktiviert'];

export const BOARD_VARIANTS = ['Standard', 'Betont', 'Dezent'];
