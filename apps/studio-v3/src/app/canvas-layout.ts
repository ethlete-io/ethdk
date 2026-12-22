// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type {
  Direction,
  Pairing,
  PaletteColors,
  PartRecord,
  SiteIcons,
  SpacingScale,
  StartPage,
} from './studio-bridge';
import { PAGE_DESKTOP_W, PAGE_PHONE_H, PAGE_PHONE_W } from './design-devices.ts';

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
  page?: StartPage | null;
  parts?: PartRecord[] | null;
  inWork?: boolean;
  drawing?: string | null;
};

/** `new` is a round that adds a section after `targetId`; its rounds and frame ids are apart from the rounds of that section itself. */
type RoundKind = 'section' | 'part' | 'new' | 'component';

export type CanvasRound = {
  kind?: RoundKind;
  targetId?: string;
  number: number;
  note: string;
  title: string;
  plural: string;
  replies: string[];
  options: CanvasOption[];
};

/** The component a frame shows alone, without the page around it. */
type FrameComponent = { id: string; name: string };

/** The state a frame shows its part in; a frame without one shows it at rest. */
export type PartState = 'hover' | 'focus' | 'disabled';

export type CanvasFrame = {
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
  page: StartPage | null;
  parts: PartRecord[] | null;
  kind: RoundKind | null;
  targetId: string | null;
  component?: FrameComponent;
  marked: string | null;
  variant: boolean;
  inWork: boolean;
  drawing: string | null;
  drawingStep: string | null;
  round: number | null;
  adoptedRound: number | null;
  device: FrameDevice | null;
  state?: PartState;
  x: number;
  y: number;
  w: number;
  h: number;
  /** The width the frame's label may take, when it is more than the frame's own. */
  labelW?: number;
  minH: number;
  contentH: number;
  fit: boolean;
};

export type FrameDevice = 'desktop' | 'phone';

type CanvasRow = {
  id: string;
  label: string;
  kind: RoundKind | null;
  targetId: string | null;
  y: number;
  toggle: { round: number; open: boolean } | null;
};

export type CanvasLayout = {
  rows: CanvasRow[];
  frames: CanvasFrame[];
  bounds: { width: number; height: number };
  zoom: number;
  /** Set on the board: its view starts at the left edge, with `top` at the top, and is not remembered. */
  board?: { top: number } | null;
};

const ROW_LABEL_H = 32;
export const CHIP_H = 28;
/** The height of a comment pin on screen in pixels: `size-7`. */
export const PIN_H = 28;
const COMMENT_BOX_OFFSET = 12;
const COMMENT_BOX_GAP = 4;
const ROW_LABEL_GAP = 8;
const FRAME_LABEL_GAP = 16;
const ROUND_LABEL_GAP = 40;
const LABEL_MIN_ZOOM = 0.25;

const FRAME_W = 960;
export const FRAME_MIN_H = 600;
const PAGE_SCREEN_H = 800;
const VARIANT_GAP = 120;
const ROW_GAP = 320;

/** The frame id and select id of option `optionId` in round `number`; the fields are URI-encoded and joined by ":", so two targets' round 1 option "a" never share an id and no field values can merge into another's. */
export const roundIdsOf = (
  round: { kind?: RoundKind; targetId?: string; number: number },
  optionId: string,
): { idBase: string; selectId: string } => {
  const scope = round.kind && round.targetId ? [round.kind, round.targetId] : [];
  const id = [...scope, `r${round.number}`, optionId].map(encodeURIComponent).join(':');

  return { idBase: id, selectId: id };
};

/** The number that toggles a round open: a new-section round's is negative, so it never shares a toggle with a round of the same number. */
const roundKeyOf = (round: { kind?: RoundKind; number: number }) =>
  round.kind === 'new' ? -round.number : round.number;

/** The id of the heading row of a round; a new-section round's is its own. */
export const roundRowIdOf = (round: { kind?: RoundKind; number: number }) =>
  `round-${round.kind === 'new' ? 'new-' : ''}${round.number}`;

export const labelScaleOf = (zoom: number) => Math.min(1, zoom / LABEL_MIN_ZOOM);

const labelUnitOf = (zoom: number) => 1 / Math.max(zoom, LABEL_MIN_ZOOM);

type UnitInput = {
  idBase: string;
  kind?: RoundKind | null;
  targetId?: string | null;
  selectId: string;
  round: number | null;
  adoptedRound: number | null;
  x: number;
  y: number;
  h: number;
};

type LayoutInput = {
  rounds: CanvasRound[];
  current: CanvasOption | null;
  currentRound?: number | null;
  adoptedUpTo?: number | null;
  expanded: ReadonlySet<number>;
  heights?: Readonly<Record<string, number>>;
  zoom?: number;
};

const frameOf = (
  option: CanvasOption,
  { idBase, selectId, round, adoptedRound, x, y, h, kind = null, targetId = null }: UnitInput,
): CanvasFrame => {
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
    page: option.page ?? null,
    parts: option.parts ?? null,
    kind,
    targetId,
    marked: null,
    variant,
    inWork: variant && option.inWork === true,
    drawing: option.drawing ?? null,
    drawingStep: option.drawing ? drawingDetailOf(option.drawing) : null,
    round,
    adoptedRound,
    device: null,
    x,
    y,
    w: FRAME_W,
    h,
    minH: FRAME_MIN_H,
    contentH: h,
    fit: false,
  };
};

/** What a placeholder frame shows inside: the agent's current step, without the state line its chip already shows. */
export const drawingDetailOf = (drawing: string) => drawing.split('\n').slice(1).join('\n');

/** Rounds the canvas shows: after Übernehmen only those written later than the adopt. */
export const shownRoundsOf = <T extends { number: number }>(rounds: T[], adoptedUpTo: number | null) =>
  adoptedUpTo === null ? rounds : rounds.filter((round) => round.number > adoptedUpTo);

