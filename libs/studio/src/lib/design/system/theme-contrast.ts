import { rgbOf } from './surface-levels';

type Channel = Partial<Record<'default' | 'hover' | 'focus' | 'active' | 'disabled', string>> & { default: string };
type Swatch = { color: Channel; onColor: Channel; inkColor?: Channel };

export type ContrastColorTheme = { name: string; isDefault?: boolean; primary: Swatch };
export type ContrastSurfaceTheme = {
  name: string;
  isDefault?: boolean;
  type?: string;
  elevation?: number;
  background: string;
  color: string;
  colorMuted: string;
  colorSubtle: string;
  colorThemeVariants?: Partial<Record<string, string>>;
};
export type ContrastThemes = { surfaceThemes?: ContrastSurfaceTheme[]; colorThemes?: ContrastColorTheme[] };

/**
 * A colour theme a user places a part in, on the surface it sits on there: `surface` null is the base surface,
 * `raise` the elevation steps above it within its type.
 */
export type PlacedColorPair = { color: string; surface: string | null; raise: number };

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

/** The fill opacity of the SDK tonal variant (`badge.component.css`); a change there changes the pair measured here. */
const TONAL_FILL_OPACITY = 0.16;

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
  const variant = chosen.name === 'surface' ? undefined : surface.colorThemeVariants?.[chosen.name];

  return variant === undefined ? chosen : (themes.find((theme) => theme.name === variant) ?? null);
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
      kind: 'tonal-text';
      theme: string;
      threshold: number;
      places: { surface: string; drawn: string; ratio: number }[];
    }
  | {
      kind: 'tone-text';
      theme: string;
      placed: boolean;
      threshold: number;
      places: { surface: string; drawn: string; state: ToneState; ratio: number; readable: string[] }[];
    };

/** The colour themes whose tone text reads on `surface` in every checked state. */
const readableTintsOf = (surface: ContrastSurfaceTheme, colorThemes: ContrastColorTheme[]) =>
  colorThemes
    .filter((theme) => {
      const { text } = toneOf(theme.primary);

      return TONE_STATES.every((state) => !isBelow(contrastOf(text[state], surface.background), TEXT_RATIO));
    })
    .map((theme) => theme.name);

/** The contrast of the tone text on its own 16 % tint over `surface`, as the SDK tonal variant (badge, chip) draws it. */
const tonalRatioOf = (theme: ContrastColorTheme, surface: ContrastSurfaceTheme) => {
  const { fill, text } = toneOf(theme.primary);
  const fillChannels = rgbOf(fill.rest);
  const base = rgbOf(surface.background);
  if (!fillChannels || !base) return null;

  const tint = base.map((channel, index) => {
    const over = fillChannels[index] ?? 0;

    return Math.round(over * TONAL_FILL_OPACITY + channel * (1 - TONAL_FILL_OPACITY));
  });

  return contrastOf(text.rest, tint.join(' '));
};

const isBelow = (ratio: number | null, threshold: number): ratio is number => ratio !== null && ratio < threshold;

/** The surface level a placed pair sits on: its named surface, else the default one, raised within its type. */
const placedSurfaceOf = ({ surface, raise }: PlacedColorPair, surfaces: ContrastSurfaceTheme[]) => {
  const base = surfaces.find(({ isDefault }) => isDefault) ?? surfaces[0];
  const named = surface === null ? base : surfaces.find(({ name }) => name === surface);
  if (!named || !raise || named.elevation === undefined) return named;

  const elevation = named.elevation + raise;

  return surfaces.find((entry) => entry.type === named.type && entry.elevation === elevation) ?? named;
};

/** The colour themes and surface levels a drawing renders a tonal part on; `null` is the default one, `'all'` every one. */
export type RenderedTonal = {
  colors: readonly (string | null)[] | 'all';
  surfaces: readonly (string | null)[] | 'all';
};

const isRendered = (rendered: readonly (string | null)[] | 'all', theme: { name: string; isDefault?: boolean }) =>
  rendered === 'all' || rendered.includes(theme.name) || (!!theme.isDefault && rendered.includes(null));

/**
 * The colour themes whose text misses AA on its own tint (SDK badge, chip), with the surfaces it does on; `rendered`
 * narrows both to what a drawing shows.
 */
export const tonalContrastFindingsOf = (themes: ContrastThemes, rendered?: RenderedTonal): ContrastFinding[] => {
  const surfaceThemes = themes.surfaceThemes ?? [];
  const colorThemes = themes.colorThemes ?? [];
  const swapTargets = new Set(surfaceThemes.flatMap((surface) => Object.values(surface.colorThemeVariants ?? {})));

  return colorThemes
    .filter((theme) => theme.isDefault || !swapTargets.has(theme.name))
    .filter((theme) => !rendered || isRendered(rendered.colors, theme))
    .flatMap((theme): ContrastFinding[] => {
      const places = surfaceThemes
        .filter((surface) => !rendered || isRendered(rendered.surfaces, surface))
        .flatMap((surface) => {
          const drawn = drawnThemeOf(surface, { chosen: theme, themes: colorThemes });
          const ratio = drawn ? tonalRatioOf(drawn, surface) : null;

          return drawn && isBelow(ratio, TEXT_RATIO) ? [{ surface: surface.name, drawn: drawn.name, ratio }] : [];
        });

      return places.length ? [{ kind: 'tonal-text', theme: theme.name, threshold: TEXT_RATIO, places }] : [];
    });
};

