import { CutEdge, cutEdgesOf } from './cut-edge.mjs';
import { isCroppedByFrame } from './image-crop.mjs';
import { frameScaleOf } from './own-part';

export type LayoutKind = 'cut' | 'ellipsis' | 'spill';

export type LayoutFact = {
  kind: LayoutKind;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  cutEdges: CutEdge[];
};

const TOLERANCE = 1;

const isCut = (box: DOMRect, by: DOMRect) =>
  box.left < by.left - TOLERANCE ||
  box.top < by.top - TOLERANCE ||
  box.right > by.right + TOLERANCE ||
  box.bottom > by.bottom + TOLERANCE;

const transformsItself = (style: CSSStyleDeclaration) =>
  style.transform !== 'none' || style.rotate !== 'none' || style.scale !== 'none';

const layoutBoxOf = (element: Element, scale: number) => {
  const box = element.getBoundingClientRect();

  if (!(element instanceof HTMLElement) || !transformsItself(getComputedStyle(element))) return box;

  const width = element.offsetWidth * scale;
  const height = element.offsetHeight * scale;

  return new DOMRect(box.left + (box.width - width) / 2, box.top + (box.height - height) / 2, width, height);
};

const clipsOverflow = (element: Element) => {
  const { overflowX, overflowY } = getComputedStyle(element);

  return [overflowX, overflowY].some((value) => value === 'hidden' || value === 'clip');
};

const overflowsItself = (element: Element, style: CSSStyleDeclaration) =>
  element.clientWidth > 0 &&
  (element.scrollWidth > element.clientWidth + TOLERANCE ||
    element.scrollHeight > element.clientHeight + parseFloat(style.fontSize) / 2);

const labelOf = (element: Element) => {
  const text = (element.textContent ?? '').trim().replace(/\s+/g, ' ');

  return text ? `${element.localName} "${text.slice(0, 40)}"` : element.localName;
};

const clipCuttingOf = (element: Element, { root, scale }: { root: HTMLElement; scale: number }) => {
  const box = layoutBoxOf(element, scale);
  const rootBox = root.getBoundingClientRect();

  if (isCut(box, rootBox)) return { box, clip: rootBox };

  for (let parent = element.parentElement; parent && parent !== root; parent = parent.parentElement) {
    const parentBox = parent.getBoundingClientRect();

    if (clipsOverflow(parent) && isCut(box, parentBox) && !isCroppedByFrame(element, parent))
      return { box, clip: parentBox };
  }

  return null;
};

const kindOf = (element: Element): LayoutKind | null => {
  if (!element.textContent?.trim()) return null;

  const style = getComputedStyle(element);

  if (!overflowsItself(element, style)) return null;

  if (style.textOverflow === 'ellipsis') return 'ellipsis';

  return style.overflowX === 'visible' && style.overflowY === 'visible' ? 'spill' : null;
};

/**
 * The leaf elements of a drawing whose layout breaks: `cut` reaches past the direction root or past a clipping
 * ancestor, `ellipsis` is shortened by text-overflow, `spill` has text running out of its own visible box. An element
 * that rotates or scales itself counts with its layout box, so a rotated corner is not `cut`. Positions are relative to `frame`.
 */
export const layoutFactsOf = (root: HTMLElement, frame: HTMLElement): LayoutFact[] => {
  const frameBox = frame.getBoundingClientRect();
  const scale = frameScaleOf(frame, frameBox);
  const found: LayoutFact[] = [];

  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node as Element;

    if (element.childElementCount || element.localName === 'style') continue;

    const box = element.getBoundingClientRect();

    if (!box.width || !box.height) continue;

    const cut = clipCuttingOf(element, { root, scale });
    const kind = cut ? 'cut' : kindOf(element);

    if (!kind) continue;

    const inFrame = (rect: DOMRect) => ({
      x: (rect.left - frameBox.left) / scale,
      y: (rect.top - frameBox.top) / scale,
      width: rect.width / scale,
      height: rect.height / scale,
    });

    found.push({
      kind,
      label: labelOf(element),
      ...inFrame(box),
      cutEdges: cut ? cutEdgesOf(inFrame(cut.box), inFrame(cut.clip)) : [],
    });
  }

  return found;
};