/** Lays out the current result as "Aktuell" and the step's rounds newest first, one frame per option; rounds up to `adoptedUpTo` are left out. */
export const roundsLayoutOf = (input: LayoutInput): CanvasLayout => {
  const { current, expanded, heights = {}, zoom = 1 } = input;
  const rounds = shownRoundsOf(input.rounds, input.adoptedUpTo ?? null);
  const heightOf = (id: string) => Math.max(FRAME_MIN_H, Math.ceil(heights[id] ?? heights['current'] ?? 0));
  const unit = labelUnitOf(zoom);
  const rows: CanvasRow[] = [];
  const frames: CanvasFrame[] = [];
  let y = 0;
  let gapAfter = 0;

  const startRow = (
    row: Omit<CanvasRow, 'y' | 'kind' | 'targetId'> & Partial<Pick<CanvasRow, 'kind' | 'targetId'>>,
  ) => {
    if (rows.length) y += Math.max(gapAfter, ROUND_LABEL_GAP * unit);
    rows.push({ kind: null, targetId: null, ...row, y });
  };

  const placeOptions = (
    options: {
      option: CanvasOption;
      idBase: string;
      selectId: string;
      round: number | null;
      adoptedRound: number | null;
      kind?: RoundKind | null;
      targetId?: string | null;
    }[],
  ) => {
    y += (ROW_LABEL_H + ROW_LABEL_GAP) * unit;
    options.forEach(({ option, idBase, selectId, round, adoptedRound, kind, targetId }, index) => {
      if (index) y += Math.max(VARIANT_GAP, FRAME_LABEL_GAP * unit);
      y += CHIP_H * unit;
      const h = heightOf(idBase);
      frames.push(frameOf(option, { idBase, selectId, round, adoptedRound, x: 0, y, h, kind, targetId }));
      y += h;
    });
    gapAfter = ROW_GAP;
  };

  if (current) {
    startRow({ id: 'current', label: 'Aktuell', toggle: null });
    placeOptions([
      {
        option: current,
        idBase: 'current',
        selectId: 'current',
        round: null,
        adoptedRound: input.currentRound ?? null,
      },
    ]);
  }

  const newest = rounds.at(-1);

  for (const round of [...rounds].reverse()) {
    const isNewest = round === newest;
    const open = isNewest || expanded.has(roundKeyOf(round));
    startRow({
      id: roundRowIdOf(round),
      label: open ? roundHeadingOf(round) : collapsedRoundLabelOf(round),
      kind: round.kind ?? null,
      targetId: round.targetId ?? null,
      toggle: isNewest ? null : { round: roundKeyOf(round), open },
    });

    if (open) {
      placeOptions(
        round.options.map((option) => ({
          option,
          ...roundIdsOf(round, option.id),
          round: round.number,
          adoptedRound: null,
          kind: round.kind ?? null,
          targetId: round.targetId ?? null,
        })),
      );
    } else {
      y += ROW_LABEL_H * unit;
      gapAfter = ROW_GAP / 2;
    }
  }

  return { rows, frames, bounds: { width: FRAME_W, height: y }, zoom };
};

export { PAGE_DESKTOP_W, PAGE_PHONE_H, PAGE_PHONE_W };
const PAGE_PHONE_GAP = 160;

/** The key in the measured heights of section `sectionId` as it stands on the page frame `frameId`. */
export const sectionHeightKeyOf = (frameId: string, sectionId: string) => `${frameId}/${encodeURIComponent(sectionId)}`;

type PairInput = {
  option: CanvasOption;
  idBase: string;
  kind?: RoundKind | null;
  targetId?: string | null;
  selectId: string;
  round: number | null;
  y: number;
  x?: number;
  heights: Readonly<Record<string, number>>;
  marked: string | null;
  shows: 'page' | 'section';
  capPhone?: boolean;
  fit?: boolean;
  devicePages?: Partial<Record<FrameDevice, StartPage>>;
  component?: FrameComponent;
};

const pairOf = ({
  option,
  idBase,
  selectId,
  round,
  y,
  x: left = 0,
  heights,
  marked,
  kind,
  targetId,
  shows,
  capPhone = true,
  fit = false,
  devicePages,
  component,
}: PairInput): CanvasFrame[] => {
  const minH = round === null && !fit ? FRAME_MIN_H : 0;
  const screenH = { desktop: PAGE_SCREEN_H, phone: PAGE_PHONE_H };
  const crop = option.page?.crop;
  const expectedOf = (suffix: 'desktop' | 'phone') => {
    if (shows === 'page') return option.inWork ? screenH[suffix] : FRAME_MIN_H;

    return (crop && heights[sectionHeightKeyOf(`page:${suffix}`, crop)]) || FRAME_MIN_H;
  };
  const contentOf = (suffix: 'desktop' | 'phone') =>
    Math.max(minH, Math.ceil(heights[`${idBase}:${suffix}`] ?? expectedOf(suffix)));
  const only = option.page?.crop && option.page.sections.find(({ id }) => id === option.page?.crop)?.only;
  const shown = [
    { suffix: 'desktop' as const, label: 'Desktop', w: PAGE_DESKTOP_W },
    { suffix: 'phone' as const, label: 'Mobil', w: PAGE_PHONE_W },
  ].filter(({ suffix }) => (devicePages ? devicePages[suffix] : !only || only === suffix));
  let x = left;

  return shown.map(({ suffix, label, w }, index) => {
    const id = `${idBase}:${suffix}`;
    const contentH = contentOf(suffix);
    const page = devicePages?.[suffix];
    const frame = frameOf(page ? { ...option, page } : option, {
      idBase: id,
      selectId: round === null ? id : selectId,
      round,
      adoptedRound: null,
      kind,
      targetId,
      x,
      y,
      h: suffix === 'phone' && shows === 'page' && capPhone ? Math.min(contentH, PAGE_PHONE_H) : contentH,
    });
    x += w + PAGE_PHONE_GAP;

    return {
      ...frame,
      minH,
      contentH,
      fit,
      optionId: round === null ? suffix : option.id,
      label: round === null || index > 0 ? label : option.name,
      selectLabel: round === null ? label : option.name,
      recommended: frame.recommended && index === 0,
      device: suffix,
      marked,
      w,
      ...(component ? { component } : {}),
      ...(round !== null && shown.length === 1 ? { labelW: PAGE_DESKTOP_W } : {}),
    };
  });
};

/** The room in px around a part shown alone, on every side: a focus ring and a small shadow stay visible. */
export const PART_RIM = 16;

/** The size of a part shown alone, its rim included. */
export type PartSize = { width: number; height: number };

const PART_ALONE = 'data-part-id=';

/** The `alone` of a page whose frame shows only the part `partId`. */
const partAloneOf = (partId: string) => `${PART_ALONE}"${partId}"`;

export const isPartAlone = (alone: string | null | undefined) => !!alone?.startsWith(PART_ALONE);

