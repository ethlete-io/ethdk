# core/theming

## `[etAutoSurface]`

From `@ethlete/core`.

- `surfaceProvider`: `ProvideSurfaceDirective`; not set by default. Explicit surface provider to resolve the surface relative to.

## `[etColorInteractiveContainer]`

Cascades hover/active-driven color DOWN to descendants explicitly marked with `ColorInteractiveDirective` - this element does not color itself. From `@ethlete/core`.

## `[etColorInteractive]`

Makes an element react to ITS OWN `:hover`/`:active`/`:focus-visible`/`[disabled]` by tinting `--et-tone-fill`/`--et-tone-on-fill`/`--et-tone-text` with the current color theme. From `@ethlete/core`.

## `[etColorInteractiveExclude]`

Marks a descendant as NOT counting toward an ancestor's `ColorInteractiveDirective` `:hover`/`:active` reaction (via the `:has()` guard in color-interactive-styles.component.css). From `@ethlete/core`.

## `[etColorInteractiveHasFocus]`

Tints `--et-tone-*` only when a descendant genuinely has `:focus-visible` (`:has(:focus-visible)`) - never on mouse `:hover`/`:active`. From `@ethlete/core`.

## `[etProvideColor]`

From `@ethlete/core`.

- `etProvideColor`: `ColorThemeInput`; not set by default.

## `[etProvideSurface]`

From `@ethlete/core`.

- `etProvideSurface`: `string`; not set by default.

## Functions

Called in the class, imported from `@ethlete/core`.

