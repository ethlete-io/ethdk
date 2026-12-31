// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasRect, WorkRect } from './canvas-messages';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type {
  ChangedPlaces,
  Direction,
  Pairing,
  PaletteColors,
  SiteIcons,
  SpacingScale,
  StartPage,
} from './studio-state';
import { sectionOfPart, sectionPartIdOf } from './explorer-tree.ts';
import { PAGE_DESKTOP_W, PAGE_PHONE_H, PAGE_PHONE_W } from './design-devices.ts';
import { WORK_MARKS } from './work-marks.ts';

/** The view a foundation step draws in place of the sample site, on `ground`, the palette adopted now. */
export type FoundationView = {
  name: 'farben' | 'schrift' | 'abstaende' | 'icons' | 'logo';
  ground: PaletteColors | null;
  set?: { name: string; style: string };
  drawings?: { small: string | null; inverse: string | null };
};

export type CanvasOption = {
  id: string;
  name: string;
  recommended: boolean;
  /** The texts that read badly in the colours of the option, each with its grounds. */
  weak?: string;
  direction: Direction;
  palette: PaletteColors | null;
  typography: Pairing | null;
  spacing: SpacingScale | null;
  icons: SiteIcons | null;
  logo?: string | null;
  logoInverse?: string | null;
  page?: StartPage | null;
  /** The id of the section on `page` that this alternative changes or adds. */
  section?: string;
  places?: ChangedPlaces;
  /** The page each device shows the component of an `alone` round from, with the alternative in its place. */
  alonePages?: Partial<Record<FrameDevice, StartPage>>;
  inWork?: boolean;
  drawing?: string | null;
  view?: FoundationView;
};

/** `new` is a round that adds sections to the page; its rounds and frame ids are apart from the rounds of a section. */
type RoundKind = 'section' | 'new' | 'component';

export type CanvasRound = {
  kind?: RoundKind;
  targetId?: string;
  /** The only device that shows what the round is about. */
  only?: FrameDevice;
  number: number;
  note: string;
  title: string;
  /** A round not known to be one yet: its row has no heading. */
  open?: boolean;
  plural: string;
  replies: string[];
  options: CanvasOption[];
  /** Set on a round asked for in the component's own view: its variants show only this component, from their `alonePages`. */
  alone?: FrameComponent;
};

/** The component a frame shows alone, without the page around it. */
/** An SDK component in one use on a page: `sections` are the ids of the sections that use it so. */
export type SdkUsePlace = {
  part: string;
  sections: string[];
  /** Set only on a drawing of the component, even when empty: the table headings of the point. */
  drawn?: string[];
};

type FrameComponent = { id: string; name: string; sdk?: SdkUsePlace & { pageId?: string } };

export type CanvasFrame = {
  id: string;
  selectId: string;
  selectLabel: string;
  label: string;
  recommended: boolean;
  weak?: string;
  optionId: string;
  direction: Direction;
  palette: PaletteColors | null;
  typography: Pairing | null;
  spacing: SpacingScale | null;
  icons: SiteIcons | null;
  view: FoundationView | null;
  logo: string | null;
  logoInverse: string | null;
  page: StartPage | null;
  kind: RoundKind | null;
  targetId: string | null;
  /** The id of the section on `page` that an alternative changes or adds. */
  section?: string;
  place?: { top: number; bottom: number };
  component?: FrameComponent;
  marked: string | null;
  variant: boolean;
  inWork: boolean;
  drawing: string | null;
  drawingStep: string | null;
  round: number | null;
  adoptedRound: number | null;
  device: FrameDevice | null;
  x: number;
  y: number;
  w: number;
  h: number;
  /** The width the page is laid out in, when the frame shows only a component of it and is as wide as that. */
  pageW?: number;
  /** The width the frame's label may take, when it is not the frame's own. */
  labelW?: number;
  minH: number;
  contentH: number;
  fit: boolean;
  /** The frame is a screen of `w` by `h` its page scrolls in; it covers every other frame. */
  screen?: true;
  /** The screen fills its window: no line around it and no round corners. */
  edgeless?: true;
  /** A state of the page still being drawn below it, which nobody sees yet. */
  late?: true;
  /** The step of the prototype this screen shows, and the place on its page it leads to. */
  visit?: { id: number; fragment: string | null; top?: number };
};

export type FrameDevice = 'desktop' | 'phone';

/** The open round the person drops without a pick; without a `targetId` it is one of the whole page or of a foundation. */
export type DroppedRound = { round: number } & Pick<CanvasRow, 'kind' | 'targetId'>;

type CanvasRow = {
  id: string;
  label: string;
  kind: RoundKind | null;
  targetId: string | null;
  y: number;
  toggle: { round: number; open: boolean } | null;
  /** The number of the round the person can drop: it is open and nothing of it is in work. */
  droppable?: number;
};

export type CanvasLayout = {
  rows: CanvasRow[];
  frames: CanvasFrame[];
  bounds: { width: number; height: number };
  zoom: number;
  /** Set on the board: its view starts at the left edge, with `top` at the top, and is not remembered. */
};

export const ROW_LABEL_H = 32;
const DEVICE_LABELS = { desktop: 'Desktop', phone: 'Mobil' };
export const CHIP_H = 28;
/** The height of a comment pin on screen in pixels: `size-7`. */
export const PIN_H = 28;
const COMMENT_BOX_OFFSET = 12;
const COMMENT_BOX_GAP = 4;
const ROW_LABEL_GAP = 8;
const FRAME_LABEL_GAP = 16;
const NAME_GAP = 8;
const ROUND_LABEL_GAP = 40;
export const LABEL_MIN_ZOOM = 0.25;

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
export const roundKeyOf = (round: { kind?: RoundKind; number: number }) =>
  round.kind === 'new' ? -round.number : round.number;

