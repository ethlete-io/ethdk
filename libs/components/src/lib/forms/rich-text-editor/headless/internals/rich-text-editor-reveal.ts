type Span = { start: number; end: number };

const SCROLL_CONTAINER_OVERFLOW = /auto|scroll|hidden/;

const intersects = (target: Span, view: Span) => target.end > view.start && target.start < view.end;

const hasEdgeInside = (target: Span, view: Span) =>
  (target.start >= view.start && target.start < view.end) || (target.end > view.start && target.end <= view.end);

const distanceToCenter = (target: Span, view: Span) => {
  const isTall = target.end - target.start > (view.end - view.start) / 2;

  return (isTall ? target.end : (target.start + target.end) / 2) - (view.start + view.end) / 2;
};

const parentOf = (node: Node): Node | null =>
  (node as Partial<Element>).assignedSlot ?? node.parentNode ?? (node as Partial<ShadowRoot>).host ?? null;

const scrollContainersOf = (node: Node, view: Window) => {
  const containers: Element[] = [];

  for (let current: Node | null = node; current; current = parentOf(current)) {
    if (current.nodeType !== Node.ELEMENT_NODE || current === view.document.scrollingElement) continue;

    const { overflowX, overflowY } = view.getComputedStyle(current as Element);

    if (SCROLL_CONTAINER_OVERFLOW.test(`${overflowX} ${overflowY}`)) containers.push(current as Element);
  }

  return containers;
};

const visibleBoxOf = (container: Element) => {
  const rect = container.getBoundingClientRect();
  const top = rect.top + container.clientTop;
  const left = rect.left + container.clientLeft;

  return {
    y: { start: top, end: top + container.clientHeight },
    x: { start: left, end: left + container.clientWidth },
  };
};

const visibleBoxOfPage = (view: Window) => {
  const { visualViewport } = view;
  const top = visualViewport?.offsetTop ?? 0;
  const left = visualViewport?.offsetLeft ?? 0;

  return {
    y: { start: top, end: top + (visualViewport?.height ?? view.innerHeight) },
    x: { start: left, end: left + (visualViewport?.width ?? view.innerWidth) },
  };
};

export const revealForPopover = (node: Node, rect: () => DOMRect) => {
  const view = node.ownerDocument?.defaultView;

  if (!view) return;

  const reveal = (scroller: Element | Window, box: { x: Span; y: Span }) => {
    const { top, bottom, left, right, width, height } = rect();

    if (!width && !height) return;

    const y = { start: top, end: bottom };
    const x = { start: left, end: right };
    const deltaY = intersects(y, box.y) && hasEdgeInside(y, box.y) ? 0 : distanceToCenter(y, box.y);
    const deltaX = intersects(x, box.x) ? 0 : distanceToCenter(x, box.x);

    // A smooth scroll would still have the text out of view when the popover measures it, which closes it.
    if (deltaY || deltaX) scroller.scrollBy({ top: deltaY, left: deltaX, behavior: 'instant' });
  };

  for (const container of scrollContainersOf(node, view)) reveal(container, visibleBoxOf(container));

  reveal(view, visibleBoxOfPage(view));
};
