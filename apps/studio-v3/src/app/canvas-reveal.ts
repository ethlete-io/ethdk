// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasFrame, CanvasLayout, FrameDevice, SectionReach } from './canvas-layout.ts';
import { measuredHeightsOf, roundRowIdOf, openedScrollKeyOf, scrollMaxOf, scrollToSectionOf } from './canvas-layout.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasMeasure } from './canvas-messages.ts';

export type PageHeights = { scope: string; heights: Readonly<Record<string, number>> };

type PageMeasure = PageHeights &
  Pick<CanvasMeasure, 'sectionTops' | 'pinned'> & {
    reach: NonNullable<CanvasMeasure['reach']>;
  };

const NO_HEIGHTS = {};

export const pageHeightsWith = (current: PageHeights, next: PageHeights): PageHeights => ({
  scope: next.scope,
  heights: measuredHeightsOf(heightsOfPage(current, next.scope), next.heights),
});

export const heightsOfPage = (measured: PageHeights, scope: string) =>
  measured.scope === scope ? measured.heights : NO_HEIGHTS;

export const unmeasuredPage = (scope: string): PageMeasure => ({
  scope,
  heights: {},
  sectionTops: {},
  reach: {},
  pinned: {},
});

export const pageMeasureWith = (
  current: PageMeasure,
  { scope, measure }: { scope: string; measure: Pick<CanvasMeasure, 'heights' | 'sectionTops' | 'reach' | 'pinned'> },
): PageMeasure => {
  const { heights, reach } = current.scope === scope ? current : unmeasuredPage(scope);

  return {
    scope,
    heights: measuredHeightsOf(heights, measure.heights ?? {}),
    sectionTops: measure.sectionTops,
    reach: measure.reach ?? reach,
    pinned: measure.pinned,
  };
};

/** A part of a section, from its top (0) to its bottom (1). */
export type SectionSpan = { from: number; to: number };

/** The box of `span` in the box of its section; the whole box without one. */
export const spanBoxOf = <T extends { top: number; bottom: number }>(box: T, span?: SectionSpan): T => {
  if (!span) return box;
  const height = box.bottom - box.top;

  return { ...box, top: box.top + span.from * height, bottom: box.top + span.to * height };
};

/** What a jump shows of a section: all of it where it fits into `room`, else its `span`. */
export const jumpBoxOf = <T extends { top: number; bottom: number }>(
  box: T,
  { span, room }: { span?: SectionSpan; room: number },
): T => (box.bottom - box.top <= room ? box : spanBoxOf(box, span));

/** A section the view is to show, or its `span` where the section is taller than the free area. `onlyIfHidden` leaves a view alone that shows it already, `roundOnly` moves only for an open round, `nearest` moves by the shortest way that shows all of it, `readable` marks a jump: it fits the width first where the zoom is too small to read and shows all of a section that fits. `stepped` are the sections undo or redo changed: the view moves only when none of them is in sight, and to the page, never to a round. */
export type SectionReveal = {
  section: string;
  span?: SectionSpan;
  device: FrameDevice;
  onlyIfHidden?: boolean;
  roundOnly?: boolean;
  nearest?: boolean;
  readable?: boolean;
  stepped?: readonly string[];
  stays?: readonly string[];
};

/** The round of a heading row, or the frames of the select id `row`, that Studio has put in view. */
export type RoundReveal = { row: string; device: FrameDevice; openedByStep?: string };

/** `unfolds` is the key of the round that has to be open for it. */
export type RevealRequest = (SectionReveal | RoundReveal) & { unfolds?: number };

type Box = { left: number; right: number; top: number; bottom: number };
type View = { left: number; top: number; tx: number; ty: number; scale: number };

