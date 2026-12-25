// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { CanvasLayout } from './canvas-layout.ts';
import { anchorYOf, labelledYOf, zoomAnchorOf } from './canvas-layout.ts';

type HoldView = { ty: number; scale: number; height: number };

/** What a view held at the middle, and where it left the view. */
export type CanvasHold = { anchor: ReturnType<typeof zoomAnchorOf>; ty: number; scale: number };

/** Whether `layout` draws a round while every other frame is measured; before that a page still loading changes the heights. */
export const drawsRoundOn = (layout: CanvasLayout, heights: Readonly<Record<string, number>>) =>
  layout.frames.some((frame) => frame.inWork) &&
  layout.frames.every((frame) => frame.inWork || heights[frame.id] !== undefined);

/** The view that keeps what is at its middle in place when `from` becomes `to`; the frame of `last` stays the held one until the view is moved. */
export const middleHoldOf = ({
  from,
  to,
  view: { ty, scale, height },
  last,
}: {
  from: CanvasLayout;
  to: CanvasLayout;
  view: HoldView;
  last: CanvasHold | null;
}): CanvasHold => {
  const middle = (height / 2 - ty) / scale;
  const unmoved = last !== null && last.ty === ty && last.scale === scale;
  const known = unmoved && from.frames.some(({ id }) => id === last.anchor?.frameId);
  const anchor = known ? last.anchor : zoomAnchorOf(from, middle);
  const before = anchorYOf(from, { anchor, fallback: middle });
  const after = anchorYOf(to, { anchor, fallback: before });

  return { anchor, ty: ty + (before - after) * scale, scale };
};

/** A heading row Studio put in view, and the view that did it. */
export type PlacedRow = { id: string; ty: number; scale: number };

/** Whether the open newest round `id` of `from` is only a closed heading on `to`; a round the person closes had a toggle before. */
export const isClosedByLanding = (id: string, { from, to }: { from: CanvasLayout; to: CanvasLayout }) => {
  const rowOn = (layout: CanvasLayout) => layout.rows.find((row) => row.id === id);

  return rowOn(from)?.toggle === null && rowOn(to)?.toggle?.open === false;
};

/** `row` with the view that keeps it in place when `from` becomes `to`; null once the view was moved, a new round closed the row or a layout lacks it. */
export const placedRowOn = (
  row: PlacedRow | null,
  { from, to, view }: { from: CanvasLayout; to: CanvasLayout; view: Pick<HoldView, 'ty' | 'scale'> },
): PlacedRow | null => {
  if (!row || row.ty !== view.ty || row.scale !== view.scale || isClosedByLanding(row.id, { from, to })) return null;
  const before = labelledYOf(from, row.id);
  const after = labelledYOf(to, row.id);

  return before === null || after === null ? null : { ...row, ty: row.ty + (before - after) * row.scale };
};

/** Whether the person moved the view by hand since they last set work going; `isOpen` from that moment, `begun`, to the landing shown, or only to the end of a turn nobody set going. */
export type HandMove = { isOpen: boolean; isMoved: boolean; begun: number; endsWithTurn: boolean };

export const NO_HAND_MOVE: HandMove = { isOpen: false, isMoved: false, begun: 0, endsWithTurn: false };

/** `move` once the canvas knows `begun` and `busy` of the open chat: a newer beginning starts fresh, a further turn of the same work does not. */
export const handMoveOnWork = (move: HandMove, { begun, busy }: { begun: number; busy: boolean }): HandMove => {
  if (begun > move.begun) return { isOpen: true, isMoved: false, begun, endsWithTurn: false };
  if (busy) return move.isOpen ? move : { ...move, isOpen: true, isMoved: false, endsWithTurn: true };

  return move.endsWithTurn && !move.isMoved ? { ...move, isOpen: false } : move;
};

export const handMoveOnMove = (move: HandMove): HandMove => (move.isOpen ? { ...move, isMoved: true } : move);

export const handMoveOnLanding = (move: HandMove): HandMove => ({ ...move, isOpen: false, isMoved: false });
