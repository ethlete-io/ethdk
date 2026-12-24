/* eslint-disable ethlete/no-dom-query -- a page's Bausteine are placed by the agent's own markup; no Angular query sees their host tags */
import { AngularRenderer } from '@ethlete/core';

const PATH_ATTRIBUTE = 'data-studio-alone-path';
const TARGET_ATTRIBUTE = 'data-studio-alone';

export type AloneBox = { left: number; top: number; width: number; height: number };

export const isSameBox = (a: AloneBox | null, b: AloneBox | null) =>
  a === b || (!!a && !!b && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height);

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

/** Shows of the page under `host` only the Baustein that `attribute` places at `place`, or the first shown one; the rest of the page keeps its room, so the Baustein looks and measures as on the page. Null when the page shows none, then nothing of the page shows. */
export const showBausteinAlone = (
  host: HTMLElement,
  { attribute, renderer, place }: { attribute: string; renderer: AngularRenderer; place?: HTMLElement | null },
) => {
  for (const name of [PATH_ATTRIBUTE, TARGET_ATTRIBUTE]) {
    for (const element of [host, ...host.querySelectorAll<HTMLElement>(`[${name}]`)]) {
      renderer.removeAttribute(element, name);
    }
  }
  const wanted = place?.hasAttribute(attribute) && isShownIn(host, place) ? place : null;
  const target =
    wanted ??
    [...host.querySelectorAll<HTMLElement>(`[${attribute}]`)].find((element) => isShownIn(host, element)) ??
    null;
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

/** The edges of all that `element` draws within `clip`, also what stands out of its own box. */
const drawnEdgesOf = (element: Element, { clip, scale }: { clip: Edges; scale: number }): Edges => {
  const style = getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  const nothing = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  if (style.display === 'none' || style.opacity === '0') return nothing;
  const isVisible = style.visibility === 'visible';
  let edges = isVisible
    ? unionOf(nothing, overlapOf(withShadowsOf(rect, { shadows: style.boxShadow, scale }), clip))
    : nothing;
  const inner = overlapOf(clip, {
    left: style.overflowX === 'visible' ? -Infinity : rect.left,
    right: style.overflowX === 'visible' ? Infinity : rect.right,
    top: style.overflowY === 'visible' ? -Infinity : rect.top,
    bottom: style.overflowY === 'visible' ? Infinity : rect.bottom,
  });
  for (const node of element.childNodes) {
    if (node instanceof Element) edges = unionOf(edges, drawnEdgesOf(node, { clip: inner, scale }));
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

/** The box of `target` on the page under `host` in whole px, with all it draws outside its own box; null while it has none. */
export const aloneBoxOf = (host: HTMLElement, target: HTMLElement): AloneBox | null => {
  const page = host.getBoundingClientRect();
  const scale = host.offsetWidth ? page.width / host.offsetWidth : 0;
  if (!scale) return null;
  const clip = { left: page.left, right: page.right, top: -Infinity, bottom: Infinity };
  const edges = unionOf(target.getBoundingClientRect(), drawnEdgesOf(target, { clip, scale }));
  const left = Math.floor((edges.left - page.left) / scale + 0.01);
  const top = Math.floor((edges.top - page.top) / scale + 0.01);
  const width = Math.ceil((edges.right - page.left) / scale - 0.01) - left;
  const height = Math.ceil((edges.bottom - page.top) / scale - 0.01) - top;

  return width > 0 && height > 0 ? { left, top, width, height } : null;
};