/** The id of the heading row of a round; a new-section round's is its own. */
export const roundRowIdOf = (round: { kind?: RoundKind; number: number }) =>
  `round-${round.kind === 'new' ? 'new-' : ''}${round.number}`;

export const labelScaleOf = (zoom: number) => Math.min(1, zoom / LABEL_MIN_ZOOM);

export const labelUnitOf = (zoom: number) => 1 / Math.max(zoom, LABEL_MIN_ZOOM);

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

/** `page` as its frame shows it: only one still in work draws in spite of its error. */
const shownPageOf = ({ page, inWork }: CanvasOption, variant: boolean): StartPage | null =>
  page?.component?.draws && !(variant && inWork)
    ? { ...page, component: { ...page.component, draws: false } }
    : (page ?? null);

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
    ...(variant && option.weak ? { weak: option.weak } : {}),
    optionId: option.id,
    direction: option.direction,
    palette: option.palette,
    typography: option.typography,
    spacing: option.spacing,
    icons: option.icons,
    view: option.view ?? null,
    logo: option.logo ?? null,
    logoInverse: option.logoInverse ?? null,
    page: shownPageOf(option, variant),
    kind,
    targetId,
    ...(variant && option.section ? { section: option.section } : {}),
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

type OpenRound = { number: number; options: readonly { name: string }[]; of?: string };

/** What the agent reads of the rounds that wait for a pick: of each its number, what it is `of` and every option, whichever is selected. */
export const openRoundsTextOf = (rounds: readonly OpenRound[]) =>
  rounds
    .filter(({ options }) => options.length)
    .map(
      ({ number, of, options }) =>
        `Runde ${number}${of ? ` (${of})` : ''} mit ${options.map(({ name }) => `„${name}“`).join(', ')}`,
    )
    .join('; ') || null;

/** Lays out the current result as "Aktuell" and the step's rounds newest first, one frame per option; rounds up to `adoptedUpTo` are left out. */
export const roundsLayoutOf = (input: LayoutInput): CanvasLayout => {
  const { current, expanded, heights = {}, zoom = 1 } = input;
  const rounds = shownRoundsOf(input.rounds, input.adoptedUpTo ?? null);
  const heightOf = (id: string) => Math.max(FRAME_MIN_H, Math.ceil(heights[id] ?? heights['current'] ?? 0));
  const unit = labelUnitOf(zoom);
  const rows: CanvasRow[] = [];
  const frames: CanvasFrame[] = [];
  let y = 0;
  let width = FRAME_W;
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
    const sideBySide = options.every(({ option }) => option.view);
    let x = 0;
    let rowH = 0;
    options.forEach(({ option, idBase, selectId, round, adoptedRound, kind, targetId }, index) => {
      if (index && !sideBySide) y += Math.max(VARIANT_GAP, FRAME_LABEL_GAP * unit);
      if (!index || !sideBySide) y += CHIP_H * unit;
      const h = heightOf(idBase);
      const frame = frameOf(option, { idBase, selectId, round, adoptedRound, x, y, h, kind, targetId });
      frames.push(frame);
      width = Math.max(width, x + frame.w);
      rowH = Math.max(rowH, h);
      if (sideBySide) x += frame.w + VARIANT_GAP;
      else y += h;
    });
    if (sideBySide) y += rowH;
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
      ...(open && !round.options.some(({ inWork }) => inWork) ? { droppable: round.number } : {}),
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

  return { rows, frames, bounds: { width, height: y }, zoom };
};

export { PAGE_DESKTOP_W, PAGE_PHONE_H, PAGE_PHONE_W };
const PAGE_PHONE_GAP = 160;

/** The key in the measured heights of the width of the component that the frame `frameId` shows alone. */
export const aloneWidthKeyOf = (frameId: string) => `${frameId}:width`;

export const alonePageWidthKeyOf = (frameId: string) => `${frameId}:page-width`;

/** The keys in the measured heights of the size of one component in the table of inputs that the frame `frameId` shows. */
export const tableUseWidthKeyOf = (frameId: string) => `${frameId}:use-width`;
export const tableUseHeightKeyOf = (frameId: string) => `${frameId}:use-height`;

const isStateOfPage = ({ page, variant }: CanvasFrame) =>
  !variant && !page?.alone && !page?.drawingOf && !!page?.component?.condition;

/** The states that may appear below the finished frames later without moving one of them, all together; null while the view has to wait. */
export const lateStatesOf = (frames: readonly CanvasFrame[], isFinished: (frame: CanvasFrame) => boolean) => {
  if (frames.every(isFinished)) return [];
  const states = frames.filter(isStateOfPage);
  const standing = frames.filter((frame) => !isStateOfPage(frame));
  const top = Math.min(...states.map(({ y }) => y));
  const isBelowAll = standing.length > 0 && standing.every(({ y, h }) => y + h <= top);

  return isBelowAll && standing.every(isFinished) ? states : null;
};

/** The key in the measured heights of how much of its page the frame `frameId` may show in its condition: one screen while something lies over it. */
export const shownHeightKeyOf = (frameId: string) => `${frameId}:shown`;

const OPENED = ':opened';