const roundFramesOf = (layout: CanvasLayout, request: RevealRequest) => {
  const variants = layout.frames.filter((frame) => frame.variant);
  if ('row' in request) {
    return layout.frames.filter(({ variant, kind, round, selectId }) =>
      variant
        ? round !== null && roundRowIdOf({ kind: kind ?? undefined, number: round }) === request.row
        : selectId === request.row,
    );
  }
  const open = variants.filter((frame) => frame.kind === 'section' && frame.targetId === request.section);
  const newest = Math.max(...open.map((frame) => frame.round ?? 0));

  return open.filter((frame) => (frame.round ?? 0) === newest);
};

/** The sections whose place on `layout` can decide where `request` leads. */
export const sectionsAskedBy = (request: RevealRequest, layout: CanvasLayout) => [
  ...('section' in request ? [request.section, ...(request.stepped ?? [])] : []),
  ...roundFramesOf(layout, request).flatMap(({ section }) => section ?? []),
];

/** Section tops can arrive before the height of the same drawing: until then the height is the one of the placeholder. */
const isDrawn = (tops: Readonly<Record<string, number>> = {}, height = 0) => {
  const starts = Object.values(tops);

  return starts.length > 0 && starts.every((top) => top <= height);
};

export type RevealPlan =
  | { kind: 'none' }
  /** `settled` is false while the first alternative is in work or not drawn yet: its section comes into view once it is drawn. */
  | { kind: 'round'; frames: CanvasFrame[]; settled: boolean }
  | { kind: 'section'; section: string; frames: CanvasFrame[]; round: CanvasFrame[] }
  | { kind: 'place'; frames: CanvasFrame[]; round: CanvasFrame[] };

/** What to reveal on `layout`: what the first alternative of the round changes, else the section on the page; null while the canvas has not measured the frames it takes. */
export const revealPlanOf = (
  layout: CanvasLayout,
  {
    request,
    heights,
    sectionTops,
    reach,
    scrolls,
    errors = {},
  }: {
    request: RevealRequest;
    heights: Readonly<Record<string, number>>;
    sectionTops: Readonly<Record<string, Readonly<Record<string, number>>>>;
    reach: Readonly<Record<string, Readonly<Record<string, SectionReach>>>>;
    scrolls: (frame: CanvasFrame) => boolean;
    errors?: Readonly<Record<string, unknown>>;
  },
): RevealPlan | null => {
  const asked = 'row' in request ? null : request;
  const round = asked?.stepped ? [] : roundFramesOf(layout, request);
  if (!round.length && (!asked || asked.roundOnly)) return { kind: 'none' };

  const pages = layout.frames.filter((frame) => !frame.variant && !frame.inWork);
  const isReachKnown = (frame: CanvasFrame) => !scrolls(frame) || reach[frame.id] !== undefined;
  const measured = pages.every(
    (frame) =>
      errors[frame.id] !== undefined ||
      (heights[frame.id] !== undefined &&
        (!asked || Object.keys(sectionTops[frame.id] ?? {}).length > 0) &&
        isReachKnown(frame)),
  );
  if (!pages.length || !measured) return null;
  const holding = (frames: readonly CanvasFrame[], section: string | undefined) =>
    section === undefined ? [] : frames.filter((frame) => sectionTops[frame.id]?.[section] !== undefined);

  if (round.length) {
    const first = round.filter(({ optionId }) => optionId === round[0]?.optionId);
    if (first.some(({ inWork }) => inWork)) return { kind: 'round', frames: round, settled: false };
    if (first.some(({ id }) => heights[id] === undefined || sectionTops[id] === undefined)) return null;
    const section = first[0]?.section;
    if (section !== undefined && !first.every(({ id }) => isDrawn(sectionTops[id], heights[id])))
      return { kind: 'round', frames: round, settled: false };
    if (!first.every((frame) => errors[frame.id] !== undefined || isReachKnown(frame)))
      return { kind: 'round', frames: round, settled: false };
    const placed = first.filter(({ place }) => place);
    if (placed.length) return { kind: 'place', frames: placed, round };
    const frames = holding(first, section);

    return section !== undefined && frames.length
      ? { kind: 'section', section, frames, round }
      : { kind: 'round', frames: round, settled: true };
  }

  const frames = holding(pages, asked?.section);

  return asked && frames.length ? { kind: 'section', section: asked.section, frames, round } : null;
};