/** The frame that shows the part `partId` of `option`'s page alone at `x`, `y`: on the desktop, or on the phone once `partSizes` (measured, by frame id) says the desktop page does not show it; 0 by 0 until it is measured, null when no device shows it. */
export const partFrameOf = ({
  option,
  partId,
  id,
  selectId = id,
  round = null,
  x,
  y,
  partSizes,
}: {
  option: CanvasOption & { page: StartPage };
  partId: string;
  id: string;
  selectId?: string;
  round?: number | null;
  x: number;
  y: number;
  partSizes: Readonly<Record<string, PartSize | null>>;
}): CanvasFrame | null => {
  const device = (['desktop', 'phone'] as const).find((name) => partSizes[`${id}:${name}`] !== null);
  if (!device) return null;
  const { width, height } = partSizes[`${id}:${device}`] ?? { width: 0, height: 0 };
  const frame = frameOf(
    { ...option, page: { ...option.page, alone: partAloneOf(partId) } },
    { idBase: `${id}:${device}`, selectId, round, adoptedRound: null, kind: 'part', targetId: partId, x, y, h: height },
  );

  return { ...frame, w: width, minH: 0, device };
};

/** One cell of the board: the pages that use the part, in the order to try them, the proposal it shows and the state it shows it in. */
export type BoardCell = {
  key: string;
  partId: string;
  state?: PartState;
  round: number | null;
  options: (CanvasOption & { page: StartPage })[];
};

/** Where the board's own document has its cells, in its unscaled pixels. */
export type BoardPlaces = {
  cells: Readonly<Record<string, { x: number; y: number }>>;
  width: number;
  height: number;
  top: number;
};

export const NO_PLACES: BoardPlaces = { cells: {}, width: 0, height: 0, top: 0 };

/** The frame of each board cell by its key, from the first page that shows the part; a part no page shows has none. */
export const boardFramesOf = (
  cells: readonly BoardCell[],
  { places, partSizes }: { places: BoardPlaces; partSizes: Readonly<Record<string, PartSize | null>> },
): Record<string, CanvasFrame> =>
  Object.fromEntries(
    cells.flatMap(({ key, partId, state, round, options }) => {
      for (const option of options) {
        const frame = partFrameOf({
          option,
          partId,
          id: `board:${key}:${round ?? 0}:${option.page.component?.file ?? ''}`,
          selectId: `board:${key}`,
          round,
          ...(places.cells[key] ?? { x: 0, y: 0 }),
          partSizes,
        });
        if (frame) return [[key, { ...frame, ...(state ? { state } : {}), label: '' }]];
      }

      return [];
    }),
  );

export const boardLayoutOf = (
  frames: Readonly<Record<string, CanvasFrame>>,
  { places, zoom }: { places: BoardPlaces; zoom: number },
): CanvasLayout => {
  const placed = Object.entries(frames).flatMap(([key, frame]) => (places.cells[key] ? [frame] : []));
  const width = Math.max(places.width, ...placed.map((frame) => frame.x + frame.w + BOARD_MARGIN));

  return {
    rows: [],
    frames: placed,
    bounds: { width, height: places.height },
    zoom,
    board: { top: places.top },
  };
};

/** `current` without the parts found on no device, so an edit of a page asks for them again. */
export const askedAgainOf = (current: Readonly<Record<string, PartSize | null>>) =>
  Object.fromEntries(Object.entries(current).filter(([, size]) => size !== null));

const BOARD_MARGIN = 24;

/** The view of a board, its left edge at the left: at 100 %, or for `all` fitted to its width but never enlarged. */
export const boardViewOf = (layout: CanvasLayout, view: { width: number; min: number; mode: 'all' | 'width' }) => {
  const fitted = layout.bounds.width ? Math.max(view.min, Math.min(1, view.width / layout.bounds.width)) : 1;
  const scale = view.mode === 'all' ? fitted : 1;

  return { scale, tx: 0, ty: -(layout.board?.top ?? 0) * scale };
};

/** `offset` moved by the wheel's `delta`, held so the board's `length` stays in the `room` of the view. */
export const boardScrollOf = (
  offset: number,
  { delta, length, room }: { delta: number; length: number; room: number },
) => Math.min(0, Math.max(Math.min(0, room - length), offset - delta));

/** `current` with the `measured` frame heights; a height of 0 is a page not drawn yet, so that frame keeps its last height. */
export const measuredHeightsOf = (
  current: Readonly<Record<string, number>>,
  measured: Readonly<Record<string, number>>,
): Record<string, number> => ({
  ...current,
  ...Object.fromEntries(Object.entries(measured).filter(([, height]) => height > 0)),
});

const COVER_GAP = 24;

/** How far a frame's content can scroll: the part of its measured content below the frame's bottom edge. */
export const scrollMaxOf = (frame: { h: number; contentH?: number }) =>
  Math.max(0, (frame.contentH ?? frame.h) - frame.h);

/** A section on a page that scrolls: its top in the page, its height, and how much of the screen a header and a bottom bar cover there, all in content units. */
export type SectionReach = { top: number; height: number; coverTop: number; coverBottom: number };

/** An element that stays on the screen while the page scrolls below it, measured from the screen's top. */
export type PinnedBand = { top: number; height: number; width: number };

const coverFrom = (edges: readonly { near: number; far: number }[]) =>
  [...edges]
    .sort((a, b) => a.near - b.near)
    .reduce((cover, { near, far }) => (near - cover <= COVER_GAP ? Math.max(cover, far) : cover), 0);

/** How far pinned elements cover the top and the bottom of a screen: bars at least half as wide and at most half as high as it, each at the screen's edge or at the bar before it. */
export const coversOf = (
  bands: readonly PinnedBand[],
  screen: { width: number; height: number },
): Pick<SectionReach, 'coverTop' | 'coverBottom'> => {
  const edges = bands
    .filter(({ width, height }) => width >= screen.width / 2 && height <= screen.height / 2)
    .map(({ top, height }) => ({ top, bottom: top + height, middle: top + height / 2 }));

  return {
    coverTop: coverFrom(
      edges
        .filter(({ middle, bottom }) => middle < screen.height / 2 && bottom > 0)
        .map(({ top, bottom }) => ({ near: top, far: bottom })),
    ),
    coverBottom: coverFrom(
      edges
        .filter(({ middle, top }) => middle >= screen.height / 2 && top < screen.height)
        .map(({ top, bottom }) => ({ near: screen.height - bottom, far: screen.height - top })),
    ),
  };
};

