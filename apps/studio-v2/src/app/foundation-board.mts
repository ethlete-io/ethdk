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

const FULL_RADIUS_PX = 500;

const RADIUS_STEPS = ['xs', 'sm', 'md', 'lg', 'xl'];

const USED_SPACING =
  /calc\(\s*(?:var\(\s*--et-spacing\s*\)\s*\*\s*([\d.]+)|([\d.]+)\s*\*\s*var\(\s*--et-spacing\s*\))\s*\)/gu;

/** How often a stylesheet uses `calc(var(--et-spacing) * n)`, by factor n. */
export const spacingUseCountsOf = (css: string): Record<number, number> => {
  const counts: Record<number, number> = {};

  for (const match of css.matchAll(USED_SPACING)) {
    const factor = Number(match[1] ?? match[2]);

    if (Number.isFinite(factor)) counts[factor] = (counts[factor] ?? 0) + 1;
  }

  return counts;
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
      .map(([name, value]) => {
        const px = pxOf(value, rootPx);

        return {
          step: name.slice('--et-radius-'.length),
          value,
          px: pxLabelOf(px),
          label: px !== null && px >= FULL_RADIUS_PX ? 'rund' : (pxLabelOf(px) ?? value),
          vars: Object.fromEntries(RADIUS_STEPS.map((step) => [`--et-radius-${step}`, value])),
        };
      }),
  };
};

const FONT_ROLES: Record<string, string> = {
  '--et-font-family': 'Fließtext',
  '--et-font-family-heading': 'Überschriften',
};

const DEFAULT_WEIGHTS = ['400', '700'];

const WEIGHT_KEYWORDS: Record<string, string> = { normal: '400', bold: '700' };

const fontVarOf = (family: string | undefined) =>
  /^var\(\s*(--et-font-family[\w-]*)/u.exec(family?.trim() ?? '')?.[1] ?? '--et-font-family';

const firstFamilyOf = (stack: string) => (stack.split(',')[0] ?? '').trim().replace(/^(['"])(.*)\1$/u, '$2');

/** One entry per `--et-font-family*` token: its role, first family, and the weights the type steps in that family use. */
export const fontBoardOf = (
  scale: Record<string, string>,
  typeScale?: { steps: { style: Record<string, string> }[] } | null,
) =>
  Object.entries(scale)
    .filter(([name]) => name.startsWith('--et-font-family'))
    .map(([name, stack]) => {
      const weights = [
        ...new Set(
          (typeScale?.steps ?? [])
            .filter(({ style }) => fontVarOf(style['font-family']) === name)
            .map(({ style }) => WEIGHT_KEYWORDS[style['font-weight'] ?? 'normal'] ?? style['font-weight'] ?? '400'),
        ),
      ].sort((a, b) => Number(a) - Number(b));

      return {
        name,
        role: FONT_ROLES[name] ?? name,
        family: firstFamilyOf(stack),
        stack,
        weights: weights.length ? weights : DEFAULT_WEIGHTS,
      };
    });

/**
 * Each accent the product chooses with the surfaces it shows on and the theme each surface draws in its place
 * (`drawnOf`, the surface's `colorThemeVariants` swap); a theme only ever swapped in has no row of its own.
 */
export const accentRowsOf = <
  Surface extends { colorThemeVariants?: Partial<Record<string, string>> },
  Theme extends { name: string; isDefault?: boolean },
>(
  surfaces: Surface[],
  themes: Theme[],
  drawnOf: (surface: Surface, chosen: Theme) => Theme | null,
) => {
  const swapTargets = new Set(surfaces.flatMap((surface) => Object.values(surface.colorThemeVariants ?? {})));

  return themes
    .filter((theme) => theme.isDefault || !swapTargets.has(theme.name))
    .map((theme) => ({
      theme,
      places: surfaces.flatMap((surface) => {
        const drawn = drawnOf(surface, theme);

        return drawn ? [{ surface, drawn }] : [];
      }),
    }));
};
