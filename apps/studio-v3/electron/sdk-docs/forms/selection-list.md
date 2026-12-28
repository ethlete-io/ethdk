# forms/selection-list

## `[etSelectionListControl]`

Toggles all options in a selection list and exposes checked or mixed checkbox state.

## `[etSelectionList]`

Headless single or multiple selection list form control that backs the radio group, checkbox group and segmented buttons.

- `[(value)]`: `unknown`; not set by default.
- `[(mixed)]`: `boolean`; default `false`. View state for a group whose source values disagree (bulk edit).
- `[(touched)]`: `boolean`; default `false`.
- `multiple`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`. View-only: options keep their normal look and focusability but cannot be (de)selected.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `pending`: `boolean`; default `false`. True while an async validator runs on the bound field (bound by signal forms); the field shows it as busy.
- `compareWith`: `SelectionListCompareWith<never>`. Decides whether an option's value and a value in the model are the same choice - set it when values are objects that are not the same instance (e.g. `(a, b) => a.id === b.id`).
- `keepUnrenderedValues`: `boolean`; default `false`. Keeps selected values whose option is not rendered, e.g. on another page or filtered out by a search.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## `[etSelectionOption]`

Headless option of a selection list: a `value` that can be checked or disabled.

- `value`: `unknown`; required.
- `[(checked)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
