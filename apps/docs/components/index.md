# @ethlete/components

The active Angular UI library of the Ethlete SDK - overlays, menus, buttons, forms, tabs, tooltips and more. Components are built signal-first, styled with plain CSS on top of the SDK's surface/color theming systems, and structured in three tiers (primitives → headless directives → default components).

::: info Components vs CDK
`@ethlete/components` supersedes [`@ethlete/cdk`](/cdk/), which is in maintenance mode. New UI work happens here.
:::

::: warning Theme names are project-specific
Components take `color` / `surface` inputs, but the theme **names** are registered by your app (via the [surface/color theming providers](/core/theming)), not shipped by the SDK. Wherever these guides use names like `color="brand"` or `danger`, those are the themes this repo's Storybook registers - substitute your own. Semantic behavior (e.g. destructive menu items, form errors) resolves themes by `type` (like `type: 'error'`), so register one theme per semantic type you use.
:::

::: warning Set the root font size to 62.5%
Every component is sized in `rem` against a 10px root (`1rem = 10px`). Set `html { font-size: 62.5%; }` in your global styles, or every control renders 1.6× too large. The [App setup](/components/setup) checklist lists this and every provider an app needs.
:::

## Boolean and numeric inputs

Boolean inputs (`multiple`, `clearable`, `autosize`, `divider`, …) use Angular's `booleanAttribute`
transform, and numeric ones (`rows`, `length`, `gap`, `minuteStep`, …) use `numberAttribute`. So a
static value needs no binding - write it as a plain attribute:

```html
<!-- preferred -->
<et-tab disabled label="Admin">…</et-tab>
<et-textarea rows="6" />

<!-- unnecessary for static values -->
<et-tab [disabled]="true" label="Admin">…</et-tab>
```

Presence alone means `true`, and the string `"false"` coerces to `false` (so `clearable="false"`
works). Dynamic values still take a binding. Numeric inputs that count something - a step size, a
number of months - additionally clamp to a whole number of at least 1, so a binding that is briefly
`0` or unparseable falls back to `1` instead of producing an empty or endless column. The `@ethlete/eslint-plugin` rule
[`prefer-static-boolean-properties`](/eslint/rules) flags the redundant form.

::: warning Control state belongs in the schema, not the template
On a form control bound to `[formField]`, the `disabled`, `readonly`, `required` and `invalid` inputs
are written by the `[formField]` directive from the field's state. Setting them in the template too
conflicts with that binding and errors - express them in the signal-forms schema instead
(`disabled(...)`, `readonly(...)`, `required(...)`); see [Forms](/components/forms). The transform
only matters on controls used standalone, without a field.
:::

Two groups deliberately **keep** their untransformed type, because `null` / `undefined` carries
meaning and coercion would destroy it - bind these even for static values:

- **Tri-state booleans** where "unset" defers to a default or to responsive behavior - e.g. the
  overlay's `hasBackdrop`, `etMenuItem`'s `closeOnActivate`, `et-pagination`'s `compact`.
- **Optional numbers** where `null` / `undefined` means "no bound" - e.g. the slider's `min` /
  `max`, the textarea's `minRows` / `maxRows`, `et-pagination`'s `totalItems` / `pageSize`.

## Overriding component styles

Component styles ship inside the `components.sdk` CSS cascade layer
(`@layer components.sdk`), nested in Tailwind's `components` layer. Tailwind v4 orders
`components` before `utilities`, so **you can override layout, spacing and sizing with
plain utility classes - no `!important` needed**:

```html
<button class="flex w-full" et-button>Full width</button>
```

The same holds for your own CSS: a rule that is unlayered, in `@layer utilities`, or in
`@layer components` wins over every SDK component style, internal parts included. Rules
directly in a layer beat the layers nested in it, so `@layer components { .et-button { … } }`
overrides the button whatever the selector specificity. If your app customizes its cascade layer
order, make sure `components` sorts before your utilities layer (the default
Tailwind v4 order - `theme, base, components, utilities` - already does).

For fine-grained, semantic customization, prefer each component's `--et-*` custom
property tokens (documented per component, e.g. [Button](/components/button)) and
the [surface/color theming](/core/theming) systems over ad-hoc overrides.

## Interactive demos

Every component ships with Storybook stories - the primary place to explore rendered components:

