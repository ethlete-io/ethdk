// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type { Direction, DirectionFont, Pairing, PaletteColors, SpacingScale, TypeFace } from './studio-bridge';

type Rgb = [number, number, number];

const FONT_STACKS: Record<DirectionFont, string> = {
  Inter: "'Inter', sans-serif",
  Jost: "'Jost', sans-serif",
  Serif: "ui-serif, Georgia, 'Times New Roman', serif",
};

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

const rgbOf = (hex: string): Rgb => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;

const mix = (from: Rgb, [to, amount]: [Rgb, number]): Rgb =>
  from.map((value, index) => Math.round(value + ((to[index] ?? value) - value) * amount)) as Rgb;

const css = (rgb: Rgb) => `rgb(${rgb.join(' ')})`;

const luminance = (rgb: Rgb) => {
  const [r = 0, g = 0, b = 0] = rgb.map((value) => {
    const channel = value / 255;

    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: Rgb, b: Rgb) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);

  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
};

const readableOn = (background: Rgb, { wanted, toward }: { wanted: Rgb; toward: Rgb }) => {
  for (let amount = 0; amount <= 1; amount += 0.1) {
    const candidate = mix(wanted, [toward, amount]);
    if (contrast(candidate, background) >= 4.5) return candidate;
  }

  return toward;
};

/** The SDK colour and surface theme variables of one direction, for a `[style]` binding on its frame. */
export const directionStyleOf = (direction: Direction): Record<string, string> => {
  const primary = rgbOf(direction.colors.primary);
  const background = rgbOf(direction.colors.background);
  const text = rgbOf(direction.colors.text);
  const dark = luminance(background) < 0.2;
  const lift = dark ? WHITE : BLACK;
  const onFill = contrast(WHITE, primary) >= contrast(BLACK, primary) ? WHITE : BLACK;
  const away = onFill === WHITE ? BLACK : WHITE;
  const tintOf = (amount: number) => {
    const towardLift = mix(primary, [lift, amount]);

    return contrast(towardLift, onFill) >= 4.5 ? towardLift : mix(primary, [away, amount]);
  };
  const ink = readableOn(background, { wanted: primary, toward: text });
  const radius = `${direction.radius}px`;
  const font = FONT_STACKS[direction.fonts.body];

  return {
    '--et-surface-background': css(background),
    '--et-surface-next-background': css(mix(background, [lift, 0.05])),
    '--et-surface-text': css(text),
    '--et-surface-text-muted': css(mix(text, [background, 0.3])),
    '--et-surface-text-subtle': css(mix(text, [background, 0.45])),
    '--et-surface-border': css(mix(text, [background, 0.82])),
    '--et-surface-tint': css(mix(text, [background, 0.3])),
    '--et-tone-fill-rest': css(primary),
    '--et-tone-fill-hover': css(mix(primary, [away, 0.12])),
    '--et-tone-fill-focus': css(tintOf(0.14)),
    '--et-tone-fill-active': css(mix(primary, [away, 0.15])),
    '--et-tone-fill-disabled': css(mix(primary, [background, 0.55])),
    '--et-tone-on-fill-rest': css(onFill),
    '--et-tone-on-fill-hover': css(onFill),
    '--et-tone-on-fill-focus': css(onFill),
    '--et-tone-on-fill-active': css(onFill),
    '--et-tone-on-fill-disabled': css(mix(onFill, [background, 0.4])),
    '--et-tone-text-rest': css(ink),
    '--et-tone-text-hover': css(ink),
    '--et-tone-text-focus': css(ink),
    '--et-tone-text-active': css(ink),
    '--et-tone-text-disabled': css(mix(ink, [background, 0.5])),
    '--et-radius-xs': radius,
    '--et-radius-sm': radius,
    '--et-radius-md': radius,
    '--et-radius-lg': radius,
    '--et-font-family': font,
    'font-family': font,
    'color-scheme': dark ? 'dark' : 'light',
  };
};

export const fontStackOf = (face: TypeFace) => `'${face.font}', ${face.fallback}`;

/** The material tokens of a palette: `--material-surface` (the surface colour at the material's alpha), `--material-blur` and `--material-edge` (the light edge); opaque, unblurred and the border colour without a material. */
export const materialVarsOf = ({ surface, border, text, material }: PaletteColors): Record<string, string> => {
  if (!material) {
    return { '--material-surface': surface, '--material-blur': '0px', '--material-edge': border };
  }

  return {
    '--material-surface': `rgb(${rgbOf(surface).join(' ')} / ${material.alpha})`,
    '--material-blur': `${material.blur}px`,
    '--material-edge': `rgb(${rgbOf(text).join(' ')} / ${material.edge})`,
  };
};

