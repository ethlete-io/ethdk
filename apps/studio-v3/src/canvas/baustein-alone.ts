/* eslint-disable ethlete/no-dom-query -- a page's Bausteine are placed by the agent's own markup; no Angular query sees their host tags */
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { AngularRenderer } from '@ethlete/core';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { SourcePlace } from './source-mark.ts';
import { elementsAtPath } from './source-place.ts';

/** What a frame shows alone: the attribute that places a Baustein, or the paths of the places to try in order. */
export type AloneTarget = string | readonly (readonly SourcePlace[])[];

const PATH_ATTRIBUTE = 'data-studio-alone-path';
const TARGET_ATTRIBUTE = 'data-studio-alone';
const SEEK_ATTRIBUTE = 'data-studio-alone-seek';

/** `clip` cuts the whole px of the box back to the edges of what it holds. */
export type AloneBox = { left: number; top: number; width: number; height: number; clip?: string };

export const isSameBox = (a: AloneBox | null, b: AloneBox | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.left === b.left &&
    a.top === b.top &&
    a.width === b.width &&
    a.height === b.height &&
    a.clip === b.clip);

type Edges = { left: number; top: number; right: number; bottom: number };

const isShownIn = (host: HTMLElement, element: HTMLElement) => {
  for (let current: HTMLElement | null = element; current && current !== host; current = current.parentElement) {
    if (getComputedStyle(current).display === 'none') return false;
  }

  return true;
};

const ancestorsIn = (host: HTMLElement, element: HTMLElement) => {
  const ancestors: HTMLElement[] = [];
  for (let current = element.parentElement; current && current !== host; current = current.parentElement) {
    ancestors.push(current);
  }

  return ancestors;
};

const isClippedAway = (element: HTMLElement) => {
  const { display, overflowX, overflowY } = getComputedStyle(element);
  if (display === 'inline' || display === 'contents') return false;

  return (overflowX !== 'visible' && !element.clientWidth) || (overflowY !== 'visible' && !element.clientHeight);
};

const isVisible = (element: Element) => element.checkVisibility({ visibilityProperty: true });

/** Whether `element` can be seen on the page under `host`: it has a size, and nothing around it hides it or leaves it no room. An opacity of 0 does not count, an entry animation starts there. */
const isSeenIn = (host: HTMLElement, { element, isDrawnOnly }: { element: HTMLElement; isDrawnOnly: boolean }) => {
  if (!isShownIn(host, element)) return false;
  if (!host.offsetWidth || !isVisible(host)) return true;
  const ancestors = ancestorsIn(host, element);
  if (ancestors.some(isClippedAway) || !aloneBoxOf(host, { target: element, isDrawnOnly })) return false;
  const boxed = [element, ...ancestors].find((one) => getComputedStyle(one).display !== 'contents') ?? host;

  return isVisible(boxed) || [...element.querySelectorAll('*')].some(isVisible);
};

/** The first element with `attribute` to be seen on the page under `host`. */
export const firstSeenIn = (host: HTMLElement, attribute: string) =>
  [...host.querySelectorAll<HTMLElement>(`[${attribute}]`)].find((element) =>
    isSeenIn(host, { element, isDrawnOnly: false }),
  ) ?? null;

/** Shows of the page under `host` only the Baustein `alone` places at `place`, or the first element to be seen of `alone`; the rest of the page keeps its room, so the element looks and measures as on the page. Null when the page shows none, then nothing of the page shows. */
export const showBausteinAlone = (
  host: HTMLElement,
  { alone, renderer, place }: { alone: AloneTarget; renderer: AngularRenderer; place?: HTMLElement | null },
) => {
  if (!host.querySelector(`[${TARGET_ATTRIBUTE}]`)) renderer.setAttribute(host, SEEK_ATTRIBUTE, '');
  for (const name of [PATH_ATTRIBUTE, TARGET_ATTRIBUTE]) {
    for (const element of [host, ...host.querySelectorAll<HTMLElement>(`[${name}]`)]) {
      renderer.removeAttribute(element, name);
    }
  }
  const isSeen = (element: HTMLElement) => isSeenIn(host, { element, isDrawnOnly: typeof alone !== 'string' });
  const wanted = typeof alone === 'string' && place?.hasAttribute(alone) && isSeen(place) ? place : null;
  const found =
    typeof alone === 'string'
      ? [...host.querySelectorAll<HTMLElement>(`[${alone}]`)]
      : alone.flatMap((path) => elementsAtPath(host, path));
  const target = wanted ?? found.find(isSeen) ?? null;
  renderer.removeAttribute(host, SEEK_ATTRIBUTE);
  renderer.setAttribute(host, PATH_ATTRIBUTE, '');
  if (!target) return null;
  renderer.setAttribute(target, TARGET_ATTRIBUTE, '');
  for (const ancestor of ancestorsIn(host, target)) {
    renderer.setAttribute(ancestor, PATH_ATTRIBUTE, '');
    for (const node of ancestor.childNodes) {
      if (node instanceof Text && node.data.trim()) node.data = '';
    }
  }

  return target;
};