/** What a person sees of a section: the box around all that is `shown` of it, without what lies beside its `frame`; its `own` box where that leaves nothing. */
export const seenBoxOf = (
  own: Box,
  { shown, frame }: { shown: readonly Box[]; frame: Pick<Box, 'left' | 'right'> },
): Box => {
  const seen = shown
    .map(({ left, right, top, bottom }) => ({
      left: Math.max(left, frame.left),
      right: Math.min(right, frame.right),
      top,
      bottom,
    }))
    .filter(({ left, right, top, bottom }) => right > left && bottom > top);
  if (!seen.length) return own;

  return {
    left: Math.min(...seen.map(({ left }) => left)),
    right: Math.max(...seen.map(({ right }) => right)),
    top: Math.min(...seen.map(({ top }) => top)),
    bottom: Math.max(...seen.map(({ bottom }) => bottom)),
  };
};

/** The boxes of a section as `view` shows them on frames scrolled to `offsetOf`. */
export const sectionBoxesOf = (
  { section, frames }: { section: string; frames: readonly CanvasFrame[] },
  {
    view,
    sectionBoxes,
    offsetOf,
  }: { view: View; offsetOf: (frame: CanvasFrame) => number } & Required<Pick<CanvasMeasure, 'sectionBoxes'>>,
) =>
  frames.flatMap((frame) => {
    const box = sectionBoxes[frame.id]?.[section];
    if (!box) return [];
    const across = (column: number) => view.left + view.tx + (frame.x + column) * view.scale;
    const onScreen = (row: number) => view.top + view.ty + (frame.y + row - offsetOf(frame)) * view.scale;

    return [
      {
        frameId: frame.id,
        left: across(box.left),
        right: across(box.right),
        top: onScreen(box.top),
        bottom: onScreen(box.bottom),
      },
    ];
  });

const screenSpanOf = (frame: CanvasFrame, { left, tx, scale }: View) => ({
  left: left + tx + frame.x * scale,
  right: left + tx + (frame.x + frame.w) * scale,
});

/** The `rects` of sections as far as their frame shows them in `view`: a frame that scrolls cuts off the rest. */
export const shownInFramesOf = <T extends Box & { frameId: string }>(
  rects: readonly T[],
  { frames, view }: { frames: readonly CanvasFrame[]; view: View },
) =>
  rects.flatMap((rect) => {
    const frame = frames.find(({ id }) => id === rect.frameId);
    if (!frame) return [];
    const from = view.top + view.ty + frame.y * view.scale;
    const top = Math.max(rect.top, from);
    const bottom = Math.min(rect.bottom, from + frame.h * view.scale);

    return bottom > top ? [{ ...rect, top, bottom }] : [];
  });

const SEEN_SHARE = 0.25;

/** The `frames` that a viewport of `size` shows most of; whole or a quarter of its width and height counts as all of it. */
export const framesMostInView = (
  frames: readonly CanvasFrame[],
  { view: { tx, ty, scale }, size }: { view: Omit<View, 'left' | 'top'>; size: { width: number; height: number } },
) => {
  const seenShareOf = ({ from, length, room }: { from: number; length: number; room: number }) => {
    const shown = Math.min(length, from + length, room - from);

    return shown > 0 ? Math.min(1, shown / Math.min(length, room * SEEN_SHARE)) : 0;
  };
  const shares = frames.map(({ x, y, w, h }) =>
    Math.min(
      seenShareOf({ from: tx + x * scale, length: w * scale, room: size.width }),
      seenShareOf({ from: ty + y * scale, length: h * scale, room: size.height }),
    ),
  );
  const most = Math.max(...shares);

  return frames.filter((_, index) => shares[index] === most);
};

const onDeviceOrAll = (frames: readonly CanvasFrame[], device: FrameDevice) => {
  const shown = frames.filter((frame) => frame.device === device);

  return shown.length ? shown : frames;
};

