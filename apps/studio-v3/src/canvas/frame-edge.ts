type Placed = { offset: number; scale: number; pixelRatio: number };

/** The browser paints an edge, and measures a cut, from the nearest whole px of the canvas layer. */
const cutTo = (edge: number, { offset, scale, pixelRatio, whole }: Placed & { whole: 'floor' | 'ceil' }) => {
  const painted = (offset + Math.round(edge) * scale) * pixelRatio;
  if (Math.abs(painted - Math.round(painted)) <= 0.01) return 0;

  return Number((Math.abs(painted - Math[whole](painted)) / (scale * pixelRatio)).toFixed(3));
};

/**
 * How far above `bottom`, the lower edge of a frame in the canvas layer's px, its page has to end so that it ends on a
 * whole screen pixel. The browser blends every element into a partly covered pixel by itself, so what lies under a fixed
 * element shows through there.
 */
export const frameEdgeCutOf = ({ bottom, ...placed }: Placed & { bottom: number }) =>
  cutTo(bottom, { ...placed, whole: 'floor' });

/** The same below `top`, the upper edge of a frame. Only a page that is scrolled has something under its first row. */
export const frameTopCutOf = ({ top, ...placed }: Placed & { top: number }) => cutTo(top, { ...placed, whole: 'ceil' });
