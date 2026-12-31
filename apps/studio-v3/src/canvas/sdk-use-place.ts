/* eslint-disable ethlete/no-dom-query -- Studio wrote this markup, no template of its own holds it */
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { AngularRenderer } from '@ethlete/core';
import { drawnEdgesOf, EVERYWHERE } from './baustein-alone.ts';

const UNPLACED = {
  position: 'relative',
  inset: 'auto',
  flex: 'none',
  'align-self': 'start',
  margin: '0',
  'min-width': '0',
  'max-width': 'none',
};

const written = new WeakMap<HTMLElement, Record<string, string | null>>();

/** The styles the markup itself gives a use, read before Studio sets its own in their place. */
const writtenStylesOf = (use: HTMLElement) => {
  const styles =
    written.get(use) ??
    Object.fromEntries(
      [...Object.keys(UNPLACED), 'width'].map((name) => [name, use.style.getPropertyValue(name) || null]),
    );
  written.set(use, styles);

  return styles;
};

const usesIn = (row: HTMLElement) => {
  const shells = [...row.querySelectorAll<HTMLElement>('[data-use-around]')];
  const use = (shells.at(-1) ?? row).querySelector<HTMLElement>(':scope > :not([data-use-title], [data-use-around])');

  return { shells, use };
};

/** Gives each use of an SDK drawing the width the elements around it leave it at `width`, then takes their room away. */
export const placeUses = (drawing: HTMLElement, { width, renderer }: { width: number; renderer: AngularRenderer }) => {
  const rows = [...drawing.querySelectorAll<HTMLElement>('[data-use-row], [data-use-cell]')].map((row) => ({
    row,
    ...usesIn(row),
  }));
  const setAll = (element: HTMLElement, styles: Record<string, string | null>) => {
    for (const [name, value] of Object.entries(styles)) renderer.setCssProperty(element, name, value);
  };
  for (const { row, shells, use } of rows) {
    if (!use || !shells.length) continue;
    setAll(row, { width: `${width}px` });
    setAll(use, writtenStylesOf(use));
    for (const shell of shells) renderer.removeAttribute(shell, 'data-drawing-around');
  }
  const given = rows.map(({ use }) => use?.offsetWidth ?? 0);
  for (const { row, shells, use } of rows) {
    if (!use || !shells.length) continue;
    for (const shell of shells) renderer.setAttribute(shell, 'data-drawing-around', '');
    setAll(row, { width: null });
    setAll(use, UNPLACED);
  }
  const natural = rows.map(({ use }) => use?.offsetWidth ?? 0);
  rows.forEach(({ use, shells }, at) => {
    const own = given[at] ?? 0;
    if (use && shells.length && own && natural[at] !== own) setAll(use, { width: `${own}px` });
  });
};

export type Opened = { pane: HTMLElement; origin: Element };
type Box = Record<(typeof SIDES)[number], number>;

/** Whether `element` has a box at all, also one without a width. */
export const isLaidOut = (element: Element) => element.getClientRects().length > 0;

type Opening = { pane: HTMLElement | null; origin: unknown };

/** Where `one` of `all` that is open comes from: its origin, or that of the pane around it. */
export const firstOriginOf = (one: Opening, all: readonly Opening[]): unknown => {
  const passed = new Set<Opening>();
  let first = one;
  while (!passed.has(first)) {
    passed.add(first);
    const { origin } = first;
    first = (origin instanceof Element && all.find(({ pane }) => pane?.contains(origin))) || first;
  }

  return first.origin;
};

/** What is open in `all` with the place it first comes from, less what comes from an element of `drawing` that is not laid out. */
export const laidOutOf = (all: readonly Opening[], drawing: HTMLElement): Opening[] =>
  all
    .map((one) => ({ pane: one.pane, origin: firstOriginOf(one, all) }))
    .filter(({ origin }) => !(origin instanceof Element && drawing.contains(origin) && !isLaidOut(origin)));

const SIDES = ['top', 'right', 'bottom', 'left'] as const;
const TITLE_GAP = 8;

/** Invariant: the inline transform is where a pane ends up. Its box is elsewhere while its enter animation runs, and an offset read then would be kept. */
const movingBy = (pane: HTMLElement) => {
  const drawn = new DOMMatrix(getComputedStyle(pane).transform);
  const placed = new DOMMatrix(pane.style.transform);

  return { x: drawn.e - placed.e, y: drawn.f - placed.f };
};

const fromOrigins = new WeakMap<HTMLElement, { at: string; offsets: Box }>();

/** Where a pane stands at its origin, also while it has not followed the last move of its origin yet. */
const boxAtOrigin = ({ pane, origin }: Opened, scale: number): Box => {
  const own = origin.getBoundingClientRect();
  const now = pane.getBoundingClientRect();
  const at = [pane.style.transform, pane.offsetWidth, pane.offsetHeight].join();
  const known = fromOrigins.get(pane);
  const boxOf = (sideOf: (side: (typeof SIDES)[number]) => number): Box => ({
    top: sideOf('top'),
    right: sideOf('right'),
    bottom: sideOf('bottom'),
    left: sideOf('left'),
  });
  const moving = movingBy(pane);
  const offsetOf = (side: (typeof SIDES)[number]) =>
    (now[side] - own[side]) / scale - (side === 'top' || side === 'bottom' ? moving.y : moving.x);
  const offsets = known?.at === at ? known.offsets : boxOf(offsetOf);
  fromOrigins.set(pane, { at, offsets });

  return boxOf((side) => own[side] + offsets[side] * scale);
};

