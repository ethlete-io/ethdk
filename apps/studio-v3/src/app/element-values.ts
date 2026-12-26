import { completeColorsOf, designHostStyleOf, TYPE_SCALE } from './direction-theme.ts';
import { COLOR_LABELS, cssColorOf, levelLabelOf, stateColorOf } from './farben-themes.ts';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { Direction, Pairing, PaletteColors, ProductThemes, SpacingScale } from './studio-state';

type Foundation = { name: string; value: string; tokens: string[] };
type Color = Foundation & { isText?: boolean };
export type Foundations = { colors: Color[]; faces: Foundation[]; sizes: Foundation[]; spaces: Foundation[] };
type Sides = Record<'top' | 'right' | 'bottom' | 'left', string>;

/** What an element draws, as the browser computes it; a value it does not have is missing. */
export type DrawnValues = {
  text?: { family: string; size: string; color: string };
  fills: string[];
  borders: string[];
  padding: Sides;
  margin: Sides;
  gaps: { row: string; column: string };
  /** The custom properties the element's own styles name, per CSS property. */
  named: (property: string) => readonly string[];
};
export type ValueRow = { label: string; value: string };

export const OWN_VALUE = 'eigener Wert';

const channelsOf = (value: string) => (value.match(/-?[\d.]+(?:e-?\d+)?/gu) ?? []).map(Number);

const rgbOfHsl = ([hue = 0, saturation = 0, lightness = 0]: number[]) => {
  const [s, l] = [saturation / 100, lightness / 100];
  const channel = (offset: number) => {
    const at = (offset + hue / 30) % 12;

    return (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(at - 3, 9 - at, 1))) * 255;
  };

  return [channel(0), channel(8), channel(4)];
};

