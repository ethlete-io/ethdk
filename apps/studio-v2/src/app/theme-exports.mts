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

/** The themes a cell provides: the direction's own, else those of the product's theme parts. */
export const cellThemesOf = <C, S>(direction: ThemeExports<C, S>, productThemeParts: ThemeExports<C, S>[]) =>
  themesOf(direction) ?? mergedThemesOf(productThemeParts);
