export type NamedSurfaceTheme = { name: string; type: string; elevation: number };

export type SurfaceRename = NamedSurfaceTheme & { to: string };

/** The SDK's name for a surface theme: `<type>` at 0, `<type>-elevated[-<n>]` above, `<type>-sunken[-<n>]` below. */
export const surfaceThemeNameOf = ({ type, elevation }: Omit<NamedSurfaceTheme, 'name'>) => {
  if (elevation === 0) return type;

  const step = Math.abs(elevation);

  return `${type}-${elevation > 0 ? 'elevated' : 'sunken'}${step === 1 ? '' : `-${step}`}`;
};

/**
 * Each surface theme whose name is not the SDK's name for its type and elevation, with that name. Themes that share
 * a type and elevation are left out: one name cannot go to two of them.
 */
export const surfaceRenamesOf = (surfaceThemes: readonly NamedSurfaceTheme[]): SurfaceRename[] =>
  surfaceThemes.flatMap((theme) => {
    const to = surfaceThemeNameOf(theme);
    const shared = surfaceThemes.filter((other) => surfaceThemeNameOf(other) === to).length > 1;

    return theme.name === to || shared || !Number.isInteger(theme.elevation) ? [] : [{ ...theme, to }];
  });

/** One line for a theme whose name is not the SDK's name for its level. */
export const surfaceRenameMessageOf = ({ name, type, elevation, to }: SurfaceRename) =>
  `surface theme ${name} (${type}, elevation ${elevation}) is named ${to} in the SDK scheme (<type> at 0, ` +
  `<type>-elevated, <type>-elevated-<n>, <type>-sunken below 0); a rename changes the theme and each use of it.`;
