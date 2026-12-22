/* eslint-disable ethlete/no-dom-query -- a page's parts are placed by the agent's own markup; no Angular query sees their host tags */
import { AngularRenderer } from '@ethlete/core';

const GROUND_ATTRIBUTE = 'data-studio-part-ground';
const HIDDEN_ATTRIBUTE = 'data-studio-part-beside';
const TEXT_HIGHLIGHT = 'studio-part-ground-text';

type Box = { left: number; top: number; right: number; bottom: number };

/** Where a part stands on its page, in px of the page, and the colours it stands on, the nearest first. */
export type PartCut = { left: number; top: number; width: number; height: number; grounds: string[] };

const isEmpty = (box: Box) => box.right - box.left < 0.5 || box.bottom - box.top < 0.5;

const within = (box: Box, clip: Box): Box => ({
  left: Math.max(box.left, clip.left),
  top: Math.max(box.top, clip.top),
  right: Math.min(box.right, clip.right),
  bottom: Math.min(box.bottom, clip.bottom),
});

const covers = (outer: Box, inner: Box) =>
  outer.left <= inner.left + 1 &&
  outer.top <= inner.top + 1 &&
  outer.right >= inner.right - 1 &&
  outer.bottom >= inner.bottom - 1;

const ancestorsIn = (host: HTMLElement, element: HTMLElement) => {
  const ancestors: HTMLElement[] = [];
  for (let current = element.parentElement; current && host.contains(current); current = current.parentElement) {
    ancestors.push(current);
  }

  return ancestors;
};

/** Whether the page shows any of `element`: a closed panel, a drawer beside the page or a slide out of view does not. */
const isShownIn = (host: HTMLElement, element: HTMLElement) => {
  const style = getComputedStyle(element);
  if (style.visibility !== 'visible') return false;
  const page = host.getBoundingClientRect();
  let shown = within(element.getBoundingClientRect(), { ...page.toJSON(), bottom: Number.POSITIVE_INFINITY });
  let position = style.position;
  for (const ancestor of ancestorsIn(host, element)) {
    if (isEmpty(shown) || position === 'fixed') break;
    const around = getComputedStyle(ancestor);
    if (position === 'absolute' && around.position === 'static') continue;
    if (around.overflowX !== 'visible' || around.overflowY !== 'visible') {
      shown = within(shown, ancestor.getBoundingClientRect());
    }
    position = around.position;
  }

  return !isEmpty(shown);
};

const groundTexts = () => {
  const known = CSS.highlights.get(TEXT_HIGHLIGHT);
  if (known) return known;
  const created = new Highlight();
  CSS.highlights.set(TEXT_HIGHLIGHT, created);

  return created;
};

/** Hides all of the page under `host` but the first shown part that `attribute` marks and the ground it stands on, without moving anything: the part keeps the box the page gives it. Null while the page shows no such part. */
export const partAloneIn = (host: HTMLElement, renderer: AngularRenderer) => {
  let ranges: Range[] = [];
  let target: HTMLElement | null = null;

  const clear = () => {
    for (const range of ranges) groundTexts().delete(range);
    ranges = [];
    target = null;
    for (const name of [GROUND_ATTRIBUTE, HIDDEN_ATTRIBUTE]) {
      for (const element of host.querySelectorAll<HTMLElement>(`[${name}]`)) renderer.removeAttribute(element, name);
    }
  };

  const show = (attribute: string) => {
    clear();
    const found = [...host.querySelectorAll<HTMLElement>(`[${attribute}]`)].find((part) => isShownIn(host, part));
    if (!found) return null;
    target = found;
    const box = found.getBoundingClientRect();
    const others = [...host.querySelectorAll<HTMLElement>('*')].filter((element) => !found.contains(element));
    // Something as large as the part and not over it lies behind it: a picture or a colour area is its ground.
    const grounds = new Set(
      others.filter(
        (element) =>
          element.contains(found) ||
          (covers(element.getBoundingClientRect(), box) && getComputedStyle(element).visibility === 'visible'),
      ),
    );
    for (const element of others) {
      renderer.setAttribute(element, grounds.has(element) ? GROUND_ATTRIBUTE : HIDDEN_ATTRIBUTE, '');
    }
    for (const node of [host, ...grounds].flatMap((element) => [...element.childNodes])) {
      if (!(node instanceof Text) || !node.data.trim()) continue;
      const range = new Range();
      range.selectNodeContents(node);
      ranges.push(range);
      groundTexts().add(range);
    }

    return found;
  };

  const cut = (): PartCut | null => {
    const origin = host.getBoundingClientRect();
    const scale = host.offsetWidth ? origin.width / host.offsetWidth : 0;
    if (!target || !scale) return null;
    const rect = target.getBoundingClientRect();
    if (isEmpty(rect)) return null;
    const left = Math.round((rect.left - origin.left) / scale);
    const top = Math.round((rect.top - origin.top) / scale);

    return {
      left,
      top,
      width: Math.round((rect.right - origin.left) / scale) - left,
      height: Math.round((rect.bottom - origin.top) / scale) - top,
      grounds: ancestorsIn(host, target).map((element) => getComputedStyle(element).backgroundColor),
    };
  };

  return { show, cut, clear };
};
