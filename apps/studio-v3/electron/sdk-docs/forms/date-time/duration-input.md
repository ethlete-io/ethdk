# forms/date-time/duration-input

## `et-duration-input`

A form field for a duration such as hours and minutes, typed in a compact format.

- `clearable`: `boolean`; default `true`. Shows a clear (×) control while a value or pending text is set.
- `clearLabel`: `string`; not set by default.
- `[(value)]`: `number`; not set by default. Total elapsed milliseconds, or `null` while empty/unparseable.
- `[(mixed)]`: `boolean`; default `false`. View state for a field whose source values disagree (bulk edit).
- `mixedLabel`: `string`; not set by default. Field placeholder shown while `mixed` is set.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `placeholder`: `string`; default `''`.
- `autocomplete`: `string`; default `off`.
- `parseErrorMessage`: `string`; not set by default. Message the form field shows when typed text can't be parsed as a duration.
- `durationFormat`: `string`; default `mm:ss`. The segment layout: `h`/`m`/`s`/`S` token runs plus separators.
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).

## `[etDurationInput]`

A duration form control whose value is a **total elapsed time in milliseconds** (`number | null`), not a `Date`.

- `[(value)]`: `number`; not set by default. Total elapsed milliseconds, or `null` while empty/unparseable.
- `[(mixed)]`: `boolean`; default `false`. View state for a field whose source values disagree (bulk edit).
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `placeholder`: `string`; default `''`.
- `autocomplete`: `string`; default `off`.
- `mixedLabel`: `string`; not set by default. Field placeholder shown while `mixed` is set.
- `parseErrorMessage`: `string`; not set by default. Message the form field shows when typed text can't be parsed as a duration.
- `durationFormat`: `string`; default `mm:ss`. The segment layout: `h`/`m`/`s`/`S` token runs plus separators.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## `input[etDurationInputField]`

The text field of a duration input: shows the committed value in the format layout, commits typed text (lenient parse) on blur/Enter, and keeps unparseable text visible.
