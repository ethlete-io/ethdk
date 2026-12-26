/**
 * How far above `bottom`, the lower edge of a frame in the canvas layer's px, its page has to end so that it ends on a
 * whole screen pixel. The browser blends every element into a partly covered pixel by itself, so what lies under a fixed
 * element shows through there.
 */
export const frameEdgeCutOf = ({
  bottom,
  offset,
  scale,
  pixelRatio,
}: {
  bottom: number;
  offset: number;
  scale: number;
  pixelRatio: number;
}) => {
  const perPixel = scale * pixelRatio;
  const start = offset * pixelRatio;
  const paintedEnd = start + Math.round(bottom) * perPixel;
  const wholeEnd = Math.floor(paintedEnd + 0.01);

  return Math.abs(paintedEnd - wholeEnd) <= 0.01 ? 0 : Number((bottom - (wholeEnd - start) / perPixel).toFixed(3));
};