/** The scroll offset that shows a section of a page scrolled to `offset`: `offset` itself when the section is fully visible there, else the one that puts its top right below what covers the frame's top, kept inside what the frame can scroll. */
export const scrollToSectionOf = (
  frame: { h: number; contentH?: number },
  { top, height, coverTop, coverBottom, offset }: SectionReach & { offset: number },
) => {
  const above = offset + coverTop - top;
  const below = top + height - (offset + frame.h - coverBottom);
  if (above < 1 && below < 1) return offset;

  return Math.min(scrollMaxOf(frame), Math.max(0, Math.round(top - coverTop)));
};

/** Lays out the start page as a desktop and a phone frame side by side, each as tall as its content measured (with `devicePages`, only the frames of the devices given, each with its own page); `rounds` (one section's alternatives, a pair each, as tall as the section alone) follow below, newest first, older ones collapsed unless `expanded`. */
export const pageLayoutOf = ({
  option,
  heights = {},
  zoom = 1,
  label = 'Startseite · Entwurf',
  marked = null,
  rounds = [],
  expanded = new Set(),
  idBase = 'page',
  fit = false,
  devicePages,
  component,
}: {
  option: CanvasOption & { page: StartPage };
  idBase?: string;
  fit?: boolean;
  devicePages?: Partial<Record<FrameDevice, StartPage>>;
  component?: FrameComponent;
  heights?: Readonly<Record<string, number>>;
  zoom?: number;
  label?: string;
  marked?: string | null;
  rounds?: CanvasRound[];
  expanded?: ReadonlySet<number>;
}): CanvasLayout => {
  const unit = labelUnitOf(zoom);
  const rows: CanvasRow[] = [{ id: 'page', label, kind: null, targetId: null, y: 0, toggle: null }];
  const frames: CanvasFrame[] = [];
  let y = (ROW_LABEL_H + ROW_LABEL_GAP + CHIP_H) * unit;
  const place = (pair: CanvasFrame[]) => {
    frames.push(...pair);
    y += Math.max(...pair.map((frame) => frame.h));
  };
  place(
    pairOf({
      option,
      idBase,
      selectId: idBase,
      round: null,
      y,
      heights,
      marked,
      shows: fit ? 'section' : 'page',
      fit,
      devicePages,
      component,
    }),
  );

  const newest = rounds.at(-1);
  for (const round of [...rounds].reverse()) {
    const isNewest = round === newest;
    const open = isNewest || expanded.has(roundKeyOf(round));
    y += open ? ROW_GAP : ROW_GAP / 2;
    rows.push({
      id: roundRowIdOf(round),
      label: open ? roundHeadingOf(round) : collapsedRoundLabelOf(round),
      kind: round.kind ?? null,
      targetId: round.targetId ?? null,
      y,
      toggle: isNewest ? null : { round: roundKeyOf(round), open },
    });
    if (!open) {
      y += ROW_LABEL_H * unit;
      continue;
    }
    y += (ROW_LABEL_H + ROW_LABEL_GAP) * unit;
    round.options.forEach((choice, index) => {
      if (index) y += Math.max(VARIANT_GAP, FRAME_LABEL_GAP * unit);
      y += CHIP_H * unit;
      place(
        pairOf({
          option: choice,
          ...roundIdsOf(round, choice.id),
          kind: round.kind ?? null,
          targetId: round.targetId ?? null,
          round: round.number,
          y,
          heights,
          marked: null,
          shows: 'section',
        }),
      );
    });
  }

  return { rows, frames, bounds: { width: Math.max(0, ...frames.map((frame) => frame.x + frame.w)), height: y }, zoom };
};

const PAGE_PAIR_W = PAGE_DESKTOP_W + PAGE_PHONE_GAP + PAGE_PHONE_W;

/** Lays out rounds of whole-page variants newest first (a phone frame is at most one phone screen high unless `capPhone` is false), the variants of a round below each other, each as a desktop and a phone frame side by side; older rounds are collapsed unless `expanded`. */
export const pageVariantsLayoutOf = ({
  rounds,
  heights = {},
  zoom = 1,
  expanded = new Set(),
  capPhone = true,
}: {
  rounds: CanvasRound[];
  heights?: Readonly<Record<string, number>>;
  zoom?: number;
  expanded?: ReadonlySet<number>;
  capPhone?: boolean;
}): CanvasLayout => {
  const unit = labelUnitOf(zoom);
  const rows: CanvasRow[] = [];
  const frames: CanvasFrame[] = [];
  let y = 0;
  const newest = rounds.at(-1);
  for (const round of [...rounds].reverse()) {
    const isNewest = round === newest;
    const open = isNewest || expanded.has(round.number);
    if (rows.length) y += open ? ROW_GAP : ROW_GAP / 2;
    rows.push({
      id: `round-${round.number}`,
      label: open ? roundHeadingOf(round) : collapsedRoundLabelOf(round),
      kind: null,
      targetId: null,
      y,
      toggle: isNewest ? null : { round: round.number, open },
    });
    if (!open) {
      y += ROW_LABEL_H * unit;
      continue;
    }
    y += (ROW_LABEL_H + ROW_LABEL_GAP) * unit;
    round.options.forEach((option, index) => {
      if (index) y += Math.max(VARIANT_GAP, FRAME_LABEL_GAP * unit);
      y += CHIP_H * unit;
      const pair = pairOf({
        option,
        ...roundIdsOf(round, option.id),
        round: round.number,
        y,
        heights,
        marked: null,
        shows: 'page',
        capPhone,
      });
      frames.push(...pair);
      y += Math.max(...pair.map((frame) => frame.h));
    });
  }

  return { rows, frames, bounds: { width: PAGE_PAIR_W, height: y }, zoom };
};

type LabelBox = { id: string; kind: 'row' | 'chip'; x: number; y: number; w: number; h: number };

export const labelBoxesOf = (layout: CanvasLayout): LabelBox[] => {
  const unit = labelUnitOf(layout.zoom);

  return [
    ...layout.rows.map((row) => ({
      id: row.id,
      kind: 'row' as const,
      x: 0,
      y: row.y,
      w: layout.bounds.width,
      h: ROW_LABEL_H * unit,
    })),
    ...layout.frames.map((frame) => ({
      id: frame.id,
      kind: 'chip' as const,
      x: frame.x,
      y: frame.y - CHIP_H * unit,
      w: frame.labelW ?? frame.w,
      h: CHIP_H * unit,
    })),
  ];
};

type ZoomAnchor = { frameId: string; offset: number; inFrame: boolean } | null;

