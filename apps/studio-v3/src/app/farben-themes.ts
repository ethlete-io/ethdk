type ProductThemes = import('./studio-state').ProductThemes;
type ColorSwatch = ProductThemes['colorThemes'][number]['primary'];
type ColorMap = ColorSwatch['onColor'];

const STATES = [
  { key: 'default', label: 'Standard' },
  { key: 'hover', label: 'Darüber' },
  { key: 'focus', label: 'Fokus' },
  { key: 'active', label: 'Gedrückt' },
  { key: 'disabled', label: 'Deaktiviert' },
] as const;

export const cssColorOf = (value: string) => (value.includes('%') ? `hsl(${value})` : `rgb(${value})`);

/** The colour of `colors` for a state, with the fallbacks of the SDK's `et-color-interactive`. */
export const stateColorOf = (colors: ColorMap, key: keyof ColorMap) => {
  const { default: rest, hover = rest, focus = hover, active = focus, disabled = active } = colors;

  return cssColorOf({ default: rest, hover, focus, active, disabled }[key]);
};

/** What the SDK's filled button paints in each state: under the pointer the `active` colour, pressed its resting colour with a little of the label's. */
const filledButtonOf = ({ color, onColor }: ColorSwatch, key: keyof ColorMap) => {
  const text = stateColorOf(onColor, key);
  if (key === 'hover') return { fill: stateColorOf(color, 'active'), text };
  if (key === 'active') return { fill: `color-mix(in srgb, ${stateColorOf(color, 'default')} 96%, ${text})`, text };

  return { fill: stateColorOf(color, key), text };
};

const focusRingOf = ({ color, inkColor }: ColorSwatch, type: string | undefined) =>
  stateColorOf(type === 'dark' ? color : (inkColor ?? color), 'focus');

export const COLOR_LABELS: Record<string, string> = {
  primary: 'Primär',
  accent: 'Akzent',
  success: 'Erfolg',
  warning: 'Hinweis',
  danger: 'Fehler',
};

export const levelLabelOf = ({ type, elevation }: { type: string; elevation: number }, isMixed: boolean) => {
  const level = elevation === 0 ? 'Grund' : `Stufe ${elevation}`;

  return isMixed ? `${level}, ${type === 'dark' ? 'dunkel' : 'hell'}` : level;
};

const groundOf = (themes: ProductThemes['surfaceThemes']) => themes.find(({ isDefault }) => isDefault) ?? themes[0];

const surfaceStyleOf = ({ background, color, colorMuted, border }: ProductThemes['surfaceThemes'][number]) => ({
  '--et-surface-background': cssColorOf(background),
  '--et-surface-text': cssColorOf(color),
  '--et-surface-text-muted': cssColorOf(colorMuted),
  '--et-surface-border': cssColorOf(border),
});

const levelsOf = (themes: ProductThemes['surfaceThemes']) => {
  const ground = groundOf(themes);
  const isOther = ({ type }: { type: string }) => Number(type !== ground?.type);

  return themes.slice().sort((a, b) => isOther(a) - isOther(b) || a.elevation - b.elevation);
};

export const farbenThemesOf = ({ surfaceThemes, colorThemes }: ProductThemes) => {
  const ground = groundOf(surfaceThemes);

  return {
    states: STATES,
    ground: ground ? surfaceStyleOf(ground) : null,
    surfaces: levelsOf(surfaceThemes).map((theme) => ({
      name: theme.name,
      label: levelLabelOf(
        theme,
        surfaceThemes.some((other) => other.type !== theme.type),
      ),
      style: surfaceStyleOf(theme),
      tint: theme.tint ? cssColorOf(theme.tint) : null,
    })),
    colors: colorThemes.map(({ name, primary }) => ({
      name,
      label: COLOR_LABELS[name] ?? name,
      states: STATES.map(({ key }) => ({
        key,
        ...filledButtonOf(primary, key),
        ring: key === 'focus' ? focusRingOf(primary, ground?.type) : null,
      })),
    })),
  };
};