const overlapOf = (a: Edges, b: Edges): Edges => ({
  left: Math.max(a.left, b.left),
  top: Math.max(a.top, b.top),
  right: Math.min(a.right, b.right),
  bottom: Math.min(a.bottom, b.bottom),
});

const unionOf = (a: Edges, b: Edges): Edges =>
  b.right <= b.left || b.bottom <= b.top
    ? a
    : {
        left: Math.min(a.left, b.left),
        top: Math.min(a.top, b.top),
        right: Math.max(a.right, b.right),
        bottom: Math.max(a.bottom, b.bottom),
      };

const backgroundOf = (element: HTMLElement) => {
  const style = getComputedStyle(element);

  return {
    'background-color': style.backgroundColor,
    'background-image': style.backgroundImage,
    'background-size': style.backgroundSize,
    'background-position': style.backgroundPosition,
    'background-repeat': style.backgroundRepeat,
  };
};

const NO_SHADOW = /^rgba\(0, 0, 0, 0\)|inset/u;

const withShadowsOf = (rect: Edges, { shadows, scale }: { shadows: string; scale: number }) =>
  shadows === 'none'
    ? rect
    : shadows
        .split(/,\s*(?![^(]*\))/u)
        .filter((shadow) => !NO_SHADOW.test(shadow))
        .map((shadow) => (shadow.match(/-?[\d.]+(?=px)/gu) ?? []).map((length) => Number(length) * scale))
        .reduce((edges, [x = 0, y = 0, blur = 0, spread = 0]) => {
          const reach = blur + spread;

          return unionOf(edges, {
            left: rect.left + x - reach,
            top: rect.top + y - reach,
            right: rect.right + x + reach,
            bottom: rect.bottom + y + reach,
          });
        }, rect);

const TRANSPARENT = /^(?:transparent|rgba\(.*, 0\)|.*\/ 0\))$/u;

const DRAWS_ITSELF =
  'img, svg, canvas, video, iframe, object, embed, input, textarea, select, progress, meter, button, a[href], [tabindex]:not([tabindex^="-"]), [role="button"], [role="link"]';

const SIDES = ['Top', 'Right', 'Bottom', 'Left'] as const;

const paintsOrPresses = (element: Element, style: CSSStyleDeclaration) =>
  element.matches(DRAWS_ITSELF) ||
  !TRANSPARENT.test(style.backgroundColor) ||
  style.backgroundImage !== 'none' ||
  style.boxShadow !== 'none' ||
  (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) ||
  SIDES.some((side) => parseFloat(style[`border${side}Width`]) > 0 && !TRANSPARENT.test(style[`border${side}Color`])) ||
  ['::before', '::after'].some((pseudo) => !['none', 'normal'].includes(getComputedStyle(element, pseudo).content));

/** The edges of all that `element` draws within `clip`, also what stands out of its own box. With `isDrawnOnly` a box counts only when it paints or can be pressed. */
export const drawnEdgesOf = (
  element: Element,
  {
    clip,
    scale,
    isDrawnOnly,
    hasShadows = true,
  }: { clip: Edges; scale: number; isDrawnOnly: boolean; hasShadows?: boolean },
): Edges => {
  const style = getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  const nothing = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  if (style.display === 'none' || style.opacity === '0') return nothing;
  const isVisible = style.visibility === 'visible';
  let edges =
    isVisible && (!isDrawnOnly || paintsOrPresses(element, style))
      ? unionOf(
          nothing,
          overlapOf(withShadowsOf(rect, { shadows: hasShadows ? style.boxShadow : 'none', scale }), clip),
        )
      : nothing;
  const inner = overlapOf(clip, {
    left: style.overflowX === 'visible' ? -Infinity : rect.left,
    right: style.overflowX === 'visible' ? Infinity : rect.right,
    top: style.overflowY === 'visible' ? -Infinity : rect.top,
    bottom: style.overflowY === 'visible' ? Infinity : rect.bottom,
  });
  for (const node of element.childNodes) {
    if (node instanceof Element)
      edges = unionOf(edges, drawnEdgesOf(node, { clip: inner, scale, isDrawnOnly, hasShadows }));
    if (!isVisible || !(node instanceof Text) || !node.data.trim()) continue;
    const range = element.ownerDocument.createRange();
    range.selectNodeContents(node);
    edges = unionOf(edges, overlapOf(range.getBoundingClientRect(), inner));
  }

  return edges;
};

