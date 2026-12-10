import { reflectComponentType, Type } from '@angular/core';

export type OwnPartBox = { x: number; y: number; width: number; height: number };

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

/** The smallest whole-pixel box that holds every one of `boxes`, so a scaled frame never clips a sub-pixel edge; null without boxes. */
export const cropBoxOf = (boxes: OwnPartBox[]) => {
  if (!boxes.length) return null;

  const left = Math.max(0, Math.floor(Math.min(...boxes.map(({ x }) => x))));
  const top = Math.max(0, Math.floor(Math.min(...boxes.map(({ y }) => y))));
  const right = Math.ceil(Math.max(...boxes.map(({ x, width }) => x + width)));
  const bottom = Math.ceil(Math.max(...boxes.map(({ y, height }) => y + height)));

  return { left, top, width: right - left, height: bottom - top };
};
