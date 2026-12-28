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
