import { rgbOf } from './surface-levels';

type Channel = Partial<Record<'default' | 'hover' | 'focus' | 'active' | 'disabled', string>> & { default: string };
type Swatch = { color: Channel; onColor: Channel; inkColor?: Channel };

export type ContrastColorTheme = { name: string; primary: Swatch };
export type ContrastSurfaceTheme = {
  name: string;
  background: string;
  color: string;
  colorMuted: string;
  colorSubtle: string;
  colorThemeVariants?: Partial<Record<string, string>>;
};
export type ContrastThemes = { surfaceThemes?: ContrastSurfaceTheme[]; colorThemes?: ContrastColorTheme[] };

/** WCAG AA for text (1.4.3). */
export const TEXT_RATIO = 4.5;

/** WCAG AA for large text and non-text marks such as icons, separators and strokes (1.4.11). */
export const MARK_RATIO = 3;

/** The surface text roles and their thresholds: subtle text draws icons, separators and strokes, so it is held to {@link MARK_RATIO}. */
export const SURFACE_TEXT_ROLES = [
  { key: 'color', label: 'text', threshold: TEXT_RATIO },
  { key: 'colorMuted', label: 'muted text', threshold: TEXT_RATIO },
  { key: 'colorSubtle', label: 'subtle text', threshold: MARK_RATIO },
] as const;

export type SurfaceTextRole = (typeof SURFACE_TEXT_ROLES)[number]['key'];

/** The interactive states a tone is checked in; WCAG exempts disabled controls. */
export const TONE_STATES = ['rest', 'hover', 'focus', 'active'] as const;

export type ToneState = (typeof TONE_STATES)[number];

