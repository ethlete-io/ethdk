export type ThemeSet<C = unknown, S = unknown> = { colorThemes?: C[]; surfaceThemes?: S[] };

export type ThemeExports<C = unknown, S = unknown> = ThemeSet<C, S> & { themes?: ThemeSet<C, S> };

/** A part's themes, from `export const themes = { … }` or from separate `colorThemes` / `surfaceThemes` exports. */
export const themesOf = <C, S>(part: ThemeExports<C, S>): ThemeSet<C, S> | null => {
  if (part.themes) return part.themes;
  if (!part.colorThemes && !part.surfaceThemes) return null;

  return { colorThemes: part.colorThemes ?? [], surfaceThemes: part.surfaceThemes ?? [] };
};

/** The themes of all product theme parts together, or `null` when no part exports any. */
export const mergedThemesOf = <C, S>(parts: ThemeExports<C, S>[]): Required<ThemeSet<C, S>> | null => {
  const themes = parts.flatMap((part) => {
    const partThemes = themesOf(part);

    return partThemes ? [partThemes] : [];
  });

  return themes.length
    ? {
        colorThemes: themes.flatMap((theme) => theme.colorThemes ?? []),
        surfaceThemes: themes.flatMap((theme) => theme.surfaceThemes ?? []),
      }
    : null;
};

/** `themes` with `surface` as its only surface when it has none, so a cell never shows through to Studio's own surface. */
export const withSurfaceFallback = <C, S>(themes: ThemeSet<C, S> | null, surface: S): Required<ThemeSet<C, S>> =>
  themes?.surfaceThemes?.length
    ? { colorThemes: themes.colorThemes ?? [], surfaceThemes: themes.surfaceThemes }
    : { colorThemes: themes?.colorThemes ?? [], surfaceThemes: [surface] };

/** The themes a cell provides: the direction's own, else those of the product's theme parts, else `surface` alone. */
export const cellThemesOf = <C, S>(
  direction: ThemeExports<C, S>,
  productThemeParts: ThemeExports<C, S>[],
  surface: S,
) => withSurfaceFallback(themesOf(direction) ?? mergedThemesOf(productThemeParts), surface);