export const zoomAnchorOf = (layout: CanvasLayout, y: number): ZoomAnchor => {
  const frame = layout.frames.find((candidate) => candidate.y + candidate.h >= y) ?? layout.frames.at(-1);
  if (!frame) return null;

  return y >= frame.y || (frame === layout.frames.at(-1) && y > frame.y + frame.h)
    ? { frameId: frame.id, offset: y - frame.y, inFrame: true }
    : { frameId: frame.id, offset: (frame.y - y) * layout.zoom, inFrame: false };
};

export const anchorYOf = (layout: CanvasLayout, { anchor, fallback }: { anchor: ZoomAnchor; fallback: number }) => {
  const frame = anchor && layout.frames.find((candidate) => candidate.id === anchor.frameId);
  if (!anchor || !frame) return fallback;

  return anchor.inFrame ? frame.y + anchor.offset : frame.y - anchor.offset / layout.zoom;
};

export const zoomToFitHeight = (
  layoutAt: (zoom: number) => CanvasLayout,
  { height, max, min }: { height: number; max: number; min: number },
) => {
  if (layoutAt(max).bounds.height * max <= height) return max;

  let low = min;
  let high = max;
  for (let step = 0; step < 24; step++) {
    const middle = (low + high) / 2;
    if (layoutAt(middle).bounds.height * middle <= height) low = middle;
    else high = middle;
  }

  return low;
};

export type CanvasSelection = {
  id: string;
  label: string;
  step?: string;
  variant?: { round: number; id: string; label: string; kind: RoundKind | null; targetId: string | null };
};

export type CanvasPin = { id: string; number: number; x: number; y: number; text: string; draft: boolean };

export type FramePin = {
  id: string;
  step: string;
  round: number | null;
  option: string;
  adoptedRound?: number | null;
  partId?: string;
  pageId?: string;
  componentId?: string;
  sectionId?: string;
  newSection?: boolean;
  sectionY?: number;
  device?: FrameDevice | null;
  x: number;
  y: number;
  text: string;
  sentAt?: string | null;
  afterRound?: number | null;
  afterPageRound?: number | null;
};

export type RoundRef = { kind: RoundKind | null; targetId: string | null; number: number };

type PinTarget = { kind: RoundKind; id: string } | null;

/** What a pin's round belongs to: its part, else its section, else nothing (the step itself). A pin placed on a step round's frame belongs to the step, whatever section it sits over. */
export const pinTargetOf = (pin: {
  componentId?: string;
  partId?: string;
  sectionId?: string;
  sectionY?: number;
  newSection?: boolean;
  round?: number | null;
}): PinTarget => {
  if (pin.componentId) return { kind: 'component', id: pin.componentId };
  if (pin.partId && !pin.sectionId) return { kind: 'part', id: pin.partId };
  const onStepRound = pin.round !== null && pin.round !== undefined && pin.sectionY !== undefined;

  if (pin.sectionId && pin.newSection) return { kind: 'new', id: pin.sectionId };

  return pin.sectionId && !onStepRound ? { kind: 'section', id: pin.sectionId } : null;
};

/** The comments of `step` on page `pageId` (the start page when left out) that still show a pin: drafts, and sent comments no later round of their own target (a part, a section or the step) has answered yet; a later whole-page round answers a section's pin too. `rounds` lists the rounds of every target; without it `roundNumbers` stands for the step's rounds. */
export const openPinsOf = <T extends FramePin>(
  pins: readonly T[],
  {
    step,
    roundNumbers = [],
    rounds,
    pageId = 'start',
  }: {
    step: string;
    roundNumbers?: readonly number[];
    rounds?: readonly RoundRef[];
    pageId?: string;
  },
): T[] =>
  pins.filter((pin) => {
    if ((pin.pageId ?? 'start') !== pageId) return false;
    const after = pin.afterRound ?? null;
    const target = pinTargetOf(pin);
    const afterPage = pin.sectionId || pin.componentId ? (pin.afterPageRound ?? null) : after;
    const isAnsweredBy = (round: RoundRef) => {
      if (round.kind === null) return target?.kind !== 'part' && afterPage !== null && round.number > afterPage;

      return round.kind === target?.kind && round.targetId === target.id && after !== null && round.number > after;
    };
    const refs = rounds ?? roundNumbers.map((number) => ({ kind: null, targetId: null, number }));

    return pin.step === step && (pin.sentAt === null || !refs.some(isAnsweredBy));
  });

const frameHoldsTarget = (
  frame: { round: number | null; kind: RoundKind | null; targetId: string | null },
  pin: FramePin,
) => {
  const target = pinTargetOf(pin);

  return (
    frame.round === null ||
    ((frame.kind ?? null) === (target?.kind ?? null) && (frame.targetId ?? null) === (target?.id ?? null))
  );
};

/** Whether the section and part instance a pin on the current page was placed on still exist: the section is on the page, and the part is still used by that section. Pins without those fields, and pins on a round's frame, always hold. */
export const pinAnchorHeld = (
  frame: { round: number | null; page: StartPage | null },
  { pin, parts }: { pin: Pick<FramePin, 'partId' | 'sectionId'>; parts: readonly PartRecord[] },
) => {
  if (frame.round !== null || !frame.page) return true;
  const sections = frame.page.sections;
  if (pin.sectionId) {
    if (!sections.some((section) => section.id === pin.sectionId)) return false;
  }
  if (!pin.partId) return true;
  const record = parts.find((part) => part.id === pin.partId);

  return !!record && record.usedBy.some((use) => !pin.sectionId || use.sectionId === pin.sectionId);
};

/** A section's top in canvas units from its frame's outer top-left corner: the viewport distance from the site's top (which sits inside the frame's border) divided by the zoom, plus the border. */
export const sectionTopInFrameOf = ({
  section,
  site,
  scale,
  border,
}: {
  section: number;
  site: number;
  scale: number;
  border: number;
}) => (section - site) / scale + border;

/** Calls `measure` whenever the border box of one of `elements` changes size; returns the stop function. The border box, because padding on a section box moves the sections below it without changing its content box. */
export const observeBorderBoxes = (elements: readonly Element[], measure: () => void) => {
  // eslint-disable-next-line ethlete/no-native-observers -- one observer measures every frame's site and section; signalElementDimensions watches a single element
  const observer = new ResizeObserver(measure);
  for (const element of elements) observer.observe(element, { box: 'border-box' });

  return () => observer.disconnect();
};

