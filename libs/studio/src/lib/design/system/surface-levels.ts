export type SurfaceLevel = { name: string; type: string; elevation: number; background: string; border?: string };

export type AdjacentSurfaceLevels = {
  type: string;
  lower: SurfaceLevel;
  upper: SurfaceLevel;
  deltaE: number;
  borderDeltaE: number | null;
};

export type CloseSurfaceLevels = AdjacentSurfaceLevels & { minDeltaE: number };

/**
 * Below this CIEDE2000 distance a level's background does not stand out at a glance from the level it stacks on,
 * unless the product sets its own `surfaceLevelMinDeltaE` in `.ethlete/design/config.json`.
 */
export const SURFACE_LEVEL_MIN_DELTA_E = 5;

/** A product's `surfaceLevelMinDeltaE` when it is a positive number, else {@link SURFACE_LEVEL_MIN_DELTA_E}. */
export const surfaceLevelMinDeltaEOf = (configured: unknown) =>
  typeof configured === 'number' && Number.isFinite(configured) && configured > 0
    ? configured
    : SURFACE_LEVEL_MIN_DELTA_E;

const hslToRgb = ([h, s, l]: readonly [number, number, number]) => {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;

    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };

  return [f(0), f(8), f(4)] as const;
};

/** The sRGB channels of a theme colour, `r g b` or `h s% l%`; null for any other form. */
export const rgbOf = (value: string): readonly [number, number, number] | null => {
  const parts = value.trim().split(/\s+/u);
  if (parts.length !== 3) return null;

  const numbers = parts.map((part) => Number.parseFloat(part));
  if (!numbers.every(Number.isFinite)) return null;

  const [first = 0, second = 0, third = 0] = numbers;

  if (parts[1]?.endsWith('%') && parts[2]?.endsWith('%')) return hslToRgb([first, second / 100, third / 100]);

  return parts.every((part) => /^-?[\d.]+$/u.test(part)) ? [first, second, third] : null;
};

const linear = (channel: number) => {
  const c = channel / 255;

  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const labOf = ([r, g, b]: readonly [number, number, number]) => {
  const [lr, lg, lb] = [linear(r), linear(g), linear(b)];
  const x = (0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / 0.95047;
  const y = 0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb;
  const z = (0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);

  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))] as const;
};

const RAD = Math.PI / 180;

const hueOf = (b: number, a: number) => {
  if (a === 0 && b === 0) return 0;

  const hue = Math.atan2(b, a) / RAD;

  return hue < 0 ? hue + 360 : hue;
};

/** The CIEDE2000 distance of two sRGB colours. */
export const deltaE2000 = (first: readonly [number, number, number], second: readonly [number, number, number]) => {
  const [l1, a1, b1] = labOf(first);
  const [l2, a2, b2] = labOf(second);
  const chromaMean = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const g = 0.5 * (1 - Math.sqrt(chromaMean ** 7 / (chromaMean ** 7 + 25 ** 7)));
  const ap1 = (1 + g) * a1;
  const ap2 = (1 + g) * a2;
  const cp1 = Math.hypot(ap1, b1);
  const cp2 = Math.hypot(ap2, b2);
  const hp1 = hueOf(b1, ap1);
  const hp2 = hueOf(b2, ap2);
  const bothChroma = cp1 * cp2 !== 0;
  let dh = bothChroma ? hp2 - hp1 : 0;
  if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;

  const dL = l2 - l1;
  const dC = cp2 - cp1;
  const dH = 2 * Math.sqrt(cp1 * cp2) * Math.sin((dh / 2) * RAD);
  const lMean = (l1 + l2) / 2;
  const cpMean = (cp1 + cp2) / 2;
  let hMean = hp1 + hp2;
  if (bothChroma) {
    if (Math.abs(hp1 - hp2) > 180) hMean += hMean < 360 ? 360 : -360;
    hMean /= 2;
  }

  const t =
    1 -
    0.17 * Math.cos((hMean - 30) * RAD) +
    0.24 * Math.cos(2 * hMean * RAD) +
    0.32 * Math.cos((3 * hMean + 6) * RAD) -
    0.2 * Math.cos((4 * hMean - 63) * RAD);
  const rotation = 30 * Math.exp(-(((hMean - 275) / 25) ** 2));
  const rc = 2 * Math.sqrt(cpMean ** 7 / (cpMean ** 7 + 25 ** 7));
  const sl = 1 + (0.015 * (lMean - 50) ** 2) / Math.sqrt(20 + (lMean - 50) ** 2);
  const sc = 1 + 0.045 * cpMean;
  const sh = 1 + 0.015 * cpMean * t;
  const rt = -Math.sin(2 * rotation * RAD) * rc;

  return Math.sqrt((dL / sl) ** 2 + (dC / sc) ** 2 + (dH / sh) ** 2 + rt * (dC / sc) * (dH / sh));
};

