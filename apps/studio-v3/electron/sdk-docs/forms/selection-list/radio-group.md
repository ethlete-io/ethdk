# forms/selection-list/radio-group

## `et-radio`

One radio choice of an `et-radio-group`, with a `value`, label and control position.

Takes as content: `[etSelectionCardLeading]`, anything, `et-description`, `[etSelectionCardTrailing]`.

- `variant`: `plain`, `card`; default `plain`. `'card'` turns the option into a full-width clickable panel with the label leading and the control trailing - for a small set of consequential choices (a plan, a shipping speed) where each deserves room for a description.
- `controlPosition`: `start`, `end`; default `end`. Which end of the card the control sits at.
- `value`: `unknown`; required.
- `[(checked)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.

## `et-radio-group`

Lets the user select one value from projected `et-radio` options and lays them out by `orientation`.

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

## Variables

`--et-radio-border-width`, `--et-radio-disabled-opacity`, `--et-radio-dot-size`, `--et-radio-gap`, `--et-radio-group-column-gap`, `--et-radio-group-error-font-size`, `--et-radio-group-gap`, `--et-radio-group-hint-font-size`, `--et-radio-group-label-font-size`, `--et-radio-group-support-duration`, `--et-radio-group-warning-font-size`, `--et-radio-size`, `--et-radio-transition-duration`
