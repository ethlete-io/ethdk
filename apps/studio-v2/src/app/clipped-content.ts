import { CutEdge, cutEdgesOf } from './cut-edge.mjs';
import { isCroppedByFrame } from './image-crop.mjs';
import { frameScaleOf } from './own-part';
import { contrastLabelOf, lowContrastOf, Rgba } from './text-contrast.mjs';

export type LayoutKind = 'cut' | 'ellipsis' | 'spill' | 'contrast';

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

const WHITE: Rgba = [255, 255, 255, 1];

const colorReader = () => {
  const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });

  return (value: string): Rgba | null => {
    if (!context) return null;

    context.clearRect(0, 0, 1, 1);
    context.fillStyle = 'transparent';
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;

    return [r, g, b, a / 255];
  };
};

const hasOwnText = (element: Element) =>
  [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());

const EXEMPT = 'svg, :disabled, [aria-disabled="true"], [inert]';

const isExempt = (element: Element, style: CSSStyleDeclaration) => {
  if (style.visibility !== 'visible') return true;

  for (let up: Element | null = element; up; up = up.parentElement) if (up.matches(EXEMPT)) return true;

  return false;
};

/** The text elements of a drawing whose text falls under WCAG AA against the background it really sits on. */
const contrastFactsOf = (root: HTMLElement) => {
  const readColor = colorReader();
  const layers = new Map<Element, { background: Rgba | null; image: boolean; opacity: number }>();
  const layerOf = (element: Element) => {
    const known = layers.get(element);
    if (known) return known;

    const style = getComputedStyle(element);
    const layer = {
      background: readColor(style.backgroundColor),
      image: style.backgroundImage !== 'none',
      opacity: Number.parseFloat(style.opacity) || 0,
    };
    layers.set(element, layer);

    return layer;
  };

  const found: { element: Element; label: string }[] = [];
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node as Element;
    if (!hasOwnText(element) || element.localName === 'style') continue;

    const style = getComputedStyle(element);
    const text = readColor(style.color);
    const box = element.getBoundingClientRect();
    if (!text || !box.width || !box.height || isExempt(element, style)) continue;

    let opacity = 1;
    for (let up: Element | null = element; up && up !== root.parentElement; up = up.parentElement)
      opacity *= layerOf(up).opacity;

    const backgrounds: Rgba[] = [];
    let unknown = false;
    for (let up: Element | null = element; up; up = up.parentElement) {
      const { background, image } = layerOf(up);
      if (image) unknown = true;
      if (unknown || !background) break;
      backgrounds.push(background);
      if (background[3] >= 1) break;
    }
    if (unknown) continue;

    const low = lowContrastOf({
      text,
      opacity,
      backgrounds,
      base: WHITE,
      fontPx: Number.parseFloat(style.fontSize),
      weight: Number.parseFloat(style.fontWeight) || 400,
    });

    if (low) found.push({ element, label: contrastLabelOf(labelOf(element), low) });
  }

  return found;
};

/**
 * The leaf elements of a drawing whose layout breaks: `cut` reaches past the direction root or past a clipping
 * ancestor, `ellipsis` is shortened by text-overflow, `spill` has text running out of its own visible box, `contrast`
 * is text under WCAG AA against its background. An element
 * that rotates or scales itself counts with its layout box, so a rotated corner is not `cut`. Positions are relative to `frame`.
 */
export const layoutFactsOf = (root: HTMLElement, frame: HTMLElement): LayoutFact[] => {
  const frameBox = frame.getBoundingClientRect();
  const scale = frameScaleOf(frame, frameBox);
  const found: LayoutFact[] = [];
  const inFrame = (rect: DOMRect) => ({
    x: (rect.left - frameBox.left) / scale,
    y: (rect.top - frameBox.top) / scale,
    width: rect.width / scale,
    height: rect.height / scale,
  });

  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node as Element;

    if (element.childElementCount || element.localName === 'style') continue;

    const box = element.getBoundingClientRect();

    if (!box.width || !box.height) continue;

    const cut = clipCuttingOf(element, { root, scale });
    const kind = cut ? 'cut' : kindOf(element);

    if (!kind) continue;

    found.push({
      kind,
      label: labelOf(element),
      ...inFrame(box),
      cutEdges: cut ? cutEdgesOf(inFrame(cut.box), inFrame(cut.clip)) : [],
    });
  }

  for (const { element, label } of contrastFactsOf(root))
    found.push({ kind: 'contrast', label, ...inFrame(element.getBoundingClientRect()), cutEdges: [] });

  return found;
};
