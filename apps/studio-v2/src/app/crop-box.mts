export type OwnPartBox = { x: number; y: number; width: number; height: number };

/** The smallest box that holds every one of `boxes`, snapped to the browser's 1/64 px layout unit; null without boxes. */
export const cropBoxOf = (boxes: OwnPartBox[]) => {
  if (!boxes.length) return null;

  const left = Math.max(0, layoutUnitOf(Math.min(...boxes.map(({ x }) => x))));
  const top = Math.max(0, layoutUnitOf(Math.min(...boxes.map(({ y }) => y))));
  const right = layoutUnitOf(Math.max(...boxes.map(({ x, width }) => x + width)));
  const bottom = layoutUnitOf(Math.max(...boxes.map(({ y, height }) => y + height)));

  return { left, top, width: right - left, height: bottom - top };
};

const layoutUnitOf = (value: number) => Math.round(value * 64) / 64;
