// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasFrame, CanvasLayout, FrameDevice, SectionReach } from './canvas-layout.ts';
import { measuredHeightsOf } from './canvas-layout.ts';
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

/** A section the view is to show, or only its `span`. `onlyIfHidden` leaves a view alone that shows it already, `roundOnly` moves only for an open round, `nearest` moves by the shortest way that shows all of it. */
export type RevealRequest = {
  section: string;
  span?: SectionSpan;
  device: FrameDevice;
  onlyIfHidden?: boolean;
  roundOnly?: boolean;
  nearest?: boolean;
};

type Box = { left: number; right: number; top: number; bottom: number };
type View = { left: number; top: number; tx: number; ty: number; scale: number };

const roundFramesOf = (layout: CanvasLayout, section: string) => {
  const open = layout.frames.filter((frame) => frame.variant && frame.targetId === section && frame.kind === 'section');
  const newest = Math.max(...open.map((frame) => frame.round ?? 0));

  return open.filter((frame) => (frame.round ?? 0) === newest);
};

/** What to reveal on `layout`: the newest open round of the section, else the section itself; null while the canvas has not measured the frames it takes. */
export const revealPlanOf = (
  layout: CanvasLayout,
  {
    section,
    roundOnly = false,
    heights,
    sectionTops,
    reach,
    scrolls,
  }: Omit<RevealRequest, 'device'> & {
    heights: Readonly<Record<string, number>>;
    sectionTops: Readonly<Record<string, Readonly<Record<string, number>>>>;
    reach: Readonly<Record<string, Readonly<Record<string, SectionReach>>>>;
    scrolls: (frame: CanvasFrame) => boolean;
  },
) => {
  const round = roundFramesOf(layout, section);
  if (!round.length && roundOnly) return { kind: 'none' as const };

  const pages = layout.frames.filter((frame) => !frame.variant && !frame.inWork);
  const measured = pages.every(
    (frame) =>
      heights[frame.id] !== undefined &&
      Object.keys(sectionTops[frame.id] ?? {}).length > 0 &&
      (!scrolls(frame) || reach[frame.id] !== undefined),
  );
  if (!pages.length || !measured) return null;
  if (round.length) {
    return round.every(
      (frame) => frame.inWork || (heights[frame.id] !== undefined && sectionTops[frame.id] !== undefined),
    )
      ? { kind: 'round' as const, frames: round }
      : null;
  }

  return pages.some((frame) => sectionTops[frame.id]?.[section] !== undefined) ? { kind: 'section' as const } : null;
};

const screenSpanOf = (frame: CanvasFrame, { left, tx, scale }: View) => ({
  left: left + tx + frame.x * scale,
  right: left + tx + (frame.x + frame.w) * scale,
});

const onDeviceOrAll = (frames: readonly CanvasFrame[], device: FrameDevice) => {
  const shown = frames.filter((frame) => frame.device === device);

  return shown.length ? shown : frames;
};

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

/** The `boxes` of a section that stand on a page frame of `device`, or all of them where no such page shows it. */
export const deviceBoxesOf = (
  boxes: readonly Box[],
  { layout, view, device }: { layout: CanvasLayout; view: View; device: FrameDevice },
) => {
  const spans = layout.frames
    .filter((frame) => !frame.variant && frame.device === device)
    .map((frame) => screenSpanOf(frame, view));
  const onDevice = boxes.filter((box) => {
    const middle = (box.left + box.right) / 2;

    return spans.some((span) => middle >= span.left && middle <= span.right);
  });

  return onDevice.length ? onDevice : boxes;
};
