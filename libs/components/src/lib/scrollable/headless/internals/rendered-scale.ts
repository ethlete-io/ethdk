const SCALE_NOISE = 0.01;

/** How much an ancestor transform scales a box: rendered size over layout size, `1` when unscaled or unmeasurable. */
export const renderedScale = (rendered: number, layout: number) => {
  const scale = rendered / layout;

  return Number.isFinite(scale) && scale > 0 && Math.abs(scale - 1) > SCALE_NOISE ? scale : 1;
};