/** Places each pin on its own frame (a pin with `sectionY` sits that far below its section's top in `sectionTops`, so it follows the section; a frame that scrolls moves its pins by `scrolls` and hides those scrolled out of it, except the one being edited, which stays at the frame edge with its whole body of `pinHeight` inside): a round's option on the device it was placed on (desktop when the pin names none), or "Aktuell" while it still shows the result adopted from the same round; a pin whose frame is not on the canvas is left out. */
export const pinsOnCanvasOf = (
  layout: CanvasLayout,
  {
    pins,
    parts = [],
    sectionTops = {},
    scrolls = {},
    keepId,
    pinHeight = 0,
  }: {
    pins: readonly FramePin[];
    parts?: readonly PartRecord[];
    sectionTops?: Readonly<Record<string, Readonly<Record<string, number>>>>;
    scrolls?: Readonly<Record<string, number>>;
    keepId?: string;
    pinHeight?: number;
  },
): CanvasPin[] =>
  pins.flatMap((pin, index) => {
    const frame = layout.frames.find(
      (candidate) =>
        candidate.round === pin.round &&
        candidate.optionId === pin.option &&
        (candidate.round !== null || candidate.component?.id === pin.componentId) &&
        frameHoldsTarget(candidate, pin) &&
        (pin.round !== null || candidate.adoptedRound === (pin.adoptedRound ?? null)) &&
        (candidate.device === null || candidate.round === null || candidate.device === (pin.device ?? 'desktop')),
    );

    const top = pin.sectionId && pin.sectionY !== undefined ? sectionTops[frame?.id ?? '']?.[pin.sectionId] : undefined;
    const scrolled = frame ? scrollMaxOf(frame) > 0 : false;
    const scroll = frame && scrolled ? Math.min(scrolls[frame.id] ?? 0, scrollMaxOf(frame)) : 0;
    const contentY = Math.min(top === undefined ? pin.y : top + (pin.sectionY ?? 0), frame?.contentH ?? Infinity);
    const outside = scrolled && (contentY - scroll < 0 || contentY - scroll > (frame?.h ?? 0));
    const kept = pin.id === keepId;
    const y = kept ? Math.max(pinHeight, Math.min(contentY - scroll, frame?.h ?? 0)) : contentY - scroll;

    return frame && (kept || !outside) && pinAnchorHeld(frame, { pin, parts: frame.parts ?? parts })
      ? [
          {
            id: pin.id,
            number: index + 1,
            x: frame.x + Math.min(pin.x, frame.w),
            y: frame.y + Math.min(y, frame.h),
            text: pin.text,
            draft: pin.sentAt === null,
          },
        ]
      : [];
  });

/** The pins whose frame, section or part is not on `layout`: a collapsed or settled round, another view, a part that is gone. A pin only scrolled out of its frame is not among them. */
export const pinsOffCanvasOf = <T extends FramePin>(
  layout: CanvasLayout,
  { pins, parts }: { pins: readonly T[]; parts?: readonly PartRecord[] },
): T[] => pins.filter((pin) => !pinsOnCanvasOf(layout, { pins: [pin], parts, keepId: pin.id }).length);

/** Where a comment draft sits on the canvas: a draft with `sectionY` stays that far below its section's top in `sectionTops`, like a placed pin, on its frame as the layout has it now. */
export const draftAtOf = (
  layout: CanvasLayout,
  {
    frame,
    x,
    y,
    sectionId,
    sectionY,
    sectionTops = {},
    scrolls = {},
    pinHeight = 0,
  }: {
    frame: { id: string };
    x: number;
    y: number;
    sectionId?: string;
    sectionY?: number;
    sectionTops?: Readonly<Record<string, Readonly<Record<string, number>>>>;
    scrolls?: Readonly<Record<string, number>>;
    pinHeight?: number;
  },
) => {
  const current = layout.frames.find((candidate) => candidate.id === frame.id);
  if (!current) return null;

  const top = sectionId && sectionY !== undefined ? sectionTops[current.id]?.[sectionId] : undefined;

  const scroll = Math.min(scrolls[current.id] ?? 0, scrollMaxOf(current));

  return {
    x: current.x + Math.min(x, current.w),
    y:
      current.y +
      Math.min(
        Math.max(
          pinHeight,
          Math.min(top === undefined ? y : top + (sectionY ?? 0), current.contentH ?? Infinity) - scroll,
        ),
        current.h,
      ),
  };
};

/** The frame under a canvas point, with the point relative to the frame's top-left corner. */
export const frameAt = (layout: CanvasLayout, point: { x: number; y: number }) => {
  const frame = layout.frames.find(
    (candidate) =>
      point.x >= candidate.x &&
      point.x <= candidate.x + candidate.w &&
      point.y >= candidate.y &&
      point.y <= candidate.y + candidate.h,
  );

  return frame ? { frame, x: point.x - frame.x, y: point.y - frame.y } : null;
};

export type ScrollStore = Readonly<Record<string, Readonly<Record<string, number>>>>;

/** The phone scroll offsets of one view (a product's page), by frame id. */
export const scrollsOfScope = (store: ScrollStore, scope: string): Readonly<Record<string, number>> =>
  store[scope] ?? {};

/** `store` with `offsets` set for the frames of `scope`. */
export const scrollStoreWith = (
  store: ScrollStore,
  update: { scope: string; offsets: Readonly<Record<string, number>> },
): ScrollStore => ({
  ...store,
  [update.scope]: { ...store[update.scope], ...update.offsets },
});

type WheelOutcome = { scroll: { frameId: string; offset: number } | null; pan: number; zoom: number };

/** What one wheel event does on the canvas: scrolls the phone frame under `point` (canvas units) when it can, otherwise zooms by `deltaY`; `deltaX` pans. */
export const wheelOutcomeOf = (
  layout: CanvasLayout,
  {
    point,
    ctrl,
    deltaX,
    deltaY,
    scale,
    scrolls,
  }: {
    point: { x: number; y: number };
    ctrl: boolean;
    deltaX: number;
    deltaY: number;
    scale: number;
    scrolls: Readonly<Record<string, number>>;
  },
): WheelOutcome => {
  const hit = ctrl ? null : frameAt(layout, point);
  if (hit && scrollMaxOf(hit.frame) > 0) {
    if (deltaY === 0) return { scroll: null, pan: -deltaX, zoom: 0 };

    const next = Math.min(scrollMaxOf(hit.frame), (scrolls[hit.frame.id] ?? 0) + deltaY / scale);

    return { scroll: { frameId: hit.frame.id, offset: Math.max(0, next) }, pan: -deltaX, zoom: 0 };
  }

  return { scroll: null, pan: -deltaX, zoom: deltaY };
};