const roundedDeltaE = (first: readonly [number, number, number], second: readonly [number, number, number]) =>
  Math.round(deltaE2000(first, second) * 100) / 100;

/**
 * Each pair of surface levels of one `type` at elevation n and n + 1 (the level overlays, filled fields and
 * `etAutoSurface` resolve on n) with the CIEDE2000 distance of their backgrounds and borders.
 */
export const adjacentSurfaceLevelsOf = (surfaceThemes: readonly SurfaceLevel[]): AdjacentSurfaceLevels[] =>
  surfaceThemes.flatMap((lower) => {
    const upper = surfaceThemes.find((theme) => theme.type === lower.type && theme.elevation === lower.elevation + 1);
    const lowerRgb = rgbOf(lower.background);
    const upperRgb = upper && rgbOf(upper.background);
    if (!upper || !lowerRgb || !upperRgb) return [];

    const lowerBorder = lower.border === undefined ? null : rgbOf(lower.border);
    const upperBorder = upper.border === undefined ? null : rgbOf(upper.border);
    const borderDeltaE = lowerBorder && upperBorder ? roundedDeltaE(lowerBorder, upperBorder) : null;

    return [{ type: lower.type, lower, upper, deltaE: roundedDeltaE(lowerRgb, upperRgb), borderDeltaE }];
  });

/** Each pair of {@link adjacentSurfaceLevelsOf} whose backgrounds lie under `minDeltaE` apart. */
export const closeSurfaceLevelsOf = (
  surfaceThemes: readonly SurfaceLevel[],
  minDeltaE = SURFACE_LEVEL_MIN_DELTA_E,
): CloseSurfaceLevels[] =>
  adjacentSurfaceLevelsOf(surfaceThemes)
    .filter(({ deltaE }) => deltaE < minDeltaE)
    .map((pair) => ({ ...pair, minDeltaE }));

const levelOf = ({ name, elevation }: SurfaceLevel) => `${name} (elevation ${elevation})`;

const borderOf = (borderDeltaE: number | null) =>
  borderDeltaE === null ? '' : borderDeltaE === 0 ? ', same border' : `, own border (ΔE ${borderDeltaE.toFixed(2)})`;

/** One line for a too-close pair: the type, both levels, their background and border distance, and the fix. */
export const closeSurfaceLevelsMessageOf = ({
  type,
  lower,
  upper,
  deltaE,
  borderDeltaE,
  minDeltaE,
}: CloseSurfaceLevels) =>
  `${type} surface levels ${levelOf(lower)} and ${levelOf(upper)}: ` +
  (deltaE === 0 ? 'same background (ΔE 0)' : `background ΔE ${deltaE.toFixed(2)}`) +
  `${borderOf(borderDeltaE)}, under ${minDeltaE}: a surface on ${upper.name} barely shows on ` +
  `${lower.name}. Move the backgrounds apart, or override border or text of ${upper.name}.`;
