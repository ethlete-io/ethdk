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

export type CellThemeFallback<C, S> = { surface: S; color: C; surfaces?: S[]; semantic?: readonly C[] };

/**
 * `themes` plus each `standIns` theme whose semantic `type` and name no colour theme registers, so an SDK part that
 * reads the error, warning or success theme renders in a product that has none.
 */
export const withSemanticStandIns = <C, S>(
  themes: Required<ThemeSet<C, S>>,
  standIns: readonly C[],
): Required<ThemeSet<C, S>> => {
  const missing = standIns.filter((standIn) => {
    const { name, type } = keysOf(standIn);

    return !themes.colorThemes.some((theme) => keysOf(theme).type === type || keysOf(theme).name === name);
  });

  return missing.length ? { ...themes, colorThemes: [...themes.colorThemes, ...missing] } : themes;
};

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

type DefaultableSurface = { name: string; isDefault?: boolean };

/**
 * `surfaceThemes` with the one named `name` as their only default, so a cell stands on it whatever the colour scheme;
 * `standIn` joins as that default when no theme registers the name. `flagged` gives a theme with the asked flag.
 */
export const withDefaultSurface = <S extends DefaultableSurface>(
  surfaceThemes: readonly S[],
  name: string | undefined,
  standIn: S | undefined,
  flagged: (theme: S, isDefault: boolean) => S,
): S[] => {
  const registered = surfaceThemes.some((theme) => theme.name === name);
  if (!name || (!registered && !standIn)) return [...surfaceThemes];

  const themes = surfaceThemes.map((theme) => flagged(theme, theme.name === name));

  return registered || !standIn ? themes : [flagged(standIn, true), ...themes];
};

/** `themes` plus `standIn(surface)` when no surface theme registers the picked `surface`, so a picked name draws. */
export const withSurfaceStandIn = <C, S extends { name: string }>(
  themes: Required<ThemeSet<C, S>>,
  surface: string | null | undefined,
  standIn: (name: string) => S | undefined,
): Required<ThemeSet<C, S>> => {
  const added = surface && !themes.surfaceThemes.some((theme) => theme.name === surface) ? standIn(surface) : undefined;

  return added ? { ...themes, surfaceThemes: [...themes.surfaceThemes, added] } : themes;
};

type VariantSurface = { name: string; isDefault?: boolean; colorThemeVariants?: Partial<Record<string, string>> };

/**
 * The colour theme a cell draws its accent with: the picked colour, else the default one, swapped for the
 * `colorThemeVariants` entry of the picked surface, else the default surface. `null` when nothing is picked and no
 * entry swaps the default, so the cell's `:scope` rules already draw it.
 */
export const cellAccentOf = (
  themes: ThemeSet<{ name: string; isDefault?: boolean }, VariantSurface> | null | undefined,
  picked: { surface?: string | null; color?: string | null } | null | undefined,
) => {
  const surface = picked?.surface
    ? themes?.surfaceThemes?.find((theme) => theme.name === picked.surface)
    : themes?.surfaceThemes?.find((theme) => theme.isDefault);
  const chosen = picked?.color || themes?.colorThemes?.find((theme) => theme.isDefault)?.name;
  const variant = chosen && chosen !== 'surface' ? surface?.colorThemeVariants?.[chosen] : undefined;

  return variant ?? picked?.color ?? null;
};

/**
 * The themes a cell provides: the direction's own, else those of the product's theme parts, else the fallback; a
 * semantic type neither registers takes the fallback's stand-in.
 */
export const cellThemesOf = <C, S>(
  direction: ThemeExports<C, S>,
  productThemeParts: ThemeExports<C, S>[],
  fallback: CellThemeFallback<C, S>,
) =>
  withSemanticStandIns(
    withSurfaceFallback(themesOf(direction) ?? mergedThemesOf(productThemeParts), fallback),
    fallback.semantic ?? [],
  );

const CONFIG_SURFACES = 'studio:config-surfaces?';

/** What a surface theme definition says about itself: its colour scheme and elevation. */
export type SurfaceDefinition = { name: string; type: string; elevation: number };

/**
 * A theme entry that names the surfaces a product lists in its config, with the definitions found for them; it
 * imports nothing.
 */
export const configSurfacesEntryOf = (names: readonly string[], definitions: readonly SurfaceDefinition[] = []) =>
  `${CONFIG_SURFACES}${new URLSearchParams({ names: JSON.stringify(names), definitions: JSON.stringify(definitions) })}`;

export const isConfigSurfacesEntry = (entry: string) => entry.startsWith(CONFIG_SURFACES);

const SDK_RULES = 'studio:sdk-rules?';

/** A theme entry that carries the product-wide rules on an SDK class, for every cell to apply; it imports nothing. */
export const sdkRulesEntryOf = (css: string) => `${SDK_RULES}${new URLSearchParams({ css })}`;

export const isSdkRulesEntry = (entry: string) => entry.startsWith(SDK_RULES);

/** The rules a theme entry list carries in its sdk-rules entry, as one stylesheet; empty when it has none. */
export const sdkRulesOf = (entries: readonly string[] | null | undefined) => {
  const entry = entries?.find(isSdkRulesEntry);

  return (entry && new URLSearchParams(entry.slice(SDK_RULES.length)).get('css')) || '';
};

const configSurfacesParamOf = <T,>(entries: readonly string[], key: 'names' | 'definitions'): T[] => {
  const entry = entries.find(isConfigSurfacesEntry);
  const value = entry && new URLSearchParams(entry.slice(CONFIG_SURFACES.length)).get(key);

  return value ? (JSON.parse(value) as T[]) : [];
};

/** The surface names a theme entry list carries in its config-surfaces entry. */
export const configSurfacesOf = (entries: readonly string[]) => configSurfacesParamOf<string>(entries, 'names');

/** The surface definitions a theme entry list carries in its config-surfaces entry. */
export const configSurfaceDefinitionsOf = (entries: readonly string[]) =>
  configSurfacesParamOf<SurfaceDefinition>(entries, 'definitions');

/** The colour scheme and elevation of each named surface in `surfaceThemes`; anything else is left out. */
export const surfaceDefinitionsOf = (surfaceThemes: readonly unknown[]): SurfaceDefinition[] =>
  surfaceThemes.flatMap((theme) => {
    const { name, type, elevation } = (theme && typeof theme === 'object' ? theme : {}) as Partial<SurfaceDefinition>;

    return typeof name === 'string' && typeof type === 'string' && typeof elevation === 'number'
      ? [{ name, type, elevation }]
      : [];
  });

type StandInSurface = { name: string; type: string; elevation: number; isDefault?: boolean };

/**
 * One stand-in surface per configured name, the first the default. A name with a definition takes the level of its
 * type and elevation; a name without one takes the neutral surface.
 */
export const surfaceStandInsOf = <S extends StandInSurface>(
  names: readonly string[],
  { dark, light }: { dark: readonly S[]; light: S },
  definitions: readonly SurfaceDefinition[] = [],
): S[] =>
  names.map((name, index) => {
    const definition = definitions.find((entry) => entry.name === name);
    if (!definition) return { ...light, name, elevation: index, isDefault: index === 0 };

    const levels = definition.type === dark[0]?.type ? dark : [light];
    const level = levels[Math.min(Math.max(definition.elevation, 0), levels.length - 1)] ?? light;

    return { ...level, name, elevation: definition.elevation, isDefault: index === 0 };
  });