const rgbaOf = (value: string): number[] | null => {
  if (/^#[\da-f]{6}$/iu.test(value)) return [...[1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16)), 1];
  const channels = channelsOf(value.replace('color(srgb', ''));
  const alpha = channels[3] ?? 1;
  const rgb = channels.slice(0, 3);
  if (/^rgba?\(/u.test(value)) return [...rgb, alpha];
  if (/^hsla?\(/u.test(value)) return [...rgbOfHsl(rgb), alpha];

  return value.startsWith('color(srgb ') ? [...rgb.map((channel) => channel * 255), alpha] : null;
};

export const isTransparent = (color: string) => rgbaOf(color)?.[3] === 0;

const isSameColor = (a: string, b: string) => {
  const [one, other] = [rgbaOf(a), rgbaOf(b)];

  return !!one && !!other && one.every((value, at) => Math.abs(value - (other[at] ?? 0)) <= (at === 3 ? 0.005 : 1));
};

const isSamePixels = (a: string, b: string) => Math.abs(parseFloat(a) - parseFloat(b)) < 0.05;

const familyOf = (stack: string) =>
  stack
    .replace(/["']/gu, '')
    .replace(/\s*,\s*/gu, ',')
    .toLowerCase();

const isSameFamily = (a: string, b: string) => familyOf(a) === familyOf(b);

/** The text colours of a level that no foundation view shows: the SDK takes them from the text of that level. */
const weakerTextsOf = ({ colorSubtle, controlText }: ProductThemes['surfaceThemes'][number]): Color[] =>
  [
    { value: colorSubtle && cssColorOf(colorSubtle), tokens: ['surface-text-subtle'] },
    ...(['default', 'hover', 'focus', 'active', 'disabled'] as const).map((state) => ({
      value: controlText && stateColorOf(controlText, state),
      tokens: [state === 'default' ? 'surface-control-text' : `surface-control-text-${state}`],
    })),
  ].flatMap(({ value, tokens }) => (value ? [{ name: 'Text, abgeschwächt', value, tokens, isText: true }] : []));

const themeColorsOf = ({ surfaceThemes, colorThemes }: ProductThemes): Color[] => {
  const isMixed = new Set(surfaceThemes.map(({ type }) => type)).size > 1;
  const states = ['default', 'hover', 'focus', 'active', 'disabled'] as const;

  return [
    ...surfaceThemes.flatMap((theme): Color[] => [
      { name: levelLabelOf(theme, isMixed), value: cssColorOf(theme.background), tokens: ['surface-background'] },
      { name: 'Text', value: cssColorOf(theme.color), tokens: ['surface-text'], isText: true },
      { name: 'Gedämpft', value: cssColorOf(theme.colorMuted), tokens: ['surface-text-muted'], isText: true },
      ...weakerTextsOf(theme),
      { name: 'Rand', value: cssColorOf(theme.border), tokens: ['surface-border'] },
      ...(theme.tint ? [{ name: 'Tönung', value: cssColorOf(theme.tint), tokens: ['surface-tint'] }] : []),
    ]),
    ...colorThemes.flatMap(({ name, primary: { color, onColor, inkColor } }) =>
      states.flatMap((state): Color[] => {
        const label = COLOR_LABELS[name] ?? name;

        return [
          { name: label, value: stateColorOf(color, state), tokens: ['tone-fill', `${name}-fill`, name] },
          ...(inkColor
            ? [
                {
                  name: label,
                  value: stateColorOf(inkColor, state),
                  tokens: ['tone-text', `${name}-text`],
                  isText: true,
                },
              ]
            : []),
          {
            name: `Text auf ${label}`,
            value: stateColorOf(onColor, state),
            tokens: ['on-fill', `on-${name}`],
            isText: true,
          },
        ];
      }),
    ),
  ];
};

const paletteColorsOf = (
  direction: Direction,
  { palette, style }: { palette: PaletteColors | null; style: Record<string, string> },
): Color[] => {
  const { background, surface, border, text } = palette
    ? completeColorsOf(direction, palette)
    : (direction.colors as Partial<PaletteColors>);
  const colorOf = (
    name: string,
    { value, ...rest }: { value?: string; tokens: string[]; isText?: boolean },
  ): Color[] => (value ? [{ name, value, ...rest }] : []);

  return [
    ...colorOf('Hintergrund', { value: background, tokens: ['surface', 'surface-background'] }),
    ...colorOf('Fläche', {
      value: palette?.surface && surface,
      tokens: ['surface-elevated', 'surface-next-background'],
    }),
    ...colorOf('Text', { value: text, tokens: ['text', 'surface-text'], isText: true }),
    ...colorOf('Gedämpft', { value: palette?.textMuted, tokens: ['text-muted'], isText: true }),
    ...colorOf('Rahmen', { value: palette?.border && border, tokens: ['surface-border'] }),
    ...(['primary', 'accent', 'success', 'warning', 'danger'] as const).flatMap((role) =>
      colorOf(COLOR_LABELS[role] ?? role, {
        value: palette?.[role] ?? (role === 'primary' ? direction.colors.primary : undefined),
        tokens: [role],
      }),
    ),
    ...(palette?.material
      ? [
          ...colorOf('Material', { value: style['--material-surface'], tokens: ['material-surface'] }),
          ...colorOf('Kante', { value: style['--material-edge'], tokens: ['material-edge'] }),
        ]
      : []),
  ];
};

/** The foundations a product has now, under the names its foundation views show. */
export const foundationsOf = (
  direction: Direction,
  {
    palette,
    typography,
    spacing,
    themes,
  }: {
    palette: PaletteColors | null;
    typography: Pairing | null;
    spacing: SpacingScale | null;
    themes: ProductThemes | null;
  },
): Foundations => {
  const style = designHostStyleOf(direction, { palette, typography, spacing });

  return {
    colors: themes ? themeColorsOf(themes) : paletteColorsOf(direction, { palette, style }),
    faces: [
      { name: 'Text', value: style['--et-font-family'] ?? '', tokens: ['font-family'] },
      { name: 'Überschrift', value: style['--et-font-family-heading'] ?? '', tokens: ['font-family-heading'] },
    ],
    sizes: TYPE_SCALE.map(([step, rem]) => ({ name: step, value: `${rem * 10}px`, tokens: [`font-size-${step}`] })),
    spaces: spacing
      ? [
          ...spacing.steps.map((step, index) => ({
            name: `Stufe ${index + 1}`,
            value: `${spacing.base * step}px`,
            tokens: [`space-${index + 1}`],
          })),
          { name: 'Basis', value: `${spacing.base}px`, tokens: ['spacing'] },
        ]
      : [],
  };
};

/** The name of the foundation `value` has; of several the one the styles name, else the first. */
const nameIn = (
  foundations: readonly Foundation[],
  {
    value,
    isSame,
    named,
  }: { value: string; isSame: (a: string, b: string) => boolean; named: () => readonly string[] },
) => {
  const same = foundations.filter((one) => isSame(one.value, value));
  if (new Set(same.map(({ name }) => name)).size < 2) return same[0]?.name ?? OWN_VALUE;
  const names = named();
  const isNamed = ({ tokens }: Foundation) =>
    names.some((name) => tokens.some((token) => name === `--${token}` || name.endsWith(`-${token}`)));
  const exact = same.find(({ tokens }) =>
    names.some((name) => tokens.some((token) => name.replace(/^--(?:et-)?/u, '') === token)),
  );

  return (exact ?? same.find(isNamed) ?? same[0])?.name ?? OWN_VALUE;
};

const listOf = (values: readonly string[]) => [...new Set(values)].join(', ');

const AXES = [
  { sides: ['top', 'bottom'], word: 'senkrecht' },
  { sides: ['left', 'right'], word: 'waagerecht' },
] as const;
const SIDE_WORDS = { top: 'oben', right: 'rechts', bottom: 'unten', left: 'links' } as const;

const sidesText = (sides: Sides, nameOf: (value: string) => string) => {
  const names = Object.fromEntries(
    Object.entries(sides).map(([side, value]) => [side, parseFloat(value) ? nameOf(value) : '']),
  ) as Sides;
  const all = Object.values(names);
  if (all.every((name) => name === all[0])) return all[0] ?? '';

  return AXES.flatMap(({ sides: [first, second], word }) =>
    names[first] === names[second]
      ? names[first] && `${names[first]} ${word}`
      : [first, second].map((side) => names[side] && `${names[side]} ${SIDE_WORDS[side]}`),
  )
    .filter(Boolean)
    .join(', ');
};

/** The rows of the field at a marked element: what it draws, by the names of the foundations. */
export const valueRowsOf = (drawn: DrawnValues, { colors, faces, sizes, spaces }: Foundations): ValueRow[] => {
  const textColors = [...colors.filter(({ isText }) => isText), ...colors.filter(({ isText }) => !isText)];
  const fillColors = [...colors.filter(({ isText }) => !isText), ...colors.filter(({ isText }) => isText)];
  const colorOf = (from: readonly Color[], property: string) => (value: string) =>
    nameIn(from, { value, isSame: isSameColor, named: () => drawn.named(property) });
  const spaceOf = (property: string) => (value: string) =>
    nameIn(spaces, { value, isSame: isSamePixels, named: () => drawn.named(property) });
  const { text, gaps } = drawn;
  const type = text && [
    nameIn(faces, { value: text.family, isSame: isSameFamily, named: () => drawn.named('font-family') }),
    nameIn(sizes, { value: text.size, isSame: isSamePixels, named: () => drawn.named('font-size') }),
  ];
  const [row, column] = [
    parseFloat(gaps.row) ? spaceOf('row-gap')(gaps.row) : '',
    parseFloat(gaps.column) ? spaceOf('column-gap')(gaps.column) : '',
  ];

  return [
    { label: 'Schrift', value: type ? (type.every((name) => name === OWN_VALUE) ? OWN_VALUE : type.join(', ')) : '' },
    { label: 'Schriftfarbe', value: text ? colorOf(textColors, 'color')(text.color) : '' },
    { label: 'Füllung', value: listOf(drawn.fills.map(colorOf(fillColors, 'background-color'))) },
    { label: 'Linie', value: listOf(drawn.borders.map(colorOf(fillColors, 'border-top-color'))) },
    { label: 'Innenabstand', value: sidesText(drawn.padding, spaceOf('padding-top')) },
    {
      label: 'Lücke',
      value:
        row === column ? row : [row && `${row} senkrecht`, column && `${column} waagerecht`].filter(Boolean).join(', '),
    },
    { label: 'Außenabstand', value: sidesText(drawn.margin, spaceOf('margin-top')) },
  ].filter(({ value }) => value);
};

type Box = { left: number; top: number; width: number; height: number };
const GAP = 8;
/** What Studio's tools take at the lower edge of the canvas, and the names of a frame and its row above the frame. */
const TOOLS_ROOM = 72;
const NAMES_ROOM = 72;

/** Where a field of `size` stands: beside `mark` and the row of its name tag, inside `view`, clear of Studio's tools and names; over the mark only where no side has room. */
export const besideMark = (
  mark: Box,
  {
    size,
    view: { width, height },
    tag,
    frameTop,
  }: {
    size: { width: number; height: number };
    view: { width: number; height: number };
    tag: { top: number; height: number };
    frameTop: number;
  },
) => {
  const view = { width, height: height - TOOLS_ROOM };
  const [right, bottom] = [mark.left + mark.width, mark.top + mark.height];
  const within = (value: number, max: number) => Math.max(GAP, Math.min(value, max - GAP));
  const left = within(mark.left, view.width - size.width);
  const top = within(mark.top, view.height - size.height);
  const below = Math.max(bottom, tag.top >= bottom ? tag.top + tag.height : 0) + GAP;
  const aboveMark = Math.min(mark.top, tag.top) - GAP - size.height;
  const isOverNames = aboveMark < frameTop && aboveMark + size.height > frameTop - NAMES_ROOM;
  const above = isOverNames ? frameTop - NAMES_ROOM - size.height : aboveMark;
  if (below + size.height + GAP <= view.height) return { left, top: below };
  if (above >= GAP) return { left, top: above };
  const besideTop =
    tag.top < mark.top ? Math.min(Math.max(top, tag.top + tag.height + GAP), view.height - size.height - GAP) : top;
  if (right + GAP + size.width + GAP <= view.width) return { left: right + GAP, top: besideTop };
  if (mark.left - GAP - size.width >= GAP) return { left: mark.left - GAP - size.width, top: besideTop };

  return { left: view.width - size.width - GAP, top: view.height - size.height - GAP };
};
