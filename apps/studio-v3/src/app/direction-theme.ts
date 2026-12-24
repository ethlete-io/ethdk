import { FONTS } from './fonts.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping; a value import would load studio-bridge and Angular
import type {
  Direction,
  DirectionFont,
  FlatPaletteColors,
  Pairing,
  PaletteColors,
  ProductThemes,
  SpacingScale,
  TypeFace,
} from './studio-bridge';

export type Rgb = [number, number, number];

const FONT_STACKS = Object.fromEntries(
  FONTS.map(({ family, fallback }) => [family, `'${family}', ${fallback}`]),
) as Record<DirectionFont, string>;

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

export const rgbOf = (hex: string): Rgb => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;

export const mix = (from: Rgb, [to, amount]: [Rgb, number]): Rgb =>
  from.map((value, index) => Math.round(value + ((to[index] ?? value) - value) * amount)) as Rgb;

const css = (rgb: Rgb) => `rgb(${rgb.join(' ')})`;

const luminance = (rgb: Rgb) => {
  const [r = 0, g = 0, b = 0] = rgb.map((value) => {
    const channel = value / 255;

    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrast = (a: Rgb, b: Rgb) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);

  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
};

/** The darker of two hex colours. */
export const darkerOf = (a: string, b: string) => (luminance(rgbOf(a)) <= luminance(rgbOf(b)) ? a : b);

const readableOn = (background: Rgb, { wanted, toward }: { wanted: Rgb; toward: Rgb }) => {
  for (let amount = 0; amount <= 1; amount += 0.1) {
    const candidate = mix(wanted, [toward, amount]);
    if (contrast(candidate, background) >= 4.5) return candidate;
  }

  return toward;
};

const triplet = (rgb: Rgb) => rgb.join(' ') as `${number} ${number} ${number}`;

const liftOf = (background: Rgb) => (luminance(background) < 0.2 ? WHITE : BLACK);

const swatchOf = (fill: Rgb, { background, text }: { background: Rgb; text: Rgb }) => {
  const lift = liftOf(background);
  const onFill = contrast(WHITE, fill) >= contrast(BLACK, fill) ? WHITE : BLACK;
  const away = onFill === WHITE ? BLACK : WHITE;
  const towardLift = mix(fill, [lift, 0.14]);
  const ink = readableOn(background, { wanted: fill, toward: text });

  return {
    color: {
      default: triplet(fill),
      hover: triplet(mix(fill, [away, 0.12])),
      focus: triplet(contrast(towardLift, onFill) >= 4.5 ? towardLift : mix(fill, [away, 0.14])),
      active: triplet(mix(fill, [away, 0.15])),
      disabled: triplet(mix(fill, [background, 0.55])),
    },
    onColor: {
      default: triplet(onFill),
      hover: triplet(onFill),
      focus: triplet(onFill),
      active: triplet(onFill),
      disabled: triplet(mix(onFill, [background, 0.4])),
    },
    inkColor: {
      default: triplet(ink),
      hover: triplet(ink),
      focus: triplet(ink),
      active: triplet(ink),
      disabled: triplet(mix(ink, [background, 0.5])),
    },
  };
};

const toneVarsOf = (word: string, states: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(states).map(([state, value]) => [
      `--et-tone-${word}-${state === 'default' ? 'rest' : state}`,
      `rgb(${value})`,
    ]),
  );

/** The SDK colour and surface theme variables of one direction, for a `[style]` binding on its frame. */
export const directionStyleOf = (direction: Direction): Record<string, string> => {
  const background = rgbOf(direction.colors.background);
  const text = rgbOf(direction.colors.text);
  const { color, onColor, inkColor } = swatchOf(rgbOf(direction.colors.primary), { background, text });
  const radius = `${direction.radius}px`;
  const font = FONT_STACKS[direction.fonts.body];

  return {
    '--et-surface-background': css(background),
    '--et-surface-next-background': css(mix(background, [liftOf(background), 0.05])),
    '--et-surface-text': css(text),
    '--et-surface-text-muted': css(mix(text, [background, 0.3])),
    '--et-surface-text-subtle': css(mix(text, [background, 0.45])),
    '--et-surface-border': css(mix(text, [background, 0.82])),
    '--et-surface-tint': css(mix(text, [background, 0.3])),
    ...toneVarsOf('fill', color),
    ...toneVarsOf('on-fill', onColor),
    ...toneVarsOf('text', inkColor),
    '--et-radius-xs': radius,
    '--et-radius-sm': radius,
    '--et-radius-md': radius,
    '--et-radius-lg': radius,
    '--et-font-family': font,
    'font-family': font,
    'color-scheme': liftOf(background) === WHITE ? 'dark' : 'light',
  };
};

const FALLBACK_SEMANTICS = { success: '#2e7d32', warning: '#b26a00', danger: '#c62828' };

/** The name of a surface theme in the SDK scheme: `<type>` at elevation 0, `<type>-elevated`, `<type>-elevated-<n>`, `<type>-sunken` below 0. */
export const surfaceThemeNameOf = ({ type, elevation }: { type: 'light' | 'dark'; elevation: number }) => {
  if (elevation === 0) return type;
  const step = Math.abs(elevation);

  return `${type}-${elevation > 0 ? 'elevated' : 'sunken'}${step === 1 ? '' : `-${step}`}`;
};

/** The SDK themes of a product: its own when the palette carries them, else made of the palette: three surfaces named by `surfaceThemeNameOf`, the colours `primary` and `accent` and one per semantic type. */
export const productThemesOf = (direction: Direction, palette: PaletteColors | null): ProductThemes => {
  if (palette?.themes) return palette.themes;
  const colors = palette ?? { ...FALLBACK_SEMANTICS, ...direction.colors, accent: direction.colors.primary };
  const background = rgbOf(colors.background);
  const text = rgbOf(colors.text);
  const lift = liftOf(background);
  const first = palette ? rgbOf(palette.surface) : mix(background, [lift, 0.05]);
  const muted = palette ? rgbOf(palette.textMuted) : mix(text, [background, 0.3]);
  const tint = mix(text, [background, 0.3]);
  const type: 'light' | 'dark' = lift === WHITE ? 'dark' : 'light';
  const surfaceOf = ({ elevation, fill }: { elevation: number; fill: Rgb }) => ({
    name: surfaceThemeNameOf({ type, elevation }),
    type,
    elevation,
    isDefault: elevation === 0,
    background: triplet(fill),
    color: triplet(text),
    colorMuted: triplet(muted),
    colorSubtle: triplet(mix(text, [background, 0.45])),
    border: triplet(palette ? rgbOf(palette.border) : mix(text, [background, 0.82])),
    tint: triplet(tint),
    controlText: {
      default: triplet(muted),
      hover: triplet(text),
      focus: triplet(text),
      active: triplet(text),
      disabled: triplet(mix(text, [background, 0.6])),
    },
  });
  const primaryOf = (hex: string) => ({ primary: swatchOf(rgbOf(hex), { background, text }) });

  return {
    surfaceThemes: [
      surfaceOf({ elevation: 0, fill: background }),
      surfaceOf({ elevation: 1, fill: first }),
      surfaceOf({ elevation: 2, fill: mix(first, [lift, 0.05]) }),
    ],
    colorThemes: [
      { name: 'primary', isDefault: true, ...primaryOf(colors.primary) },
      { name: 'accent', ...primaryOf(colors.accent) },
      { name: 'success', type: 'success' as const, ...primaryOf(colors.success) },
      { name: 'warning', type: 'warning' as const, ...primaryOf(colors.warning) },
      { name: 'danger', type: 'error' as const, ...primaryOf(colors.danger) },
    ],
  };
};

const isThemeVar = (name: string) => /^--et-(?:surface|tone)-|^color-scheme$/u.test(name);

/** The frame's style without the variables the registered SDK themes of `productThemesOf` set. */
export const withoutThemeVars = (style: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(style).filter(([name]) => !isThemeVar(name)));

export const fontStackOf = (face: TypeFace) => `'${face.font}', ${face.fallback}`;

/** The material tokens of a palette: `--material-surface` (the surface colour at the material's alpha), `--material-blur` and `--material-edge` (the light edge); opaque, unblurred and the border colour without a material. */
export const materialVarsOf = ({
  surface,
  border,
  text,
  material,
}: Pick<FlatPaletteColors, 'surface' | 'border' | 'text' | 'material'>): Record<string, string> => {
  if (!material) {
    return { '--material-surface': surface, '--material-blur': '0px', '--material-edge': border };
  }

  return {
    '--material-surface': `rgb(${rgbOf(surface).join(' ')} / ${material.alpha})`,
    '--material-blur': `${material.blur}px`,
    '--material-edge': `rgb(${rgbOf(text).join(' ')} / ${material.edge})`,
  };
};

/** The material a palette shows as a panel of its own, or null. */
export const drawnMaterialOf = (palette: PaletteColors | null) => {
  const material = palette?.material;

  return material && (material.alpha < 1 || material.blur > 0 || material.edge > 0) ? material : null;
};

/** The colours of `palette` with the direction's for each one a themes file leaves out. */
export const completeColorsOf = (direction: Direction, palette: PaletteColors) => {
  const {
    primary = direction.colors.primary,
    background = direction.colors.background,
    text = direction.colors.text,
  } = palette;

  return {
    primary,
    background,
    text,
    surface: palette.surface ?? background,
    border: palette.border ?? background,
    material: palette.material,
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

  const colors = completeColorsOf(direction, palette);
  const { primary, background, text } = colors;

  return {
    ...directionStyleOf({ ...direction, colors: { primary, background, text } }),
    ...(palette.surface && { '--et-surface-next-background': css(rgbOf(palette.surface)) }),
    ...(palette.border && { '--et-surface-border': css(rgbOf(palette.border)) }),
    ...(palette.textMuted && { '--et-surface-text-muted': css(rgbOf(palette.textMuted)) }),
    ...materialVarsOf(colors),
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

/** The heading font family and weight a page renders its titles with, from a chat's adopted steps. */
export const headingStyleOfChat = (chat: {
  adopted: Direction | null;
  typography: Pairing | null;
}): { fontFamily: string | null; fontWeight: number | null } => {
  const heading = chat.typography?.heading;
  const fontFamily = heading ? fontStackOf(heading) : chat.adopted ? headingFontOf(chat.adopted) : null;

  return { fontFamily, fontWeight: heading?.weight ?? null };
};