/** The key in the measured heights of the offset at which the page of `frameId` shows what opened there. */
export const openedScrollKeyOf = (frameId: string) => `${frameId}${OPENED}`;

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
  only?: FrameDevice;
  capPhone?: boolean;
  fit?: boolean;
  devicePages?: Partial<Record<FrameDevice, StartPage>>;
  /** The frame id of a device, where it is not made of `idBase`. */
  deviceIds?: Partial<Record<FrameDevice, string>>;
  component?: FrameComponent;
  /** The size of `component` on a device, for a frame whose own is not measured yet. */
  knownSizes?: Partial<Record<FrameDevice, { w?: number; h: number }>>;
  /** Whether the page stands here in its condition, below the page itself. */
  isState?: boolean;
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
  only,
  capPhone = true,
  fit = false,
  devicePages,
  deviceIds,
  component,
  knownSizes,
  isState = round !== null && !fit && !!option.page?.component?.condition,
}: PairInput): CanvasFrame[] => {
  const idOf = (suffix: FrameDevice) => deviceIds?.[suffix] ?? `${idBase}:${suffix}`;
  const minH = round === null && !fit ? FRAME_MIN_H : 0;
  const screenH = { desktop: PAGE_SCREEN_H, phone: PAGE_PHONE_H };
  const expectedOf = (suffix: 'desktop' | 'phone') =>
    (kind && !fit && heights[`page:${suffix}`]) ||
    knownSizes?.[suffix]?.h ||
    (option.inWork ? screenH[suffix] : FRAME_MIN_H);
  const contentOf = (suffix: 'desktop' | 'phone') =>
    Math.max(
      minH,
      (option.inWork && knownSizes?.[suffix]?.h) || 0,
      Math.ceil(heights[idOf(suffix)] ?? expectedOf(suffix)),
    );
  const shown = [
    { suffix: 'desktop' as const, label: DEVICE_LABELS.desktop, w: PAGE_DESKTOP_W },
    { suffix: 'phone' as const, label: DEVICE_LABELS.phone, w: PAGE_PHONE_W },
  ].filter(({ suffix }) => (devicePages ? devicePages[suffix] : !only || only === suffix));
  let x = left;
  const phoneMaxH = capPhone && !fit && shown.length > 1 ? contentOf('desktop') : Infinity;
  const maxHOf = (suffix: 'desktop' | 'phone') => {
    if (round !== null && kind && !fit) return screenH[suffix];

    return suffix === 'phone' ? phoneMaxH : Infinity;
  };

  return shown.map(({ suffix, label, w: pageW }, index) => {
    const id = idOf(suffix);
    const w = (component && (heights[aloneWidthKeyOf(id)] || knownSizes?.[suffix]?.w)) || pageW;
    const contentH = contentOf(suffix);
    const page = devicePages?.[suffix];
    const frame = frameOf(page && option.page ? { ...option, page } : option, {
      idBase: id,
      selectId: round === null ? id : selectId,
      round,
      adoptedRound: null,
      kind,
      targetId,
      x,
      y,
      h: Math.min(contentH, maxHOf(suffix), isState ? (heights[shownHeightKeyOf(id)] ?? screenH[suffix]) : Infinity),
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
      ...(round !== null && option.places?.[suffix] ? { place: option.places[suffix] } : {}),
      marked,
      w,
      ...(component ? { component, pageW } : {}),
      ...(round !== null && shown.length === 1 ? { labelW: PAGE_DESKTOP_W } : {}),
    };
  });
};

/** `current` with the `measured` frame heights; a height of 0 is a page not drawn yet, so that frame keeps its last height. An offset can be 0. */
export const measuredHeightsOf = (
  current: Readonly<Record<string, number>>,
  measured: Readonly<Record<string, number>>,
): Record<string, number> => ({
  ...current,
  ...Object.fromEntries(Object.entries(measured).filter(([key, height]) => height > 0 || key.endsWith(OPENED))),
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

const shownOptionsOf = (round: CanvasRound, rounds: readonly CanvasRound[]) =>
  rounds.some(
    ({ number, kind, targetId }) =>
      number > round.number &&
      (kind ?? null) === (round.kind ?? null) &&
      (targetId ?? null) === (round.targetId ?? null),
  )
    ? round.options.map((option) => ({ ...option, recommended: false }))
    : round.options;

/** `layout` with `rounds` below what it holds, newest first, older ones collapsed unless `expanded`; with `hasKnownSizes` a frame not drawn yet takes the size its device has in `layout`, that of one component where a table of inputs stands. */
export const withRoundsOf = (
  layout: CanvasLayout,
  {
    rounds,
    heights,
    expanded,
    hasKnownSizes,
  }: {
    rounds: readonly CanvasRound[];
    heights: Readonly<Record<string, number>>;
    expanded: ReadonlySet<number>;
    hasKnownSizes: boolean;
  },
): CanvasLayout => {
  if (!rounds.length) return layout;
  const { zoom } = layout;
  const unit = labelUnitOf(zoom);
  const rows = [...layout.rows];
  const frames = [...layout.frames];
  let y = layout.bounds.height;
  const place = (pair: CanvasFrame[]) => {
    frames.push(...pair);
    y += Math.max(...pair.map((frame) => frame.h));
  };
  const standing = frames.map(({ id, device, w, h }) => ({
    device,
    w: heights[tableUseWidthKeyOf(id)] ?? w,
    h: heights[tableUseHeightKeyOf(id)] ?? h,
  }));
  const [first] = standing;
  const knownSizes =
    hasKnownSizes && first
      ? {
          desktop: { h: first.h },
          phone: { h: first.h },
          ...Object.fromEntries([...standing].reverse().map(({ device, w, h }) => [device, { w, h }])),
        }
      : {};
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
      ...(open && !round.options.some(({ inWork }) => inWork) ? { droppable: round.number } : {}),
    });
    if (!open) {
      y += ROW_LABEL_H * unit;
      continue;
    }
    y += (ROW_LABEL_H + ROW_LABEL_GAP) * unit;
    shownOptionsOf(round, rounds).forEach((choice, index) => {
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
          only: round.only,
          ...(round.alone ? { fit: true, component: round.alone, devicePages: choice.alonePages, knownSizes } : {}),
        }),
      );
    });
  }

  return {
    rows,
    frames,
    bounds: { width: Math.max(layout.bounds.width, ...frames.map((frame) => frame.x + frame.w)), height: y },
    zoom,
  };
};

/** The select id of the frames that show the page in its drawing `id`. */
export const drawingFrameOf = (id: string, idBase = 'page') => `${idBase}-drawing-${id}`;