/** The elements whose size decides the box of `target` on the page under `host`. */
export const aloneBoxPartsOf = (host: HTMLElement, target: HTMLElement | null) =>
  target ? [host, target, ...target.querySelectorAll('*')] : [host];

/** The box of `target` on the page under `host` in whole px, with all it draws outside its own box; null while it has none. With `isDrawnOnly` the room around what it draws is left out. A page cuts what stands out at its sides, a drawing (`isDrawing`) does not. */
export const aloneBoxOf = (
  host: HTMLElement,
  { target, isDrawnOnly, isDrawing = false }: { target: HTMLElement; isDrawnOnly: boolean; isDrawing?: boolean },
): AloneBox | null => {
  const page = host.getBoundingClientRect();
  const scale = host.offsetWidth ? page.width / host.offsetWidth : 0;
  if (!scale) return null;
  const [from, to] = isDrawing ? [-Infinity, Infinity] : [page.left, page.right];
  const clip = { left: from, right: to, top: -Infinity, bottom: Infinity };
  const drawn = drawnEdgesOf(target, { clip, scale, isDrawnOnly });
  const edges =
    isDrawnOnly && drawn.right > drawn.left && drawn.bottom > drawn.top
      ? drawn
      : unionOf(target.getBoundingClientRect(), drawn);
  const [x, y] = [(edges.left - page.left) / scale, (edges.top - page.top) / scale];
  const [right, bottom] = [(edges.right - page.left) / scale, (edges.bottom - page.top) / scale];
  const left = Math.floor(x + 0.01);
  const top = Math.floor(y + 0.01);
  const width = Math.ceil(right - 0.01) - left;
  const height = Math.ceil(bottom - 0.01) - top;
  if (width <= 0 || height <= 0) return null;
  const cuts = [y - top, left + width - right, top + height - bottom, x - left].map((cut) => Math.max(0, cut));
  if (isDrawnOnly || cuts.every((cut) => cut <= 0.01)) return { left, top, width, height };

  return { left, top, width, height, clip: `inset(${cuts.map((cut) => `${cut.toFixed(2)}px`).join(' ')})` };
};

const DRAWING_MARGIN = 24;
const PLACE_ATTRIBUTE = 'data-drawing-place';
export const EVERYWHERE: Edges = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };

const usesIn = (drawing: HTMLElement, attribute: string) =>
  drawing.hasAttribute(attribute) ? [drawing] : [...drawing.querySelectorAll<HTMLElement>(`[${attribute}]`)];

/** The use of `attribute` that stands for `drawing`: the one at rest in a table of values, else the first. */
export const shownUseIn = (drawing: HTMLElement, attribute: string) => {
  const uses = usesIn(drawing, attribute);

  return uses.find((one) => one.closest('[data-use-line="rest"]')) ?? uses[0] ?? null;
};

