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

**Style an SDK component's state through its inputs** (`pressed`, `pressedColor`, `variant`,
`color`), never with a `!`-utility or an `--et-*` override in an app template. If no input fits,
ask the doc session for one.
