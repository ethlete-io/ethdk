# forms/selection-list/segmented-button-group

## `et-segmented-button`

One option of an `et-segmented-button-group`, with a `value` and projected label.

Takes as content: anything.

- `value`: `unknown`; required.
- `[(checked)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.

## `et-segmented-button-group`

A row of connected buttons where one is selected, like a compact radio group.

Takes as content: `et-label`, `.et-segmented-button-group-label`, anything, `et-hint`.

- `size`: `sm`, `md`, `lg`.
- `variant`: `pill`, `tabs`; default `pill`. How the selection is drawn.
- `stretch`: `boolean`; default `false`. Gives every segment the same width and makes the group fill its container.
- `overflow`: `scroll`, `truncate`; default `scroll`. What happens when the segments are wider than the container.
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

`--et-segmented-button-border-radius`, `--et-segmented-button-disabled-opacity`, `--et-segmented-button-focus-ring-offset`, `--et-segmented-button-font-size`, `--et-segmented-button-font-weight`, `--et-segmented-button-gap`, `--et-segmented-button-group-columns`, `--et-segmented-button-group-error-font-size`, `--et-segmented-button-group-gap`, `--et-segmented-button-group-hint-font-size`, `--et-segmented-button-group-label-font-size`, `--et-segmented-button-group-segment-min-width`, `--et-segmented-button-group-stretch-track`, `--et-segmented-button-group-support-duration`, `--et-segmented-button-group-track-background`, `--et-segmented-button-group-track-padding`, `--et-segmented-button-group-track-radius`, `--et-segmented-button-group-warning-font-size`, `--et-segmented-button-height`, `--et-segmented-button-hover`, `--et-segmented-button-inactive-color`, `--et-segmented-button-padding-x`, `--et-segmented-button-padding-y`, `--et-segmented-button-press-scale`, `--et-segmented-button-tab-underline-radius`, `--et-segmented-button-tab-underline-size`, `--et-segmented-button-transition-duration`, `--et-tab-baseline-opacity`, `--et-tab-font-size`, `--et-tab-font-weight`, `--et-tab-inactive-color`, `--et-tab-letter-spacing`, `--et-tab-line-height`, `--et-tab-text-transform`, `--et-tab-underline-radius`, `--et-tab-underline-size`
