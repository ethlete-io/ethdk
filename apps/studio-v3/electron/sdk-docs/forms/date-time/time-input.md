# forms/date-time/time-input

## `et-time-input`

A time-of-day form field with typed input and a picker.

- `pickerTriggerLabel`: `string`; not set by default.
- `dialogLabel`: `string`; not set by default.
- `minuteStep`: `number`; default `5`.
- `clearable`: `boolean`; default `true`. Shows a clear (×) control while a value or pending text is set.
- `clearLabel`: `string`; not set by default.
- `[(value)]`: `string`; not set by default. The wire value in `valueFormat`, or `null` while empty/unparseable.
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
- `parseErrorMessage`: `string`; not set by default. Message the form field shows when typed text can't be parsed as a time.
- `valueFormat`: `string`; not set by default. date-fns format of the string value.
- `displayFormat`: `string`; not set by default. date-fns format shown in (and parsed from) the field.
- `locale`: `Locale`; not set by default.
- `mask`: `boolean`; default `false`. Opt-in typing mask: when `displayFormat` is fixed-width numeric (`dd.MM.yyyy`, `HH:mm`), typing gets guide placeholders (`__.__.____`), auto-inserted separators, and paste filtering.
- `minTime`: `Date`; not set by default. Forwarded to the picker's time picker.
- `maxTime`: `Date`; not set by default.
- `timeFilter`: `(date: Date) => boolean`; not set by default.
- `[(pickerOpen)]`: `boolean`; default `false`.
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).

## `[etTimeInput]`

A time form control with a `string | null` value (a date-fns `valueFormat` wire string, `HH:mm` by default).

- `parseErrorMessage`: `string`; not set by default. Message the form field shows when typed text can't be parsed as a time.
- `displayFormat`: `string`; not set by default. date-fns format shown in (and parsed from) the field.
- `minTime`: `Date`; not set by default. Forwarded to the picker's time picker.
- `maxTime`: `Date`; not set by default.
- `timeFilter`: `(date: Date) => boolean`; not set by default.
- `[(value)]`: `string`; not set by default. The wire value in `valueFormat`, or `null` while empty/unparseable.
- `placeholder`: `string`; default `''`.
- `autocomplete`: `string`; default `off`.
- `[(mixed)]`: `boolean`; default `false`. View state for a field whose source values disagree (bulk edit).
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `mixedLabel`: `string`; not set by default. Field placeholder shown while `mixed` is set.
- `valueFormat`: `string`; not set by default. date-fns format of the string value.
- `locale`: `Locale`; not set by default.
- `mask`: `boolean`; default `false`. Opt-in typing mask: when `displayFormat` is fixed-width numeric (`dd.MM.yyyy`, `HH:mm`), typing gets guide placeholders (`__.__.____`), auto-inserted separators, and paste filtering.
- `[(pickerOpen)]`: `boolean`; default `false`.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## `input[etTimeInputField]`

The text field of a time input: shows the committed value in the display format, commits typed text (strict-then-lenient) on blur/Enter, keeps unparseable text visible, and opens the picker on Alt+ArrowDown.
