import { BOARD_STATES, BOARD_VARIANTS, NodeState, ProductNode } from './frames.data';

export type FigmaFrameKind = 'set' | 'desktop' | 'phone' | 'swatches' | 'site' | 'site-phone';

export type FigmaFrame = {
  id: string;
  selectId: string;
  selectLabel: string;
  label: string;
  title: string;
  mood: string | null;
  recommended: boolean;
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
const VARIANT_GAP = 120;
const ROW_GAP = 320;
const TILE_H = 200;
const DESKTOP_W = 768;
const DESKTOP_H = 480;
const PHONE_W = 390;
const PHONE_H = 844;
const PAIR_GAP = 32;
const PAIR_W = DESKTOP_W + PAIR_GAP + PHONE_W;
const FRAMES_OFFSET_SCREEN = HEADER_H + 8 + LABEL_OFFSET;
const FRAMES_OFFSET = HEADER_H + 8 + LABEL_OFFSET;

export type UnitInput = {
  idBase: string;
  selectId: string;
  name: string | null;
  round: number | null;
  x: number;
  y: number;
};

const nodeUnitOf = (node: ProductNode, { idBase, selectId, name, round, x, y }: UnitInput): FigmaFrame[] => {
  const variant = name !== null;
  const base = variant ? `Variante ${name}` : node.name;
  const title = variant ? `${node.name} · ${base}` : node.name;
  const common = { selectId, selectLabel: base, title, variant, round, mood: null, recommended: false, y, h: UNIT_H };

  if (node.kind === 'seite') {
    return [
      { ...common, id: `${idBase}:desktop`, label: base, kind: 'desktop', x, w: DESKTOP_W, h: DESKTOP_H },
      {
        ...common,
        id: `${idBase}:phone`,
        label: '',
        kind: 'phone',
        x: x + DESKTOP_W + PAIR_GAP,
        w: PHONE_W,
        h: PHONE_H,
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

type LayoutInput = {
  state: NodeState;
  expanded: ReadonlySet<number>;
  unit: { w: number; h: number };
  unitsOf: (input: UnitInput) => FigmaFrame[];
};

export const nodeLayoutOf = (input: { node: ProductNode; state: NodeState; expanded: ReadonlySet<number> }) =>
  layoutOf({
    state: input.state,
    expanded: input.expanded,
    unit: input.node.kind === 'seite' ? { w: PAIR_W, h: PHONE_H } : { w: UNIT_W, h: UNIT_H },
    unitsOf: (unit) => nodeUnitOf(input.node, unit),
  });

const layoutOf = (input: LayoutInput): FigmaLayout => {
  const { state, expanded, unit, unitsOf } = input;
  const rows: FigmaRow[] = [];
  const frames: FigmaFrame[] = [];
  let tile: FigmaTile | null = null;
  let y = 0;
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
      ...unitsOf({ idBase: 'current', selectId: 'current', name: null, round: null, x: 0, y: y + FRAMES_OFFSET }),
    );
    bottom = y + FRAMES_OFFSET + unit.h;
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
    const step = unit.h + VARIANT_GAP;
    round.variants.forEach((name, index) => {
      frames.push(
        ...unitsOf({
          idBase: `r${round.number}-${name}`,
          selectId: `r${round.number}:${name}`,
          name,
          round: round.number,
          x: 0,
          y: frameY + index * step,
        }),
      );
    });

    bottom = frameY + round.variants.length * step - VARIANT_GAP;
    if (isNewest) {
      tile = { x: 0, y: bottom + VARIANT_GAP, w: unit.w, h: TILE_H };
      bottom = tile.y + tile.h;
    }

    y = bottom + ROW_GAP;
  }

  return { rows, frames, tile, bounds: { width: unit.w, height: bottom } };
};

export type FigmaSelection = {
  id: string;
  label: string;
  props: [string, string][];
  variant?: { round: number; name: string; label: string };
};

export type FigmaPin = { x: number; y: number; text: string };

const sitePairOf = (input: {
  idBase: string;
  selectId: string;
  label: string;
  mood: string | null;
  recommended: boolean;
  variant: boolean;
  round: number | null;
  x: number;
  y: number;
}): FigmaFrame[] => {
  const { idBase, label, ...common } = input;
  const shared = { ...common, selectLabel: label, title: label };

  return [
    { ...shared, id: `${idBase}:site`, label, kind: 'site', w: DESKTOP_W, h: DESKTOP_H },
    {
      ...shared,
      id: `${idBase}:site-phone`,
      label: '',
      kind: 'site-phone',
      recommended: false,
      x: input.x + DESKTOP_W + PAIR_GAP,
      w: PHONE_W,
      h: PHONE_H,
    },
  ];
};

export const guideLayoutOf = (input: {
  state: NodeState;
  expanded: ReadonlySet<number>;
  chosen: string | null;
  recommended: string;
  moodName: (id: string) => string;
}): FigmaLayout =>
  layoutOf({
    state: input.state,
    expanded: input.expanded,
    unit: { w: PAIR_W, h: PHONE_H },
    unitsOf: ({ idBase, selectId, name, round, x, y }) => {
      const mood = name ?? input.chosen;

      return sitePairOf({
        idBase,
        selectId,
        label: mood ? input.moodName(mood) : '',
        mood,
        recommended: name !== null && name === input.recommended,
        variant: name !== null,
        round,
        x,
        y,
      });
    },
  });

export const sketchLayoutOf = (label: string): FigmaLayout => ({
  rows: [],
  frames: sitePairOf({
    idBase: 'sketch',
    selectId: 'sketch',
    label,
    mood: null,
    recommended: false,
    variant: false,
    round: null,
    x: 0,
    y: LABEL_OFFSET,
  }),
  tile: null,
  bounds: { width: PAIR_W, height: LABEL_OFFSET + PHONE_H },
});
