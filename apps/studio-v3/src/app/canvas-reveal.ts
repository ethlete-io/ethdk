// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasFrame, CanvasLayout, FrameDevice, SectionReach } from './canvas-layout.ts';
import { measuredHeightsOf, roundRowIdOf, scrollMaxOf, scrollToSectionOf } from './canvas-layout.ts';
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

/** A section the view is to show, or only its `span`. `onlyIfHidden` leaves a view alone that shows it already, `roundOnly` moves only for an open round, `nearest` moves by the shortest way that shows all of it, `readable` fits the width first where the zoom is too small to read. */
export type SectionReveal = {
  section: string;
  span?: SectionSpan;
  device: FrameDevice;
  onlyIfHidden?: boolean;
  roundOnly?: boolean;
  nearest?: boolean;
  readable?: boolean;
};

/** The round of a heading row that Studio has put in view. */
export type RoundReveal = { row: string; device: FrameDevice };

export type RevealRequest = SectionReveal | RoundReveal;

type Box = { left: number; right: number; top: number; bottom: number };
type View = { left: number; top: number; tx: number; ty: number; scale: number };

const roundFramesOf = (layout: CanvasLayout, request: RevealRequest) => {
  const variants = layout.frames.filter((frame) => frame.variant);
  if ('row' in request) {
    return variants.filter(
      ({ kind, round }) => round !== null && roundRowIdOf({ kind: kind ?? undefined, number: round }) === request.row,
    );
  }
  const open = variants.filter((frame) => frame.kind === 'section' && frame.targetId === request.section);
  const newest = Math.max(...open.map((frame) => frame.round ?? 0));

  return open.filter((frame) => (frame.round ?? 0) === newest);
};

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
  }: {
    request: RevealRequest;
    heights: Readonly<Record<string, number>>;
    sectionTops: Readonly<Record<string, Readonly<Record<string, number>>>>;
    reach: Readonly<Record<string, Readonly<Record<string, SectionReach>>>>;
    scrolls: (frame: CanvasFrame) => boolean;
  },
): RevealPlan | null => {
  const round = roundFramesOf(layout, request);
  const asked = 'row' in request ? null : request;
  if (!round.length && (!asked || asked.roundOnly)) return { kind: 'none' };

  const pages = layout.frames.filter((frame) => !frame.variant && !frame.inWork);
  const measured = pages.every(
    (frame) =>
      heights[frame.id] !== undefined &&
      (!asked || Object.keys(sectionTops[frame.id] ?? {}).length > 0) &&
      (!scrolls(frame) || reach[frame.id] !== undefined),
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

const screenSpanOf = (frame: CanvasFrame, { left, tx, scale }: View) => ({
  left: left + tx + frame.x * scale,
  right: left + tx + (frame.x + frame.w) * scale,
});

const onDeviceOrAll = (frames: readonly CanvasFrame[], device: FrameDevice) => {
  const shown = frames.filter((frame) => frame.device === device);

  return shown.length ? shown : frames;
};

export const placeScrollsOf = (frames: readonly CanvasFrame[], offsetOf: (frame: CanvasFrame) => number) =>
  Object.fromEntries(
    frames.flatMap((frame) => {
      if (!frame.place || !scrollMaxOf(frame)) return [];
      const { top, bottom } = frame.place;
      const reach = { top, height: bottom - top, coverTop: 0, coverBottom: 0 };

      return [[frame.id, scrollToSectionOf(frame, { ...reach, offset: offsetOf(frame) })]];
    }),
  );

export const placeBoxesOf = (
  frames: readonly CanvasFrame[],
  { view, device, offsetOf }: { view: View; device: FrameDevice; offsetOf: (frame: CanvasFrame) => number },
): Box[] =>
  onDeviceOrAll(frames, device).flatMap((frame) => {
    if (!frame.place) return [];
    const onScreen = (row: number) =>
      view.top + view.ty + (frame.y + Math.min(frame.h, Math.max(0, row - offsetOf(frame)))) * view.scale;

    return [{ ...screenSpanOf(frame, view), top: onScreen(frame.place.top), bottom: onScreen(frame.place.bottom) }];
  });

/** The box on screen of a round: its alternatives on `device`, from the top of their heading row. */
export const roundBoxOf = (
  layout: CanvasLayout,
  { frames, view, device }: { frames: readonly CanvasFrame[]; view: View; device: FrameDevice },
): Box => {
  const shown = onDeviceOrAll(frames, device);
  const first = Math.min(...shown.map((frame) => frame.y));
  const row = Math.max(...layout.rows.filter((entry) => entry.y <= first).map((entry) => entry.y), -Infinity);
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
