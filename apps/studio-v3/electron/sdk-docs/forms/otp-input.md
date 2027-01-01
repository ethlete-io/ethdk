# forms/otp-input

## `et-otp-input`

Displays one cell per character of a one-time code and supports pasting the whole code.

Takes as content: anything, `et-hint`.

- `[(value)]`: `string`; default `''`. The control's current value.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `length`: `number`; default `6`. Number of characters/segments.
- `charset`: `numeric`, `alphanumeric`; default `numeric`. Which characters are accepted - anything else is stripped (also from pastes).
- `masked`: `boolean`; default `false`. Renders dots instead of the typed characters (PIN entry).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `color`: `ColorThemeInput`; not set by default.

## `[etOtpInput]`

Headless one-time-code form control: a `value` entered across several cells with paste and auto-advance.

- `[(value)]`: `string`; default `''`. The control's current value.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `length`: `number`; default `6`. Number of characters/segments.
- `charset`: `numeric`, `alphanumeric`; default `numeric`. Which characters are accepted - anything else is stripped (also from pastes).
- `masked`: `boolean`; default `false`. Renders dots instead of the typed characters (PIN entry).
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## Variables

`--et-otp-input-error-font-size`, `--et-otp-input-hint-font-size`, `--et-otp-input-label-font-size`, `--et-otp-input-segment-gap`, `--et-otp-input-segment-radius`, `--et-otp-input-segment-size`, `--et-otp-input-support-duration`, `--et-otp-input-warning-font-size`
