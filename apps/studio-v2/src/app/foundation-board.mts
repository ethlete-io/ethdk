export const SPACING_FACTORS = [1, 2, 3, 4, 6, 8];

const pxOf = (value: string, rootPx: number) => {
  const match = /^(-?[\d.]+)(px|rem)$/u.exec(value.trim());
  if (!match) return null;

  const amount = Number.parseFloat(match[1] ?? '');

  return match[2] === 'rem' ? amount * rootPx : amount;
};

const SPACING_TOKEN =
  /--[\w-]+\s*:\s*calc\(\s*(?:var\(\s*--et-spacing\s*\)\s*\*\s*([\d.]+)|([\d.]+)\s*\*\s*var\(\s*--et-spacing\s*\))\s*\)/gu;

/** The factors of the spacing tokens a part declares as `calc(var(--et-spacing) * n)`, smallest first; undefined without any. */
export const spacingTokenFactorsOf = (css: string): number[] | undefined => {
  const factors = [...css.matchAll(SPACING_TOKEN)]
    .map((match) => Number(match[1] ?? match[2]))
    .filter((factor) => Number.isFinite(factor) && factor > 0);

  return factors.length ? [...new Set(factors)].sort((a, b) => a - b) : undefined;
};

const pxLabelOf = (px: number | null) => (px === null ? null : `${Math.round(px * 10) / 10}px`);

/** The `--et-spacing` unit in px and a bar at each of its factors, and one entry per `--et-radius-*` step, in declared order. */
export const scaleBoardOf = (scale: Record<string, string>, rootPx: number, spacingFactors = SPACING_FACTORS) => {
  const spacing = scale['--et-spacing'];
  const unit = spacing === undefined ? null : pxOf(spacing, rootPx);

  return {
    spacing:
      spacing === undefined
        ? null
        : {
            value: spacing,
            unitPx: pxLabelOf(unit),
            bars: spacingFactors.map((factor) => ({
              factor,
              length: `calc(${spacing} * ${factor})`,
              px: pxLabelOf(unit === null ? null : unit * factor),
            })),
          },
    radius: Object.entries(scale)
      .filter(([name]) => name.startsWith('--et-radius-'))
      .map(([name, value]) => ({
        step: name.slice('--et-radius-'.length),
        value,
        px: pxLabelOf(pxOf(value, rootPx)),
      })),
  };
};
