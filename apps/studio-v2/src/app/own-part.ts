import { reflectComponentType, Type } from '@angular/core';
import { OwnPartBox } from './crop-box.mjs';

/** The boxes, relative to `frame`, of the outermost elements under `root` that render one of `types`. */
export const ownPartBoxesOf = ({ root, frame }: { root: HTMLElement; frame: HTMLElement }, types: Type<unknown>[]) => {
  const selector = types
    .map((type) => reflectComponentType(type)?.selector ?? '')
    .filter(Boolean)
    .join(',');
  const boxes: OwnPartBox[] = [];

  if (!selector) return boxes;

  const frameBox = frame.getBoundingClientRect();
  const scale = frameScaleOf(frame, frameBox);
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  for (let node = walker.nextNode(); node;) {
    const element = node as Element;

    if (!element.matches(selector)) {
      node = walker.nextNode();
      continue;
    }

    const box = boxOf(element);

    if (box.width && box.height)
      boxes.push({
        x: (box.left - frameBox.left) / scale,
        y: (box.top - frameBox.top) / scale,
        width: box.width / scale,
        height: box.height / scale,
        backdrop: backdropOf(element, root),
      });

    node = nextOutsideOf(walker);
  }

  return boxes;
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