const roomAbove = (title: HTMLElement, { boxes, scale }: { boxes: readonly Box[]; scale: number }) => {
  const covered = (title.getBoundingClientRect().bottom - Math.min(...boxes.map(({ top }) => top))) / scale;
  const room = parseFloat(getComputedStyle(title).marginBottom);

  return { room, next: Math.ceil(Math.max(TITLE_GAP, covered + room + TITLE_GAP) - 0.01) };
};

/** Where each of the opened panes in `drawing` stands at its origin, in px of the window. */
export const openedBoxesOf = (drawing: HTMLElement, opened: readonly Opened[]) => {
  const scale = drawing.getBoundingClientRect().width / drawing.offsetWidth || 1;

  return opened.map((one) => boxAtOrigin(one, scale));
};

/** Gives each row and cell of a drawing the room of what its use draws or opens beyond it, less what the margin of its use leaves free there, and has the opened panes follow when that moves a row. */
export const makeRoomFor = (
  drawing: HTMLElement,
  { opened, renderer }: { opened: readonly Opened[]; renderer: AngularRenderer },
) => {
  const scale = drawing.getBoundingClientRect().width / drawing.offsetWidth || 1;
  let isMoved = false;
  const setRoom = (element: HTMLElement, room: Record<string, string | null>) => {
    renderer.setCssProperties(element, room);
    isMoved = true;
  };
  // Order: before any row gets room. That room moves the origins after it, and a pane first read then seems to stand far from its own.
  for (const one of opened) boxAtOrigin(one, scale);
  for (const row of drawing.querySelectorAll<HTMLElement>('[data-use-row], [data-use-cell]')) {
    // Invariant: a row that is not laid out has no box, and neither has its origin. What opens from there would seem to stand beyond it on each call, and its room would grow without end.
    if (!isLaidOut(row)) continue;
    const inRow = opened.filter(({ origin }) => row.contains(origin));
    const ownTitle = row.querySelector<HTMLElement>(':scope > [data-use-title]');
    // Invariant: one of the two holds the room above a use, its title or, while that is not laid out, the row.
    const title = ownTitle && isLaidOut(ownTitle) ? ownTitle : null;
    const { use } = usesIn(row);
    const drawnNow = () =>
      use ? [drawnEdgesOf(use, { clip: EVERYWHERE, scale, isDrawnOnly: false, hasShadows: false })] : [];
    if (title) {
      if (row.style.paddingTop || row.style.marginTop) setRoom(row, { 'padding-top': null, 'margin-top': null });
      const useTop = use?.getBoundingClientRect().top ?? 0;
      const above = [
        ...inRow
          .filter((one) => boxAtOrigin(one, scale).top < one.origin.getBoundingClientRect().top)
          .map((one) => boxAtOrigin(one, scale)),
        ...drawnNow().filter(({ top }) => top < useTop),
      ];
      const { room, next } = roomAbove(title, { boxes: above, scale });
      if (above.length && Math.abs(next - room) >= 1) setRoom(title, { 'margin-bottom': `${next}px` });
      else if (!above.length && title.style.marginBottom) setRoom(title, { 'margin-bottom': null });
    }
    const own = row.getBoundingClientRect();
    const [drawn] = drawnNow();
    const style = getComputedStyle(row);
    const boxes = inRow.map((one) => boxAtOrigin(one, scale));
    for (const side of SIDES) {
      if (title && side === 'top') continue;
      const sign = side === 'top' || side === 'left' ? -1 : 1;
      const room = parseFloat(style.getPropertyValue(`padding-${side}`));
      const beyond = Math.max(
        ...[...boxes, ...(drawn ? [drawn] : [])].map((box) => (sign * (box[side] - own[side])) / scale + room),
      );
      const next = Math.ceil(Math.max(0, beyond) - 0.01);
      if (Math.abs(next - room) >= 1) setRoom(row, { [`padding-${side}`]: next ? `${next}px` : null });
      if (side === 'left' || side === 'right') continue;
      const isPastUse = !!drawn && boxes.some((box) => sign * (box[side] - drawn[side]) > 0);
      const spare = isPastUse ? Math.ceil(Math.min(0, beyond) - 0.01) : 0;
      const taken = parseFloat(row.style.getPropertyValue(`margin-${side}`)) || 0;
      if (Math.abs(spare - taken) >= 1) setRoom(row, { [`margin-${side}`]: spare ? `${spare}px` : null });
    }
  }
  // Order: after every row has its room. The SDK places a pane anew on a scroll of the window, but misses a move of its origin out of sight.
  if (isMoved && opened.length) drawing.ownerDocument.defaultView?.dispatchEvent(new Event('scroll'));
};