/** Where an open comment editor sits on the canvas: on its pin as `pinsOnCanvasOf` places it. */
export const editDraftAtOf = (
  layout: CanvasLayout,
  {
    editId,
    at,
    pins,
    parts = [],
    sectionTops = {},
    scrolls = {},
    pinHeight = 0,
  }: {
    editId: string;
    at: { x: number; y: number };
    pins: readonly FramePin[];
    parts?: readonly PartRecord[];
    sectionTops?: Readonly<Record<string, Readonly<Record<string, number>>>>;
    scrolls?: Readonly<Record<string, number>>;
    pinHeight?: number;
  },
) => {
  const pin = pinsOnCanvasOf(layout, { pins, parts, sectionTops, scrolls, keepId: editId, pinHeight }).find(
    (candidate) => candidate.id === editId,
  );

  return pin ? { x: pin.x, y: pin.y } : at;
};

/** Whether a view at `zoom` (scale and offset) shows part of at least one frame of `layout`; a remembered view of an older layout may not. */
export const viewShowsFrame = (
  layout: CanvasLayout,
  view: { scale: number; tx: number; ty: number; width: number; height: number },
) =>
  layout.frames.some(
    (frame) =>
      view.tx + (frame.x + frame.w) * view.scale > 0 &&
      view.tx + frame.x * view.scale < view.width &&
      view.ty + (frame.y + frame.h) * view.scale > 0 &&
      view.ty + frame.y * view.scale < view.height,
  );

/** Whether a point lies in a rectangle; the top and left edges belong to it, the bottom and right ones to the next. */
export const rectHolds = (
  rect: { left: number; right: number; top: number; bottom: number },
  point: { x: number; y: number },
) => point.x >= rect.left && point.x < rect.right && point.y >= rect.top && point.y < rect.bottom;

type Rect = { left: number; right: number; top: number; bottom: number };

/** The part of `rect` that shows after every clipping ancestor rectangle in `clips` cut it; empty (zero area) when nothing shows. */
export const visibleRectOf = (rect: Rect, clips: readonly Rect[]): Rect => {
  const cut = clips.reduce(
    (result, clip) => ({
      left: Math.max(result.left, clip.left),
      right: Math.min(result.right, clip.right),
      top: Math.max(result.top, clip.top),
      bottom: Math.min(result.bottom, clip.bottom),
    }),
    rect,
  );

  return { ...cut, right: Math.max(cut.left, cut.right), bottom: Math.max(cut.top, cut.bottom) };
};

/** The part of `element` that shows on screen after every ancestor with a non-visible overflow clipped it. */
export const shownRectOf = (element: HTMLElement, within?: HTMLElement): Rect => {
  const clips: DOMRect[] = [];
  for (let ancestor = element.parentElement; ancestor && ancestor !== within; ancestor = ancestor.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(ancestor);
    if (overflowX !== 'visible' || overflowY !== 'visible') clips.push(ancestor.getBoundingClientRect());
  }

  return visibleRectOf(element.getBoundingClientRect(), clips);
};

type PartHit = { partId: string; rect: Rect };

/** The part under a point: of all hit parts the smallest one, so a button inside a card wins over the card. */
export const innermostPartOf = (hits: readonly PartHit[], point: { x: number; y: number }) => {
  const area = ({ rect }: PartHit) => (rect.right - rect.left) * (rect.bottom - rect.top);
  const held = hits.filter(({ rect }) => rectHolds(rect, point));

  return (
    held.reduce<PartHit | null>((best, hit) => (!best || area(hit) <= area(best) ? hit : best), null)?.partId ?? null
  );
};

/** The fields a pin carries about where it sits: the part and section under it and the frame width; absent when unknown. On a round's frame the pin names the round's own target, so it answers that round; on a component shown alone it names that component only. */
export const pinPlaceOf = ({
  frame,
  partId,
  sectionId,
  sectionY = null,
}: {
  sectionY?: number | null;
  frame: {
    w: number;
    round?: number | null;
    kind?: RoundKind | null;
    targetId?: string | null;
    page?: StartPage | null;
    component?: FrameComponent;
  };
  partId: string | null;
  sectionId: string | null;
}): {
  componentId?: string;
  partId?: string;
  sectionId?: string;
  sectionY?: number;
  newSection?: true;
  width: number;
} => {
  if (frame.component) return { componentId: frame.component.id, width: frame.w };

  const owned = frame.round !== null && frame.round !== undefined && frame.targetId ? frame : null;
  if (owned?.kind === 'component' && owned.targetId) return { componentId: owned.targetId, width: frame.w };
  const part = owned ? (owned.kind === 'part' ? owned.targetId : null) : partId;
  const ownsSection = owned?.kind === 'section' || owned?.kind === 'new';
  const section = ownsSection ? owned.targetId : sectionId;

  return {
    ...(part ? { partId: part } : {}),
    ...(section ? { sectionId: section } : {}),
    ...(owned?.kind === 'new' ? { newSection: true as const } : {}),
    ...(!ownsSection && sectionId && sectionY !== null ? { sectionY } : {}),
    width: frame.w,
  };
};

/** The pin form's heading and the "Bereich" of the sent message: the frame, its section and the part under the pin, e.g. "Desktop · Bühne · Hauptbutton". */
export const pinLabelOf = ({ frame, section, part }: { frame: string; section: string | null; part: string | null }) =>
  [frame, section, part].filter(Boolean).join(' · ');

/** The row heading of an open round: its number, its title and the agent's note, whichever exist. */
export const roundHeadingOf = (round: { number: number; title: string; note: string }) =>
  [`Runde ${round.number}`, round.title, round.note].filter(Boolean).join(' · ');

/** The row of a collapsed round: its option count, or the name of its only option. */
export const collapsedRoundLabelOf = ({
  number,
  plural,
  options: [only, ...rest],
}: {
  number: number;
  plural: string;
  options: { name: string }[];
}) => `Runde ${number} · ${only && !rest.length ? only.name : `${rest.length + (only ? 1 : 0)} ${plural}`}`;

/** Whether a selected round option still has its frame on `layout`. */
export const selectionHeldBy = (
  layout: CanvasLayout,
  { selection, step }: { selection: CanvasSelection | null; step?: string },
) =>
  !selection ||
  ((step === undefined || selection.step === step) && layout.frames.some((frame) => frame.selectId === selection.id));