/** Lays out the start page as a desktop and a phone frame side by side, each as tall as its content measured (with `devicePages`, only the frames of the devices given, each with its own page); `rounds` (a pair for each alternative, every one the whole page; one screen high when the round changes a place on the page, or only the component when the round is `alone`) follow below, newest first, older ones collapsed unless `expanded`. */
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
  deviceIds,
  component,
  drawings = [],
}: {
  option: CanvasOption & { page: StartPage };
  /** The page in further conditions, each a pair below it under its name. */
  drawings?: NonNullable<StartPage['drawings']>;
  idBase?: string;
  fit?: boolean;
  devicePages?: Partial<Record<FrameDevice, StartPage>>;
  deviceIds?: Partial<Record<FrameDevice, string>>;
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
      fit,
      devicePages,
      deviceIds,
      component,
    }),
  );
  for (const { id, name, condition, error } of drawings) {
    const { component: own } = option.page;
    if (!own) continue;
    y += Math.max(VARIANT_GAP, FRAME_LABEL_GAP * unit) + CHIP_H * unit;
    const drawn: StartPage = {
      ...option.page,
      component: { ...own, condition, ...(error && !own.error && { error }) },
    };
    const drawingBase = drawingFrameOf(id, idBase);
    const expected = Object.fromEntries(
      (['desktop', 'phone'] as const).map((device) => [
        `${drawingBase}:${device}`,
        heights[`${idBase}:${device}`] ?? FRAME_MIN_H,
      ]),
    );
    const pair = pairOf({
      option: { ...option, page: drawn },
      idBase: drawingBase,
      selectId: drawingBase,
      round: null,
      y,
      heights: { ...expected, ...heights },
      marked,
      isState: true,
    });
    place(
      pair.map((frame, index) => ({
        ...frame,
        optionId: `drawing-${id}:${frame.optionId}`,
        selectId: drawingBase,
        label: index ? frame.label : name,
        selectLabel: `${name} · ${frame.label}`,
      })),
    );
  }

  return withRoundsOf(
    { rows, frames, bounds: { width: Math.max(0, ...frames.map((frame) => frame.x + frame.w)), height: y }, zoom },
    { rounds, heights, expanded, hasKnownSizes: !!component },
  );
};

const PAGE_PAIR_W = PAGE_DESKTOP_W + PAGE_PHONE_GAP + PAGE_PHONE_W;

/** Lays out rounds of whole-page variants newest first (a phone frame is at most as tall as its desktop frame unless `capPhone` is false), the variants of a round below each other, each as a desktop and a phone frame side by side; older rounds are collapsed unless `expanded`. */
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
      ...(open && !round.options.some(({ inWork }) => inWork) ? { droppable: round.number } : {}),
    });
    if (!open) {
      y += ROW_LABEL_H * unit;
      continue;
    }
    y += (ROW_LABEL_H + ROW_LABEL_GAP) * unit;
    shownOptionsOf(round, rounds).forEach((option, index) => {
      if (index) y += Math.max(VARIANT_GAP, FRAME_LABEL_GAP * unit);
      y += CHIP_H * unit;
      const pair = pairOf({
        option,
        ...roundIdsOf(round, option.id),
        round: round.number,
        y,
        heights,
        marked: null,
        capPhone,
      });
      frames.push(...pair);
      y += Math.max(...pair.map((frame) => frame.h));
    });
  }

  return { rows, frames, bounds: { width: PAGE_PAIR_W, height: y }, zoom };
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

export const FIT_PADDING = 72;

const MIN_SCALE = 0.1;
const MAX_SCALE = 4;
export const MIN_FIT_SCALE = 0.001;

/** The width the name of `frame` and any mark of work beside it take at full size. An SDK part is never worked on. */
export const labelRoomOf = (
  { label, round, component }: Pick<CanvasFrame, 'label' | 'round' | 'component'>,
  widthOf: (text: string) => number,
) => {
  const marks = round === null ? [WORK_MARKS.changed] : Object.values(WORK_MARKS);

  return (label ? widthOf(label) : 0) + (component?.sdk ? 0 : Math.max(...marks.map(widthOf)));
};

/** `layout` with the frames of each row far enough apart that every name and the mark of work beside it can be read, each name with the free room up to the next frame. */
export const withNameRoom = (layout: CanvasLayout, nameWidthOf: (name: string) => number): CanvasLayout => {
  const unit = labelUnitOf(layout.zoom);
  const endOf = ({ x, w, label }: CanvasFrame) => x + Math.max(w, label ? Math.ceil(nameWidthOf(label) * unit) : 0);
  const labelEndOf = (frame: CanvasFrame) =>
    frame.x + Math.max(frame.w, Math.ceil(labelRoomOf(frame, nameWidthOf) * unit));
  const rows = new Map<number, CanvasFrame[]>();
  for (const frame of layout.frames) rows.set(frame.y, [...(rows.get(frame.y) ?? []), frame]);
  const placed = new Map<string, CanvasFrame>();
  for (const row of rows.values()) {
    let push = 0;
    const sorted = [...row].sort((a, b) => a.x - b.x);
    const moved = sorted.map((frame, index) => {
      const at = { ...frame, x: frame.x + push };
      const next = sorted[index + 1];
      if (next) push = Math.max(push, labelEndOf(at) + NAME_GAP * unit - next.x);

      return at;
    });
    for (const [index, frame] of moved.entries()) {
      const next = moved[index + 1];
      const labelW = next
        ? Math.max(frame.w, next.x - NAME_GAP * unit - frame.x)
        : Math.max(frame.labelW ?? 0, labelEndOf(frame) - frame.x);
      placed.set(frame.id, { ...frame, labelW });
    }
  }
  const frames = layout.frames.map((frame) => placed.get(frame.id) ?? frame);

  return {
    ...layout,
    frames,
    bounds: { ...layout.bounds, width: Math.max(layout.bounds.width, ...frames.map(endOf)) },
  };
};

