import { filter, fromEvent, merge, take } from 'rxjs';

type ScrollOpenPanelOptions = {
  accordion: HTMLElement;
  header: HTMLElement;
  panel: HTMLElement;
  reducedMotion: boolean;
};

const findVerticalScroller = (accordion: HTMLElement) => {
  const { ownerDocument } = accordion;
  const viewport = ownerDocument.scrollingElement ?? ownerDocument.documentElement;
  const view = ownerDocument.defaultView;

  for (let ancestor = accordion.parentElement; ancestor && ancestor !== viewport; ancestor = ancestor.parentElement) {
    const overflow = view?.getComputedStyle(ancestor).overflowY;
    if (
      (overflow === 'auto' || overflow === 'scroll' || overflow === 'overlay') &&
      ancestor.scrollHeight > ancestor.clientHeight
    ) {
      return { element: ancestor, top: ancestor.getBoundingClientRect().top + ancestor.clientTop };
    }
  }

  return { element: viewport, top: 0 };
};

const SCROLL_KEYS = /* @__PURE__ */ new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
  'Spacebar',
]);

export const watchUserScroll = (ownerDocument: Document) => {
  const options = { capture: true, passive: true };

  return merge(
    fromEvent(ownerDocument, 'wheel', options),
    fromEvent(ownerDocument, 'touchmove', options),
    fromEvent<KeyboardEvent>(ownerDocument, 'keydown', options).pipe(filter((event) => SCROLL_KEYS.has(event.key))),
  ).pipe(take(1));
};

export const scrollOpenPanel = ({ accordion, header, panel, reducedMotion }: ScrollOpenPanelOptions) => {
  const { element, top } = findVerticalScroller(accordion);
  const view = accordion.ownerDocument.defaultView;
  const scrollerStyle = view?.getComputedStyle(element);
  const inset = Number.parseFloat(scrollerStyle?.scrollPaddingTop ?? '') || 0;
  const visibleTop = top + inset;
  const viewportBottom = top + element.clientHeight;
  const headerRect = header.getBoundingClientRect();
  const headerTop = headerRect.top;
  const panelRect = panel.getBoundingClientRect();
  const panelStartBottom = panelRect.top + Math.min(headerRect.height, panelRect.height);

  if (headerTop >= visibleTop && panelStartBottom <= viewportBottom) return;

  const panelOverflow = panelRect.bottom - viewportBottom;
  const headerLimit = Math.floor(element.scrollTop + headerTop - visibleTop);
  const target = Math.min(element.scrollTop + panelOverflow, headerLimit);

  if (target > element.scrollTop) {
    element.scrollTo({ top: target, behavior: reducedMotion ? 'instant' : 'smooth' });
  }
};
