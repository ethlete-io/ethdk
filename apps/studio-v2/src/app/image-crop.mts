const REPLACED = new Set(['img', 'svg', 'video', 'canvas', 'picture']);

type CropElement = { localName: string; parentElement: { childElementCount: number } | null };

/**
 * Whether a clipping ancestor is a crop frame for this element: a replaced element (image, svg, video) that is the
 * ancestor's only element child is cropped on purpose, so the overflow is not a layout break.
 */
export const isCroppedByFrame = (element: CropElement, frame: { childElementCount: number }) =>
  REPLACED.has(element.localName) && frame.childElementCount === 1;