/** The box of what `attribute` places in `drawing` on the page under `host` in whole px, with an even margin, also around the boxes in the window of what is `opened` at it; what stands around it there counts only when it places nothing to be seen. The px count from `origin`, by default the host. */
export const drawingBoxOf = (
  host: HTMLElement,
  {
    drawing,
    attribute,
    origin = host,
    opened = [],
  }: { drawing: HTMLElement; attribute: string; origin?: HTMLElement; opened?: readonly Edges[] },
): AloneBox | null => {
  const page = host.getBoundingClientRect();
  const start = origin.getBoundingClientRect();
  const scale = host.offsetWidth ? page.width / host.offsetWidth : 0;
  if (!scale) return null;
  const margin = DRAWING_MARGIN * scale;
  const boxes = usesIn(drawing, attribute).flatMap((use) => {
    const [bare, shaded] = [false, true].map((hasShadows) =>
      drawnEdgesOf(use, { clip: EVERYWHERE, scale, isDrawnOnly: false, hasShadows }),
    ) as [Edges, Edges];
    if (bare.right <= bare.left || bare.bottom <= bare.top) return [];
    const { left, top, right, bottom } = bare;

    return [
      unionOf({ left: left - margin, top: top - margin, right: right + margin, bottom: bottom + margin }, shaded),
    ];
  });
  if (!boxes.length) return aloneBoxOf(host, { target: drawing, isDrawnOnly: false, isDrawing: true });
  const titles = [...drawing.querySelectorAll('[data-use-stacked] [data-use-cell-title]')];
  for (const { top, right, bottom, left } of [...titles.map((title) => title.getBoundingClientRect()), ...opened]) {
    if (bottom > top && right > left)
      boxes.push({ left: left - margin, top: top - margin, right: right + margin, bottom: bottom + margin });
  }
  const edges = boxes.reduce(unionOf);
  if (titles.length && drawing.hasAttribute('data-use-also'))
    edges.top = Math.min(edges.top, drawing.getBoundingClientRect().top);
  const left = Math.floor((edges.left - start.left) / scale + 0.01);
  const top = Math.floor((edges.top - start.top) / scale + 0.01);

  return {
    left,
    top,
    width: Math.ceil((edges.right - start.left) / scale - 0.01) - left,
    height: Math.ceil((edges.bottom - start.top) / scale - 0.01) - top,
  };
};

/** The size of one component in the table of inputs Studio made of `drawing`, with the margin a drawing has: the one at rest, else the first. Null when it is no such table. */
export const tableUseSizeOf = (
  host: HTMLElement,
  { drawing, attribute }: { drawing: HTMLElement; attribute: string },
) => {
  const use = shownUseIn(drawing, attribute);
  const box = use?.closest('[data-use-cell]') && drawingBoxOf(host, { drawing: use, attribute, origin: use });

  return box ? { width: box.width, height: box.height } : null;
};

/** The backgrounds of `drawing` and of the page under `host` that fill the width of the screen, or of the place it was measured at, continued to all sides of `box`, the lowest first. */
export const groundsOfDrawing = (
  host: HTMLElement,
  { drawing, attribute, box }: { drawing: HTMLElement; attribute: string; box: AloneBox },
): Record<string, string>[] => {
  const page = host.getBoundingClientRect();
  const scale = host.offsetWidth ? page.width / host.offsetWidth : 0;
  const [use] = usesIn(drawing, attribute);
  if (!scale || !use) return [];

  const place = use.closest<HTMLElement>(`[${PLACE_ATTRIBUTE}]`);

  return [host, ...ancestorsIn(host, use).reverse()]
    .filter((element) => element.offsetWidth >= (place?.contains(element) ? place : host).offsetWidth)
    .map((element) => {
      const rect = element.getBoundingClientRect();
      const x = (rect.left - page.left) / scale - box.left;
      const y = (rect.top - page.top) / scale - box.top;
      const [left, top] = [Math.max(0, x), Math.max(0, y)];
      const right = Math.max(0, box.width - x - element.offsetWidth);
      const bottom = Math.max(0, box.height - y - element.offsetHeight);

      return {
        left: `${x - left}px`,
        top: `${y - top}px`,
        width: `${element.offsetWidth}px`,
        height: `${element.offsetHeight}px`,
        'border-width': `${top}px ${right}px ${bottom}px ${left}px`,
        ...backgroundOf(element),
      };
    });
};

/** The backgrounds of the page under `host`, continued to where `box` reaches beyond the page's sides, the lowest first; none while it stays within them. */
export const groundsBeyondPageOf = (host: HTMLElement, box: AloneBox): Record<string, string>[] => {
  const width = host.offsetWidth;
  const left = Math.max(0, -box.left);
  const right = Math.max(0, box.left + box.width - width);
  if (!width || (!left && !right)) return [];
  const body = host.querySelector<HTMLElement>(':scope > [data-free-body]');

  return [host, ...(body && body.offsetWidth >= width ? [body] : [])].map((element) => ({
    left: `${-box.left - left}px`,
    top: `${(element === host ? 0 : element.offsetTop) - box.top}px`,
    width: `${width}px`,
    height: `${element.offsetHeight}px`,
    'border-width': `0 ${right}px 0 ${left}px`,
    ...backgroundOf(element),
  }));
};
