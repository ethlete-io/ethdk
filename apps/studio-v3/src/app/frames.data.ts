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

export const nodesOfKind = (nodes: ProductNode[], kind: NodeKind) =>
  nodes.filter((candidate) => candidate.kind === kind);

export const kindLabel = (kind: NodeKind) => NODE_GROUPS.find((group) => group.kind === kind)?.single ?? '';

export const BOARD_STATES = ['Normal', 'Hover', 'Fokus', 'Deaktiviert'];

export const BOARD_VARIANTS = ['Standard', 'Betont', 'Dezent'];
