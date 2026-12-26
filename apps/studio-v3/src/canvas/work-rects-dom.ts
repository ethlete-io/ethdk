/* eslint-disable ethlete/no-dom-query -- the sections and words of a page are the agent's own markup; no Angular query sees them */
import { CanvasRect, TakenRect, WorkRect } from '../app/canvas-messages';
import { freeSectionIdOf } from './free-page-frame';
import { isDrawn } from './page-outline-dom';

const FIELDS = 'input, textarea, select';
const PICTURES = 'img, svg, canvas, video';

const isTouching = (one: CanvasRect, other: CanvasRect) =>
  one.left < other.right && one.right > other.left && one.top < other.bottom && one.bottom > other.top;

/** Where the sections `sectionIds` stand in the page under `site`, at any depth, and the words and pictures drawn over them. */
export const workRectsIn = (
  site: HTMLElement,
  { sectionIds, frameId, scale }: { sectionIds: readonly string[]; frameId: string; scale: number },
): WorkRect[] => {
  const sections = [...site.querySelectorAll('[data-section]')].filter(
    (element) => sectionIds.includes(freeSectionIdOf(element) ?? '') && element.getClientRects().length > 0,
  );
  const frame = site.closest('[data-frame-box]');
  if (!sections.length || !frame) return [];

  const origin = frame.getBoundingClientRect();
  const scroll = site.closest('[data-frame-scroll]')?.scrollTop ?? 0;
  const pinned = new Map<Element, boolean>();
  const isPinned = (element: Element): boolean => {
    const known = pinned.get(element);
    if (known !== undefined) return known;
    const { parentElement } = element;
    const answer =
      element !== site &&
      (getComputedStyle(element).position === 'fixed' || (!!parentElement && isPinned(parentElement)));
    pinned.set(element, answer);

    return answer;
  };
  const inFrame = ({ left, right, top, bottom }: DOMRect, isFixed: boolean) => {
    const shift = isFixed ? 0 : scroll;

    return {
      left: (left - origin.left) / scale,
      right: (right - origin.left) / scale,
      top: (top - origin.top) / scale + shift,
      bottom: (bottom - origin.top) / scale + shift,
    };
  };
  const taken: TakenRect[] = [];
  const take = (element: Element, { rects, isPicture }: { rects: Iterable<DOMRect>; isPicture: boolean }) => {
    if (!isDrawn(element)) return;
    const isFixed = isPinned(element);
    for (const rect of rects)
      if (rect.width && rect.height) taken.push({ ...inFrame(rect, isFixed), isPicture, isPinned: isFixed });
  };
  const words = site.ownerDocument.createTreeWalker(site, NodeFilter.SHOW_TEXT);
  const range = site.ownerDocument.createRange();
  while (words.nextNode()) {
    const { currentNode: word } = words;
    if (!word.parentElement || !word.textContent?.trim()) continue;
    range.selectNodeContents(word);
    take(word.parentElement, { rects: range.getClientRects(), isPicture: false });
  }
  for (const element of site.querySelectorAll(`${FIELDS}, ${PICTURES}`))
    take(element, { rects: element.getClientRects(), isPicture: element.matches(PICTURES) });

  return sections.map((element) => {
    const isFixed = isPinned(element);
    const box = inFrame(element.getBoundingClientRect(), isFixed);

    return {
      frameId,
      sectionId: freeSectionIdOf(element) ?? '',
      ...box,
      isPinned: isFixed,
      taken: taken.filter((one) => one.isPinned !== isFixed || isTouching(one, box)),
    };
  });
};
