const sizedChildrenOf = (element: Element): Element[] =>
  [...element.children].flatMap((child) =>
    getComputedStyle(child).display === 'contents' ? sizedChildrenOf(child) : [child],
  );

/**
 * Runs `place` now and after each change below `root` or in the size of `root` or a child of it. A child that shrinks
 * while `place` holds `root` at a `min-height` leaves `root` its size, so only the child's own resize re-runs `place`.
 */
export const watchPlace = (root: HTMLElement, place: () => void) => {
  const observed = new Set<Element>();
  const resized = new ResizeObserver(() => requestAnimationFrame(place));
  const observeChildren = () => {
    const children = new Set(sizedChildrenOf(root));

    observed.forEach((child) => {
      if (children.has(child)) return;
      resized.unobserve(child);
      observed.delete(child);
    });
    children.forEach((child) => {
      if (observed.has(child)) return;
      resized.observe(child);
      observed.add(child);
    });
  };

  new MutationObserver(() => {
    observeChildren();
    place();
  }).observe(root, { childList: true, subtree: true });
  resized.observe(root);
  observeChildren();
  place();
};
