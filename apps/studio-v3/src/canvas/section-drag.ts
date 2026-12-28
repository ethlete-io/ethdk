import { animationFrames, fromEvent, Subscription, tap } from 'rxjs';
import { RowSpace } from '../app/canvas-messages';
import { heldStyle, liftPiece } from './lifted-piece';
import { holdPointer } from './pointer-hold';
import { zoomOf } from './popover-carrier';
import { keepMovesQuiet } from './quiet-moves';
import { nearestPlace, piecesIn, Point, readPlaces, siblingOrder } from './sibling-places';

const EDGE = 64;
const EDGE_SPEED = 1500;
/** An edge the drag began at scrolls only once the pointer moved this far towards it. */
const EDGE_INTENT = 12;
const STIFFNESS = 26;
const LONGEST_FRAME_MS = 50;

export type SectionDrop = {
  from: number;
  to: number;
  space: RowSpace | null;
  putBack: () => void;
};

export type SectionDragOptions = {
  piece: HTMLElement;
  pointer: { id: number; x: number; y: number };
  /** Moves the content of the canvas by px of the window. */
  panBy: (by: Point) => void;
  dropped: (drop: SectionDrop) => void;
  cancelled?: () => void;
  /** The piece lies still in the page, whatever ended its way there. */
  ended: () => void;
};

type Offset = Point & { vx: number; vy: number };
type Glide = Offset & { style: ReturnType<typeof heldStyle> };

let endRunning: (() => void) | null = null;

/** Critically damped, exact for any frame length. */
const ease = (offset: Offset, seconds: number) => {
  const fade = Math.exp(-STIFFNESS * seconds);
  for (const [at, speed] of [
    ['x', 'vx'],
    ['y', 'vy'],
  ] as const) {
    const pull = offset[speed] + STIFFNESS * offset[at];
    [offset[at], offset[speed]] = [
      (offset[at] + pull * seconds) * fade,
      (offset[speed] - STIFFNESS * pull * seconds) * fade,
    ];
  }

  return Math.hypot(offset.x, offset.y) < 0.15 && Math.hypot(offset.vx, offset.vy) < 8;
};

const edgePush = ({ at, start, end }: { at: number; start: number; end: number }) => {
  const zone = Math.min(EDGE, end / 4);
  const near = at < zone ? -1 : at > end - zone ? 1 : 0;
  if (!near || (at - start) * near < EDGE_INTENT) return 0;
  const depth = Math.min(1, (near < 0 ? zone - at : at - end + zone) / zone);

  return near * depth * depth * EDGE_SPEED;
};

/** The browser paints a box at whole px of its page, before the zoom; the lifted picture has to start there too, or its text shifts. */
const paintedAt = (at: number, { start, scale }: { start: number; scale: number }) =>
  start + Math.round((at - start) / scale) * scale;

