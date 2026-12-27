/* eslint-disable ethlete/no-dom-query -- the elements and pictures are the agent's own markup; no Angular query sees them */
import { CanvasFrame } from '../app/canvas-layout';
import { CanvasContent, CanvasProduct } from '../app/canvas-messages';
import { scrollBack, scrollPlacesIn } from './sibling-places';

export const KEPT_FRAME = 'kept:';

const LIMIT_BYTES = 256 * 1024 * 1024;
const ELEMENT_BYTES = 4096;
const PIXEL_BYTES = 4;

/** A frame of a page the person left, mounted still but at rest. */
export type KeptFrame = { viewKey: string; frame: CanvasFrame; product: CanvasProduct; bytes: number };

type View = { key: string; frames: readonly CanvasFrame[]; product: CanvasProduct };

export const viewsOf = (content: CanvasContent): View[] => [
  { key: content.key ?? '', frames: content.frames, product: content },
  ...(content.next
    ? [{ key: content.next.key, frames: content.next.frames, product: content.next.product ?? content }]
    : []),
];

export const isKeepable = ({ page, screen, drawing, variant }: CanvasFrame) =>
  !!page?.component && !page.component.error && !page.aloneUse?.isMeasured && !screen && !drawing && !variant;

/** What a mounted page of these frames holds, a picture they share counted once. */
export const heldBytesOf = (boxes: readonly HTMLElement[]) => {
  const pictures = new Map<string, number>();
  let bytes = 0;
  for (const box of boxes) {
    bytes += box.getElementsByTagName('*').length * ELEMENT_BYTES;
    for (const { currentSrc, naturalWidth, naturalHeight } of box.querySelectorAll('img'))
      pictures.set(currentSrc, naturalWidth * naturalHeight * PIXEL_BYTES);
    for (const { width, height } of box.querySelectorAll('canvas')) bytes += width * height * PIXEL_BYTES;
  }

  return [...pictures.values()].reduce((sum, size) => sum + size, bytes);
};

/** Drops the pages left longest ago until the rest fits; `kept` starts with those. */
export const withinLimit = (kept: readonly KeptFrame[]) => {
  let room = LIMIT_BYTES;
  const views = [...new Set(kept.map(({ viewKey }) => viewKey))].reverse();
  const over = views.findIndex((key) => {
    room -= kept.reduce((sum, { viewKey, bytes }) => (viewKey === key ? sum + bytes : sum), 0);

    return room < 0;
  });
  const fitting = new Set(over < 0 ? views : views.slice(0, over));

  return kept.filter(({ viewKey }) => fitting.has(viewKey));
};

/** Compared without the lists of all parts of the product: a changed file of a part drops the kept pages that draw it. */
const isSameDrawnPage = (kept: CanvasFrame['page'], asked: CanvasFrame['page']) => {
  if (!kept || !asked) return kept === asked;
  const { components: _keptParts, sectionParts: _keptSections, ...before } = kept;
  const { components: _parts, sectionParts: _sections, ...now } = asked;
  const parts = new Set([...Object.keys(before), ...Object.keys(now)] as (keyof typeof now)[]);

  return [...parts].every((part) => before[part] === now[part]);
};

/** Whether `frame` asks for the very page that was kept; both must share their equal parts. */
export const isSamePage = (kept: KeptFrame, { frame, product }: { frame: CanvasFrame; product: CanvasProduct }) =>
  isSameDrawnPage(kept.frame.page, frame.page) &&
  (
    ['direction', 'palette', 'typography', 'spacing', 'icons', 'logo', 'logoInverse', 'device', 'w', 'pageW'] as const
  ).every((part) => kept.frame[part] === frame[part]) &&
  (['designImageUrls', 'dataSets', 'sdkBase'] as const).every((part) => kept.product[part] === product[part]);

const isBefore = (one: Node, other: Node) => !!(one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING);

/** The scroll places a kept page had when it was left. */
const leftPlaces = new WeakMap<HTMLElement, ReturnType<typeof scrollPlacesIn>>();

/**
 * Puts the boxes of kept pages behind all others: an id means the first element of the document that has it.
 * A moved box is laid out anew, so a page left is only read before it moves and gets its scroll places as it returns.
 */
export const putKeptLast = ({ used, kept, left }: Record<'used' | 'kept' | 'left', readonly HTMLElement[]>) => {
  const [first] = [...kept].sort((a, b) => (isBefore(a, b) ? -1 : 1));
  const returning = first ? used.filter((box) => isBefore(first, box)) : [];
  for (const box of [...returning, ...left]) if (!leftPlaces.has(box)) leftPlaces.set(box, scrollPlacesIn(box));
  for (const box of returning) box.parentElement?.moveBefore(box, first ?? null);
  for (const box of left) box.parentElement?.moveBefore(box, null);
  for (const box of used) {
    scrollBack(leftPlaces.get(box) ?? []);
    leftPlaces.delete(box);
  }
};
