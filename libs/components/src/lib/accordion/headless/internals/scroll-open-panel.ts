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

export const scrollOpenPanel = ({ accordion, header, panel, reducedMotion }: ScrollOpenPanelOptions) => {
  const { element, top } = findVerticalScroller(accordion);
  const viewportBottom = top + element.clientHeight;
  const panelOverflow = panel.getBoundingClientRect().bottom - viewportBottom;
  const headerLimit = Math.floor(element.scrollTop + header.getBoundingClientRect().top - top);
  const target = Math.min(element.scrollTop + panelOverflow, headerLimit);

  if (target > element.scrollTop) {
    element.scrollTo({ top: target, behavior: reducedMotion ? 'instant' : 'smooth' });
  }
};
