export const FREE_WIDTH_FROM = 320;
export const FREE_WIDTH_TO = 1920;

export type FreeWidthMark = { value: number; label: string };

export const freeWidthOf = (width: number, from = FREE_WIDTH_FROM, to = FREE_WIDTH_TO) =>
  Number.isFinite(width) ? Math.min(to, Math.max(from, Math.round(width))) : from;

/** One slider mark per measured tick inside `from..to`, sorted and without repeats. */
export const freeWidthMarksOf = (ticks: readonly number[], from = FREE_WIDTH_FROM, to = FREE_WIDTH_TO) =>
  [...new Set(ticks)]
    .filter((tick) => tick >= from && tick <= to)
    .sort((a, b) => a - b)
    .map((tick): FreeWidthMark => ({ value: tick, label: `${tick}` }));

/** The `/api/layout-ticks` request for a direction of the sketch `sketchKey` (`product/sketch`). */
export const layoutTicksUrlOf = (sketchKey: string, direction: string) => {
  const [product = '', sketch = ''] = sketchKey.split('/');

  return `/api/layout-ticks?${new URLSearchParams({ product, sketch, direction })}`;
};
