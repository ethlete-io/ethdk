# accordion

## `et-accordion`

The default disclosure: a header that expands a panel, themed and animated, driven by the headless {@link AccordionDirective}.

Takes as content: anything.

- `label`: `string`; default `''`. The header text.
- `headingLevel`: `AccordionHeadingLevel`; default `3`. What the header reports as its heading level, so the accordion slots into the page's outline instead of flattening it.
- `[(isOpen)]`: `boolean`; default `false`. Whether the panel is expanded.
- `isOpenByDefault`: `boolean`; default `false`; read once, when the part is created. Expand on first render.
- `disabled`: `boolean`; default `false`. Refuse to toggle.
- `scrollOnOpen`: `boolean`; not set by default. Reveal the panel after the user opens it with the trigger.

## `ng-template[etAccordionContent]`

Panel content that is only created the first time the accordion expands - use it instead of projecting the content directly when the panel holds something expensive (a table, a chart, a component that fetches).

## `[etAccordion]`

One disclosure: a trigger that expands a panel.

- `[(isOpen)]`: `boolean`; default `false`. Whether the panel is expanded.
- `isOpenByDefault`: `boolean`; default `false`; read once, when the part is created. Expand on first render.
- `disabled`: `boolean`; default `false`. Refuse to toggle.
- `scrollOnOpen`: `boolean`; not set by default. Reveal the panel after the user opens it with the trigger.

## `et-accordion-group`

A stack of `<et-accordion>`s: separated by hairlines, optionally single-open, and navigable between headers with the arrow keys (via the headless {@link AccordionGroupDirective}).

Takes as content: anything.

- `lastDivider`: `boolean`; not set by default. Keep the hairline under the last accordion, which the group drops by default.
- `autoCloseOthers`: `boolean`; default `false`. Keep at most one panel open: expanding one collapses the rest.
- `preventCloseLast`: `boolean`; default `false`. Keep at least one panel open: collapsing the last open one does nothing.
- `arrowKeyNavigation`: `boolean`; default `true`. Move focus between headers with `ArrowUp`/`ArrowDown` (and jump with `Home`/`End`), as the ARIA accordion pattern suggests.

## `[etAccordionGroup]`

A set of accordions that know about each other: optionally single-open (`autoCloseOthers`), and navigable between headers with the arrow keys - the part of the ARIA accordion pattern a lone disclosure can't provide.

- `autoCloseOthers`: `boolean`; default `false`. Keep at most one panel open: expanding one collapses the rest.
- `preventCloseLast`: `boolean`; default `false`. Keep at least one panel open: collapsing the last open one does nothing.
- `arrowKeyNavigation`: `boolean`; default `true`. Move focus between headers with `ArrowUp`/`ArrowDown` (and jump with `Home`/`End`), as the ARIA accordion pattern suggests.

## `ng-template[etAccordionHint]`

Secondary header content, rendered between the label and the chevron of the default accordion - a summary of what's inside ("3 items", "Optional"), not a second label.

## `ng-template[etAccordionLabel]`

Replaces the default accordion's plain-text `label` with a template, for a header that needs markup - an icon, a badge, a count.

## `[etAccordionPanel]`

The collapsible region of an `[etAccordion]`.

## `[etAccordionTrigger]`

The header control that expands and collapses its `[etAccordion]`.

## Variables

`--et-accordion-border-hover-color`, `--et-accordion-chevron-color`, `--et-accordion-chevron-size`, `--et-accordion-chevron-stroke-width`, `--et-accordion-color-duration`, `--et-accordion-duration`, `--et-accordion-gap`, `--et-accordion-header-active`, `--et-accordion-header-hover`, `--et-accordion-header-hover-text-decoration`, `--et-accordion-header-outset-inline`, `--et-accordion-header-padding-block`, `--et-accordion-header-padding-inline`, `--et-accordion-header-padding-inline-end`, `--et-accordion-header-tint-inset`, `--et-accordion-hint-font-weight`, `--et-accordion-padding-block`, `--et-accordion-padding-inline`, `--et-accordion-panel-padding-block-start`, `--et-accordion-radius`, `--et-accordion-title-font-size`, `--et-accordion-title-font-weight`
