import { boundsOf, ChangedBox } from '../../changed-areas';
import { BOX_ATTRIBUTE } from '../dom-boxes';
import { ChangeBox } from './change-box';

const TAG = /<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
const BOX = new RegExp(`\\s${BOX_ATTRIBUTE}="x:([-\\d.]+) y:([-\\d.]+) w:([-\\d.]+) h:([-\\d.]+)"`);
const SLACK = 2;
const MOST_OF_PICTURE = 0.9;

/**
 * The box of every HTML element and `svg` root in `markup` that `boxedMarkupScriptOf` boxed, skipping the drawing
 * inside an `svg`, in markup order.
 */
export const elementBoxesOf = (markup: string): ChangedBox[] => {
  const boxes: ChangedBox[] = [];
  let svgDepth = 0;

  for (const [, closing, tag = '', attributes = '', selfClosing] of markup.matchAll(TAG)) {
    const svg = tag.toLowerCase() === 'svg';

    if (closing) {
      if (svg) svgDepth = Math.max(0, svgDepth - 1);
      continue;
    }

    const box = svgDepth === 0 ? BOX.exec(attributes) : null;

    if (svg && !selfClosing) svgDepth++;
    if (!box) continue;

    const [x, y, width, height] = box.slice(1).map(Number) as [number, number, number, number];

    if (width > 0 && height > 0) boxes.push({ x, y, width, height });
  }

  return boxes;
};

const holds = ([outer, inner]: [ChangedBox, ChangedBox], slack: number) =>
  outer.x - slack <= inner.x &&
  outer.y - slack <= inner.y &&
  outer.x + outer.width + slack >= inner.x + inner.width &&
  outer.y + outer.height + slack >= inner.y + inner.height;

const pixelBoxOf = (box: ChangedBox, picture: { width: number; height: number }): ChangedBox => {
  const x = Math.max(0, Math.floor(box.x));
  const y = Math.max(0, Math.floor(box.y));

  return {
    x,
    y,
    width: Math.min(picture.width, Math.ceil(box.x + box.width)) - x,
    height: Math.min(picture.height, Math.ceil(box.y + box.height)) - y,
  };
};

const sameBox = (a: ChangedBox, b: ChangedBox) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/**
 * `change` with each changed area that is not part of a move grown to the smallest element of `markup` (the
 * `boxedMarkupScriptOf` markup of the changed picture) that holds it, so a mark wraps the element that changed rather
 * than its changed pixels. An area no element smaller than most of the picture holds stays as it is; an area inside
 * another grown area is dropped.
 */
export const changeOnElementsOf = (change: ChangeBox, markup: string): ChangeBox => {
  const elements = elementBoxesOf(markup)
    .map((box) => pixelBoxOf(box, change))
    .filter((box) => box.width > 0 && box.height > 0)
    .filter((box) => box.width * box.height < change.width * change.height * MOST_OF_PICTURE)
    .sort((a, b) => a.width * a.height - b.width * b.height);
  const moved = (change.moves ?? []).flatMap(({ from, to }) => [from, to]);
  const grown = change.areas.map((area) =>
    moved.some((box) => sameBox(box, area))
      ? area
      : (elements.find((element) => holds([element, area], SLACK)) ?? area),
  );
  const areas = grown
    .filter((area, index) => grown.findIndex((other) => sameBox(other, area)) === index)
    .filter((area) => !grown.some((other) => !sameBox(other, area) && holds([other, area], 0)))
    .sort((a, b) => a.y - b.y || a.x - b.x);

  return { ...change, areas, box: boundsOf([...areas, ...moved]) ?? change.box };
};
