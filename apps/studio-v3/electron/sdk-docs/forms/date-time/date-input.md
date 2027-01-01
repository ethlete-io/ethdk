# forms/date-time/date-input

## `et-date-input`

A date form field with typed input and a calendar popover.

- `pickerTriggerLabel`: `string`; not set by default.
- `dialogLabel`: `string`; not set by default.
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
- `parseErrorMessage`: `string`; not set by default. Message the form field shows when typed text can't be parsed as a date.
- `valueFormat`: `string`; not set by default. date-fns format of the string value.
- `displayFormat`: `string`; not set by default. date-fns format shown in (and parsed from) the field.
- `locale`: `Locale`; not set by default.
- `mask`: `boolean`; default `false`. Opt-in typing mask: when `displayFormat` is fixed-width numeric (`dd.MM.yyyy`, `HH:mm`), typing gets guide placeholders (`__.__.____`), auto-inserted separators, and paste filtering.
- `minDate`: `Date`; not set by default. Forwarded to the picker calendar.
- `maxDate`: `Date`; not set by default.
- `dateFilter`: `(date: Date) => boolean`; not set by default.
- `startAt`: `Date`; not set by default. Month the picker calendar opens at while the value is empty.
- `precision`: `day`, `month`, `year`; default `day`. How precise a date this field takes - `'month'` makes it a month picker, `'year'` a year picker.
- `timeZone`: `string`; not set by default. IANA name of the zone whose calendar the field reads and writes.
- `startView`: `month`, `year`, `multiYear`; default `month`. Which grid the picker calendar opens on - `'year'` to pick a month first, `'multiYear'` a year.
- `dateClass`: `CalendarDateClassFn`; not set by default. Per-cell classes for the picker calendar - busy days, holidays, markers of your own.
- `weekNumbers`: `boolean`; default `false`. Renders the picker calendar's week-number column.
- `firstDayOfWeek`: `CalendarWeekStartsOn`; not set by default. The first day of the picker calendar's rows, `0` for Sunday.
- `[(pickerOpen)]`: `boolean`; default `false`.
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).

## `[etDateInput]`

A date form control with a `string | null` value (a date-fns `valueFormat` wire string, `yyyy-MM-dd` by default).

- `parseErrorMessage`: `string`; not set by default. Message the form field shows when typed text can't be parsed as a date.
- `displayFormat`: `string`; not set by default. date-fns format shown in (and parsed from) the field.
- `precision`: `day`, `month`, `year`; default `day`. How precise a date this field takes - `'month'` makes it a month picker, `'year'` a year picker.
- `timeZone`: `string`; not set by default. IANA name of the zone whose calendar the field reads and writes.
- `minDate`: `Date`; not set by default. Forwarded to the picker calendar.
- `maxDate`: `Date`; not set by default.
- `dateFilter`: `(date: Date) => boolean`; not set by default.
- `startAt`: `Date`; not set by default. Month the picker calendar opens at while the value is empty.
- `startView`: `month`, `year`, `multiYear`; default `month`. Which grid the picker calendar opens on - `'year'` to pick a month first, `'multiYear'` a year.
- `dateClass`: `CalendarDateClassFn`; not set by default. Per-cell classes for the picker calendar - busy days, holidays, markers of your own.
- `weekNumbers`: `boolean`; default `false`. Renders the picker calendar's week-number column.
- `firstDayOfWeek`: `CalendarWeekStartsOn`; not set by default. The first day of the picker calendar's rows, `0` for Sunday.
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

## `input[etDateInputField]`

The text field of a date input: shows the committed value in the display format, commits typed text strictly on blur/Enter, keeps unparseable text visible, and opens the picker on Alt+ArrowDown.
