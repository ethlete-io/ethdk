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
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  for (let node = walker.nextNode(); node;) {
    const element = node as Element;

    if (!element.matches(selector)) {
      node = walker.nextNode();
      continue;
    }

    const box = element.getBoundingClientRect();

    if (box.width && box.height)
      boxes.push({ x: box.left - frameBox.left, y: box.top - frameBox.top, width: box.width, height: box.height });

    node = nextOutsideOf(walker);
  }

  return boxes;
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

/** The band, from `top` and `height` px tall, that shows `boxes` with `margin` above and below; null without boxes. */
export const cropBoxOf = (boxes: OwnPartBox[], margin: number) => {
  if (!boxes.length) return null;

  const top = Math.max(0, Math.min(...boxes.map(({ y }) => y)) - margin);
  const bottom = Math.max(...boxes.map(({ y, height }) => y + height)) + margin;

  return { top, height: bottom - top };
};