/** Whether the comment editor's frame is still on `layout`, and the section it was opened on still on that frame's page; an edit of a saved pin has no frame and holds while its point lies in one. */
export const draftHeldBy = (
  layout: CanvasLayout,
  draft: { frameId: string | null; at: { x: number; y: number }; sectionId?: string },
) => {
  if (!draft.frameId) return !!frameAt(layout, draft.at);

  const frame = layout.frames.find((candidate) => candidate.id === draft.frameId);

  return !!frame && pinAnchorHeld(frame, { pin: { sectionId: draft.sectionId }, parts: [] });
};

/** A key that changes only when a frame of `layout` appears, goes or moves or resizes. */
export const layoutGeometryKey = (layout: CanvasLayout) =>
  [
    ...layout.frames.map((frame) => `${frame.id}:${frame.x},${frame.y},${frame.w},${frame.h}`),
    ...(layout.board ? [`${layout.board.top},${layout.bounds.width}`] : []),
  ].join('|');

/** The vertical translation that puts the heading row `rowId` of `layout` at `padding` from the top of the viewport at `scale`, or null when the layout has no such row. */
export const rowPanOf = (
  layout: CanvasLayout,
  { rowId, scale, padding }: { rowId: string; scale: number; padding: number },
) => {
  const row = layout.rows.find((entry) => entry.id === rowId);

  return row ? padding - row.y * scale : null;
};

/** The row to pan to when `count` open rounds follow `previous`: the newest round's row once the count has grown, else null. */
export const newRoundPanOf = ({
  previous,
  count,
  rowId,
}: {
  previous: number | null;
  count: number;
  rowId: string | null;
}) => (previous !== null && count > previous ? rowId : null);

/** Whether a view that no longer shows any frame of a non-empty `layout` needs a new fit. */
export const viewNeedsFit = (
  layout: CanvasLayout,
  view: { scale: number; tx: number; ty: number; width: number; height: number },
) => layout.frames.length > 0 && !viewShowsFrame(layout, view);

/** Whether a viewport resize refits the canvas: always while the view was never moved by hand, otherwise once it shows no frame; a collapsed viewport (zero width or height) never refits. */
export const resizeNeedsFit = (
  layout: CanvasLayout,
  { moved, ...view }: { moved: boolean; scale: number; tx: number; ty: number; width: number; height: number },
) => view.width > 0 && view.height > 0 && (!moved || viewNeedsFit(layout, view));

/** Whether a change of the frames' geometry refits the canvas: once the view shows no frame, or, while the view was never moved by hand, once the frames grew wider than the viewport (a placeholder round replaced by its variants); a collapsed viewport (zero width or height) never refits. */
export const layoutChangeNeedsFit = (
  layout: CanvasLayout,
  { moved = true, ...view }: { moved?: boolean; scale: number; tx: number; ty: number; width: number; height: number },
) =>
  (layout.board ? !moved : resizeNeedsFit(layout, { moved: true, ...view })) ||
  (!moved && view.width > 0 && view.height > 0 && layout.bounds.width * view.scale > view.width);

/** Where a comment box sits next to the pin tip at `anchor`, in viewport pixels: right of the pin and below its tip, or left of it and above it where the viewport has no room, and never outside the viewport. */
export const commentBoxPlacementOf = ({
  anchor,
  box,
  viewport,
  margin = 8,
}: {
  anchor: { left: number; top: number };
  box: { width: number; height: number };
  viewport: { width: number; height: number };
  margin?: number;
}) => {
  const fitsRight = anchor.left + COMMENT_BOX_OFFSET + box.width + margin <= viewport.width;
  const fitsBelow = anchor.top + box.height + margin <= viewport.height;
  const left = fitsRight ? anchor.left + COMMENT_BOX_OFFSET : anchor.left - COMMENT_BOX_GAP - box.width;
  const top = fitsBelow ? anchor.top : anchor.top - PIN_H - box.height;

  return {
    left: Math.max(margin, Math.min(left, viewport.width - box.width - margin)),
    top: Math.max(margin, Math.min(top, viewport.height - box.height - margin)),
  };
};

type ViewRect = { left: number; right: number; top: number; bottom: number };

/** How far to pan so the section box that shows most in `viewport` has its top `padding` below the viewport's top and lies inside it horizontally (a box wider than the viewport: its left edge `padding` inside); `boxes` are the section's boxes on every frame (desktop and mobile copies). With `onlyIfHidden`, a box whose top already shows (and that overlaps the viewport horizontally) needs no pan: null. */
export const revealShiftOf = ({
  viewport,
  boxes,
  padding,
  onlyIfHidden = false,
}: {
  viewport: ViewRect;
  boxes: readonly ViewRect[];
  padding: number;
  onlyIfHidden?: boolean;
}) => {
  const overlapX = (box: ViewRect) =>
    Math.max(0, Math.min(box.right, viewport.right) - Math.max(box.left, viewport.left));
  const overlapY = (box: ViewRect) =>
    Math.max(0, Math.min(box.bottom, viewport.bottom) - Math.max(box.top, viewport.top));
  const overlap = (box: ViewRect) => overlapX(box) * overlapY(box);
  const gap = (box: ViewRect) =>
    Math.max(box.left - viewport.right, viewport.left - box.right, 0) +
    Math.max(box.top - viewport.bottom, viewport.top - box.bottom, 0);
  const best = boxes.reduce<ViewRect | null>(
    (chosen, box) =>
      !chosen || overlap(box) > overlap(chosen) || (!overlap(chosen) && gap(box) < gap(chosen)) ? box : chosen,
    null,
  );
  if (!best) return null;
  if (onlyIfHidden && overlapX(best) > 0 && best.top >= viewport.top && best.top < viewport.bottom - padding) {
    return null;
  }

  const dx =
    best.left < viewport.left || best.right - best.left > viewport.right - viewport.left
      ? viewport.left - best.left + padding
      : best.right > viewport.right
        ? viewport.right - best.right - padding
        : 0;

  return { dx, dy: viewport.top + padding - best.top };
};

/** What an adopt applies to: the target of the selected frame itself; only a selection without one falls back to the marked part or section. */
export const adoptTargetOf = (
  variant: { kind: RoundKind | null; targetId: string | null },
  marked: { part: string | null; section: string | null },
): { part: string | null; section: string | null; after?: true; component?: true } =>
  variant.kind === 'part'
    ? { part: variant.targetId, section: null }
    : variant.kind === 'new'
      ? { part: null, section: variant.targetId, after: true }
      : variant.kind === 'component'
        ? { part: null, section: variant.targetId, component: true }
        : variant.kind === 'section'
          ? { part: null, section: variant.targetId }
          : marked;
