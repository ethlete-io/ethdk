import { Injector, StaticProvider, Type } from '@angular/core';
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

export const timeOf = (iso: string | null | undefined) => (iso ? Date.parse(iso) : 0);

/** Imports a direction (or merged part) entry with the product's theme parts, outside Vite's HMR graph. */
export const loadDirection = (
  params: { entry: string; changedAt: number; productThemes: string[] },
  parentInjector: Injector,
) =>
  Promise.all([
    import(/* @vite-ignore */ `/@fs${params.entry}${params.changedAt ? `?t=${params.changedAt}` : ''}`) as Promise<
      DirectionModule<Type<unknown>>
    >,
    ...params.productThemes.map((entry) => import(/* @vite-ignore */ `/@fs${entry}`) as Promise<DirectionModule>),
  ]).then(([module, ...themeParts]) => {
    const themes = module.themes ?? productThemesOf(themeParts);

    return {
      type: module.default,
      themes,
      switches: module.switches ?? null,
      injector: themes ? directionThemeInjector(themes, parentInjector) : parentInjector,
    };
  });

export type LoadedDirection = Awaited<ReturnType<typeof loadDirection>>;