/** The largest zoom up to `max` at which `layoutAt` is no wider than `room` on screen; names keep their size, so a layout can grow as the zoom falls. */
export const zoomToFitWidth = (
  layoutAt: (zoom: number) => CanvasLayout,
  { room, max }: { room: number; max: number },
) => {
  const scale = Math.max(MIN_FIT_SCALE, Math.min(room / layoutAt(1).bounds.width, max));
  if (layoutAt(scale).bounds.width * scale <= room + 0.5) return scale;

  return zoomUpTo(scale, (zoom) => layoutAt(zoom).bounds.width * zoom <= room);
};

const zoomUpTo = (max: number, fits: (zoom: number) => boolean) => {
  let low = MIN_FIT_SCALE;
  let high = max;
  for (let step = 0; step < 24; step++) {
    const middle = (low + high) / 2;
    if (fits(middle)) low = middle;
    else high = middle;
  }

  return low;
};

/** Where the canvas point `at` of `from` lies in `to`, whose frames can stand further left or right. */
export const anchorXOf = (to: CanvasLayout, { from, at }: { from: CanvasLayout; at: { x: number; y: number } }) => {
  const anchor = zoomAnchorOf(from, at.y);
  const top = from.frames.find(({ id }) => id === anchor?.frameId)?.y;
  const row = from.frames.filter(({ y }) => y === top).sort((a, b) => a.x - b.x);
  const frame = row.filter(({ x }) => x <= at.x).at(-1) ?? row[0];
  const next = to.frames.find(({ id }) => id === frame?.id);

  return frame && next ? next.x + at.x - frame.x : at.x;
};

export const zoomToFitHeight = (
  layoutAt: (zoom: number) => CanvasLayout,
  { height, max }: { height: number; max: number },
) => {
  if (layoutAt(max).bounds.height * max <= height) return max;

  return zoomUpTo(max, (zoom) => layoutAt(zoom).bounds.height * zoom <= height);
};

export const zoomByHandOf = ({ scale, factor }: { scale: number; factor: number }) =>
  Math.min(MAX_SCALE, Math.max(Math.min(MIN_SCALE, scale), scale * factor));

export type CanvasSelection = {
  id: string;
  label: string;
  step?: string;
  variant?: { round: number; id: string; label: string; kind: RoundKind | null; targetId: string | null };
};

export type CanvasPin = {
  id: string;
  frameId: string;
  number: number;
  x: number;
  y: number;
  text: string;
  draft: boolean;
};