const luminanceOf = (channels: readonly number[]) => {
  const [r = 0, g = 0, b = 0] = channels.map((channel) => {
    const c = channel / 255;

    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * The WCAG contrast ratio of two theme colours (`r g b` or `h s% l%`), cut to one decimal so a shown ratio never
 * reaches a threshold the exact one misses; null when one cannot be read.
 */
export const contrastOf = (a: string | undefined, b: string | undefined) => {
  const first = a === undefined ? null : rgbOf(a);
  const second = b === undefined ? null : rgbOf(b);
  if (!first || !second) return null;

  const [light = 0, dark = 0] = [luminanceOf(first), luminanceOf(second)].sort((x, y) => y - x);

  return Math.floor(((light + 0.05) / (dark + 0.05)) * 10 + 1e-9) / 10;
};

/** A theme colour as a CSS colour, or null when it cannot be read. */
export const cssColorOf = (value: string) => {
  const channels = rgbOf(value);

  return channels ? `rgb(${channels.map((channel) => Math.round(channel)).join(' ')})` : null;
};

const toneStatesOf = (map: Partial<Channel> & { rest: string }, options: { activeFallsBackToHover: boolean }) => {
  const { rest } = map;
  const hover = map.hover || rest;

  return {
    rest,
    hover,
    focus: map.focus || hover,
    active: map.active || (options.activeFallsBackToHover ? hover : rest),
  } satisfies Record<ToneState, string>;
};

/** The runtime `--et-tone-*` colours of a swatch per state, resolved as the generated theme CSS resolves them. */
export const toneOf = ({ color, onColor, inkColor }: Swatch) => ({
  fill: toneStatesOf({ ...color, rest: color.default }, { activeFallsBackToHover: true }),
  onFill: toneStatesOf({ ...onColor, rest: onColor.default }, { activeFallsBackToHover: false }),
  text: toneStatesOf({ ...inkColor, rest: inkColor?.default || color.default }, { activeFallsBackToHover: false }),
});

/** The colour theme a surface draws in place of `chosen`: its `colorThemeVariants` entry, else `chosen` itself. */
export const drawnThemeOf = (
  surface: ContrastSurfaceTheme,
  options: { chosen: ContrastColorTheme; themes: ContrastColorTheme[] },
) => {
  const { chosen, themes } = options;
  const variant = surface.colorThemeVariants?.[chosen.name];

  return variant === undefined ? chosen : (themes.find((theme) => theme.name === variant) ?? null);
};

/** The colour themes an app picks itself: every registered one that no surface swaps in as a variant. */
export const chosenColorThemesOf = ({ surfaceThemes = [], colorThemes = [] }: ContrastThemes) => {
  const variants = new Set(surfaceThemes.flatMap((surface) => Object.values(surface.colorThemeVariants ?? {})));

  return colorThemes.filter((theme) => !variants.has(theme.name));
};

export type ContrastFinding =
  | {
      kind: 'surface-text';
      role: SurfaceTextRole;
      label: string;
      threshold: number;
      levels: { surface: string; ratio: number }[];
    }
  | { kind: 'on-fill'; theme: string; threshold: number; states: { state: ToneState; ratio: number }[] }
  | {
      kind: 'tone-text';
      theme: string;
      threshold: number;
      places: { surface: string; drawn: string; state: ToneState; ratio: number }[];
    };

const isBelow = (ratio: number | null, threshold: number): ratio is number => ratio !== null && ratio < threshold;

/**
 * The contrast findings of one product theme: per surface text role the levels whose background it misses its
 * threshold on, per colour theme the states whose on-fill misses it on the fill, and per chosen accent the
 * surface levels and states whose tone text (after the surface's swap) misses it on the background.
 */
export const contrastFindingsOf = (themes: ContrastThemes): ContrastFinding[] => {
  const surfaceThemes = themes.surfaceThemes ?? [];
  const colorThemes = themes.colorThemes ?? [];

  const surfaceText = SURFACE_TEXT_ROLES.flatMap(({ key, label, threshold }): ContrastFinding[] => {
    const levels = surfaceThemes.flatMap((surface) => {
      const ratio = contrastOf(surface[key], surface.background);

      return isBelow(ratio, threshold) ? [{ surface: surface.name, ratio }] : [];
    });

    return levels.length ? [{ kind: 'surface-text', role: key, label, threshold, levels }] : [];
  });

  const onFill = colorThemes.flatMap((theme): ContrastFinding[] => {
    const { fill, onFill: on } = toneOf(theme.primary);
    const states = TONE_STATES.flatMap((state) => {
      const ratio = contrastOf(on[state], fill[state]);

      return isBelow(ratio, TEXT_RATIO) ? [{ state, ratio }] : [];
    });

    return states.length ? [{ kind: 'on-fill', theme: theme.name, threshold: TEXT_RATIO, states }] : [];
  });

  const toneText = chosenColorThemesOf(themes).flatMap((chosen): ContrastFinding[] => {
    const places = surfaceThemes.flatMap((surface) => {
      const drawn = drawnThemeOf(surface, { chosen, themes: colorThemes });
      if (!drawn) return [];

      const { text } = toneOf(drawn.primary);

      return TONE_STATES.flatMap((state) => {
        const ratio = contrastOf(text[state], surface.background);

        return isBelow(ratio, TEXT_RATIO) ? [{ surface: surface.name, drawn: drawn.name, state, ratio }] : [];
      });
    });

    return places.length ? [{ kind: 'tone-text', theme: chosen.name, threshold: TEXT_RATIO, places }] : [];
  });

  return [...surfaceText, ...onFill, ...toneText];
};

const ratioOf = (ratio: number) => `${ratio.toFixed(1)}:1`;

const groupBy = <T>(items: T[], keyOf: (item: T) => string) =>
  [...new Set(items.map(keyOf))].map((key) => ({ key, items: items.filter((item) => keyOf(item) === key) }));

/** One line for a contrast finding: what misses its threshold, where, by how much, and the fix. */
export const contrastFindingMessageOf = (finding: ContrastFinding) => {
  if (finding.kind === 'surface-text') {
    const levels = finding.levels.map(({ surface, ratio }) => `${surface} ${ratioOf(ratio)}`).join(', ');

    return (
      `surface ${finding.label} (${finding.role}) under ${ratioOf(finding.threshold)} on its background: ` +
      `${levels}. Darken or lighten ${finding.role} on these levels.`
    );
  }

  if (finding.kind === 'on-fill') {
    const states = finding.states.map(({ state, ratio }) => `${state} ${ratioOf(ratio)}`).join(', ');

    return (
      `colour theme ${finding.theme}: on-fill under ${ratioOf(finding.threshold)} on the fill: ${states}. ` +
      'Move onColor or color of its primary swatch apart.'
    );
  }

  const surfaces = groupBy(finding.places, ({ surface }) => surface)
    .map(({ key, items }) => {
      const drawn = items[0]?.drawn === finding.theme ? '' : ` (as ${items[0]?.drawn})`;

      return `${key}${drawn} ${items.map(({ state, ratio }) => `${state} ${ratioOf(ratio)}`).join(', ')}`;
    })
    .join('; ');

  return (
    `colour theme ${finding.theme}: tone text under ${ratioOf(finding.threshold)} on surface levels: ${surfaces}. ` +
    'Adjust inkColor, or swap in a variant on these surfaces with colorThemeVariants.'
  );
};

/** The board labels of the surface text roles. */
export const BOARD_ROLE_LABELS: Record<SurfaceTextRole, string> = {
  color: 'Text',
  colorMuted: 'Text gedämpft',
  colorSubtle: 'Text dezent',
};

const pairOf = (label: string, colours: { text: string; background: string; threshold: number }) => {
  const { text, background, threshold } = colours;
  const ratio = contrastOf(text, background);

  return { label, text: cssColorOf(text), background: cssColorOf(background), ratio, below: isBelow(ratio, threshold) };
};

export type BoardPair = ReturnType<typeof pairOf>;

/** The board pairs of a product theme: each surface level with its text roles, each accent as fill and as text. */
export const colourBoardOf = (themes: ContrastThemes) => {
  const surfaces = themes.surfaceThemes ?? [];
  const colorThemes = themes.colorThemes ?? [];

  return {
    surfaces: surfaces.map((surface) => ({
      name: surface.name,
      pairs: SURFACE_TEXT_ROLES.map(({ key, threshold }) =>
        pairOf(BOARD_ROLE_LABELS[key], { text: surface[key], background: surface.background, threshold }),
      ),
    })),
    accents: chosenColorThemesOf(themes).map((chosen) => {
      const { fill, onFill } = toneOf(chosen.primary);

      return {
        name: chosen.name,
        fill: pairOf('Füllung', { text: onFill.rest, background: fill.rest, threshold: TEXT_RATIO }),
        asText: surfaces.flatMap((surface) => {
          const drawn = drawnThemeOf(surface, { chosen, themes: colorThemes });
          if (!drawn) return [];

          const label = drawn === chosen ? surface.name : `${surface.name} (als ${drawn.name})`;

          const text = toneOf(drawn.primary).text.rest;

          return [pairOf(label, { text, background: surface.background, threshold: TEXT_RATIO })];
        }),
      };
    }),
  };
};