/** Drags `piece` among its siblings until the pointer lets go; the order in the page changes, its source does not. Null if the piece has no sibling to change places with. */
export const startSectionDrag = ({ piece, pointer, panBy, dropped, cancelled, ended }: SectionDragOptions) => {
  endRunning?.();
  const parent = piece.parentElement;
  // eslint-disable-next-line ethlete/no-dom-query -- the piece is the agent's own markup; no Angular query sees it
  const page = piece.closest<HTMLElement>('[data-frame-key]');
  const window = piece.ownerDocument.defaultView;
  const pieces = parent ? piecesIn(parent) : [];
  if (!parent || !page || !window || pieces.length < 2 || !pieces.includes(piece)) return null;

  // eslint-disable-next-line ethlete/prefer-match-media -- asked once per drag, outside an injection context
  const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const startZoom = zoomOf(page);
  const startRect = piece.getBoundingClientRect();
  /** What the page itself scales between the frame and the piece. */
  const ownScale = Math.round((startRect.width / piece.offsetWidth / startZoom) * 100) / 100;
  const grip = {
    x: (pointer.x - startRect.left) / startRect.width,
    y: (pointer.y - startRect.top) / startRect.height,
  };
  const hearAgain = keepMovesQuiet(piece);
  const order = siblingOrder(parent, piece);
  const places = readPlaces({ parent, piece, order });
  const glides = new Map<HTMLElement, Glide>();
  const offset: Offset = { x: 0, y: 0, vx: 0, vy: 0 };
  const running = new Subscription();
  let over: Point = pointer;
  let index = order.from;
  let isHeld = true;
  let last: number | null = null;

  const isInPlace = () => piece.isConnected && piece.parentElement === parent;
  /** A page the person left can stay mounted, hidden. */
  const isShown = () => isInPlace() && !page.hasAttribute('data-kept');
  const seenAt = (element: HTMLElement) => {
    const { left, top } = element.getBoundingClientRect();
    const glide = glides.get(element);

    return { x: left - (glide?.x ?? 0), y: top - (glide?.y ?? 0) };
  };
  const drawGlide = ({ x, y, style }: Glide) => {
    const scale = zoomOf(page) * ownScale;
    style.set({ translate: `${x / scale}px ${y / scale}px` });
  };
  const dropGlides = () => {
    for (const { style } of glides.values()) style.drop();
    glides.clear();
  };
  const reorder = (to: number) => {
    const others = piecesIn(parent).filter((one) => one !== piece);
    const before = others.map(seenAt);
    order.put(to);
    index = to;
    if (isCalm) return;
    others.forEach((element, at) => {
      const now = seenAt(element);
      const x = (before[at]?.x ?? now.x) - now.x;
      const y = (before[at]?.y ?? now.y) - now.y;
      if (Math.hypot(x, y) < 0.01) return;
      const glide = glides.get(element) ?? {
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        style: heldStyle(element, { frame: { translate: '0px 0px' }, composite: 'add' }),
      };
      glide.x += x;
      glide.y += y;
      glides.set(element, glide);
    });
  };

  const end = () => {
    if (running.closed) return;
    running.unsubscribe();
    lifted.drop();
    dropGlides();
    if (endRunning === stop) endRunning = null;
    ended();
  };
  const cancel = () => {
    if (!isHeld) return;
    isHeld = false;
    if (isInPlace() && index !== order.from) reorder(order.from);
    // The records of the last move are delivered after this task.
    queueMicrotask(hearAgain);
    cancelled?.();
  };
  const stop = () => {
    cancel();
    end();
  };
  const lifted = liftPiece(piece, { page, lost: stop });
  endRunning = stop;

  const follow = () => {
    const zoomed = zoomOf(page) / startZoom;
    const to = nearestPlace(places, { pointer: over, grip, parent: parent.getBoundingClientRect(), zoomed });
    if (to !== index) reorder(to);
    const rect = piece.getBoundingClientRect();
    offset.x = over.x - grip.x * rect.width - rect.left;
    offset.y = over.y - grip.y * rect.height - rect.top;
  };
  const drawPiece = () => {
    const { left, top } = piece.getBoundingClientRect();
    const around = page.getBoundingClientRect();
    const density = window.devicePixelRatio;
    const scale = zoomOf(page) * ownScale;
    lifted.moveTo({
      x: paintedAt(left, { start: around.left, scale }) + Math.round(offset.x * density) / density,
      y: paintedAt(top, { start: around.top, scale }) + Math.round(offset.y * density) / density,
      scale,
    });
  };
  const panAtEdge = (seconds: number) => {
    const { clientWidth, clientHeight } = piece.ownerDocument.documentElement;
    const x = edgePush({ at: over.x, start: pointer.x, end: clientWidth }) * seconds;
    const y = edgePush({ at: over.y, start: pointer.y, end: clientHeight }) * seconds;
    const around = parent.getBoundingClientRect();
    const roomOf = (push: number, [near, far, size]: [number, number, number]) =>
      push < 0 ? Math.min(0, Math.max(push, near - EDGE)) : Math.max(0, Math.min(push, far - size + EDGE));
    const by = {
      x: x && roomOf(x, [around.left, around.right, clientWidth]),
      y: y && roomOf(y, [around.top, around.bottom, clientHeight]),
    };
    if (by.x || by.y) panBy({ x: -by.x, y: -by.y });
  };
  const drawFrame = (now: number) => {
    const seconds = Math.min(LONGEST_FRAME_MS, last === null ? 1000 / 60 : now - last) / 1000;
    last = now;
    if (!isShown()) return stop();
    if (isHeld) {
      panAtEdge(seconds);
      follow();
    } else if (isCalm || ease(offset, seconds)) {
      Object.assign(offset, { x: 0, y: 0, vx: 0, vy: 0 });
      if (!glides.size) return end();
    }
    for (const [element, glide] of glides) {
      if (!ease(glide, seconds)) drawGlide(glide);
      else {
        glide.style.drop();
        glides.delete(element);
      }
    }
    drawPiece();
  };
  const letGo = () => {
    if (!isHeld) return;
    if (!isShown()) return stop();
    follow();
    isHeld = false;
    hearAgain();
    if (index !== order.from) {
      // The observers heard of none of the moves: this one tells them the order that stays.
      order.put(order.from);
      order.put(index);
    }
    dropped({
      from: order.from,
      to: index,
      space: order.spaceAt(index),
      putBack: () => {
        end();
        if (isInPlace()) order.put(order.from);
      },
    });
  };
  const hear = (event: Event) => {
    if (!isHeld) return false;
    if (event instanceof KeyboardEvent) {
      if (event.key !== 'Escape') return false;
      cancel();

      return true;
    }
    if (!(event instanceof PointerEvent) || event.pointerId !== pointer.id) return false;
    over = { x: event.clientX, y: event.clientY };
    if (event.type === 'pointerup') letGo();
    if (event.type === 'pointercancel') cancel();

    return true;
  };
  running.add(holdPointer(hear));
  running.add(fromEvent(window, 'blur').pipe(tap(cancel)).subscribe());
  running.add(
    animationFrames()
      .pipe(tap(({ timestamp }) => drawFrame(timestamp)))
      .subscribe(),
  );
  piece.ownerDocument.documentElement.setPointerCapture(pointer.id);

  return { cancel };
};
