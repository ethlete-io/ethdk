/* eslint-disable ethlete/no-dom-query -- what opens is the agent's own markup; no Angular query sees it */
import { rectHolds, shownRectOf } from '../app/canvas-layout';
import { templatePlacesIn } from './component-rows';
import { LocalRect } from './free-page-frame';
import { OPEN_IN_THE_FRAME } from './frame-screen';
import { pageElementKeysOf } from './opened-outline';
import { componentPlacesIn, isDrawn } from './page-outline-dom';

type Rect = ReturnType<typeof shownRectOf>;
type OpenArea = { element: HTMLElement; rect: Rect };

const PANE = '.et-overlay-runtime-pane';
const NOT_THE_AREA = `studio-backdrop, .et-overlay-runtime-backdrop, ${OPEN_IN_THE_FRAME}`;
const CLEAR = /^(?:transparent|rgba\(.*, 0\)|.* \/ 0\))$/u;

export const isPainted = (element: Element) => {
  const style = getComputedStyle(element);

  return (
    !CLEAR.test(style.backgroundColor) ||
    style.backgroundImage !== 'none' ||
    style.boxShadow !== 'none' ||
    parseFloat(style.borderTopWidth) > 0 ||
    [...element.childNodes].some((node) => node instanceof Text && node.data.trim()) ||
    element.matches('img, svg, video, canvas, input, select, textarea')
  );
};

const paintedRectsIn = (element: HTMLElement, within: HTMLElement | undefined): Rect[] => {
  if (!isDrawn(element)) return [];
  if (isPainted(element)) return [shownRectOf(element, within)];

  return [...element.children].flatMap((child) =>
    child.matches(NOT_THE_AREA) ? [] : paintedRectsIn(child as HTMLElement, within),
  );
};

/** What is open over the page in `root`, each with the box it visibly fills; what lies on top comes last. */
export const openAreasIn = (root: Element): OpenArea[] =>
  [...root.querySelectorAll<HTMLElement>(OPEN_IN_THE_FRAME)].flatMap((open) => {
    const element = open.matches('dialog') ? open : (open.querySelector<HTMLElement>(PANE) ?? open);
    const rects = paintedRectsIn(element, element.parentElement ?? undefined).filter(
      ({ left, top, right, bottom }) => right > left && bottom > top,
    );
    if (!rects.length) return [];

    return [
      {
        element,
        rect: {
          left: Math.min(...rects.map(({ left }) => left)),
          top: Math.min(...rects.map(({ top }) => top)),
          right: Math.max(...rects.map(({ right }) => right)),
          bottom: Math.max(...rects.map(({ bottom }) => bottom)),
        },
      },
    ];
  });

/** Names an open area by its place in the templates, or else by the way to it in the page: the same on every device. */
const areaKeyOf = (root: Element, { element }: OpenArea) => {
  const places = templatePlacesIn(element);
  const placed = [element, ...element.querySelectorAll('*')].find((one) => places.has(one));

  return (placed && places.get(placed)?.place) ?? pageElementKeysOf(root, element)[0] ?? 'open';
};

/** Names what is open at `point`; null as well where a component in it is hit, which carries the mark itself. */
export const openAreaKeyAt = (root: Element, point: { x: number; y: number }) => {
  const area = openAreasIn(root)
    .filter(({ rect }) => rectHolds(rect, point))
    .at(-1);
  const isOnComponent =
    !!area &&
    componentPlacesIn(area.element).some(
      ({ element }) => isDrawn(element) && rectHolds(shownRectOf(element as HTMLElement), point),
    );

  return area && !isOnComponent ? areaKeyOf(root, area) : null;
};

export const openAreaOf = (root: Element, key: string) =>
  openAreasIn(root)
    .filter((area) => areaKeyOf(root, area) === key)
    .at(-1) ?? null;

/** The areas that lie over all of `elements`. */
export const openAreasOver = (root: Element, elements: readonly Element[]) => {
  const areas = openAreasIn(root);

  return areas.slice(areas.map(({ element }) => elements.some((one) => element.contains(one))).lastIndexOf(true) + 1);
};

type Box = { left: number; top: number; right: number; bottom: number };

const without = (box: Box, hole: Box): Box[] => {
  const top = Math.max(box.top, hole.top);
  const bottom = Math.min(box.bottom, hole.bottom);
  if (top >= bottom || Math.max(box.left, hole.left) >= Math.min(box.right, hole.right)) return [box];

  return [
    { ...box, bottom: top },
    { ...box, top: bottom },
    { left: box.left, right: hole.left, top, bottom },
    { left: hole.right, right: box.right, top, bottom },
  ].filter((part) => part.right > part.left && part.bottom > part.top);
};

/** The `clip-path` that leaves of `rect` only what none of `holes` covers; null when none does. */
export const clipAround = (rect: LocalRect, holes: readonly LocalRect[]) => {
  const whole = { left: 0, top: 0, right: rect.width, bottom: rect.height };
  const free = holes.reduce<Box[]>(
    (parts, { left, top, width, height }) => {
      const hole = { left: left - rect.left, top: top - rect.top, right: 0, bottom: 0 };
      hole.right = hole.left + width;
      hole.bottom = hole.top + height;

      return parts.flatMap((part) => without(part, hole));
    },
    [whole],
  );
  if (free.length === 1 && free[0] === whole) return null;

  return `path("${free.map((one) => `M${one.left} ${one.top}H${one.right}V${one.bottom}H${one.left}Z`).join('') || 'M0 0'}")`;
};
