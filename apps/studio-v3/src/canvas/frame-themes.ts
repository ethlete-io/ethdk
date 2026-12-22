import { EnvironmentProviders, inputBinding, StaticProvider } from '@angular/core';
import {
  ColorTheme,
  ProvideColorDirective,
  provideColorThemesWithTailwind4,
  ProvideSurfaceDirective,
  provideSurfaceThemesWithTailwind4,
  SurfaceTheme,
} from '@ethlete/core';
import { themeCss } from '@ethlete/core/design/theme-css';
import { productThemesOf } from '../app/direction-theme';

type ProductThemes = ReturnType<typeof productThemesOf>;

/** The CSS of a product's SDK themes, with the frame's content and its overlays standing for the document root. */
export const frameThemeCssOf = (frameId: string, themes: ProductThemes) =>
  `[data-frame-box="${CSS.escape(frameId)}"] {\n${themeCss(themes).replaceAll(':root', '> *')}\n}`;

/** Registers a product's SDK themes for one page. */
export const provideFrameThemes = ({ surfaceThemes, colorThemes }: ProductThemes): StaticProvider[] =>
  [
    // Studio registers its own theme names as the only valid ones, so a product's names need the cast.
    ...provideColorThemesWithTailwind4(colorThemes as ColorTheme[]),
    ...provideSurfaceThemesWithTailwind4(surfaceThemes as unknown as SurfaceTheme[]),
  ].filter(
    (provider): provider is StaticProvider & Exclude<typeof provider, EnvironmentProviders> =>
      !('ɵproviders' in provider),
  );

/** The SDK's own providers on the page's root element, as an app puts them on its root component. */
export const FRAME_THEME_DIRECTIVES = [
  { type: ProvideSurfaceDirective, bindings: [inputBinding('etProvideSurface', () => 'page')] },
  { type: ProvideColorDirective, bindings: [inputBinding('etProvideColor', () => 'primary')] },
];
