# forms/switch

## `et-switch`

Renders a track and thumb for a boolean form control.

- `[(checked)]`: `boolean`; default `false`.
- `[(indeterminate)]`: `boolean`; default `false`. Bulk-edit state for a switch whose source records disagree (some on, some off), mirroring checkbox's platform `indeterminate`.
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

## `[etSwitch]`

Headless switch form control: an on and off `checked` state with the switch ARIA role.

- `[(checked)]`: `boolean`; default `false`.
- `[(indeterminate)]`: `boolean`; default `false`. Bulk-edit state for a switch whose source records disagree (some on, some off), mirroring checkbox's platform `indeterminate`.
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

`--et-switch-disabled-opacity`, `--et-switch-thumb-offset`, `--et-switch-thumb-size`, `--et-switch-track-height`, `--et-switch-track-width`, `--et-switch-transition-duration`
