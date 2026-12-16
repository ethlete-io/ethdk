import { BOARD_STATES, BOARD_VARIANTS, NodeState, ProductNode } from './frames.data';

export type FigmaFrameKind = 'set' | 'desktop' | 'phone' | 'swatches';

export type FigmaFrame = {
  id: string;
  selectId: string;
  label: string;
  title: string;
  kind: FigmaFrameKind;
  variant: boolean;
  round: number | null;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type FigmaRow = {
  id: string;
  label: string;
  anchorY: number;
  labelsAbove: number;
  toggle: { round: number; open: boolean } | null;
};

export type FigmaTile = { x: number; y: number; w: number; h: number };

export type FigmaLayout = {
  rows: FigmaRow[];
  frames: FigmaFrame[];
  tile: FigmaTile | null;
  bounds: { width: number; height: number };
};

export const LABEL_OFFSET = 28;
export const HEADER_H = 28;

export const SET_VARIANTS = BOARD_VARIANTS;
export const SET_STATES = BOARD_STATES;
export const SWATCHES = [1, 2, 3, 4, 5, 6];

const UNIT_W = 768;
const UNIT_H = 360;
const UNIT_GAP = 48;
const ROW_GAP = 320;
const FRAMES_OFFSET_SCREEN = HEADER_H + 8 + LABEL_OFFSET;
const FRAMES_OFFSET = HEADER_H + 8 + LABEL_OFFSET;

type UnitInput = {
  node: ProductNode;
  idBase: string;
  selectId: string;
  base: string;
  round: number | null;
  variant: boolean;
  x: number;
  y: number;
};

const unitOf = ({ node, idBase, selectId, base, round, variant, x, y }: UnitInput): FigmaFrame[] => {
  const title = variant ? `${node.name} · ${base}` : node.name;
  const common = { selectId, title, variant, round, y, h: UNIT_H };

  if (node.kind === 'seite') {
    return [
      { ...common, id: `${idBase}:desktop`, label: `${base} · Desktop`, kind: 'desktop', x, w: 560 },
      {
        ...common,
        id: `${idBase}:phone`,
        label: variant ? `${base} · Handy` : 'Handy',
        kind: 'phone',
        x: x + 584,
        w: 184,
      },
    ];
  }

  return [
    {
      ...common,
      id: `${idBase}:${node.kind === 'baustein' ? 'set' : 'swatches'}`,
      label: variant || node.kind === 'grundlage' ? base : `${base} · Komponentensatz`,
      kind: node.kind === 'baustein' ? 'set' : 'swatches',
      x,
      w: UNIT_W,
    },
  ];
};

export const layoutOf = (input: {
  node: ProductNode;
  state: NodeState;
  expanded: ReadonlySet<number>;
}): FigmaLayout => {
  const { node, state, expanded } = input;
  const rows: FigmaRow[] = [];
  const frames: FigmaFrame[] = [];
  let tile: FigmaTile | null = null;
  let y = 0;
  let width = UNIT_W;
  let bottom = HEADER_H;

  if (state.current) {
    rows.push({
      id: 'current',
      label: 'Aktuell',
      anchorY: y + FRAMES_OFFSET,
      labelsAbove: FRAMES_OFFSET_SCREEN,
      toggle: null,
    });
    frames.push(
      ...unitOf({
        node,
        idBase: 'current',
        selectId: 'current',
        base: node.name,
        round: null,
        variant: false,
        x: 0,
        y: y + FRAMES_OFFSET,
      }),
    );
    bottom = y + FRAMES_OFFSET + UNIT_H;
    y = bottom + ROW_GAP;
  }

  const newest = state.rounds.at(-1);

  for (const round of [...state.rounds].reverse()) {
    const isNewest = round === newest;
    const open = isNewest || expanded.has(round.number);
    rows.push({
      id: `round-${round.number}`,
      label: open
        ? `Runde ${round.number} · ${round.note}`
        : `Runde ${round.number} · ${round.variants.length} Varianten`,
      anchorY: open ? y + FRAMES_OFFSET : y,
      labelsAbove: open ? FRAMES_OFFSET_SCREEN : 0,
      toggle: isNewest ? null : { round: round.number, open },
    });

    if (!open) {
      bottom = y + HEADER_H;
      y = bottom + ROW_GAP / 2;
      continue;
    }

    const frameY = y + FRAMES_OFFSET;
    round.variants.forEach((name, index) => {
      frames.push(
        ...unitOf({
          node,
          idBase: `r${round.number}-${name}`,
          selectId: `r${round.number}:${name}`,
          base: `Variante ${name}`,
          round: round.number,
          variant: true,
          x: index * (UNIT_W + UNIT_GAP),
          y: frameY,
        }),
      );
    });

    if (isNewest) {
      tile = { x: round.variants.length * (UNIT_W + UNIT_GAP), y: frameY, w: UNIT_W, h: UNIT_H };
      width = Math.max(width, tile.x + tile.w);
    } else {
      width = Math.max(width, round.variants.length * (UNIT_W + UNIT_GAP) - UNIT_GAP);
    }

    bottom = y + FRAMES_OFFSET + UNIT_H;
    y = bottom + ROW_GAP;
  }

  return { rows, frames, tile, bounds: { width, height: bottom } };
};

export type FigmaSelection = {
  id: string;
  label: string;
  props: [string, string][];
  variant?: { round: number; name: string };
};

export type FigmaPin = { x: number; y: number; text: string };
