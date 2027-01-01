# forms/checkbox

## `et-checkbox`

Renders checked and indeterminate marks for a checkbox form control.

- `[(checked)]`: `boolean`; default `false`.
- `[(indeterminate)]`: `boolean`; default `false`.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`. View-only: keeps the normal look and focusability but blocks toggling (unlike `disabled`).
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).

## `[etCheckbox]`

Headless checkbox form control: `checked`, `indeterminate`, disabled, readonly and validation state.

- `[(checked)]`: `boolean`; default `false`.
- `[(indeterminate)]`: `boolean`; default `false`.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`. View-only: keeps the normal look and focusability but blocks toggling (unlike `disabled`).
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## Variables

`--et-checkbox-border-radius`, `--et-checkbox-border-width`, `--et-checkbox-disabled-opacity`, `--et-checkbox-size`, `--et-checkbox-transition-duration`
