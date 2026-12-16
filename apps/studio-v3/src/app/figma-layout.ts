// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type { Direction, Pairing, PaletteColors, SiteIcons, SpacingScale } from './studio-bridge';

export type CanvasOption = {
  id: string;
  name: string;
  recommended: boolean;
  direction: Direction;
  palette: PaletteColors | null;
  typography: Pairing | null;
  spacing: SpacingScale | null;
  icons: SiteIcons | null;
  logo?: string | null;
};

export type CanvasRound = {
  number: number;
  note: string;
  title: string;
  plural: string;
  replies: string[];
  options: CanvasOption[];
};

export type FigmaFrame = {
  id: string;
  selectId: string;
  selectLabel: string;
  label: string;
  recommended: boolean;
  optionId: string;
  direction: Direction;
  palette: PaletteColors | null;
  typography: Pairing | null;
  spacing: SpacingScale | null;
  icons: SiteIcons | null;
  logo: string | null;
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

export type FigmaLayout = {
  rows: FigmaRow[];
  frames: FigmaFrame[];
  bounds: { width: number; height: number };
};

export const LABEL_OFFSET = 28;
export const HEADER_H = 28;

const FRAME_W = 960;
export const FRAME_MIN_H = 600;
const VARIANT_GAP = 120;
const ROW_GAP = 320;
const FRAMES_OFFSET_SCREEN = HEADER_H + 8 + LABEL_OFFSET;
const FRAMES_OFFSET = HEADER_H + 8 + LABEL_OFFSET;

type UnitInput = { idBase: string; selectId: string; round: number | null; x: number; y: number; h: number };

type LayoutInput = {
  rounds: CanvasRound[];
  current: CanvasOption | null;
  adoptedUpTo?: number | null;
  expanded: ReadonlySet<number>;
  heights?: Readonly<Record<string, number>>;
};

const frameOf = (option: CanvasOption, { idBase, selectId, round, x, y, h }: UnitInput): FigmaFrame => {
  const variant = round !== null;

  return {
    id: idBase,
    selectId,
    selectLabel: option.name,
    label: option.name,
    recommended: variant && option.recommended,
    optionId: option.id,
    direction: option.direction,
    palette: option.palette,
    typography: option.typography,
    spacing: option.spacing,
    icons: option.icons,
    logo: option.logo ?? null,
    variant,
    round,
    x,
    y,
    w: FRAME_W,
    h,
  };
};

/** Rounds the canvas shows: after Übernehmen only those written later than the adopt. */
export const shownRoundsOf = (rounds: CanvasRound[], adoptedUpTo: number | null) =>
  adoptedUpTo === null ? rounds : rounds.filter((round) => round.number > adoptedUpTo);

/** Lays out the current result as "Aktuell" and the step's rounds newest first, one frame per option; rounds up to `adoptedUpTo` are left out. */
export const roundsLayoutOf = (input: LayoutInput): FigmaLayout => {
  const { current, expanded, heights = {} } = input;
  const rounds = shownRoundsOf(input.rounds, input.adoptedUpTo ?? null);
  const heightOf = (id: string) => Math.max(FRAME_MIN_H, Math.ceil(heights[id] ?? 0));
  const rows: FigmaRow[] = [];
  const frames: FigmaFrame[] = [];
  let y = 0;
  let bottom = HEADER_H;

  if (current) {
    rows.push({
      id: 'current',
      label: 'Aktuell',
      anchorY: y + FRAMES_OFFSET,
      labelsAbove: FRAMES_OFFSET_SCREEN,
      toggle: null,
    });
    const h = heightOf('current');
    frames.push(
      frameOf(current, { idBase: 'current', selectId: 'current', round: null, x: 0, y: y + FRAMES_OFFSET, h }),
    );
    bottom = y + FRAMES_OFFSET + h;
    y = bottom + ROW_GAP;
  }

  const newest = rounds.at(-1);

  for (const round of [...rounds].reverse()) {
    const isNewest = round === newest;
    const open = isNewest || expanded.has(round.number);
    rows.push({
      id: `round-${round.number}`,
      label: open
        ? `Runde ${round.number} · ${round.title}${round.note ? ` · ${round.note}` : ''}`
        : `Runde ${round.number} · ${round.options.length} ${round.plural}`,
      anchorY: open ? y + FRAMES_OFFSET : y,
      labelsAbove: open ? FRAMES_OFFSET_SCREEN : 0,
      toggle: isNewest ? null : { round: round.number, open },
    });

    if (!open) {
      bottom = y + HEADER_H;
      y = bottom + ROW_GAP / 2;
      continue;
    }

    let frameY = y + FRAMES_OFFSET;
    for (const option of round.options) {
      const idBase = `r${round.number}-${option.id}`;
      const h = heightOf(idBase);
      frames.push(
        frameOf(option, { idBase, selectId: `r${round.number}:${option.id}`, round: round.number, x: 0, y: frameY, h }),
      );
      frameY += h + VARIANT_GAP;
    }

    bottom = frameY - VARIANT_GAP;

    y = bottom + ROW_GAP;
  }

  return { rows, frames, bounds: { width: FRAME_W, height: bottom } };
};

export type FigmaSelection = {
  id: string;
  label: string;
  variant?: { round: number; id: string; label: string };
};

export type FigmaPin = { id: string; number: number; x: number; y: number; text: string };

export type FramePin = {
  id: string;
  step: string;
  round: number | null;
  option: string;
  x: number;
  y: number;
  text: string;
};

/** Places each pin of the step on its own frame (round and option); a pin whose frame is not on the canvas is left out. */
export const pinsOnCanvasOf = (
  layout: FigmaLayout,
  { pins, step }: { pins: readonly FramePin[]; step: string },
): FigmaPin[] =>
  pins
    .filter((pin) => pin.step === step)
    .flatMap((pin, index) => {
      const frame = layout.frames.find(
        (candidate) => candidate.round === pin.round && candidate.optionId === pin.option,
      );

      return frame
        ? [
            {
              id: pin.id,
              number: index + 1,
              x: frame.x + Math.min(pin.x, frame.w),
              y: frame.y + Math.min(pin.y, frame.h),
              text: pin.text,
            },
          ]
        : [];
    });

/** The frame under a canvas point, with the point relative to the frame's top-left corner. */
export const frameAt = (layout: FigmaLayout, point: { x: number; y: number }) => {
  const frame = layout.frames.find(
    (candidate) =>
      point.x >= candidate.x &&
      point.x <= candidate.x + candidate.w &&
      point.y >= candidate.y &&
      point.y <= candidate.y + candidate.h,
  );

  return frame ? { frame, x: point.x - frame.x, y: point.y - frame.y } : null;
};

export const EMPTY_LAYOUT: FigmaLayout = { rows: [], frames: [], bounds: { width: 0, height: 0 } };
