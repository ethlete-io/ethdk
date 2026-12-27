import { AngularRenderer } from '@ethlete/core';

export type Around = 'free' | 'group' | 'flat' | 'raised' | 'relative';
type Edge = 0 | 0.5 | 1;
type Point = { x: number; y: number };

/** Where a popover stands: its point `side` (0 start, 1 end) is `offset` away from the start of `from`, in px of the page. */
export type CarriedPlace = { from: Element; offset: Point; side: { x: Edge; y: Edge } };

export const CARRIED_POPOVER = 'data-studio-carried';
export const CARRIED_TRANSITIONS = ['left', 'top', 'scale', 'rotate'];
const CARRIED_PROPERTIES = ['left', 'top', 'scale', 'rotate', 'width', 'height'];
const HOLDING_CHANGE = /transform|translate|rotate|scale|perspective|filter|contain|position/u;
const HOLDING_CONTAIN = /layout|paint|strict|content/u;
const CUTTING_CONTAIN = /paint|strict|content/u;

const isHolding = (style: CSSStyleDeclaration) =>
  [style.transform, style.translate, style.rotate, style.scale, style.perspective, style.backdropFilter].some(
    (value) => value !== 'none',
  ) ||
  HOLDING_CONTAIN.test(style.contain) ||
  style.contentVisibility === 'auto' ||
  HOLDING_CHANGE.test(style.willChange);

const isCutting = (style: CSSStyleDeclaration) =>
  style.overflowX !== 'visible' ||
  style.overflowY !== 'visible' ||
  CUTTING_CONTAIN.test(style.contain) ||
  style.contentVisibility === 'auto';

/** What has to change on an element around a popover so that it neither fades, cuts nor covers it. */
export const aroundOf = (element: HTMLElement) => {
  const style = getComputedStyle(element);
  const all = new Set<Around>();
  const holds = isHolding(style);
  const isGroup =
    style.opacity !== '1' ||
    style.filter !== 'none' ||
    style.maskImage !== 'none' ||
    style.clipPath !== 'none' ||
    style.mixBlendMode !== 'normal';
  if (isGroup) all.add('group');
  if (style.isolation !== 'auto' || (style.willChange !== 'auto' && !holds)) all.add('flat');
  if (holds || style.zIndex !== 'auto' || style.position === 'fixed' || style.position === 'sticky') all.add('raised');
  if ((holds || style.filter !== 'none') && style.position === 'static') all.add('relative');

  return { all, holds };
};

export const zoomOf = (box: HTMLElement) => box.getBoundingClientRect().width / box.offsetWidth;

const numbersOf = (value: string) => value.split(' ').map((part) => parseFloat(part));

/** How everything from `carrier` up to `page` turns and scales what it carries. */
const turnOf = (carrier: Element, page: HTMLElement) => {
  let turn = new DOMMatrix();
  for (let element: Element | null = carrier; element && element !== page; element = element.parentElement) {
    const { rotate, scale, transform } = getComputedStyle(element);
    const own = new DOMMatrix(rotate === 'none' ? '' : `rotate(${rotate})`);
    const [x = 1, y = x] = scale === 'none' ? [] : numbersOf(scale);
    turn = own.scale(x, y).multiply(new DOMMatrix(transform)).multiply(turn);
  }

  return new DOMMatrix([turn.a, turn.b, turn.c, turn.d, 0, 0]);
};

const isFlat = ({ a, b, c, d }: DOMMatrix) => Math.abs(a - 1) + Math.abs(b) + Math.abs(c) + Math.abs(d - 1) < 0.0001;

/** The element of the page that holds `popover` as its containing block. */
const carrierOf = (popover: HTMLElement, page: HTMLElement) => {
  const carrier = popover.offsetParent;

  return carrier instanceof HTMLElement && carrier !== page && page.contains(carrier) ? carrier : null;
};

export const isCarriedIn = (popover: HTMLElement, page: HTMLElement) => !!carrierOf(popover, page);

/** `scale` and `rotate` can undo no skew and no perspective, and are free only if the page sets none on the popover. */
const canUndo = ({ popover, carrier, page }: { popover: HTMLElement; carrier: HTMLElement; page: HTMLElement }) => {
  for (let element: Element | null = carrier; element && element !== page; element = element.parentElement) {
    const { transform, rotate, perspective } = getComputedStyle(element);
    if (transform.startsWith('matrix3d') || /[xyz]|\d \d/u.test(rotate) || perspective !== 'none') return false;
  }
  const turn = turnOf(carrier, page);
  if (isFlat(turn)) return true;
  const { translate, rotate, scale } = getComputedStyle(popover);
  const isStraight = Math.abs(turn.a * turn.c + turn.b * turn.d) < 0.0001;

  return isStraight && turn.a * turn.d !== turn.b * turn.c && [translate, rotate, scale].every((own) => own === 'none');
};