export type FramePin = {
  id: string;
  step: string;
  round: number | null;
  option: string;
  adoptedRound?: number | null;
  pageId?: string;
  componentId?: string;
  sdk?: SdkUsePlace;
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

/** What a pin's round belongs to: its component, its section, else nothing (the step itself). A pin placed on a step round's frame belongs to the step, whatever section it sits over. */
export const pinTargetOf = (pin: {
  componentId?: string;
  sectionId?: string;
  sectionY?: number;
  newSection?: boolean;
  round?: number | null;
}): PinTarget => {
  if (pin.componentId) return { kind: 'component', id: pin.componentId };
  const onStepRound = pin.round !== null && pin.round !== undefined && pin.sectionY !== undefined;

  if (pin.sectionId && pin.newSection) return { kind: 'new', id: pin.sectionId };

  return pin.sectionId && !onStepRound ? { kind: 'section', id: pin.sectionId } : null;
};

/** The comments of `step` on page `pageId` (the start page when left out) that still show a pin: drafts, and sent comments no later round of their own target (a part, a section or the step) has answered yet; a later whole-page round answers a section's pin too. `handled` says it for the comments whose message changed files. `rounds` lists the rounds of every target; without it `roundNumbers` stands for the step's rounds. */
export const openPinsOf = <T extends FramePin>(
  pins: readonly T[],
  {
    step,
    roundNumbers = [],
    rounds,
    handled,
    pageId = 'start',
  }: {
    step: string;
    roundNumbers?: readonly number[];
    rounds?: readonly RoundRef[];
    handled?: ReadonlyMap<string, boolean>;
    pageId?: string;
  },
): T[] =>
  pins.filter((pin) => {
    const isHandled = pin.sentAt === null ? undefined : handled?.get(pin.id);
    if (isHandled) return false;
    if ((pin.pageId ?? 'start') !== pageId) return !!pin.sdk && pin.step === step;
    const after = pin.afterRound ?? null;
    const target = pinTargetOf(pin);
    const afterPage = pin.sectionId || pin.componentId ? (pin.afterPageRound ?? null) : after;
    const isAnsweredBy = (round: RoundRef) => {
      if (round.kind === null) return afterPage !== null && round.number > afterPage;

      return round.kind === target?.kind && round.targetId === target.id && after !== null && round.number > after;
    };
    const refs = rounds ?? roundNumbers.map((number) => ({ kind: null, targetId: null, number }));

    return pin.step === step && (pin.sentAt === null || isHandled === false || !refs.some(isAnsweredBy));
  });

const frameHoldsSdkPin = ({ component }: CanvasFrame, { sdk, pageId = 'start' }: FramePin) =>
  component?.sdk?.part === sdk?.part &&
  !component?.sdk?.drawn === !sdk?.drawn &&
  (!!sdk?.drawn || component?.sdk?.pageId === pageId) &&
  JSON.stringify(component?.sdk?.sections) === JSON.stringify(sdk?.sections);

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

/** Whether the section a pin on the current page was placed on is still on the page. A pin without a section, and a pin on a round's frame, always holds. */
export const pinAnchorHeld = (
  frame: { round: number | null; page: StartPage | null },
  { sectionId }: Pick<FramePin, 'sectionId'>,
) => frame.round !== null || !frame.page || !sectionId || frame.page.sections.some(({ id }) => id === sectionId);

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

/** A place the agent changes: the section or component `id`, or the option of a round that `drawn` names. */
export type WorkPlace = {
  id: string;
  component: boolean;
  drawn?: { kind: RoundKind | null; round: number; option: string };
};

const isDrawnIn = (frame: CanvasFrame, { id, drawn }: WorkPlace) =>
  !!drawn &&
  !frame.inWork &&
  frame.round === drawn.round &&
  frame.optionId === drawn.option &&
  (frame.kind ?? null) === drawn.kind &&
  (drawn.kind === null || drawn.kind === 'new' || frame.targetId === id);

const sharedRectOf = (one: CanvasRect, other: CanvasRect): CanvasRect | null => {
  const shared = {
    left: Math.max(one.left, other.left),
    right: Math.min(one.right, other.right),
    top: Math.max(one.top, other.top),
    bottom: Math.min(one.bottom, other.bottom),
  };

  return shared.left < shared.right && shared.top < shared.bottom ? shared : null;
};

/** The marks of `places`, one per frame that shows one: the frame's label names the work, `boxes` are the parts of its sections in view of the frame, in canvas units. */
export const workMarksOf = (
  { frames }: Pick<CanvasLayout, 'frames'>,
  {
    places,
    rects,
    scrolls,
  }: {
    places: readonly WorkPlace[];
    rects: readonly WorkRect[];
    scrolls: Readonly<Record<string, number>>;
  },
) =>
  frames.flatMap((frame) => {
    const isWhole = places.some((place) =>
      place.drawn
        ? isDrawnIn(frame, place)
        : place.component && frame.round === null && !!frame.page && frame.component?.id === place.id,
    );
    if (isWhole) return [{ frameId: frame.id, boxes: [] }];
    if (frame.round !== null || !frame.page || frame.component) return [];
    const ids = workSectionsOf([frame], places);
    const scroll = Math.min(scrolls[frame.id] ?? 0, scrollMaxOf(frame));
    const window = { left: frame.x, right: frame.x + frame.w, top: frame.y, bottom: frame.y + frame.h };
    const own = rects.filter((rect) => rect.frameId === frame.id && ids.includes(rect.sectionId));
    if (!own.length) return [];
    const boxes = own.flatMap(({ left, right, top, bottom, isPinned }) => {
      const y = frame.y - (isPinned ? 0 : scroll);
      const box = sharedRectOf(
        { left: left + frame.x, right: right + frame.x, top: top + y, bottom: bottom + y },
        window,
      );

      return box ? [box] : [];
    });

    return [{ frameId: frame.id, boxes }];
  });

/** The sections of `frames` that show one of `places`. */
export const workSectionsOf = (frames: readonly CanvasFrame[], places: readonly WorkPlace[]) => [
  ...new Set(
    places.flatMap(({ id, component, drawn }) => {
      if (drawn) return [];
      if (!component) return [id];

      return frames.flatMap(({ page }) => page?.components?.find((one) => one.id === id)?.elements ?? []);
    }),
  ),
];

/** Places each pin on its own frame (a pin with `sectionY` sits that far below its section's top in `sectionTops`, so it follows the section; a frame that scrolls moves its pins by `scrolls` and hides those scrolled out of it, except the one being edited, which stays at the frame edge with its whole body of `pinHeight` inside): a round's option on the device it was placed on (desktop when the pin names none), or "Aktuell" while it still shows the result adopted from the same round; a pin whose frame is not on the canvas is left out. */
export const pinsOnCanvasOf = (
  layout: CanvasLayout,
  {
    pins,
    sectionTops = {},
    scrolls = {},
    keepId,
    pinHeight = 0,
  }: {
    pins: readonly FramePin[];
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
        (pin.sdk || candidate.component?.sdk
          ? !!pin.sdk && frameHoldsSdkPin(candidate, pin)
          : (candidate.round !== null ||
              (candidate.component
                ? candidate.component.id ===
                  (pin.sectionId ? !pin.componentId && sectionPartIdOf(pin.sectionId) : pin.componentId)
                : !pin.componentId || !!pin.sectionId)) &&
            (pin.round !== null || candidate.adoptedRound === (pin.adoptedRound ?? null))) &&
        frameHoldsTarget(candidate, pin) &&
        (candidate.device === null || candidate.round === null || candidate.device === (pin.device ?? 'desktop')),
    );

    const top = pin.sectionId && pin.sectionY !== undefined ? sectionTops[frame?.id ?? '']?.[pin.sectionId] : undefined;
    const scrolled = frame ? scrollMaxOf(frame) > 0 : false;
    const scroll = frame && scrolled ? Math.min(scrolls[frame.id] ?? 0, scrollMaxOf(frame)) : 0;
    const contentY = Math.min(top === undefined ? pin.y : top + (pin.sectionY ?? 0), frame?.contentH ?? Infinity);
    const outside = scrolled && (contentY - scroll < 0 || contentY - scroll > (frame?.h ?? 0));
    const kept = pin.id === keepId;
    const y = kept ? Math.max(pinHeight, Math.min(contentY - scroll, frame?.h ?? 0)) : contentY - scroll;

    return frame && (kept || !outside) && pinAnchorHeld(frame, pin)
      ? [
          {
            id: pin.id,
            frameId: frame.id,
            number: index + 1,
            x: frame.x + Math.min(pin.x, frame.w),
            y: frame.y + Math.min(y, frame.h),
            text: pin.text,
            draft: pin.sentAt === null,
          },
        ]
      : [];
  });

/** The pins whose frame or section is not on `layout`: a collapsed or settled round, another view, a section that is gone. A pin only scrolled out of its frame is not among them. */
export const pinsOffCanvasOf = <T extends FramePin>(layout: CanvasLayout, pins: readonly T[]): T[] =>
  pins.filter((pin) => !pinsOnCanvasOf(layout, { pins: [pin], keepId: pin.id }).length);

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

