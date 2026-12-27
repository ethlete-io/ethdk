/* eslint-disable ethlete/no-dom-query -- links and their targets are the agent's own markup; no Angular query sees them */
import { KbdPlatform, matchesKbdChord } from '@ethlete/components';
import { MissingPage } from '../app/missing-page';

/** A step through the prototype; `top` is where it was left in another window. */
export type ScreenVisit = { id: number; fragment: string | null; top?: number };
export type ScreenLink = { pageId: string | null; fragment: string | null };

const PAGE_ID = /^[a-z0-9][a-z0-9-]*$/u;
const LONGEST_NAME = 60;
const FIELDS = 'textarea, select, input, [contenteditable]';
const BACK_BUTTON = 3;
const FORWARD_BUTTON = 4;

const decoded = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

const fragmentTargetOf = (box: HTMLElement, fragment: string) => {
  const found = [...box.querySelectorAll<HTMLElement>(`[id=${JSON.stringify(fragment)}]`)];

  return found.find((element) => element.checkVisibility()) ?? null;
};

/** Where a click on `target` leads: another page of the product, a place on the open one, or nowhere. */
export const screenLinkOf = (
  target: Element,
  { box, pageIds, openPageId }: { box: HTMLElement; pageIds: readonly string[]; openPageId: string },
): ScreenLink | null => {
  const link = target.closest('a[href], [data-page]');
  if (!link || !box.contains(link)) return null;
  const url = URL.parse(link.getAttribute('href') ?? '', box.ownerDocument.baseURI);
  const isInside = link.hasAttribute('href') && url?.origin === box.ownerDocument.location.origin;
  const fragment = (isInside && decoded(url.hash.slice(1))) || null;
  const folder = isInside ? decoded(url.pathname.split('/').filter(Boolean).at(-1) ?? '') : '';
  const pageId = [link.getAttribute('data-page'), folder].find((id) => id && pageIds.includes(id)) ?? null;
  const isElsewhere = pageId !== null && pageId !== openPageId;
  if (isElsewhere) return { pageId, fragment: fragment === pageId ? null : fragment };
  if (fragment && fragmentTargetOf(box, fragment)) return { pageId: null, fragment };
  if (pageId) return { pageId: null, fragment: null };
  if (!fragment || !pageIds.includes(fragment)) return null;

  return { pageId: fragment === openPageId ? null : fragment, fragment: null };
};

const shownTextOf = (element: Element) => {
  const texts = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const words: string[] = [];
  while (texts.nextNode())
    if (texts.currentNode.parentElement?.checkVisibility()) words.push(texts.currentNode.nodeValue ?? '');

  return words.join(' ');
};

const linkNameOf = (link: Element) => {
  const names = [
    link.getAttribute('aria-label'),
    shownTextOf(link),
    link.querySelector('img[alt]:not([alt=""])')?.getAttribute('alt'),
    link.getAttribute('title'),
  ].map((name) => name?.replace(/\s+/gu, ' ').trim());
  const name = names.find((text) => text) ?? '';

  return name.length > LONGEST_NAME ? `${name.slice(0, LONGEST_NAME).replace(/\s+\S*$/u, '')} …` : name;
};

/** The page that a click on `target` means and the product does not have. Ask only where `screenLinkOf` finds no way. */
export const missingLinkOf = (
  target: Element,
  { box, pageIds, openPageId }: { box: HTMLElement; pageIds: readonly string[]; openPageId: string },
): MissingPage | null => {
  const link = target.closest('a[href], [data-page]');
  const id = link && box.contains(link) ? link.getAttribute('data-page') : null;
  if (!link || !id || !PAGE_ID.test(id) || id === openPageId || pageIds.includes(id)) return null;

  return {
    id,
    name: linkNameOf(link) || id,
    section: link.closest('[data-section]')?.getAttribute('data-section') ?? null,
  };
};

export const visitStepOfKeys = (event: KeyboardEvent, platform: KbdPlatform): -1 | 1 | null => {
  if (event.defaultPrevented) return null;
  if (platform !== 'apple') {
    if (matchesKbdChord(event, { keys: 'alt+arrowleft', platform })) return -1;

    return matchesKbdChord(event, { keys: 'alt+arrowright', platform }) ? 1 : null;
  }
  const [target] = event.composedPath();
  if (target instanceof Element && target.closest(FIELDS)) return null;
  if (matchesKbdChord(event, { keys: 'mod+arrowleft', platform })) return -1;

  return matchesKbdChord(event, { keys: 'mod+arrowright', platform }) ? 1 : null;
};

export const visitStepOfButton = ({ button }: MouseEvent): -1 | 1 | null =>
  button === BACK_BUTTON ? -1 : button === FORWARD_BUTTON ? 1 : null;

/** Puts the page of a screen where its visit wants it, and remembers where each visit was left. */
export const createScreenVisits = () => {
  const tops = new Map<number, number>();
  let shown: number | null = null;

  return {
    scrolled: (top: number) => {
      if (shown === null) return null;
      tops.set(shown, top);

      return { id: shown, top };
    },
    show: ({ id, fragment, top }: ScreenVisit, scroller: HTMLElement) => {
      if (shown === id) return;
      shown = id;
      const target = fragment === null ? null : fragmentTargetOf(scroller, fragment);
      const outer = scroller.getBoundingClientRect();
      const scale = outer.height / scroller.offsetHeight || 1;
      const targetTop = target
        ? scroller.scrollTop +
          (target.getBoundingClientRect().top - outer.top) / scale -
          (parseFloat(getComputedStyle(target).scrollMarginTop) || 0)
        : 0;
      scroller.scrollTop = tops.get(id) ?? top ?? targetTop;
      tops.set(id, scroller.scrollTop);
    },
  };
};
