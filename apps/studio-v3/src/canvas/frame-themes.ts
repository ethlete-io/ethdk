import { EnvironmentProviders, inputBinding, Signal, StaticProvider } from '@angular/core';
import {
  ColorTheme,
  ProvideColorDirective,
  provideColorThemesWithTailwind4,
  ProvideSurfaceDirective,
  provideSurfaceThemesWithTailwind4,
  SurfaceTheme,
} from '@ethlete/core';
import { themeCss } from '@ethlete/core/design/theme-css';
import { ProductThemes } from '../app/studio-bridge';

/** The CSS of one frame: the product's SDK themes, with the frame's content and its overlays standing for the document root, and the page's own `style` for the overlays, which open beside the page. */
export const frameCssOf = (
  frameId: string,
  { themes, style }: { themes: ProductThemes | null; style: Record<string, string> },
) => {
  const declarations = Object.entries(style).map(([name, value]) => `${name}: ${value};`);

  return `[data-frame-box="${CSS.escape(frameId)}"] {
${themes ? themeCss(themes).replaceAll(':root', '> *') : ''}
> .et-overlay-runtime-root { color: var(--et-surface-text); ${declarations.join(' ')} }
}`;
};

const liveThemesOf = <T extends object>(themes: () => T[] | undefined): T[] =>
  (themes() ?? []).map((theme, index) =>
    Object.defineProperties(
      {} as T,
      Object.fromEntries(
        Object.keys(theme).map((key) => [
          key,
          { enumerable: true, get: () => (themes()?.[index] ?? theme)[key as keyof T] },
        ]),
      ),
    ),
  );

/** Registers a product's SDK themes for one page; a palette change reaches the page without a new mount. */
export const provideFrameThemes = (themes: Signal<ProductThemes | null>): StaticProvider[] =>
  [
    // Studio registers its own theme names as the only valid ones, so a product's names need the cast.
    ...provideColorThemesWithTailwind4(liveThemesOf(() => themes()?.colorThemes) as ColorTheme[]),
    ...provideSurfaceThemesWithTailwind4(liveThemesOf(() => themes()?.surfaceThemes) as unknown as SurfaceTheme[]),
  ].filter(
    (provider): provider is StaticProvider & Exclude<typeof provider, EnvironmentProviders> =>
      !('ɵproviders' in provider),
  );

const groundNameOf = (themes: ProductThemes | null) =>
  (themes?.surfaceThemes.find((theme) => theme.isDefault) ?? themes?.surfaceThemes[0])?.name;

/** The SDK's own providers on the page's root element, as an app puts them on its root component. */
export const frameThemeDirectivesOf = (themes: Signal<ProductThemes | null>) => [
  { type: ProvideSurfaceDirective, bindings: [inputBinding('etProvideSurface', () => groundNameOf(themes()))] },
  { type: ProvideColorDirective, bindings: [inputBinding('etProvideColor', () => 'primary')] },
];
