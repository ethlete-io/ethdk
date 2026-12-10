export const spacingExampleStepsOf = (factors: readonly number[]) => {
  const closest = (target: number) =>
    factors.reduce(
      (best, factor) => (Math.abs(factor - target) < Math.abs(best - target) ? factor : best),
      factors[0] ?? target,
    );

  return { padding: closest(4), entryGap: closest(2), fieldGap: closest(3) };
};

const pxOf = (value: string) => Number(value.endsWith('px') ? value.slice(0, -2) : NaN);
const pxLabel = (pixels: number) => `${Math.round(pixels * 100) / 100}px`;

export const spacingMeasureLabel = (unit: string, length: string) => {
  const base = pxOf(unit);
  const pixels = pxOf(length);

  if (!(base > 0) || !Number.isFinite(pixels)) return null;

  return `${pxLabel(pixels)} · ×${Math.round((pixels / base) * 100) / 100}`;
};

export const clampedRadiusLabel = (radius: string, side: string) => {
  const pixels = pxOf(radius);
  const limit = pxOf(side) / 2;

  return pixels > limit ? pxLabel(limit) : null;
};