const paletteStyleOf = (direction: Direction, palette: PaletteColors | null): Record<string, string> => {
  if (!palette) {
    const style = directionStyleOf(direction);

    return {
      ...style,
      '--material-surface': style['--et-surface-next-background'] ?? '',
      '--material-blur': '0px',
      '--material-edge': style['--et-surface-border'] ?? '',
    };
  }

  const { primary, background, text } = palette;

  return {
    ...directionStyleOf({ ...direction, colors: { primary, background, text } }),
    '--et-surface-next-background': css(rgbOf(palette.surface)),
    '--et-surface-border': css(rgbOf(palette.border)),
    '--et-surface-text-muted': css(rgbOf(palette.textMuted)),
    ...materialVarsOf(palette),
  };
};

const SITE_SPACES_PX = [6, 8, 16, 20, 24, 40, 56];

const px = (value: number) => `${value}px`;

const spacingStyleOf = (spacing: SpacingScale | null): Record<string, string> => {
  if (!spacing) return Object.fromEntries(SITE_SPACES_PX.map((value, index) => [`--space-${index + 1}`, px(value)]));

  const { base, steps, radius } = spacing;

  return {
    '--spacing': px(base),
    '--et-spacing': px(base),
    ...Object.fromEntries(steps.map((step, index) => [`--space-${index + 1}`, px(base * step)])),
    '--et-radius-xs': px(radius.sm),
    '--et-radius-sm': px(radius.sm),
    '--et-radius-md': px(radius.md),
    '--et-radius-lg': px(radius.lg),
    '--et-radius-xl': px(radius.lg),
  };
};

/** The product's text size scale: one `--font-size-<step>` token per step, in rem of the product's 10px root. */
export const TYPE_SCALE: readonly (readonly [step: string, rem: number])[] = [
  ['xs', 1.2],
  ['sm', 1.4],
  ['md', 1.6],
  ['lg', 1.8],
  ['xl', 2.2],
  ['2xl', 2.8],
  ['3xl', 3.6],
  ['4xl', 4.8],
];

/** The scale as CSS custom properties, e.g. `--font-size-md: 1.6rem`. */
export const typeScaleVarsOf = (): Record<string, string> =>
  Object.fromEntries(TYPE_SCALE.map(([step, rem]) => [`--font-size-${step}`, `${rem}rem`]));

/** The direction's theme variables with the adopted palette, font pairing and spacing scale laid over its own, plus the text size scale. */
export const siteStyleOf = (
  direction: Direction,
  {
    palette,
    typography,
    spacing,
  }: { palette: PaletteColors | null; typography: Pairing | null; spacing: SpacingScale | null },
): Record<string, string> => {
  const style = { ...paletteStyleOf(direction, palette), ...spacingStyleOf(spacing), ...typeScaleVarsOf() };
  if (!typography) return style;

  const body = fontStackOf(typography.body);

  return { ...style, '--et-font-family': body, 'font-family': body };
};

/** The theme variables a design component frame's host gets: `siteStyleOf` plus the heading font token the design's Tailwind theme reads. */
export const designHostStyleOf = (
  direction: Direction,
  theme: { palette: PaletteColors | null; typography: Pairing | null; spacing: SpacingScale | null },
): Record<string, string> => ({
  ...siteStyleOf(direction, theme),
  '--et-font-family-heading': theme.typography ? fontStackOf(theme.typography.heading) : headingFontOf(direction),
});

/** The SDK tone variables of one fill colour, for a badge in that colour. */
export const toneStyleOf = (fill: string): Record<string, string> => {
  const rgb = rgbOf(fill);
  const onFill = contrast(WHITE, rgb) >= contrast(BLACK, rgb) ? WHITE : BLACK;

  return { '--et-tone-fill-rest': css(rgb), '--et-tone-on-fill-rest': css(onFill) };
};

export const headingFontOf = (direction: Direction) => FONT_STACKS[direction.fonts.heading];

/** The theme variables the page frame gets, from a chat's adopted steps; empty until a direction is adopted. */
export const siteStyleOfChat = (chat: {
  adopted: Direction | null;
  colors: { colors: PaletteColors } | null;
  typography: Pairing | null;
  spacing: SpacingScale | null;
}): Record<string, string> =>
  chat.adopted
    ? siteStyleOf(chat.adopted, {
        palette: chat.colors?.colors ?? null,
        typography: chat.typography,
        spacing: chat.spacing,
      })
    : {};

/** The heading font family and weight a page renders its titles with, from a chat's adopted steps. */
export const headingStyleOfChat = (chat: {
  adopted: Direction | null;
  typography: Pairing | null;
}): { fontFamily: string | null; fontWeight: number | null } => {
  const heading = chat.typography?.heading;
  const fontFamily = heading ? fontStackOf(heading) : chat.adopted ? headingFontOf(chat.adopted) : null;

  return { fontFamily, fontWeight: heading?.weight ?? null };
};