- [`main` branch Storybook](https://ethlete-sdk.web.app/)
- [`next` branch Storybook](https://next-ethlete-sdk.web.app/)

The written guides below cover the code-first APIs (utilities, patterns, architecture) that a component canvas can't explain well, and embed the relevant stories where a live demo helps.

## Guides

- [App setup](/components/setup) - **start here**: the root font size, Tailwind 4 theme generation, and every provider an app registers at bootstrap.
- [Localization](/components/localization) - the one recipe for every user-facing string: the locale signal, the date-fns locale, and the label token each domain exposes.

### Floating & overlays

- [Overlay openers](/components/overlay-openers) - **start here** for anything you open from app code: defining overlays, opening them from code or templates, config merging, and URL-driven (query param) overlays.
- [Overlays](/components/overlays) - the layer underneath: the manager, content structure, responsive strategies, declarative popovers, and routing inside overlays.
- [Command palette](/components/command-palette) - a searchable dialog over every action an app registers, ranked as you type, opened by a key chord.
- [Menu](/components/menu) - dropdown, context and submenus with keyboard navigation, selection and search.
- [Tooltip](/components/tooltip) - hover/focus-triggered descriptive text.
- [Toggletip](/components/toggletip) - click-triggered popovers with interactive content.

### Elements

- [Avatar](/components/avatar) - user/entity image with an initials or icon fallback, plus a group for overlapping stacks.
- [Badge](/components/badge) - small, non-interactive pill for a status word or a count.
- [Button](/components/button) - surface, text, icon, FAB and window-control buttons with loading and pressed states.
- [Calendar](/components/calendar) - inline month calendar with single and range selection, min/max bounds and full keyboard grid navigation.
- [Chip](/components/chip) - compact pill for a value, tag or filter with an optional remove button.
- [Empty state](/components/empty-state) - icon/title/description/action placeholder for a section with nothing to show.
- [Icon](/components/icon) - tree-shakeable inline-SVG icons via `provideIcons()` and `[etIcon]`.
- [Loaders](/components/loader) - spinner, progress bar and brand loader.
- [Skeleton](/components/skeleton) - placeholder shapes and text lines that hold a layout while it loads, announced once to screen readers.
- [Time picker](/components/time-picker) - inline 24-hour ring time picker, single or range, with drag and keyboard selection and blocked spans.

### Forms

- [Forms overview](/components/forms) - the shared field shell (labels, hints, errors, affixes), signal-forms binding, validation, bulk editing and theming that every control inherits.
- [Text inputs](/components/text-inputs) - text field, number, password, textarea, color, masked input, OTP, tag and phone.
- [Date & time inputs](/components/date-time-inputs) - date, date range, time, date-time and duration controls with typed entry plus anchored pickers.
- [Choice & rating](/components/choice-inputs) - checkbox, switch, radio/checkbox/segmented selection lists and the star rating.
- [Select](/components/select) - combobox-pattern dropdown select with keyboard navigation, typeahead and virtual option focus.
- [Cascader](/components/cascader) - browse a hierarchy level by level (Miller columns / mobile drill) from an abstract, lazily-loaded data source.
- [Slider](/components/slider) - single-value and two-thumb range sliders with pointer drag, a full keyboard model and RTL support.
- [Rich text editor](/components/rich-text-editor) - Markdown-valued `contenteditable` editor with a data-driven toolbar, tables, `#`/`@` trigger tokens and a multi-language variant.
- [Dropzone](/components/dropzone) - file-upload form control with a built-in @ethlete/query upload workflow, previews, progress and retry.
- [Mixed state](/components/mixed-state) - the bulk-editing contract shared by every value control.

### Layout & structure

- [Accordion](/components/accordion) - disclosure headers with an animated collapse, single-open groups and arrow-key navigation.
- [Bracket](/components/bracket) - tournament bracket renderer for single/double-elimination and swiss stages, with SVG connectors, journey highlighting and pluggable match/header cards.
- [Bracket prediction](/components/bracket-prediction) - the same bracket a viewer picks the winners in: the slot resolver that reads their picks, the pick card, and the migration that follows a pick when a pairing changes.
- [Bracket rounds list](/components/bracket-rounds-list) - the same tournament as a vertical round-by-round list, plus the helpers that decide when to swap to it.
- [Breadcrumb](/components/breadcrumb) - template-authored trail with an overflow popover, loading crumbs and a routed-page outlet.
- [Card](/components/card) - generic content container with elevated, outlined and filled variants.
- [Carousel](/components/carousel) - scroll-snapping slide track with multi-item views, autoplay and scroll-driven transitions.
- [Chart](/components/chart) - single-series vertical bar chart with a value axis, a hairline grid and a table view.
- [Description list](/components/description-list) - styles a native `<dl>` for term/detail rows, grid-paired without wrapper markup.
- [Divider](/components/divider) - horizontal or vertical rule between groups of content, with a decorative mode.
- [Grid](/components/grid) - drag & resize dashboard grid with breakpoints, keyboard editing and backend serialization.
- [Kbd](/components/kbd) - renders a keyboard shortcut as keycaps, with the current platform's glyphs.
- [Line chart](/components/line-chart) - multi-series lines or stacked areas on a category or time axis, with a crosshair tooltip that lists every series.
- [Masonry](/components/masonry) - column-balancing layout for variable-height cards, with continuous measurement and stable columns.
- [Match](/components/match) - container-adaptive match card and participant primitive, fed by a normalized view-model any backend can map into.
- [Pagination](/components/pagination) - page-number paginator with ellipsis, jump controls and a headless tier.
- [Pie chart](/components/pie-chart) - pie or donut chart for a handful of parts of a whole, with a legend of values and shares.
- [Progress steps](/components/progress-steps) - wizard step indicator, numbered and connected purely in CSS.
- [Sankey chart](/components/sankey-chart) - left-to-right flow of nodes and value-wide ribbons, with link highlighting and a table view.
- [Scheduler](/components/scheduler) - composable appointment calendar with a month grid, per-day overflow and arbitrarily deep sub-appointment chains.
- [Sortable](/components/sortable) - a vertical list sorted by mouse, touch or keyboard, with an optional handle and announcements.
- [Standings](/components/standings) - league and group table with position zones, a legend that can't drift from them, and column-dropping density.
- [Standings pick](/components/standings-pick) - the group table a viewer predicts the order of: drag or arrow-key reordering, an advancing cut, and a row slot for your own score mark.
- [Sport UI recipes](/components/sport-recipes) - copy-paste compositions the library deliberately doesn't ship as components: the today's-matches rail, competition/team/player cards.
- [Stat tile](/components/stat-tile) - one headline number with its label, a signed delta coloured by whether up is good, and an optional sparkline.
- [Scrollable](/components/scrollable) - scroll containers with buttons, masks, snap and drag scrolling.
- [Scrollbar](/components/scrollbar) - a custom scrollbar for a container that already scrolls, on either axis, with a drag-to-scroll thumb.
- [Table](/components/table) - type-safe, light-by-default data table on CSS grid with a sticky header and empty state.
- [Tabs](/components/tabs) - content tabs and router-driven nav tabs.
- [Timeline](/components/timeline) - vertical rail of chronological events, with per-item markers and an unbroken connecting line.
- [Toolbar](/components/toolbar) - bar of related controls sharing one tab stop, navigated with the arrow keys.
- [Tree](/components/tree) - ARIA tree over a lazily loaded hierarchy: per-branch loading, flat rendering, one tab stop.

### Feedback & media

- [Banner](/components/banner) - static, dismissible page/section message with semantic info/success/warning/error coloring.
- [Picture](/components/picture) - responsive `<picture>` with art direction, format negotiation, priority hints and placeholder/error slots.
- [Notification](/components/notification) - toast system with live-updating refs, actions and per-status durations.
- [Stream](/components/stream) - embedded players for eight platforms with consent gating and picture-in-picture.

### Utilities

- [Copy button](/components/copy-button) - clipboard-copy behavior with icon-swap feedback, compose it onto any button.
- [Filter overlay](/components/filter-overlay) - a filter panel with an explicit apply: draft the page's query form, see the result count, commit or discard.
- [Floating action](/components/floating-action) - keeps a trigger reachable after it scrolls away, pinned to the viewport corner while its region is in play.
- [Focus ring](/components/focus-ring) - the shared keyboard-focus outline for custom interactive elements.
- [Paged query trigger](/components/paged-query-trigger) - infinite scroll for a paged query stack: fetches the next page when the end of a list or rail scrolls into view.
- [Query error](/components/query-error) - the default rendering of a failed query: status title, message or violation list, and a retry when it's worth offering.
- [Testing](/components/testing) - the `@ethlete/components/testing` entry point: jsdom shims, an `OverlayRef` fake and drivers for unit specs of an app that renders these components.
- [Error codes](/components/error-codes) - every `ETxxxx` runtime error, what causes it and how to fix it.

The query devtools panel moved to its own package - see [`@ethlete/query-devtools`](/query-devtools/).
