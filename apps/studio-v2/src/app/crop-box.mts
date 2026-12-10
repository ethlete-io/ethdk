export type OwnPartBox = { x: number; y: number; width: number; height: number; backdrop?: string | null };

/** The box around the first of `boxes`, snapped to the browser's 1/64 px layout unit; null without boxes. */
export const cropBoxOf = (boxes: OwnPartBox[]) => {
  const [first] = boxes;
  if (!first) return null;

  const left = Math.max(0, layoutUnitOf(first.x));
  const top = Math.max(0, layoutUnitOf(first.y));
  const right = layoutUnitOf(first.x + first.width);
  const bottom = layoutUnitOf(first.y + first.height);

  return { left, top, width: right - left, height: bottom - top };
};

const layoutUnitOf = (value: number) => Math.round(value * 64) / 64;
