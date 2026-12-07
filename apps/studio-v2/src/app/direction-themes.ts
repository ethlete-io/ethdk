import { Injector, StaticProvider } from '@angular/core';
import { ColorTheme, SurfaceTheme } from '@ethlete/core';
import { DirectionSwitches } from './direction-switches';
import { themeCss, ɵProvideColorThemes, ɵProvideSurfaceThemes } from './product-sdk';

export type DirectionThemes = { colorThemes?: ColorTheme[]; surfaceThemes?: SurfaceTheme[] };

export type DirectionModule<T = unknown> = { default: T; themes?: DirectionThemes; switches?: DirectionSwitches };

export const productThemesOf = (parts: DirectionModule[]): DirectionThemes | null => {
  const themes = parts.flatMap((part) => (part.themes ? [part.themes] : []));

  return themes.length
    ? {
        colorThemes: themes.flatMap((theme) => theme.colorThemes ?? []),
        surfaceThemes: themes.flatMap((theme) => theme.surfaceThemes ?? []),
      }
    : null;
};

export const directionThemeInjector = (themes: DirectionThemes, parent: Injector) => {
  const providers: StaticProvider[] = [];

  if (themes.colorThemes?.length) providers.push(ɵProvideColorThemes(themes.colorThemes));
  if (themes.surfaceThemes?.length) providers.push(ɵProvideSurfaceThemes(themes.surfaceThemes));

  return Injector.create({ providers, parent });
};

/** A prelude-less `@scope`: the `<style>` holding it must be a child of the element the themes apply to. */
export const directionThemeStyles = (themes: DirectionThemes) =>
  `@scope {\n${themeCss({ surfaceThemes: themes.surfaceThemes ?? [], colorThemes: themes.colorThemes ?? [] }).replaceAll(':root', ':scope')}\n}`;