type Reaches = Readonly<Record<string, Readonly<Record<string, SectionReach>>>>;

const isOfOtherSection = ({ variant, section: changed }: CanvasFrame, section: string) =>
  variant && changed !== undefined && changed !== section;

/** The scroll offsets that show `section`, or its `span` on the frames of `device` where the section is taller than their screen. The frames that `stays` names and a frame the section fills already get none. An alternative that changes another section keeps its own offset. */
export const sectionScrollsOf = (
  frames: readonly CanvasFrame[],
  {
    section,
    span,
    device,
    reach,
    pinned,
    offsetOf,
    stays = [],
  }: {
    section: string;
    span?: SectionSpan;
    device?: FrameDevice;
    stays?: readonly string[];
    reach: Reaches;
    pinned: CanvasMeasure['pinned'];
    offsetOf: (frame: CanvasFrame) => number;
  },
) =>
  Object.fromEntries(
    frames.flatMap((frame) => {
      if (stays.includes(frame.id) || isOfOtherSection(frame, section)) return [];
      const at = reach[frame.id]?.[section];
      if (!at || !scrollMaxOf(frame) || pinned[frame.id]?.includes(section)) return [];
      if (span && frame.device !== device) return [];
      const from = offsetOf(frame) + at.coverTop;
      const to = offsetOf(frame) + frame.h - at.coverBottom;
      if (!span && at.top < from + 1 && at.top + at.height > to - 1) return [];
      const room = frame.h - at.coverTop - at.coverBottom;
      const { top, bottom } = jumpBoxOf({ top: at.top, bottom: at.top + at.height }, { span, room });

      return [[frame.id, scrollToSectionOf(frame, { ...at, top, height: bottom - top, offset: offsetOf(frame) })]];
    }),
  );

const openedStandOf = (frame: CanvasFrame, { opened, at }: { opened: number; at: SectionReach | undefined }) => {
  const stand = Math.min(opened, scrollMaxOf(frame));
  const fits = !!at?.height && at.height <= frame.h - at.coverTop - at.coverBottom;

  return at && fits ? scrollToSectionOf(frame, { ...at, offset: stand }) : stand;
};

/** The scroll offsets that bring the changed section into view on every drawn alternative whose frame has no offset yet, and what a condition opened again each time it stands elsewhere. */
export const standScrollsOf = (
  frames: readonly CanvasFrame[],
  {
    heights,
    sectionTops,
    reach,
    scrolls,
  }: {
    heights: Readonly<Record<string, number>>;
    sectionTops: Readonly<Record<string, Readonly<Record<string, number>>>>;
    reach: Reaches;
    scrolls: Readonly<Record<string, number>>;
  },
) =>
  Object.fromEntries(
    frames.flatMap((frame) => {
      const { id, section, variant, inWork } = frame;
      const openedKey = openedScrollKeyOf(id);
      const opened = heights[openedKey];
      const isScrolledByHand = scrolls[id] !== undefined && scrolls[openedKey] === undefined;
      if (opened !== undefined && isScrolledByHand) return [[openedKey, opened]];
      const at = section === undefined ? undefined : reach[id]?.[section];
      if (opened !== undefined && scrolls[openedKey] !== opened && scrollMaxOf(frame))
        return [
          [id, openedStandOf(frame, { opened, at: variant ? at : undefined })],
          [openedKey, opened],
        ];
      if (!variant || inWork || !at || scrolls[id] !== undefined || !scrollMaxOf(frame)) return [];

      return isDrawn(sectionTops[id], heights[id]) ? [[id, scrollToSectionOf(frame, { ...at, offset: 0 })]] : [];
    }),
  );

const pageCoversOf = (frame: CanvasFrame, reach: Reaches) => {
  const covers = Object.values(reach[frame.id] ?? {});

  return {
    coverTop: Math.max(0, ...covers.map(({ coverTop }) => coverTop)),
    coverBottom: Math.max(0, ...covers.map(({ coverBottom }) => coverBottom)),
  };
};

