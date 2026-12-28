# progress-steps

## `et-progress-step, [et-progress-step]`

One step in an `et-progress-steps` row: a numbered marker that becomes an icon once resolved, plus a label.

Takes as content: `[etProgressStepMarker]`, anything, `[etProgressStepDescription]`, `[etProgressStepContent]`.

- `stepState`: `success`, `warning`, `error`, `complete`, `current`, `upcoming`, `skipped`; default `upcoming`.

## `[etProgressStep]`

The behavior of one step, with no look: its state, `aria-current="step"` on the current one, and the `listitem` role unless the host, or another direct child of the group, is a link or a button.

- `stepState`: `success`, `warning`, `error`, `complete`, `current`, `upcoming`, `skipped`; default `upcoming`.

## `[etProgressStepRouterActive][routerLink]`

Makes a step written as a `routerLink` the `current` step while its link is active in the router.

- `etProgressStepExact`: `boolean`; default `false`.

## `et-progress-steps`

Lays out a row - or a column - of `et-progress-step`s with automatic step numbering and a connecting line between them.

Takes as content: anything.

- `align`: `start`, `center`; default `center`. In a row, whether each step's marker, label and description center in the step or sit at its start.
- `orientation`: `vertical`, `horizontal`, `auto`; default `auto`.
- `minStepSize`: `number`; default `96`. In `auto`, the narrowest a step may get, in pixels, before the steps stack into a column.

## `[etProgressSteps]`

The behavior of a group of progress steps, with no look: the `list` role (`group` once a link or a button is a direct child), the step registry, and the orientation.

- `orientation`: `vertical`, `horizontal`, `auto`; default `auto`.
- `minStepSize`: `number`; default `96`. In `auto`, the narrowest a step may get, in pixels, before the steps stack into a column.

## Variables

`--et-progress-step-complete-label-font-weight`, `--et-progress-step-connector-color`, `--et-progress-step-connector-complete-color`, `--et-progress-step-connector-width`, `--et-progress-step-current-dot-color`, `--et-progress-step-current-dot-size`, `--et-progress-step-current-marker-background`, `--et-progress-step-current-marker-content`, `--et-progress-step-description-font-size`, `--et-progress-step-description-line-height`, `--et-progress-step-label-font-size`, `--et-progress-step-marker-ring-color`, `--et-progress-step-marker-ring-width`, `--et-progress-step-marker-size`, `--et-progress-step-upcoming-label-font-weight`, `--et-progress-step-upcoming-marker-background`, `--et-progress-step-upcoming-marker-content`, `--et-progress-steps-gap`
