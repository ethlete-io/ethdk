// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasFrame, CanvasLayout, SectionReach } from './canvas-layout.ts';

/** A section the view is to show. `onlyIfHidden` leaves a view alone that shows it already, `roundOnly` moves only for an open round. */
export type RevealRequest = { section: string; onlyIfHidden?: boolean; roundOnly?: boolean };

type Box = { left: number; right: number; top: number; bottom: number };
type View = { left: number; top: number; tx: number; ty: number; scale: number };

const roundFramesOf = (layout: CanvasLayout, section: string) => {
  const open = layout.frames.filter(
    (frame) => frame.variant && frame.targetId === section && (frame.kind === 'section' || frame.kind === 'new'),
  );
  const newest = Math.max(...open.map((frame) => frame.round ?? 0));

  return open.filter((frame) => (frame.round ?? 0) === newest);
};

/** What to reveal on `layout`: the newest open round of the section, else the section itself; null while the canvas has not measured the frames it takes. */
export const revealPlanOf = (
  layout: CanvasLayout,
  {
    section,
    roundOnly = false,
    sectionTops,
    reach,
    scrolls,
  }: RevealRequest & {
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
      Object.keys(sectionTops[frame.id] ?? {}).length > 0 && (!scrolls(frame) || reach[frame.id] !== undefined),
  );
  if (!pages.length || !measured) return null;
  if (round.length) {
    return round.every((frame) => frame.inWork || sectionTops[frame.id] !== undefined)
      ? { kind: 'round' as const, frames: round }
      : null;
  }

  return pages.some((frame) => sectionTops[frame.id]?.[section] !== undefined) ? { kind: 'section' as const } : null;
};

const screenSpanOf = (frame: CanvasFrame, { left, tx, scale }: View) => ({
  left: left + tx + frame.x * scale,
  right: left + tx + (frame.x + frame.w) * scale,
});

const desktopOrAll = (frames: readonly CanvasFrame[]) => {
  const desktop = frames.filter((frame) => frame.device === 'desktop');

  return desktop.length ? desktop : frames;
};

/** The box on screen of a round: its desktop alternatives, from the top of their heading row. */
export const roundBoxOf = (
  layout: CanvasLayout,
  { frames, view }: { frames: readonly CanvasFrame[]; view: View },
): Box => {
  const shown = desktopOrAll(frames);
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

/** The `boxes` of a section that stand on a desktop page frame, or all of them where no desktop page shows it. */
export const desktopBoxesOf = (boxes: readonly Box[], { layout, view }: { layout: CanvasLayout; view: View }) => {
  const spans = layout.frames
    .filter((frame) => !frame.variant && frame.device === 'desktop')
    .map((frame) => screenSpanOf(frame, view));
  const desktop = boxes.filter((box) => {
    const middle = (box.left + box.right) / 2;

    return spans.some((span) => middle >= span.left && middle <= span.right);
  });

  return desktop.length ? desktop : boxes;
};
