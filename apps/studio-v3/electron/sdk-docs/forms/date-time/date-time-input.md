# forms/date-time/date-time-input

## `et-date-time-input`

A form field for a date and time with typed input and a picker with date and time tabs.

- `pickerTriggerLabel`: `string`; not set by default.
- `dialogLabel`: `string`; not set by default.
- `minuteStep`: `number`; default `5`.
- `dateTabLabel`: `string`; not set by default. Labels of the pane tabs shown when the picker mounts as a bottom sheet.
- `timeTabLabel`: `string`; not set by default.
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
- `parseErrorMessage`: `string`; not set by default. Message the form field shows when typed text can't be parsed as a date & time.
- `valueFormat`: `string`; not set by default. date-fns format of the string value.
- `displayFormat`: `string`; not set by default. Combined date-fns format shown in (and parsed from) the field.
- `timeZone`: `string`; not set by default. IANA name of the zone the field's wall clock stands for - `'Asia/Tokyo'` makes the field, the calendar and the time picker all read in Tokyo, and writes the value with Tokyo's offset.
- `timeZoneLabel`: `string`; not set by default. A name for {@link timeZone} in the second reading.
- `locale`: `Locale`; not set by default.
- `mask`: `boolean`; default `false`. Opt-in typing mask: when `displayFormat` is fixed-width numeric (`dd.MM.yyyy`, `HH:mm`), typing gets guide placeholders (`__.__.____`), auto-inserted separators, and paste filtering.
- `minDate`: `Date`; not set by default. Forwarded to the picker calendar.
- `maxDate`: `Date`; not set by default.
- `dateFilter`: `(date: Date) => boolean`; not set by default.
- `startAt`: `Date`; not set by default. Month the picker calendar opens at while the value is empty.
- `startView`: `month`, `year`, `multiYear`; default `month`. Which grid the picker calendar opens on - `'year'` to pick a month first, `'multiYear'` a year.
- `dateClass`: `CalendarDateClassFn`; not set by default. Per-cell classes for the picker calendar - busy days, holidays, markers of your own.
- `weekNumbers`: `boolean`; default `false`. Renders the picker calendar's week-number column.
- `firstDayOfWeek`: `CalendarWeekStartsOn`; not set by default. The first day of the picker calendar's rows, `0` for Sunday.
- `minTime`: `Date`; not set by default. Forwarded to the picker's time picker.
- `maxTime`: `Date`; not set by default.
- `timeFilter`: `(date: Date) => boolean`; not set by default.
- `[(pickerOpen)]`: `boolean`; default `false`.
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).

## `[etDateTimeInput]`

A combined date & time form control with a `string | null` value (a date-fns `valueFormat` wire string, ISO by default).

- `parseErrorMessage`: `string`; not set by default. Message the form field shows when typed text can't be parsed as a date & time.
- `displayFormat`: `string`; not set by default. Combined date-fns format shown in (and parsed from) the field.
- `timeZone`: `string`; not set by default. IANA name of the zone the field's wall clock stands for - `'Asia/Tokyo'` makes the field, the calendar and the time picker all read in Tokyo, and writes the value with Tokyo's offset.
- `timeZoneLabel`: `string`; not set by default. A name for {@link timeZone} in the second reading.
- `minDate`: `Date`; not set by default. Forwarded to the picker calendar.
- `maxDate`: `Date`; not set by default.
- `dateFilter`: `(date: Date) => boolean`; not set by default.
- `startAt`: `Date`; not set by default. Month the picker calendar opens at while the value is empty.
- `startView`: `month`, `year`, `multiYear`; default `month`. Which grid the picker calendar opens on - `'year'` to pick a month first, `'multiYear'` a year.
- `dateClass`: `CalendarDateClassFn`; not set by default. Per-cell classes for the picker calendar - busy days, holidays, markers of your own.
- `weekNumbers`: `boolean`; default `false`. Renders the picker calendar's week-number column.
- `firstDayOfWeek`: `CalendarWeekStartsOn`; not set by default. The first day of the picker calendar's rows, `0` for Sunday.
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

## `input[etDateTimeInputField]`

The text field of a date-time input: shows the committed value in the display format, commits typed text (strict-then-lenient) on blur/Enter, keeps unparseable text visible, and opens the picker on Alt+ArrowDown.

## Variables

`--et-form-field-hint-font-size`
