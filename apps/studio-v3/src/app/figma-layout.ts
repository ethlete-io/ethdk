import { AdoptedDirection, Direction, DirectionRound } from './studio-bridge';

export type FigmaFrame = {
  id: string;
  selectId: string;
  selectLabel: string;
  label: string;
  recommended: boolean;
  direction: Direction;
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

const FRAME_W = 960;
const FRAME_H = 600;
const VARIANT_GAP = 120;
const ROW_GAP = 320;
const TILE_H = 200;
const FRAMES_OFFSET_SCREEN = HEADER_H + 8 + LABEL_OFFSET;
const FRAMES_OFFSET = HEADER_H + 8 + LABEL_OFFSET;

type UnitInput = { idBase: string; selectId: string; round: number | null; x: number; y: number };

type LayoutInput = {
  rounds: DirectionRound[];
  adopted: AdoptedDirection | null;
  expanded: ReadonlySet<number>;
};

const frameOf = (direction: Direction, { idBase, selectId, round, x, y }: UnitInput): FigmaFrame => {
  const variant = round !== null;

  return {
    id: idBase,
    selectId,
    selectLabel: direction.name,
    label: direction.name,
    recommended: variant && direction.recommended,
    direction,
    variant,
    round,
    x,
    y,
    w: FRAME_W,
    h: FRAME_H,
  };
};

/** Lays out the adopted direction as "Aktuell" and the direction rounds newest first, one frame per direction. */
export const directionLayoutOf = (input: LayoutInput): FigmaLayout => {
  const { rounds, adopted, expanded } = input;
  const unit = { w: FRAME_W, h: FRAME_H };
  const rows: FigmaRow[] = [];
  const frames: FigmaFrame[] = [];
  let tile: FigmaTile | null = null;
  let y = 0;
  let bottom = HEADER_H;

  if (adopted) {
    rows.push({
      id: 'current',
      label: 'Aktuell',
      anchorY: y + FRAMES_OFFSET,
      labelsAbove: FRAMES_OFFSET_SCREEN,
      toggle: null,
    });
    frames.push(frameOf(adopted, { idBase: 'current', selectId: 'current', round: null, x: 0, y: y + FRAMES_OFFSET }));
    bottom = y + FRAMES_OFFSET + unit.h;
    y = bottom + ROW_GAP;
  }

  const newest = rounds.at(-1);

  for (const round of [...rounds].reverse()) {
    const isNewest = round === newest;
    const open = isNewest || expanded.has(round.number);
    rows.push({
      id: `round-${round.number}`,
      label: open
        ? `Runde ${round.number} · Richtung${round.note ? ` · ${round.note}` : ''}`
        : `Runde ${round.number} · ${round.directions.length} Richtungen`,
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
    round.directions.forEach((direction, index) => {
      frames.push(
        frameOf(direction, {
          idBase: `r${round.number}-${direction.id}`,
          selectId: `r${round.number}:${direction.id}`,
          round: round.number,
          x: 0,
          y: frameY + index * step,
        }),
      );
    });

    bottom = frameY + round.directions.length * step - VARIANT_GAP;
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
  variant?: { round: number; id: string; label: string };
};

export type FigmaPin = { x: number; y: number; text: string };

export const EMPTY_LAYOUT: FigmaLayout = { rows: [], frames: [], tile: null, bounds: { width: 0, height: 0 } };
