/* eslint-disable ethlete/no-dom-query -- the sections of a page are the agent's own markup; no Angular query sees them */
import { WorkRect } from '../app/canvas-messages';
import { freeSectionIdOf } from './free-page-frame';

/** Where the sections `sectionIds` stand in the page under `site`, at any depth. */
export const workRectsIn = (
  site: HTMLElement,
  { sectionIds, frameId, scale }: { sectionIds: readonly string[]; frameId: string; scale: number },
): WorkRect[] => {
  const frame = site.closest('[data-frame-box]');
  if (!frame) return [];

  const origin = frame.getBoundingClientRect();
  const scroll = site.closest('[data-frame-scroll]')?.scrollTop ?? 0;
  const isPinned = (element: Element | null): boolean =>
    !!element &&
    element !== site &&
    (getComputedStyle(element).position === 'fixed' || isPinned(element.parentElement));

  return [...site.querySelectorAll('[data-section]')].flatMap((element) => {
    const sectionId = freeSectionIdOf(element);
    if (!sectionId || !sectionIds.includes(sectionId) || !element.getClientRects().length) return [];
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const isFixed = isPinned(element);
    const shift = isFixed ? 0 : scroll;

    return [
      {
        frameId,
        sectionId,
        left: (left - origin.left) / scale,
        right: (right - origin.left) / scale,
        top: (top - origin.top) / scale + shift,
        bottom: (bottom - origin.top) / scale + shift,
        isPinned: isFixed,
      },
    ];
  });
};