/** The elements around `popover` that cannot carry it: they would cut it, or their matrix cannot be undone on it. */
export const unfitCarriers = ({
  popover,
  page,
  path,
  place,
}: {
  popover: HTMLElement;
  page: HTMLElement;
  path: readonly HTMLElement[];
  place: DOMRect;
}): readonly HTMLElement[] => {
  const carrier = carrierOf(popover, page);
  if (!carrier) return [];
  if (!canUndo({ popover, carrier, page })) return path;
  const isCut = path.map((element, index) => {
    if (index < path.indexOf(carrier) || !isCutting(getComputedStyle(element))) return false;
    const { left, top, right, bottom } = element.getBoundingClientRect();

    return place.left < left - 1 || place.top < top - 1 || place.right > right + 1 || place.bottom > bottom + 1;
  });

  return path.slice(0, isCut.lastIndexOf(true) + 1);
};

const nearestEdges = (own: [number, number], anchor: [number, number]) => {
  const at = ([start, end]: [number, number], edge: Edge) => start + (end - start) * edge;
  const pairs: [Edge, Edge][] = [
    [0, 0],
    [1, 1],
    [0, 1],
    [1, 0],
    [0.5, 0.5],
  ];
  const farOf = ([side, edge]: [Edge, Edge]) => Math.abs(at(own, side) - at(anchor, edge));

  return pairs.reduce((best, pair) => (farOf(pair) < farOf(best) - 0.5 ? pair : best));
};

/** `read` is where the popover stands while nothing carries it, `readAnchor` where its anchor stands then. */
export const placeAtAnchor = ({
  read,
  readAnchor,
  anchor,
  zoom,
}: {
  read: DOMRect;
  readAnchor: DOMRect;
  anchor: Element;
  zoom: number;
}): { place: CarriedPlace; rect: DOMRect } => {
  const now = anchor.getBoundingClientRect();
  const [sideX, edgeX] = nearestEdges([read.left, read.right], [readAnchor.left, readAnchor.right]);
  const [sideY, edgeY] = nearestEdges([read.top, read.bottom], [readAnchor.top, readAnchor.bottom]);
  const x = read.x + now.x - readAnchor.x + (now.width - readAnchor.width) * edgeX;
  const y = read.y + now.y - readAnchor.y + (now.height - readAnchor.height) * edgeY;
  const offset = { x: (x + read.width * sideX - now.x) / zoom, y: (y + read.height * sideY - now.y) / zoom };

  return {
    place: { from: anchor, offset, side: { x: sideX, y: sideY } },
    rect: new DOMRect(x, y, read.width, read.height),
  };
};

const sideOf = (placeSelf: string | undefined): Edge => (placeSelf === 'end' ? 1 : placeSelf === 'center' ? 0.5 : 0);

export const placeOnScreen = ({
  read,
  from,
  placeSelf,
  zoom,
}: {
  read: DOMRect;
  from: Element;
  placeSelf: string;
  zoom: number;
}): { place: CarriedPlace; rect: DOMRect } => {
  const { x, y } = from.getBoundingClientRect();
  const [block, inline] = placeSelf.split(' ');
  const side = { x: sideOf(inline), y: sideOf(block) };
  const offset = {
    x: (read.x + read.width * side.x - x) / zoom,
    y: (read.y + read.height * side.y - y) / zoom,
  };

  return { place: { from, offset, side }, rect: read };
};

export const ANCHOR_AWAY = 'data-studio-anchor-away';

