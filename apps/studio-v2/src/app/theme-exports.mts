export type ThemeSet<C = unknown, S = unknown> = { colorThemes?: C[]; surfaceThemes?: S[] };

export type ThemeExports<C = unknown, S = unknown> = ThemeSet<C, S> & { themes?: ThemeSet<C, S> };

/** A part's themes, from `export const themes = { … }` or from separate `colorThemes` / `surfaceThemes` exports. */
export const themesOf = <C, S>(part: ThemeExports<C, S>): ThemeSet<C, S> | null => {
  if (part.themes) return part.themes;
  if (!part.colorThemes && !part.surfaceThemes) return null;

  return { colorThemes: part.colorThemes ?? [], surfaceThemes: part.surfaceThemes ?? [] };
};

type ThemeKeys = { name?: unknown; type?: unknown };

const keysOf = (theme: unknown): ThemeKeys => (theme && typeof theme === 'object' ? theme : {});

const lastOfEachName = <T,>(themes: T[]) => {
  const names = new Set<unknown>();

  return [...themes]
    .reverse()
    .filter((theme) => {
      const { name } = keysOf(theme);
      if (name === undefined) return true;
      if (names.has(name)) return false;
      names.add(name);
      return true;
    })
    .reverse();
};

const lastOfEachType = <T,>(themes: T[]) => {
  const types = new Set<unknown>();

  return [...themes]
    .reverse()
    .map((theme) => {
      const { type } = keysOf(theme);
      if (type === undefined || type === null) return theme;
      if (!types.has(type)) {
        types.add(type);
        return theme;
      }
      return { ...(theme as ThemeKeys), type: undefined } as T;
    })
    .reverse();
};

/**
 * The themes of all product theme parts together, or `null` when no part exports any. A later part's theme replaces an
 * earlier one of the same name and takes over its semantic colour type, so a cell gets one theme per name and per type.
 */
export const mergedThemesOf = <C, S>(parts: ThemeExports<C, S>[]): Required<ThemeSet<C, S>> | null => {
  const themes = parts.flatMap((part) => {
    const partThemes = themesOf(part);

    return partThemes ? [partThemes] : [];
  });

  return themes.length
    ? {
        colorThemes: lastOfEachType(lastOfEachName(themes.flatMap((theme) => theme.colorThemes ?? []))),
        surfaceThemes: lastOfEachName(themes.flatMap((theme) => theme.surfaceThemes ?? [])),
      }
    : null;
};

export type CellThemeFallback<C, S> = { surface: S; color: C; surfaces?: S[] };

/**
 * `themes` with the fallback surface as its only surface when it has none, so a cell never shows through to Studio's
 * own surface; the fallback colour joins it when `themes` has no colour, so Studio's dark-tuned accent stays out too.
 */
export const withSurfaceFallback = <C, S>(
  themes: ThemeSet<C, S> | null,
  { surface, color, surfaces = [surface] }: CellThemeFallback<C, S>,
): Required<ThemeSet<C, S>> => {
  const colorThemes = themes?.colorThemes ?? [];

  return themes?.surfaceThemes?.length
    ? { colorThemes, surfaceThemes: themes.surfaceThemes }
    : { colorThemes: colorThemes.length ? colorThemes : [color], surfaceThemes: surfaces };
};

/** `themes` plus `standIn(color)` when no colour theme registers the picked `color`, so a picked name always draws. */
export const withColorStandIn = <C extends { name: string }, S>(
  themes: Required<ThemeSet<C, S>>,
  color: string | null | undefined,
  standIn: (name: string) => C,
): Required<ThemeSet<C, S>> =>
  !color || themes.colorThemes.some((theme) => theme.name === color)
    ? themes
    : { ...themes, colorThemes: [...themes.colorThemes, standIn(color)] };

/** The themes a cell provides: the direction's own, else those of the product's theme parts, else the fallback. */
export const cellThemesOf = <C, S>(
  direction: ThemeExports<C, S>,
  productThemeParts: ThemeExports<C, S>[],
  fallback: CellThemeFallback<C, S>,
) => withSurfaceFallback(themesOf(direction) ?? mergedThemesOf(productThemeParts), fallback);

const CONFIG_SURFACES = 'studio:config-surfaces?';

/** A theme entry that names the surfaces a product lists in its config; it imports nothing. */
export const configSurfacesEntryOf = (names: readonly string[]) =>
  `${CONFIG_SURFACES}${names.map(encodeURIComponent).join(',')}`;

export const isConfigSurfacesEntry = (entry: string) => entry.startsWith(CONFIG_SURFACES);

/** The surface names a theme entry list carries in its config-surfaces entry. */
export const configSurfacesOf = (entries: readonly string[]) =>
  entries
    .find(isConfigSurfacesEntry)
    ?.slice(CONFIG_SURFACES.length)
    .split(',')
    .filter(Boolean)
    .map(decodeURIComponent) ?? [];

type StandInSurface = { name: string; type: string; elevation: number; isDefault?: boolean };

/**
 * One stand-in surface per configured name, the first the default: from the dark levels when the name says dark,
 * else from the light one, so a product without a theme part draws on its own first surface.
 */
export const surfaceStandInsOf = <S extends StandInSurface>(
  names: readonly string[],
  { dark, light }: { dark: readonly S[]; light: S },
): S[] =>
  names.map((name, index) => {
    const levels = /dark/iu.test(name) ? dark : [light];
    const level = levels[Math.min(index, levels.length - 1)] ?? light;

    return { ...level, name, elevation: index, isDefault: index === 0 };
  });
