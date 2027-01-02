/* eslint-disable ethlete/no-dom-query -- a page's pinned elements are the agent's own markup; no Angular query sees them */
import { coversOf, PinnedBand, SectionReach } from '../app/canvas-layout';

const scrollsItself = (element: Element) => !/^(?:visible|clip)$/u.test(getComputedStyle(element).overflowY);

const isInInnerScroller = (element: Element, scroller: Element) => {
  for (let parent = element.parentElement; parent && parent !== scroller; parent = parent.parentElement) {
    if (scrollsItself(parent)) return true;
  }

  return false;
};

const isDrawn = ({ visibility, opacity, zIndex }: CSSStyleDeclaration) =>
  visibility === 'visible' && opacity !== '0' && !(Number(zIndex) < 0);

type Pinned = { element: HTMLElement; bandFor: (section: HTMLElement) => PinnedBand | null };

const pinnedOf = (scroller: HTMLElement, scale: number): Pinned[] => {
  const screen = scroller.getBoundingClientRect();

  return [...scroller.querySelectorAll<HTMLElement>('*')].flatMap((element): Pinned[] => {
    const style = getComputedStyle(element);
    const { position } = style;
    if ((position !== 'fixed' && position !== 'sticky') || !isDrawn(style)) return [];
    const rect = element.getBoundingClientRect();
    const size = { width: rect.width / scale, height: rect.height / scale };
    if (!size.width || !size.height) return [];

    if (position === 'fixed') {
      if (element.offsetParent && scroller.contains(element.offsetParent)) return [];
      const band = { ...size, top: (rect.top - screen.top) / scale };

      return [{ element, bandFor: () => band }];
    }

    const parent = element.parentElement?.getBoundingClientRect();
    if (!parent || isInInnerScroller(element, scroller)) return [];
    const top = parseFloat(style.top);
    const bottom = parseFloat(style.bottom);

    return [
      {
        element,
        bandFor: (section) => {
          const { top: sectionTop, bottom: sectionBottom } = section.getBoundingClientRect();
          const isBefore = !!(element.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING);
          if (!Number.isNaN(top) && isBefore && parent.bottom > sectionTop) return { ...size, top };
          if (!Number.isNaN(bottom) && !isBefore && parent.top < sectionBottom) {
            return { ...size, top: scroller.clientHeight - bottom - size.height };
          }

          return null;
        },
      },
    ];
  });
};

/** Where each section stands in the page that `scroller` scrolls, and how much of the screen other pinned elements cover there; null when the page fits its frame. */
export const sectionReachIn = (scroller: HTMLElement, sections: readonly (readonly [string, HTMLElement])[]) => {
  const screen = scroller.getBoundingClientRect();
  const scale = scroller.offsetWidth ? screen.width / scroller.offsetWidth : 0;
  if (!scale || scroller.scrollHeight <= scroller.clientHeight) return null;
  const pinned = pinnedOf(scroller, scale);

  return Object.fromEntries(
    sections.map(([id, section]): [string, SectionReach] => {
      const rect = section.getBoundingClientRect();
      const bands = pinned.flatMap(({ element, bandFor }) => {
        const band = element.contains(section) || section.contains(element) ? null : bandFor(section);

        return band ? [band] : [];
      });

      return [
        id,
        {
          top: (rect.top - screen.top) / scale + scroller.scrollTop,
          height: rect.height / scale,
          ...coversOf(bands, { width: scroller.clientWidth, height: scroller.clientHeight }),
        },
      ];
    }),
  );
};

/** The element of `root` that is drawn on top at `point`. */
export const elementAtIn = (root: Element, point: { x: number; y: number }) =>
  root.ownerDocument.elementsFromPoint(point.x, point.y).find((one) => one !== root && root.contains(one));

/** Whether `element` stands whole in what the pinned elements leave free of the screen of `scroller`, or fills it. */
export const isInViewOf = (scroller: HTMLElement, element: HTMLElement) => {
  if (!element.getBoundingClientRect().height) return false;
  const at = sectionReachIn(scroller, [['', element]])?.[''];
  if (!at) return true;
  const from = scroller.scrollTop + at.coverTop;
  const to = scroller.scrollTop + scroller.clientHeight - at.coverBottom;
  const [top, bottom] = [at.top, at.top + at.height];

  return (top > from - 1 && bottom < to + 1) || (top < from + 1 && bottom > to - 1);
};