- `createCssColorThemeName(name: string): string`
- `createCssSurfaceName(name: string): string`
- `injectColorPalette(): ColorPaletteEntry[]` or `injectColorPalette(options: InjectOptions & { optional?: false }): ColorPaletteEntry[]` or `injectColorPalette(options: InjectOptions): ColorPaletteEntry[] | null` The palette from `provideColorPalette`; with one list per surface, the `default` list. Pass `{ optional: true }` - most apps provide none. Only in a field or the constructor.
- `injectDefaultColorTheme(): ColorTheme` Only in a field or the constructor.
- `injectDefaultSurfaceTheme(type?: SurfaceType): SurfaceTheme` Inject the registered `isDefault` surface theme of a `type` - the surface an app renders on where nothing scopes one. Without a `type`, resolves the default of the only surface type the app registers; an app registering both must name the one it means. `null` when neither applies. For the theme the root paints right now, use `injectRootSurfaceTheme()`. Only in a field or the constructor.
- `injectParentSurface(): Signal<SurfaceTheme>` Inject a signal containing the surface theme the current subtree renders on - the theme in effect on the surrounding surface provider, or the app's default surface where nothing provides one. Use it to derive an elevation relative to the surrounding surface. `null` where the app registers no surface themes, or registers a default per surface type without `provideColorScheme()`. Only in a field or the constructor.
- `injectRootSurfaceTheme(): Signal<SurfaceTheme | null>` Inject a signal of the default surface theme the root paints where nothing scopes one. If the app registers a default for both surface types, it follows `injectColorScheme()`, and is `null` without `provideColorScheme()`. Only in a field or the constructor.
- `injectSemanticColorTheme(type: ColorThemeType): Signal<ColorTheme>` A signal of the color theme for `type` on the surface this element renders on: the first registered theme of that `type`, swapped for the nearest surface's `colorThemeVariants` entry. Reading it throws when the app registered no theme of that `type`, so read it only for a state that renders. Only in a field or the constructor.
- `injectSurfaceColorPalette(): Signal<ColorPaletteEntry[] | null>` The palette from `provideColorPalette` for the surface the current subtree renders on: that surface theme's list, else the `default` list. `null` when no palette is provided. Only in a field or the constructor.
- `injectSurfaceContextTracker(): SurfaceContextTracker` Only in a field or the constructor.
- `injectSurfaceType(): Signal<SurfaceType>` Inject a signal containing the surface type the current subtree renders on - the type of the surrounding surface provider, or of the app's default surface where nothing provides one. Only in a field or the constructor.
- `resolveAppRootColorProvider(appRef: ApplicationRef): ProvideColorDirective | null` The color provider attached to a bootstrapped root component (e.g. `ProvideColorDirective` in the app component's `hostDirectives`), if any. Detached DOM such as overlay panes can't reach it through element DI, so overlay containers fall back to this when resolving the provider to `syncWithProvider()` - resolve at sync time, not at injection time, since root components only register with `ApplicationRef` once bootstrap completes.
- `resolveColorThemeVariant(surface: SurfaceTheme | null | undefined, chosenName: string): string` The color theme name that draws `chosenName` on `surface`: the surface's `colorThemeVariants` entry for it, else `chosenName` itself. Always pass the chosen accent, never an already swapped one.
- `resolveSurfaceByElevation(themes: SurfaceTheme[], type: SurfaceType, elevation: number): SurfaceTheme`

## Types

- `ColorPaletteEntry`: One choice in a `provideColorPalette` palette. Made by `injectColorPalette`, `injectSurfaceColorPalette`.
  - `token`: `RegisteredColorThemeName`. The color theme this choice selects - a name the app registered with `provideColorThemesWithTailwind4`.
  - `label`: `string`. What a user reads next to the swatch.
- `ColorTheme`: Made by `injectDefaultColorTheme`, `injectSemanticColorTheme`.
  - `name`: `string`.
  - `type?`: `error`, `success`, `warning`.
  - `isDefault?`: `boolean`.
  - `primary`: `ThemeSwatch`.
  - `secondary?`: `ThemeSwatch`.
  - `tertiary?`: `ThemeSwatch`.
- `ColorThemeType`: `error`, `success`, `warning`.
- `EthleteColorThemeNameRegistry`: `object`.
- `EthleteColorThemeNames`: `object`. Augmentable registry for the literal set of color theme names an app defines.
- `EthleteSurfaceThemeNameRegistry`: `object`. Augmentable registry for the literal set of surface theme names an app defines.
- `LegacyColorThemeName`: `EthleteColorThemeNameRegistry extends { name: infer N extends string } ? N : never`.
- `OnThemeColorMap`:
  - `default`: `ThemeColor`.
  - `hover?`: `ThemeColor`.
  - `focus?`: `ThemeColor`.
  - `active?`: `ThemeColor`.
  - `disabled?`: `ThemeColor`.
- `RegisteredColorThemeName`: `[keyof EthleteColorThemeNames | LegacyColorThemeName] extends [never] ? string : Extract<keyof EthleteColorThemeNames, string> | LegacyColorThemeName`.
- `RegisteredSurfaceThemeName`: `EthleteSurfaceThemeNameRegistry extends { name: infer N extends string } ? N : string`.
- `SurfaceContextSurface`:
  - `type`: `dark`, `light`.
  - `elevation`: `number`.
- `SurfaceContextTracker`: Made by `injectSurfaceContextTracker`.
  - `register`: `(type: SurfaceType, elevation: number, element: HTMLElement) => () => void`.
  - `surfaceForElement`: `(host: HTMLElement) => SurfaceContextSurface | null`. The surface of the innermost registered overlay whose pane actually contains `host` in the DOM, or `null` when `host` sits outside every open overlay.
- `SurfaceControlTextMap`:
  - `default`: `SurfaceThemeColor`.
  - `hover?`: `SurfaceThemeColor`.
  - `focus?`: `SurfaceThemeColor`.
  - `active?`: `SurfaceThemeColor`.
  - `disabled?`: `SurfaceThemeColor`.
- `SurfaceTheme`: Made by `injectDefaultSurfaceTheme`, `injectParentSurface`, `injectRootSurfaceTheme`, `resolveSurfaceByElevation`.
  - `name`: `RegisteredSurfaceThemeName`.
  - `type`: `dark`, `light`.
  - `elevation`: `number`.
  - `isDefault?`: `boolean`.
  - `tint?`: `SurfaceThemeColor`. The source hover and pressed feedback mixes into a neutral control on this surface.
  - `controlText?`: `SurfaceControlTextMap`. The text color of a neutral control on this surface, per state.
  - `colorThemeVariants?`: `Partial<Record<RegisteredColorThemeName, RegisteredColorThemeName>>`. Swaps a chosen color theme for a version that reads well on this surface, e.g. `{ brand: 'brand-on-light', grey: 'grey-light' }`.
  - `background`: `SurfaceThemeColor`.
  - `color`: `SurfaceThemeColor`.
  - `colorMuted`: `SurfaceThemeColor`.
  - `colorSubtle`: `SurfaceThemeColor`.
  - `border`: `SurfaceThemeColor`.
- `SurfaceThemeColor`: `` `${number} ${number} ${number}` ``.
- `SurfaceType`: `dark`, `light`. Made by `injectSurfaceType`.
- `ThemeColor`: `ThemeRGBColor | ThemeHSLColor`.
- `ThemeColorMap`:
  - `default`: `ThemeColor`.
  - `hover`: `ThemeColor`.
  - `focus?`: `ThemeColor`.
  - `active`: `ThemeColor`.
  - `disabled`: `ThemeColor`.
- `ThemeHSLColor`: `` `${number} ${number}% ${number}%` ``.
- `ThemeInkColorMap`:
  - `default`: `ThemeColor`.
  - `hover?`: `ThemeColor`.
  - `focus?`: `ThemeColor`.
  - `active?`: `ThemeColor`.
  - `disabled?`: `ThemeColor`.
- `ThemeRGBColor`: `` `${number} ${number} ${number}` ``.
- `ThemeSwatch`:
  - `color`: `ThemeColorMap`.
  - `onColor`: `OnThemeColorMap`.
  - `inkColor?`: `ThemeInkColorMap`.
