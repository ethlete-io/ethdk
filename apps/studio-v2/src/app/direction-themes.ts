import { Injector, StaticProvider, Type } from '@angular/core';
import { ColorTheme, SurfaceTheme } from '@ethlete/core';
import { lastChangeOf } from './direction-changes';
import { DirectionSwitches } from './direction-switches';
import { themeCss, ɵProvideColorThemes, ɵProvideSurfaceThemes } from './product-sdk';
import { cellThemesOf, ThemeExports, ThemeSet } from './theme-exports.mjs';

export type DirectionThemes = ThemeSet<ColorTheme, SurfaceTheme>;

export type DirectionModule<T = unknown> = ThemeExports<ColorTheme, SurfaceTheme> & {
  default: T;
  switches?: DirectionSwitches;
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
) => {
  const version = Math.max(params.changedAt, lastChangeOf(params.entry));

  return Promise.all([
    import(/* @vite-ignore */ `/@fs${params.entry}${version ? `?t=${version}` : ''}`) as Promise<
      DirectionModule<Type<unknown>>
    >,
    ...params.productThemes.map((entry) => import(/* @vite-ignore */ `/@fs${entry}`) as Promise<DirectionModule>),
  ]).then(([module, ...themeParts]) => {
    const themes = cellThemesOf(module, themeParts);

    return {
      type: module.default,
      themes,
      switches: module.switches ?? null,
      injector: themes ? directionThemeInjector(themes, parentInjector) : parentInjector,
    };
  });
};

export type LoadedDirection = Awaited<ReturnType<typeof loadDirection>>;
