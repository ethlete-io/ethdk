export const SPACING_FACTORS = [1, 2, 3, 4, 6, 8];

const pxOf = (value: string, rootPx: number) => {
  const match = /^(-?[\d.]+)(px|rem)$/u.exec(value.trim());
  if (!match) return null;

  const amount = Number.parseFloat(match[1] ?? '');

  return match[2] === 'rem' ? amount * rootPx : amount;
};

const pxLabelOf = (px: number | null) => (px === null ? null : `${Math.round(px * 10) / 10}px`);

/** Spacing bars at each factor of `--et-spacing` and one entry per `--et-radius-*` step, in declared order. */
export const scaleBoardOf = (scale: Record<string, string>, rootPx: number, spacingFactors = SPACING_FACTORS) => {
  const spacing = scale['--et-spacing'];
  const unit = spacing === undefined ? null : pxOf(spacing, rootPx);

  return {
    spacing:
      spacing === undefined
        ? null
        : {
            value: spacing,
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
