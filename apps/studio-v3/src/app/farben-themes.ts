type ProductThemes = import('./studio-bridge').ProductThemes;
type ColorMap = ProductThemes['colorThemes'][number]['primary']['onColor'];

const STATES = [
  { key: 'default', label: 'Standard' },
  { key: 'hover', label: 'Darüber' },
  { key: 'focus', label: 'Fokus' },
  { key: 'active', label: 'Gedrückt' },
  { key: 'disabled', label: 'Deaktiviert' },
] as const;

const cssColorOf = (value: string) => (value.includes('%') ? `hsl(${value})` : `rgb(${value})`);

const stateColorOf = (colors: ColorMap, key: keyof ColorMap) =>
  cssColorOf(colors[key] ?? (key === 'focus' ? colors.hover : undefined) ?? colors.default);

const COLOR_LABELS: Record<string, string> = {
  primary: 'Primär',
  accent: 'Akzent',
  success: 'Erfolg',
  warning: 'Hinweis',
  danger: 'Fehler',
};

const levelLabelOf = ({ type, elevation }: { type: string; elevation: number }, isMixed: boolean) => {
  const level = elevation === 0 ? 'Grund' : `Stufe ${elevation}`;

  return isMixed ? `${level}, ${type === 'dark' ? 'dunkel' : 'hell'}` : level;
};

const levelsOf = (themes: ProductThemes['surfaceThemes']) => {
  const ground = themes.find(({ isDefault }) => isDefault) ?? themes[0];
  const isOther = ({ type }: { type: string }) => Number(type !== ground?.type);

  return themes.slice().sort((a, b) => isOther(a) - isOther(b) || a.elevation - b.elevation);
};

export const farbenThemesOf = ({ surfaceThemes, colorThemes }: ProductThemes) => ({
  states: STATES,
  surfaces: levelsOf(surfaceThemes).map(({ name, type, elevation, background, color, colorMuted, border, tint }) => ({
    name,
    label: levelLabelOf(
      { type, elevation },
      surfaceThemes.some((other) => other.type !== type),
    ),
    style: {
      '--et-surface-background': cssColorOf(background),
      '--et-surface-text': cssColorOf(color),
      '--et-surface-text-muted': cssColorOf(colorMuted),
      '--et-surface-border': cssColorOf(border),
    },
    tint: tint ? cssColorOf(tint) : null,
  })),
  colors: colorThemes.map(({ name, primary }) => ({
    name,
    label: COLOR_LABELS[name] ?? name,
    states: STATES.map(({ key }) => ({
      key,
      fill: stateColorOf(primary.color, key),
      text: stateColorOf(primary.onColor, key),
    })),
  })),
});
