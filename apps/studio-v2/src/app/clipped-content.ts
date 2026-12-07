export type ClippedElement = { label: string; x: number; y: number; width: number; height: number };

const TOLERANCE = 1;

const isCut = (box: DOMRect, by: DOMRect) =>
  box.left < by.left - TOLERANCE ||
  box.top < by.top - TOLERANCE ||
  box.right > by.right + TOLERANCE ||
  box.bottom > by.bottom + TOLERANCE;

const clipsOverflow = (element: Element) => {
  const { overflowX, overflowY } = getComputedStyle(element);

  return [overflowX, overflowY].some((value) => value === 'hidden' || value === 'clip');
};

const labelOf = (element: Element) => {
  const text = (element.textContent ?? '').trim().replace(/\s+/g, ' ');

  return text ? `${element.localName} "${text.slice(0, 40)}"` : element.localName;
};

/**
 * The leaf elements of a drawing whose box reaches past the direction root or past an ancestor of the drawing
 * that clips its overflow. Positions are relative to `frame`.
 */
export const clippedElementsOf = (root: HTMLElement, frame: HTMLElement): ClippedElement[] => {
  const rootBox = root.getBoundingClientRect();
  const frameBox = frame.getBoundingClientRect();
  const found: ClippedElement[] = [];

  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node as Element;

    if (element.childElementCount || element.localName === 'style') continue;

    const box = element.getBoundingClientRect();

    if (!box.width || !box.height) continue;

    let cut = isCut(box, rootBox);

    for (let parent = element.parentElement; !cut && parent && parent !== root; parent = parent.parentElement)
      cut = clipsOverflow(parent) && isCut(box, parent.getBoundingClientRect());

    if (cut)
      found.push({
        label: labelOf(element),
        x: box.left - frameBox.left,
        y: box.top - frameBox.top,
        width: box.width,
        height: box.height,
      });
  }

  return found;
};