/** Lets an empty element be the anchor of the popover at `place`, where `anchor` itself does not stand right now. */
export const standInFor = (
  renderer: AngularRenderer,
  { anchor, name, place, box }: { anchor: Element; name: string | null; place: DOMRect; box: HTMLElement },
) => {
  const zoom = zoomOf(box);
  const standIn = renderer.createElement('studio-anchor' as 'div');
  const [width, height] = [place.width / zoom, place.height / zoom].map((size) => `${size}px`);
  renderer.setStyle(standIn, { position: 'fixed', top: '0', left: '0', width, height, visibility: 'hidden' });
  renderer.setCssProperty(standIn, 'anchor-name', ['--studio-source', ...(name ? [name] : [])].join(', '));
  // Order: a popover finds only an anchor that comes before it in the frame.
  box.prepend(standIn);
  renderer.setAttribute(anchor, ANCHOR_AWAY, '');
  const start = standIn.getBoundingClientRect();
  renderer.setStyle(standIn, { left: `${(place.x - start.x) / zoom}px`, top: `${(place.y - start.y) / zoom}px` });

  return () => {
    renderer.removeAttribute(anchor, ANCHOR_AWAY);
    standIn.remove();
  };
};

const INTRINSIC = /^(?:auto|fit-content|max-content)$/u;

/** A size that depends on the containing block is held in px; one that comes from the content still follows it. */
export const holdSize = (renderer: AngularRenderer, popover: HTMLElement) => {
  const held: string[] = [];
  for (const name of ['width', 'height'] as const) {
    const style = popover.computedStyleMap();
    const own = ['', 'min-', 'max-'].map((limit) => style.get(`${limit}${name}`)?.toString() ?? '');
    const read = getComputedStyle(popover)[name];
    const isRelative = own.some((value) => /%|stretch|fill/u.test(value));
    if (!isRelative && !INTRINSIC.test(own[0] ?? '')) continue;
    if (!isRelative && name === 'height') continue;
    if (!isRelative) {
      renderer.setStyle(popover, { width: 'max-content' });
      const isWhole = Math.abs(parseFloat(getComputedStyle(popover).width) - parseFloat(read)) < 0.1;
      renderer.setStyle(popover, { width: null });
      if (isWhole) {
        held.push('content');
        continue;
      }
    }
    renderer.setCssProperty(popover, `--studio-carried-${name}`, read);
    held.push(name);
  }

  return held;
};

/** Lets `popover` stand at `place`, whatever its ancestors do to it. */
export const carryPopover = (
  renderer: AngularRenderer,
  { popover, page, box, place }: { popover: HTMLElement; page: HTMLElement; box: HTMLElement; place: CarriedPlace },
) => {
  const carrier = popover.offsetParent;
  if (!(carrier instanceof HTMLElement) || !place.from.getClientRects().length) return false;
  const zoom = zoomOf(box);
  const from = place.from.getBoundingClientRect();
  const { offsetWidth, offsetHeight } = popover;
  const style = getComputedStyle(popover);
  const [originX = 0, originY = 0] = numbersOf(style.transformOrigin);
  const back = page.contains(carrier) ? turnOf(carrier, page).inverse() : new DOMMatrix();
  const around = carrier.getBoundingClientRect();
  const wanted = {
    x: from.x + zoom * (place.offset.x - offsetWidth * place.side.x + originX),
    y: from.y + zoom * (place.offset.y - offsetHeight * place.side.y + originY),
  };
  // The middle of a turned element is the middle of its bounding box; no other point of it can be read.
  const fromMiddle = back.transformPoint({
    x: (wanted.x - around.x - around.width / 2) / zoom,
    y: (wanted.y - around.y - around.height / 2) / zoom,
  });
  const left = fromMiddle.x + carrier.offsetWidth / 2 - carrier.clientLeft + carrier.scrollLeft - originX;
  const top = fromMiddle.y + carrier.offsetHeight / 2 - carrier.clientTop + carrier.scrollTop - originY;
  const width = Math.hypot(back.a, back.b);
  const isTurned = !isFlat(back);
  const values = {
    left: `${left.toFixed(2)}px`,
    top: `${top.toFixed(2)}px`,
    scale: isTurned ? `${width.toFixed(5)} ${((back.a * back.d - back.b * back.c) / width).toFixed(5)}` : null,
    rotate: isTurned ? `${Math.atan2(back.b, back.a).toFixed(5)}rad` : null,
  };
  const changed = Object.entries(values).filter(
    ([name, value]) => popover.style.getPropertyValue(`--studio-carried-${name}`) !== (value ?? ''),
  );
  for (const [name, value] of changed) renderer.setCssProperty(popover, `--studio-carried-${name}`, value);

  return changed.length > 0;
};

export const dropCarried = (renderer: AngularRenderer, popover: HTMLElement) => {
  renderer.removeAttribute(popover, CARRIED_POPOVER);
  for (const name of CARRIED_PROPERTIES) renderer.setCssProperty(popover, `--studio-carried-${name}`, null);
};
