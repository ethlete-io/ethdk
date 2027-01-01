# forms/date-time/date-time-range-input

## `et-date-time-range-input`

A form field for a start and end date with time, with a picker for dates and times.

- `pickerTriggerLabel`: `string`; not set by default.
- `dialogLabel`: `string`; not set by default.
- `minuteStep`: `number`; default `5`.
- `datesTabLabel`: `string`; not set by default. The bottom sheet's two tab labels.
- `timesTabLabel`: `string`; not set by default.
- `startTimeLabel`: `string`; not set by default. Accessible names of the time picker's two ring handles.
- `endTimeLabel`: `string`; not set by default.
- `clearable`: `boolean`; default `true`. Shows a clear (×) control while a value or pending text is set.
- `clearLabel`: `string`; not set by default.
- `[(value)]`: `DateRangeValue`. Wire values in `valueFormat`; a side is `null` while empty/unparseable.
- `[(mixed)]`: `boolean`; default `false`. View state for a field whose source values disagree (bulk edit).
- `mixedLabel`: `string`; not set by default. Field placeholder shown while `mixed` is set.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `startPlaceholder`: `string`; default `''`.
- `endPlaceholder`: `string`; default `''`.
- `autocomplete`: `string`; default `off`.
- `parseErrorMessage`: `string`; not set by default. Message the form field shows when either side's typed text can't be parsed as a date & time.
- `valueFormat`: `string`; not set by default. date-fns format of the string value.
- `displayFormat`: `string`; not set by default. Combined date-fns format shown in (and parsed from) both fields.
- `timeZone`: `string`; not set by default. IANA name of the zone both fields' wall clock stands for - `'Asia/Tokyo'` makes the fields, the calendar and the time pickers all read in Tokyo, and writes both ends with Tokyo's offset.
- `timeZoneLabel`: `string`; not set by default. A name for {@link timeZone} in the second reading.
- `locale`: `Locale`; not set by default.
- `mask`: `boolean`; default `false`. Opt-in typing mask: when `displayFormat` is fixed-width numeric (`dd.MM.yyyy`, `HH:mm`), typing gets guide placeholders (`__.__.____`), auto-inserted separators, and paste filtering.
- `minDate`: `Date`; not set by default. Forwarded to the picker calendar.
- `maxDate`: `Date`; not set by default.
- `dateFilter`: `(date: Date) => boolean`; not set by default.
- `startAt`: `Date`; not set by default. Month the picker calendar opens at while the range is empty.
- `startView`: `month`, `year`, `multiYear`; default `month`. Which grid the picker calendar opens on - `'year'` to pick a month first, `'multiYear'` a year.
- `dateClass`: `CalendarDateClassFn`; not set by default. Per-cell classes for the picker calendar - busy days, holidays, markers of your own.
- `weekNumbers`: `boolean`; default `false`. Renders the picker calendar's week-number column.
- `firstDayOfWeek`: `CalendarWeekStartsOn`; not set by default. The first day of the picker calendar's rows, `0` for Sunday.
- `presets`: `readonly DateRangePreset[]`; default `[]`. Ranges offered beside the picker - build them with the preset factories (`lastDaysPreset(7)`, `thisMonthPreset()`, …), which run from 00:00 to 23:59, or write your own.
- `minTime`: `Date`; not set by default. Forwarded to both of the picker's time pickers.
- `maxTime`: `Date`; not set by default.
- `timeFilter`: `DateTimeRangeTimeFilterFn`; not set by default.
- `[(pickerOpen)]`: `boolean`; default `false`.
- `startAriaLabel`: `string`; not set by default. Accessible name of the start field, which is the named widget - the group around both fields takes the projected `<et-label>` (or the control's own `aria-label`) instead.
- `endAriaLabel`: `string`; not set by default. Accessible name of the end field.
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).

## `[etDateTimeRangeInput]`

A combined date & time _range_ form control: one registered field-control containing two text inputs that share a single picker holding a range-mode calendar and one time picker per side.

- `parseErrorMessage`: `string`; not set by default. Message the form field shows when either side's typed text can't be parsed as a date & time.
- `displayFormat`: `string`; not set by default. Combined date-fns format shown in (and parsed from) both fields.
- `timeZone`: `string`; not set by default. IANA name of the zone both fields' wall clock stands for - `'Asia/Tokyo'` makes the fields, the calendar and the time pickers all read in Tokyo, and writes both ends with Tokyo's offset.
- `timeZoneLabel`: `string`; not set by default. A name for {@link timeZone} in the second reading.
- `minDate`: `Date`; not set by default. Forwarded to the picker calendar.
- `maxDate`: `Date`; not set by default.
- `dateFilter`: `(date: Date) => boolean`; not set by default.
- `startAt`: `Date`; not set by default. Month the picker calendar opens at while the range is empty.
- `startView`: `month`, `year`, `multiYear`; default `month`. Which grid the picker calendar opens on - `'year'` to pick a month first, `'multiYear'` a year.
- `dateClass`: `CalendarDateClassFn`; not set by default. Per-cell classes for the picker calendar - busy days, holidays, markers of your own.
- `weekNumbers`: `boolean`; default `false`. Renders the picker calendar's week-number column.
- `firstDayOfWeek`: `CalendarWeekStartsOn`; not set by default. The first day of the picker calendar's rows, `0` for Sunday.
- `minTime`: `Date`; not set by default. Forwarded to both of the picker's time pickers.
- `maxTime`: `Date`; not set by default.
- `timeFilter`: `DateTimeRangeTimeFilterFn`; not set by default.
- `presets`: `readonly DateRangePreset[]`; default `[]`. Ranges offered beside the picker - build them with the preset factories (`lastDaysPreset(7)`, `thisMonthPreset()`, …), which run from 00:00 to 23:59, or write your own.
- `[(value)]`: `DateRangeValue`. Wire values in `valueFormat`; a side is `null` while empty/unparseable.
- `startPlaceholder`: `string`; default `''`.
- `endPlaceholder`: `string`; default `''`.
- `autocomplete`: `string`; default `off`.
- `startAriaLabel`: `string`; not set by default. Accessible name of the start field, which is the named widget - the group around both fields takes the projected `<et-label>` (or the control's own `aria-label`) instead.
- `endAriaLabel`: `string`; not set by default. Accessible name of the end field.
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

## `input[etDateTimeRangeInputField]`

One side of a date & time range input: shows the committed side value in the combined display format, commits typed text (strict-then-lenient) on blur/Enter, keeps unparseable text visible, and opens the picker on Alt+ArrowDown.

- `side`: `start`, `end`; required. Which end of the range this field edits.

## Variables

`--et-form-field-hint-font-size`
