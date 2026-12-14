import { OwnPartBox } from './crop-box.mjs';

export { ownPartSelectorOf } from './own-part-selector.mjs';

export const iconsOf = (module: Record<string, unknown>) => [
  ...new Map(
    Object.values(module)
      .flatMap((value) => (Array.isArray(value) ? value : [value]))
      .filter(
        (value): value is { name: string; data: string } =>
          !!value && typeof value === 'object' && typeof value.name === 'string' && typeof value.data === 'string',
      )
      .map((icon) => [icon.name, { name: icon.name, data: icon.data }] as const),
  ).values(),
];

export const iconNamesOf = (module: Record<string, unknown>) => iconsOf(module).map(({ name }) => name);

export const holdsOwnPart = (root: HTMLElement, selector: string) => {
  if (!selector) return false;

  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  for (let node = walker.nextNode(); node; node = walker.nextNode())
    if ((node as Element).matches(selector)) return true;

  return false;
};

/**
 * The boxes, relative to `frame`, of the outermost elements under `root` that match `selector`; an icon counts as
 * the nearest ancestor with text, so a crop shows what it labels.
 */
export const ownPartBoxesOf = ({ root, frame }: { root: HTMLElement; frame: HTMLElement }, selector: string) => {
  const boxes: OwnPartBox[] = [];

  if (!selector) return boxes;

  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  for (let node = walker.nextNode(); node;) {
    const element = node as Element;

    if (!element.matches(selector)) {
      node = walker.nextNode();
      continue;
    }

    const label = element.matches('[etIcon]') ? labelOf(element, root) : null;
    const box = elementBoxOf({ root, frame, element: label ?? element, backdropFrom: label?.parentElement ?? element });

    if (box) boxes.push(box);

    node = nextOutsideOf(walker);
  }

  return boxes;
};

/** The box of `element` relative to `frame`, in the frame's own px; null when it draws nothing. */
export const elementBoxOf = ({
  root,
  frame,
  element,
  backdropFrom = element,
}: {
  root: HTMLElement;
  frame: HTMLElement;
  element: Element;
  backdropFrom?: Element;
}): OwnPartBox | null => {
  const frameBox = frame.getBoundingClientRect();
  const scale = frameScaleOf(frame, frameBox);
  const box = boxOf(element);
  if (!box.width || !box.height) return null;

  return {
    x: (box.left - frameBox.left) / scale,
    y: (box.top - frameBox.top) / scale,
    width: box.width / scale,
    height: box.height / scale,
    backdrop: backdropOf(backdropFrom, root),
  };
};

const labelOf = (icon: Element, root: HTMLElement) => {
  for (let node = icon.parentElement; node && node !== root; node = node.parentElement)
    if (node.textContent?.trim()) return node;

  return icon;
};

const boxOf = (element: Element) => {
  const box = element.getBoundingClientRect();

  if (box.width && box.height) return box;

  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);

  return range.getBoundingClientRect();
};

const backdropOf = (element: Element, root: HTMLElement) => {
  for (let node: Element | null = element; node && node !== root.parentElement; node = node.parentElement) {
    const color = getComputedStyle(node).backgroundColor;

    if (color && color !== 'transparent' && !/^rgba\(.*,\s*0\)$/u.test(color)) return color;
  }

  return null;
};

const nextOutsideOf = (walker: TreeWalker) => {
  do {
    const sibling = walker.nextSibling();

    if (sibling) return sibling;
  } while (walker.parentNode());

  return null;
};

/** An even-odd path that covers everything but `boxes`. */
export const dimPathOf = (boxes: OwnPartBox[]) =>
  [
    'M-1 -1H100000V100000H-1Z',
    ...boxes.map(({ x, y, width, height }) => `M${x} ${y}h${width}v${height}h${-width}Z`),
  ].join('');

/** How much `frame` is drawn scaled; divide its client rects by it to get the frame's own px. */
export const frameScaleOf = (frame: HTMLElement, box = frame.getBoundingClientRect()) =>
  frame.offsetWidth && box.width ? box.width / frame.offsetWidth : 1;
