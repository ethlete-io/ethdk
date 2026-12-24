const UNREADABLE_BELOW_PX = 8;
const NOT_DRAWN_BELOW_PX = 1;

const isAnimated = (element: Element) =>
  element.getAnimations().some(({ playState }) => playState !== 'finished' && playState !== 'idle');

const matrixOf = (element: Element) => {
  const { display, scale, transform } = getComputedStyle(element);
  const matrix = new DOMMatrix();
  if (display === 'inline' || display === 'contents') return matrix;
  if (scale !== 'none') {
    const [x = 1, y = x, z = 1] = scale.split(' ').map(Number);
    matrix.scaleSelf(x, y, z);
  }

  return transform === 'none' ? matrix : matrix.multiplySelf(new DOMMatrix(transform));
};

/** The font size of the text in `element` as it is drawn, after every zoom, transform and svg scale up to `site`; null while an animation runs on the way, and for what is hidden from a screen reader as mere decoration. A turn does not change it. */
const drawnTextSizeOf = (element: Element, site: Element) => {
  const fontSize = parseFloat(getComputedStyle(element).fontSize);
  let matrix = new DOMMatrix();
  let zoomRoot = site;
  let isScaled = false;
  for (let at: Element | null = element; at && at !== site; at = at.parentElement) {
    if (isAnimated(at) || at.ariaHidden === 'true') return null;
    if (isScaled) continue;
    if (at instanceof SVGGraphicsElement) {
      // The screen matrix of an svg element holds every scale above it already.
      const screen = at.getScreenCTM();
      if (screen) matrix = DOMMatrix.fromMatrix(screen).multiply(matrix);
      zoomRoot = at;
      isScaled = true;
    } else matrix = matrixOf(at).multiply(matrix);
  }

  return (fontSize * Math.hypot(matrix.m21, matrix.m22, matrix.m23) * element.currentCSSZoom) / zoomRoot.currentCSSZoom;
};

const HAS_WORD = /[\p{L}\p{N}]/u;

/** The drawn size of a text far too small to read, with one decimal; null for any other text and for one no person is meant to read. */
export const unreadableSizeOf = (text: Text, site: Element) => {
  const element = text.parentElement;
  if (!element || !HAS_WORD.test(text.data)) return null;
  const size = drawnTextSizeOf(element, site);
  if (size === null || size < NOT_DRAWN_BELOW_PX || size >= UNREADABLE_BELOW_PX) return null;

  return Math.floor(size * 10) / 10;
};
