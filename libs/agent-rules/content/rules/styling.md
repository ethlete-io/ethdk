---
name: styling
description: Component CSS is plain CSS in @layer components.sdk, and hardcoded colours are never primary values.
kind: rule
scope: sdk
requires: ['@ethlete/core']
---

## Component styling

Component styles are **plain CSS**: global `et-`-prefixed classes with `ViewEncapsulation.None`,
in a `.css` file next to the component. **No Tailwind in component source**; utilities belong in
application templates and story files.

**Wrap every component CSS file in one `@layer components.sdk { … }` block.** Unlayered component
CSS beats Tailwind v4 utilities (`@layer utilities`) regardless of specificity, so overriding
`.et-button` would need `flex!`; `:where()` does not help across layers. `components.sdk` is nested in
`components`, so an app rule in `@layer components` also wins. Never wrap SDK CSS in plain
`@layer components`: it would tie with the app's rules.

**Never use a hardcoded colour as the primary value.** Backgrounds, text, borders and interaction
states resolve from the surface and colour theming tokens (`--et-surface-*`, `--et-tone-*`). A
static fallback inside `var(--token, <fallback>)` is permitted, not required.

Theme names are registered by the application, never hardcoded in the SDK; `:where()` and
theme-name details: {%skill:component-css%}.

**Style an SDK component in a product by this ladder, and stop at the first step that fits:**

1. An **input** (`variant`, `color`, `pressed`, `pressedColor`, ...).
2. A public **`--et-*` variable**, set product-wide: the public `--et-*` variables are customisation API.
3. One property is missing: **one product-wide rule** on the SDK's public class (`.et-button`), in the
   product's own `@layer components`, kept in its foundations CSS. List each such rule as a deviation from the SDK.
4. **Headless**, only when the anatomy is different.

Never use a `!`-utility, a `--_et-*` private variable, or a per-instance tweak where an input fits.