/** Where an open comment editor sits on the canvas: on its pin as `pinsOnCanvasOf` places it. */
export const editDraftAtOf = (
  layout: CanvasLayout,
  {
    editId,
    at,
    pins,
    sectionTops = {},
    scrolls = {},
    pinHeight = 0,
  }: {
    editId: string;
    at: { x: number; y: number };
    pins: readonly FramePin[];
    sectionTops?: Readonly<Record<string, Readonly<Record<string, number>>>>;
    scrolls?: Readonly<Record<string, number>>;
    pinHeight?: number;
  },
) => {
  const pin = pinsOnCanvasOf(layout, { pins, sectionTops, scrolls, keepId: editId, pinHeight }).find(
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
  const { left, top } = cut;

  return { left, top, right: Math.max(left, cut.right), bottom: Math.max(top, cut.bottom) };
};

/** The element whose box holds `element`: only that one and those around it cut `element` off. */
export const holderOf = (element: HTMLElement, { position } = getComputedStyle(element)) =>
  position === 'absolute' || position === 'fixed' ? element.offsetParent : element.parentElement;

/** What `element` leaves of its content, without an end on an axis it does not cut. */
export const clipOf = (element: Element, { overflowX, overflowY } = getComputedStyle(element)): Rect[] => {
  if (overflowX === 'visible' && overflowY === 'visible') return [];
  const { left, right, top, bottom } = element.getBoundingClientRect();

  return [
    {
      ...(overflowX === 'visible' ? { left: -Infinity, right: Infinity } : { left, right }),
      ...(overflowY === 'visible' ? { top: -Infinity, bottom: Infinity } : { top, bottom }),
    },
  ];
};

/** What the holders of `element` below `within` leave of it. */
export const clipsOf = (element: HTMLElement, within?: HTMLElement): Rect[] => {
  const holder = holderOf(element) as HTMLElement | null;
  if (!holder || holder === within || (within && !within.contains(holder))) return [];

  return [...clipOf(holder), ...clipsOf(holder, within)];
};

/** The part of `element` that shows on screen after every box that holds it cut it. */
export const shownRectOf = (element: HTMLElement, within?: HTMLElement): Rect =>
  visibleRectOf(element.getBoundingClientRect(), clipsOf(element, within));

type PartHit = { partId: string; rect: Rect };

/** The part under a point: of all hit parts the smallest one, so a button inside a card wins over the card. */
export const innermostPartOf = (hits: readonly PartHit[], point: { x: number; y: number }) => {
  const area = ({ rect }: PartHit) => (rect.right - rect.left) * (rect.bottom - rect.top);
  const held = hits.filter(({ rect }) => rectHolds(rect, point));

  return (
    held.reduce<PartHit | null>((best, hit) => (!best || area(hit) <= area(best) ? hit : best), null)?.partId ?? null
  );
};

/** The fields a pin carries about where it sits: the section under it and the frame width; absent when unknown. On a round's frame the pin names the round's own target, so it answers that round; on a component shown alone it names that component only, on an SDK component its use and page, and inside a component place on the page it names the component beside the section. */
export const pinPlaceOf = ({
  frame,
  componentId = null,
  sectionId,
  sectionY = null,
  headings = [],
}: {
  componentId?: string | null;
  headings?: readonly string[];
  sectionY?: number | null;
  frame: {
    w: number;
    pageW?: number;
    round?: number | null;
    kind?: RoundKind | null;
    targetId?: string | null;
    page?: StartPage | null;
    component?: FrameComponent;
  };
  sectionId: string | null;
}): {
  componentId?: string;
  sdk?: SdkUsePlace;
  pageId?: string;
  sectionId?: string;
  sectionY?: number;
  newSection?: true;
  width: number;
} => {
  if (frame.component?.sdk) {
    const { pageId, ...sdk } = frame.component.sdk;

    return {
      sdk: { ...sdk, ...(sdk.drawn && { drawn: [...headings] }) },
      ...(pageId && { pageId }),
      width: frame.pageW ?? frame.w,
    };
  }
  if (frame.component) {
    const section = sectionOfPart(frame.component.id);

    return {
      ...(section === null ? { componentId: frame.component.id } : { sectionId: section }),
      width: frame.pageW ?? frame.w,
    };
  }

  const owned = frame.round !== null && frame.round !== undefined && frame.targetId ? frame : null;
  if (owned?.kind === 'component' && owned.targetId) return { componentId: owned.targetId, width: frame.w };
  const component = !owned && (frame.round ?? null) === null && sectionId ? componentId : null;
  const ownsSection = owned?.kind === 'section' || owned?.kind === 'new';
  const section = ownsSection ? owned.targetId : sectionId;

  return {
    ...(component ? { componentId: component } : {}),
    ...(section ? { sectionId: section } : {}),
    ...(owned?.kind === 'new' ? { newSection: true as const } : {}),
    ...(!ownsSection && sectionId && sectionY !== null ? { sectionY } : {}),
    width: frame.w,
  };
};

/** The name a comment on `frame` keeps of it: a drawing of a component that has none is named by its device, the component stands beside it. */
export const commentNameOf = ({ page, label, device, selectLabel, variant }: CanvasFrame) =>
  page?.drawingOf && !variant ? label || DEVICE_LABELS[device ?? 'desktop'] : selectLabel;

/** The pin form's heading and the "Bereich" of the sent message: the frame and its section, e.g. "Desktop · Bühne". */
export const pinLabelOf = ({ frame, section }: { frame: string; section: string | null }) =>
  [frame, section].filter(Boolean).join(' · ');

/** The row heading of an open round: its number, its title and the agent's note, whichever exist. */
export const roundHeadingOf = (round: { number: number; title: string; note: string; open?: boolean }) =>
  round.open ? '' : [`Runde ${round.number}`, round.title, round.note].filter(Boolean).join(' · ');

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

  return !!frame && pinAnchorHeld(frame, draft);
};

