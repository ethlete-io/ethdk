const DEFINITIONS =
  'defs, symbol, clipPath, mask, pattern, marker, linearGradient, radialGradient, filter, title, desc, metadata';

/** Whether an svg element only defines something: the browser draws neither it nor its content in its own place. */
export const isSvgDefinition = (element: Element) => element instanceof SVGElement && element.matches(DEFINITIONS);

const isClippedShape = (element: Element) => {
  for (let at: Element | null = element; at instanceof SVGElement && at.ownerSVGElement; at = at.parentElement) {
    if (getComputedStyle(at).clipPath !== 'none') return true;
  }

  return false;
};

/** Whether what `element` draws reaches past `left` or `right`. The box of an svg shape or group ignores its clip path, so a clipped shape counts as inside and a group as far as its `shown` shapes. */
export const drawsBeyond = (
  element: Element,
  range: { shown: ReadonlySet<Element>; left: number; right: number },
): boolean => {
  const rect = element.getBoundingClientRect();
  if (rect.right <= range.right && rect.left >= range.left) return false;
  if (!(element instanceof SVGElement) || !element.ownerSVGElement) return true;
  if (isClippedShape(element)) return false;
  if (!(element instanceof SVGGElement)) return true;

  return [...element.children].some((child) => range.shown.has(child) && drawsBeyond(child, range));
};