const BAR_ROWS_GAP = 8;

/** The offset at which the changed place was measured when it is a bar fixed to an edge of the screen, which every offset shows; else null. */
const barOffsetOf = (frame: CanvasFrame, reach: Reaches) => {
  if (!frame.place) return null;
  const { coverTop, coverBottom } = pageCoversOf(frame, reach);
  if (coverTop && frame.place.bottom <= coverTop + BAR_ROWS_GAP) return 0;

  return coverBottom && frame.place.top >= frame.contentH - coverBottom - BAR_ROWS_GAP ? scrollMaxOf(frame) : null;
};

/** The scroll offsets that show the changed place of `frames`; every frame of `round` on the same device gets the same one. */
export const placeScrollsOf = (
  frames: readonly CanvasFrame[],
  {
    offsetOf,
    reach = {},
    round = frames,
  }: { offsetOf: (frame: CanvasFrame) => number; reach?: Reaches; round?: readonly CanvasFrame[] },
) =>
  Object.fromEntries(
    frames.flatMap((frame) => {
      if (!frame.place || !scrollMaxOf(frame)) return [];
      const { top, bottom } = frame.place;
      if (barOffsetOf(frame, reach) !== null) return [];
      const covers = pageCoversOf(frame, reach);
      const offset = scrollToSectionOf(frame, { top, height: bottom - top, ...covers, offset: offsetOf(frame) });

      return round
        .filter((one) => one.device === frame.device && scrollMaxOf(one))
        .map((one) => [one.id, Math.min(offset, scrollMaxOf(one))]);
    }),
  );

export const placeBoxesOf = (
  frames: readonly CanvasFrame[],
  {
    view,
    device,
    offsetOf,
    reach = {},
  }: { view: View; device: FrameDevice; offsetOf: (frame: CanvasFrame) => number; reach?: Reaches },
): Box[] =>
  onDeviceOrAll(frames, device).flatMap((frame) => {
    if (!frame.place) return [];
    const offset = barOffsetOf(frame, reach) ?? offsetOf(frame);
    const onScreen = (row: number) =>
      view.top + view.ty + (frame.y + Math.min(frame.h, Math.max(0, row - offset))) * view.scale;

    return [{ ...screenSpanOf(frame, view), top: onScreen(frame.place.top), bottom: onScreen(frame.place.bottom) }];
  });

/** The box on screen of a round: its alternatives on `device`, from the top of their heading row. */
export const roundBoxOf = (
  layout: CanvasLayout,
  { frames, view, device }: { frames: readonly CanvasFrame[]; view: View; device: FrameDevice },
): Box => {
  const shown = onDeviceOrAll(frames, device);
  const first = Math.min(...shown.map((frame) => frame.y));
  const above = Math.max(...layout.frames.filter(({ y }) => y < first).map(({ y }) => y), -Infinity);
  const heads = layout.rows.filter(({ y }) => y <= first && y > above);
  const row = Math.max(...heads.map(({ y }) => y), -Infinity);
  const spans = shown.map((frame) => screenSpanOf(frame, view));
  const onScreen = (y: number) => view.top + view.ty + y * view.scale;

  return {
    left: Math.min(...spans.map((span) => span.left)),
    right: Math.max(...spans.map((span) => span.right)),
    top: onScreen(Number.isFinite(row) ? row : first),
    bottom: onScreen(Math.max(...shown.map((frame) => frame.y + frame.h))),
  };
};

/** The `boxes` of a section on those `frames` that are of `device`, or on all of them where none of that device shows it. */
export const deviceBoxesOf = <T extends { frameId: string }>(
  boxes: readonly T[],
  { frames, device }: { frames: readonly CanvasFrame[]; device: FrameDevice },
) => {
  const shown = frames.filter(({ id }) => boxes.some(({ frameId }) => frameId === id));
  const ids = new Set(onDeviceOrAll(shown, device).map(({ id }) => id));

  return boxes.filter(({ frameId }) => ids.has(frameId));
};