/**
 * The contrast findings of one product theme: per surface text role the levels whose background it misses its
 * threshold on, per colour theme the states whose on-fill misses it on the fill, and per default accent, or per
 * colour theme a user places on a surface (`placed`), the surface levels and states whose tone text (after the
 * surface's swap) misses it on the background.
 */
export const contrastFindingsOf = (
  themes: ContrastThemes,
  options: { placed?: readonly PlacedColorPair[] } = {},
): ContrastFinding[] => {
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

  const toneTextOf = (chosen: ContrastColorTheme, where: { surfaces: ContrastSurfaceTheme[]; placed: boolean }) => {
    const { surfaces, placed } = where;
    const places = surfaces.flatMap((surface) => {
      const drawn = drawnThemeOf(surface, { chosen, themes: colorThemes });
      if (!drawn) return [];

      const { text } = toneOf(drawn.primary);

      return TONE_STATES.flatMap((state) => {
        const ratio = contrastOf(text[state], surface.background);

        return isBelow(ratio, TEXT_RATIO)
          ? [
              {
                surface: surface.name,
                drawn: drawn.name,
                state,
                ratio,
                readable: readableTintsOf(surface, colorThemes),
              },
            ]
          : [];
      });
    });

    return places.length
      ? [{ kind: 'tone-text' as const, theme: chosen.name, placed, threshold: TEXT_RATIO, places }]
      : [];
  };

  const toneText = colorThemes.flatMap((theme): ContrastFinding[] => {
    if (theme.isDefault) return toneTextOf(theme, { surfaces: surfaceThemes, placed: false });

    const surfaces = (options.placed ?? []).flatMap((pair) => {
      const surface = pair.color === theme.name ? placedSurfaceOf(pair, surfaceThemes) : undefined;

      return surface ? [surface] : [];
    });

    return toneTextOf(theme, { surfaces: [...new Set(surfaces)], placed: true });
  });

  const tonalText = tonalContrastFindingsOf(themes);

  return [...surfaceText, ...onFill, ...toneText, ...tonalText];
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
      'Fill with another tint theme of the product whose on-fill reads.'
    );
  }

  if (finding.kind === 'tonal-text') {
    const surfaces = finding.places
      .map(({ surface, drawn, ratio }) => {
        const fix = `darken the ${finding.theme} text, or register an own ${finding.theme} tone that reads on ${surface} and swap it in with colorThemeVariants there`;

        return `${surface}${drawn === finding.theme ? '' : ` (as ${drawn})`} ${ratioOf(ratio)} (fix: ${fix})`;
      })
      .join('; ');

    return (
      `colour theme ${finding.theme}: text on its tint (inherited SDK badge, chip) under ${ratioOf(finding.threshold)} ` +
      `on: ${surfaces}.`
    );
  }

  const surfaces = groupBy(finding.places, ({ surface }) => surface)
    .map(({ key, items }) => {
      const drawn = items[0]?.drawn === finding.theme ? '' : ` (as ${items[0]?.drawn})`;
      const readable = items[0]?.readable ?? [];
      const fix = readable.length
        ? `colorThemeVariants { ${finding.theme}: '${readable[0]}' } on ${key}, or use ${readable.join(' or ')} there`
        : `register a tint that reads on ${key} and swap it in with colorThemeVariants there`;

      return `${key}${drawn} ${items.map(({ state, ratio }) => `${state} ${ratioOf(ratio)}`).join(', ')} (fix: ${fix})`;
    })
    .join('; ');

  const owner = finding.placed ? `colour theme ${finding.theme} (placed)` : `default colour theme ${finding.theme}`;

  return `${owner}: tone text under ${ratioOf(finding.threshold)} on surface levels it ` + `shows on: ${surfaces}.`;
};

/** The board labels of the surface text roles. */
export const BOARD_ROLE_LABELS: Record<SurfaceTextRole, string> = {
  color: 'Text',
  colorMuted: 'Text gedämpft',
  colorSubtle: 'Text dezent',
};

const pairOf = (label: string, colours: { text: string; background: string; threshold: number; note: string }) => {
  const { text, background, threshold, note } = colours;
  const ratio = contrastOf(text, background);

  return {
    label,
    text: cssColorOf(text),
    background: cssColorOf(background),
    ratio,
    note: isBelow(ratio, threshold) ? note : null,
  };
};

export type BoardPair = ReturnType<typeof pairOf>;

/** The board pairs of a product theme: each surface level with its text roles, each tint as fill and as text on each level. */
export const colourBoardOf = (themes: ContrastThemes) => {
  const surfaces = themes.surfaceThemes ?? [];
  const colorThemes = themes.colorThemes ?? [];

  return {
    surfaces: surfaces.map((surface) => ({
      name: surface.name,
      pairs: SURFACE_TEXT_ROLES.map(({ key, threshold }) =>
        pairOf(BOARD_ROLE_LABELS[key], {
          text: surface[key],
          background: surface.background,
          threshold,
          note: 'unter AA',
        }),
      ),
    })),
    accents: colorThemes.map((theme) => {
      const { fill, onFill, text } = toneOf(theme.primary);

      return {
        name: theme.name,
        fill: pairOf('Füllung', { text: onFill.rest, background: fill.rest, threshold: TEXT_RATIO, note: 'unter AA' }),
        asText: surfaces.map((surface) =>
          pairOf(surface.name, {
            text: text.rest,
            background: surface.background,
            threshold: TEXT_RATIO,
            note: 'hier nicht nutzbar',
          }),
        ),
      };
    }),
  };
};
