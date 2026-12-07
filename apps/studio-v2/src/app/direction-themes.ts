import { Injector, StaticProvider } from '@angular/core';
import { ColorTheme, SurfaceTheme, ɵProvideColorThemes, ɵProvideSurfaceThemes } from '@ethlete/core';
import { themeCss } from '@ethlete/core/design/theme-css';

export type DirectionThemes = { colorThemes?: ColorTheme[]; surfaceThemes?: SurfaceTheme[] };

export const directionThemeInjector = (themes: DirectionThemes, parent: Injector) => {
  const providers: StaticProvider[] = [];

  if (themes.colorThemes?.length) providers.push(ɵProvideColorThemes(themes.colorThemes));
  if (themes.surfaceThemes?.length) providers.push(ɵProvideSurfaceThemes(themes.surfaceThemes));

  return Injector.create({ providers, parent });
};

/** A prelude-less `@scope`: the `<style>` holding it must be a child of the element the themes apply to. */
export const directionThemeStyles = (themes: DirectionThemes) =>
  `@scope {\n${themeCss({ surfaceThemes: themes.surfaceThemes ?? [], colorThemes: themes.colorThemes ?? [] }).replaceAll(':root', ':scope')}\n}`;
