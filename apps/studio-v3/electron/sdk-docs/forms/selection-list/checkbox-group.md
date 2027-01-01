# forms/selection-list/checkbox-group

## `et-checkbox-group`

A group of `et-checkbox-option`s that share a multiple-selection value, laid out by `orientation`.

Takes as content: anything, `et-hint`.

- `size`: `sm`, `md`, `lg`.
- `orientation`: `vertical`, `horizontal`; default `vertical`. Lay the options out in a row instead of a column.
- `[(value)]`: `unknown`; not set by default.
- `[(mixed)]`: `boolean`; default `false`. View state for a group whose source values disagree (bulk edit).
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`. View-only: options keep their normal look and focusability but cannot be (de)selected.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `pending`: `boolean`; default `false`. True while an async validator runs on the bound field (bound by signal forms); the field shows it as busy.
- `compareWith`: `SelectionListCompareWith<never>`. Decides whether an option's value and a value in the model are the same choice - set it when values are objects that are not the same instance (e.g. `(a, b) => a.id === b.id`).
- `keepUnrenderedValues`: `boolean`; default `false`. Keeps selected values whose option is not rendered, e.g. on another page or filtered out by a search.
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `color`: `ColorThemeInput`; not set by default.

## `et-checkbox-group-select-all`

The "select all" row for an `et-checkbox-group`: one control that ticks every option, clears them all, and shows the **mixed** state while only some are picked.

- `label`: `string`; not set by default. The row's text.

## `et-checkbox-option`

One checkbox choice of an `et-checkbox-group`, with a `value`, label and control position.

Takes as content: `[etSelectionCardLeading]`, anything, `et-description`, `[etSelectionCardTrailing]`.

- `variant`: `plain`, `card`; default `plain`. `'card'` turns the option into a full-width clickable panel with the label leading and the control trailing - for a small set of consequential choices where each deserves room for a description.
- `controlPosition`: `start`, `end`; default `end`. Which end of the card the control sits at.
- `value`: `unknown`; required.
- `[(checked)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.

## Variables

`--et-checkbox-group-column-gap`, `--et-checkbox-group-error-font-size`, `--et-checkbox-group-gap`, `--et-checkbox-group-hint-font-size`, `--et-checkbox-group-label-font-size`, `--et-checkbox-group-support-duration`, `--et-checkbox-group-warning-font-size`, `--et-checkbox-option-border-radius`, `--et-checkbox-option-border-width`, `--et-checkbox-option-disabled-opacity`, `--et-checkbox-option-gap`, `--et-checkbox-option-size`, `--et-checkbox-option-transition-duration`, `--et-radius-xs`
