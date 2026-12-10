type Channel = { default: string };
type SwatchLike = { color: Channel; onColor: Channel; inkColor?: Channel };
export type BoardColorTheme = { name: string; primary: SwatchLike };
export type BoardSurfaceTheme = {
  name: string;
  background: string;
  color: string;
  colorMuted: string;
  colorSubtle: string;
};

export const AA_RATIO = 4.5;
export const SPACING_FACTORS = [1, 2, 3, 4, 6, 8];

const TEXT_ROLES = [
  ['color', 'Text'],
  ['colorMuted', 'Text gedämpft'],
  ['colorSubtle', 'Text dezent'],
] as const;

const hslToRgb = (h: number, s: number, l: number) => {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;

    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };

  return [f(0), f(8), f(4)];
};

/** The sRGB channels of a theme colour, `r g b` or `h s% l%`; null for any other form. */
export const channelsOf = (value: string): number[] | null => {
  const parts = value.trim().split(/\s+/u);
  if (parts.length !== 3) return null;

  if (parts[1]?.endsWith('%') && parts[2]?.endsWith('%')) {
    const [h, s, l] = parts.map((part) => Number.parseFloat(part));

    return [h, s, l].every(Number.isFinite) ? hslToRgb(h ?? 0, (s ?? 0) / 100, (l ?? 0) / 100) : null;
  }

  const rgb = parts.map(Number);

  return rgb.every((channel) => Number.isFinite(channel)) ? rgb : null;
};

export const cssColorOf = (value: string) => {
  const channels = channelsOf(value);

  return channels ? `rgb(${channels.map((channel) => Math.round(channel)).join(' ')})` : null;
};

const luminanceOf = (channels: number[]) => {
  const [r = 0, g = 0, b = 0] = channels.map((channel) => {
    const c = channel / 255;

    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The WCAG contrast ratio of two theme colours, rounded to one decimal; null when one cannot be read. */
export const contrastOf = (a: string, b: string) => {
  const first = channelsOf(a);
  const second = channelsOf(b);
  if (!first || !second) return null;

  const [light, dark] = [luminanceOf(first), luminanceOf(second)].sort((x, y) => y - x);

  return Math.round((((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05)) * 10) / 10;
};

const pairOf = (label: string, text: string, background: string) => ({
  label,
  text: cssColorOf(text),
  background: cssColorOf(background),
  ratio: contrastOf(text, background),
});

export type BoardPair = ReturnType<typeof pairOf>;

export const colourBoardOf = (themes: { surfaceThemes?: BoardSurfaceTheme[]; colorThemes?: BoardColorTheme[] }) => {
  const surfaces = themes.surfaceThemes ?? [];

  return {
    surfaces: surfaces.map((surface) => ({
      name: surface.name,
      pairs: TEXT_ROLES.map(([key, label]) => pairOf(label, surface[key], surface.background)),
    })),
    accents: (themes.colorThemes ?? []).map(({ name, primary }) => ({
      name,
      fill: pairOf('Füllung', primary.onColor.default, primary.color.default),
      asText: surfaces.map((surface) =>
        pairOf(surface.name, (primary.inkColor ?? primary.color).default, surface.background),
      ),
    })),
  };
};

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
