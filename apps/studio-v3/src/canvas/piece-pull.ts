import { signal } from '@angular/core';
import { CanvasInput, FixedOrder, PieceDrop, PieceSpace, PRESS_SLOP, RowSpace } from '../app/canvas-messages';
import { SOURCE_TEXT_ATTRIBUTE } from '../app/source-text';
import { heldStyle } from './lifted-piece';
import { isOtherSpaceIn } from './row-space';
import { SectionDrop, startSectionDrag } from './section-drag';
import { piecesIn, Point } from './sibling-places';
import { SOURCE_PLACE_ATTRIBUTE } from './source-mark';

export type PulledPiece = { frameId: string; piece: HTMLElement };
export type FixedPiece = PulledPiece & { fixed: FixedOrder };

const MAX_NAME = 60;

const nameOf = (piece: HTMLElement) =>
  (piece.dataset['name'] ?? piece.innerText).replace(/\s+/gu, ' ').trim().slice(0, MAX_NAME);

export const createPiecePull = ({
  pieceAt,
  markOf,
  send,
  moved,
  refused,
  rested,
  stays,
  held,
  freed,
}: {
  pieceAt: (point: Point) => PulledPiece | null;
  markOf: (frameId: string) => Keyframe;
  send: (input: CanvasInput) => void;
  moved: (move: PulledPiece & { id: number; text: string; row: string }) => void;
  refused: (id: number) => void;
  rested: () => void;
  stays: (piece: FixedPiece) => void;
  /** Until `freed`, a page drawn anew would take the piece from the person, or show it at its old place while the drop is written. */
  held: () => void;
  freed: () => void;
}) => {
  const heldIn = signal<string | null>(null);
  const movingIn = signal<string | null>(null);
  /** The hash alone would not do: an undo brings the old text back, and with it the old hash. */
  const outdated = new WeakSet<Element>();
  const sent = new Map<number, { drop: SectionDrop; drawn: Element[] }>();
  let pressed: (PulledPiece & { id: number; at: Point }) | null = null;
  let running: { cancel: () => void } | null = null;
  let mark: ReturnType<typeof heldStyle> | null = null;
  let lastId = 0;
  let asked: { id: number; pulled: PulledPiece } | null = null;

  const freeUnlessTaken = () => {
    if (!pressed && !movingIn() && !sent.size) freed();
  };
  const release = () => {
    running = null;
    heldIn.set(null);
    mark?.drop();
    mark = null;
    send({ type: 'piece-drag', isHeld: false });
  };
  const drawnWith = (piece: HTMLElement, text: string) => [
    // eslint-disable-next-line ethlete/no-dom-query -- the pieces are the agent's own markup; no Angular query sees them
    ...piece.ownerDocument.querySelectorAll(`[${SOURCE_TEXT_ATTRIBUTE}=${JSON.stringify(text)}]`),
  ];

  const clearSpaceOf = (
    space: RowSpace,
    { piece, pieces }: { piece: HTMLElement; pieces: readonly string[] },
  ): PieceSpace => ({
    ...space,
    isClear: space.moves.every(({ from }) => {
      const at = JSON.stringify(pieces[from.piece]);
      // eslint-disable-next-line ethlete/no-dom-query -- the pieces are the agent's own markup; no Angular query sees them
      const drawn = piece.ownerDocument.querySelectorAll(`[${SOURCE_PLACE_ATTRIBUTE}=${at}]`);

      return [...drawn].every((one) => !isOtherSpaceIn(one, from.side));
    }),
  });
  const rowOf = (piece: Element) => piece.getAttribute('data-outline-loop') ?? '';

  const take = (pulled: NonNullable<typeof pressed>) => {
    if (!pulled.piece.hasAttribute('data-set')) return start(pulled);
    stays({ frameId: pulled.frameId, piece: pulled.piece, fixed: 'server' });

    return true;
  };

  const start = ({ frameId, piece, id, at }: NonNullable<typeof pressed>) => {
    const text = piece.getAttribute(SOURCE_TEXT_ATTRIBUTE);
    if (!text || !piece.parentElement || outdated.has(piece)) return false;
    const siblings = piecesIn(piece.parentElement);
    const pieces = siblings.map((one) => one.getAttribute(SOURCE_PLACE_ATTRIBUTE) ?? '');
    const names = siblings.map(nameOf);
    const rows = siblings.map(rowOf);
    // eslint-disable-next-line ethlete/no-dom-query -- the pieces are the agent's own markup; no Angular query sees them
    const section = piece.closest<HTMLElement>('[data-section]')?.dataset['section'] ?? null;

    running = startSectionDrag({
      piece,
      pointer: { id, ...at },
      panBy: (by) => send({ type: 'pan-by', ...by }),
      cancelled: release,
      ended: () => {
        movingIn.set(null);
        freeUnlessTaken();
        rested();
      },
      dropped: (drop) => {
        release();
        const { from, to } = drop;
        if (from === to) return;
        const space = drop.space && clearSpaceOf(drop.space, { piece, pieces });
        const drawn = drawnWith(piece, text);
        for (const element of drawn) outdated.add(element);
        const dropId = ++lastId;
        sent.set(dropId, { drop, drawn });
        moved({ frameId, piece, id: dropId, text, row: rowOf(piece) && (rows[to] ?? '') });
        send({
          type: 'piece-drop',
          id: dropId,
          frameId,
          pieces,
          names,
          rows,
          text,
          from,
          to,
          space,
          section,
        } satisfies PieceDrop);
      },
    });
    if (!running) return false;
    held();
    mark = heldStyle(piece, { frame: markOf(frameId) });
    heldIn.set(frameId);
    movingIn.set(frameId);
    send({ type: 'piece-drag', isHeld: true });
    if (rowOf(piece)) {
      const from = siblings.indexOf(piece);
      asked = { id: ++lastId, pulled: { frameId, piece } };
      send({
        type: 'piece-drop',
        id: asked.id,
        frameId,
        pieces,
        names,
        rows,
        text,
        from,
        to: from,
        space: null,
        section,
      });
    }

    return true;
  };

  return {
    heldIn: heldIn.asReadonly(),
    movingIn: movingIn.asReadonly(),
    press: (event: PointerEvent) => {
      const at = { x: event.clientX, y: event.clientY };
      const pulled = event.button === 0 ? pieceAt(at) : null;
      pressed = pulled && { ...pulled, id: event.pointerId, at };
      if (pressed) held();
      else freeUnlessTaken();
    },
    forget: () => {
      pressed = null;
      freeUnlessTaken();
    },
    move: (event: PointerEvent) => {
      if (!pressed || event.pointerId !== pressed.id) return false;
      if (Math.hypot(event.clientX - pressed.at.x, event.clientY - pressed.at.y) <= PRESS_SLOP) return false;
      const isTaken = take(pressed);
      // Ordering: after the start, which ends a former drag; a page freed there would take this piece.
      pressed = null;
      freeUnlessTaken();

      return isTaken;
    },
    cancel: () => running?.cancel(),
    answered: ({ id, isWritten, fixed }: { id: number; isWritten: boolean; fixed?: FixedOrder }) => {
      if (asked?.id === id) {
        const { pulled } = asked;
        asked = null;
        if (!fixed) return;
        running?.cancel();
        stays({ ...pulled, fixed });

        return;
      }
      const answer = sent.get(id);
      sent.delete(id);
      if (answer && !isWritten) {
        for (const element of answer.drawn) outdated.delete(element);
        answer.drop.putBack();
        refused(id);
      }
      freeUnlessTaken();
    },
    /** The answers of a lost connection never come. */
    reconnected: () => {
      sent.clear();
      freeUnlessTaken();
    },
  };
};
