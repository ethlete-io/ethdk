---
name: component-css
description: 'Specificity and theme-name details for SDK component CSS: :where() for config modifiers, bare interaction states, theme names. Read when writing or reviewing a component stylesheet.'
kind: skill
scope: both
requires: ['@ethlete/core']
---

# Component CSS details

`:where()` keeps a component's config modifiers (`[data-size]`, `[data-variant]`, `[disabled]`) at
the base rule's single-class weight, so source order decides. Leave interaction states (`:hover`,
`:focus-visible`, `:active`) bare so they escalate and win.

Theme **names** (`brand`, `danger`, `dark-elevated`, …) are registered by the application; the SDK
ships none. Never hardcode them as an SDK-defined union or API contract; label an app-specific
example as that app's. Semantic colours resolve by theme `type` (`injectSemanticColorTheme('error')`).