/** A key that changes only when a frame of `layout` appears, goes or moves or resizes. */
export const layoutGeometryKey = (layout: CanvasLayout) =>
  [...layout.frames.map((frame) => `${frame.id}:${frame.x},${frame.y},${frame.w},${frame.h}`)].join('|');

/** The top of the heading row or frame `id` of `layout`, or null when the layout has neither. */
export const labelledYOf = (layout: CanvasLayout, id: string) =>
  (layout.rows.find((row) => row.id === id) ?? layout.frames.find((frame) => frame.id === id))?.y ?? null;

/** The vertical translation that puts the heading row `rowId` of `layout` at `padding` from the top of the viewport at `scale`, or null when the layout has no such row. */
export const rowPanOf = (
  layout: CanvasLayout,
  { rowId, scale, padding }: { rowId: string; scale: number; padding: number },
) => {
  const row = layout.rows.find((entry) => entry.id === rowId);

  return row ? padding - row.y * scale : null;
};

/** The row to pan to when `count` open rounds follow `previous`: the newest round's row once the count has grown, else null; null too for a step of undo or redo and after the person moved the view by hand during the turn. */
export const newRoundPanOf = ({
  previous,
  count,
  rowId,
  isStep = false,
  isMovedByHand = false,
}: {
  previous: number | null;
  count: number;
  rowId: string | null;
  isStep?: boolean;
  isMovedByHand?: boolean;
}) => (previous !== null && count > previous && !isStep && !isMovedByHand ? rowId : null);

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

const awaitsWidth = ({ id, pageW }: CanvasFrame, heights: Readonly<Record<string, number>>) =>
  pageW !== undefined && heights[aloneWidthKeyOf(id)] === undefined;

export const layoutAwaitsWidth = (layout: CanvasLayout, heights: Readonly<Record<string, number>>) =>
  layout.frames.some((frame) => awaitsWidth(frame, heights));

const isWiderThanView = (
  layout: CanvasLayout,
  { scale, width, heights }: { scale: number; width: number; heights: Readonly<Record<string, number>> },
) => {
  if (!layoutAwaitsWidth(layout, heights)) return layout.bounds.width * scale > width;

  return layout.frames.some((frame) => !awaitsWidth(frame, heights) && (frame.x + frame.w) * scale > width);
};

/** Whether a change of the frames' geometry refits the canvas: once the view shows no frame, or, while the view was never moved by hand, once the measured frames grew wider than the viewport (a placeholder round replaced by its variants) or show an SDK component, whose size is known only once it is drawn; a collapsed viewport (zero width or height) never refits. */
export const layoutChangeNeedsFit = (
  layout: CanvasLayout,
  {
    moved = true,
    heights = {},
    ...view
  }: {
    moved?: boolean;
    heights?: Readonly<Record<string, number>>;
    scale: number;
    tx: number;
    ty: number;
    width: number;
    height: number;
  },
) =>
  resizeNeedsFit(layout, { moved: true, ...view }) ||
  (!moved &&
    view.width > 0 &&
    view.height > 0 &&
    (isWiderThanView(layout, { ...view, heights }) ||
      layout.frames.some(({ component }) => component?.sdk && !component.sdk.drawn)));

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

/** How far to pan so the section box that shows most in `viewport` has its top `padding` below the viewport's top and lies inside it horizontally (a box wider than the viewport: its left edge `padding` inside); `boxes` are the section's boxes on every frame (desktop and mobile copies). With `onlyIfHidden`, a box whose top already shows (and that overlaps the viewport horizontally) needs no pan: null. With `nearest`, a box that shows whole needs none either, and any other moves by the shortest way that shows it whole. `isJump` counts a box that fits as shown only when it shows whole, clear of the tools at the bottom; where the room is tight, the `padding` shrinks. */
export const revealShiftOf = ({
  viewport: { bottom, ...edges },
  toolsHeight = 0,
  boxes,
  padding,
  onlyIfHidden = false,
  nearest = false,
  isJump = false,
}: {
  viewport: ViewRect;
  toolsHeight?: number;
  boxes: readonly ViewRect[];
  padding: number;
  onlyIfHidden?: boolean;
  nearest?: boolean;
  isJump?: boolean;
}) => {
  const viewport = { ...edges, bottom: nearest || isJump ? bottom - toolsHeight : bottom };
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
  const showsWhole = best.top >= viewport.top && best.bottom <= viewport.bottom;
  const room = viewport.bottom - viewport.top - (best.bottom - best.top);
  const inset = !isJump || room < 0 ? padding : Math.min(padding, room / 2);
  if (nearest && showsWhole && overlapX(best) > 0) return null;
  if (
    !nearest &&
    onlyIfHidden &&
    overlapX(best) > 0 &&
    (!isJump || showsWhole || room < 0) &&
    best.top >= viewport.top &&
    best.top < viewport.bottom - padding
  ) {
    return null;
  }

  const dx =
    best.left < viewport.left || best.right - best.left > viewport.right - viewport.left
      ? viewport.left - best.left + padding
      : best.right > viewport.right
        ? viewport.right - best.right - padding
        : 0;

  const toTop = viewport.top + inset - best.top;
  const toBottom = viewport.bottom - inset - best.bottom;
  if (nearest && showsWhole) return { dx, dy: 0 };

  return { dx, dy: nearest && best.top >= viewport.top ? Math.max(toTop, toBottom) : toTop };
};

/** What an adopt applies to: the target of the selected frame itself; only a selection without one falls back to the marked section. */
export const adoptTargetOf = (
  variant: { kind: RoundKind | null; targetId: string | null },
  marked: string | null,
): { section: string | null; after?: true; component?: true } => {
  if (variant.kind === null) return { section: marked };

  return {
    section: variant.targetId,
    ...(variant.kind === 'new' ? { after: true } : {}),
    ...(variant.kind === 'component' ? { component: true } : {}),
  };
};
