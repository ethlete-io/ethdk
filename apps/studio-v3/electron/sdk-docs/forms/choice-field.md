# forms/choice-field

## `et-choice-field`

A card-like choice that wraps a checkbox, radio or switch with a label and description.

Takes as content: anything, `[etSelectionCardLeading]`, `et-label`, `et-description`, `[etSelectionCardTrailing]`, `et-hint`.

- `size`: `sm`, `md`, `lg`.
- `variant`: `plain`, `card`; default `plain`. `'card'` turns the row into a full-width clickable panel with the label leading and the control trailing - for a short list of consequential options where each wants room for a hint.
- `controlPosition`: `start`, `end`; default `end`. Which end of the card the control sits at.
- `labelPosition`: `start`, `end`; default `end`. Which side of the control the label sits on in `variant="plain"`.
- `layout`: `inline`, `subgrid`; default `inline`. `'subgrid'` makes the field span two columns of the parent grid and places the control and the label in those columns, so rows of fields line up.
- `color`: `ColorThemeInput`; not set by default.

## Variables

`--et-checkbox-disabled-opacity`, `--et-checkbox-size`, `--et-choice-field-error-font-size`, `--et-choice-field-gap`, `--et-choice-field-hint-font-size`, `--et-choice-field-label-font-size`, `--et-choice-field-label-font-weight`, `--et-choice-field-label-letter-spacing`, `--et-choice-field-support-duration`, `--et-choice-field-warning-font-size`, `--et-selection-card-border-radius`, `--et-selection-card-border-width`, `--et-selection-card-disabled-opacity`, `--et-selection-card-transition-duration`, `--et-switch-disabled-opacity`, `--et-switch-thumb-size`, `--et-switch-track-height`, `--et-switch-track-width`
