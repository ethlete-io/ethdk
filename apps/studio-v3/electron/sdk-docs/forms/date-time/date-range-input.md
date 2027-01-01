# forms/date-time/date-range-input

## `et-date-range-input`

A form field for a date range with typed start and end and a calendar popover.

- `pickerTriggerLabel`: `string`; not set by default.
- `dialogLabel`: `string`; not set by default.
- `clearable`: `boolean`; default `true`. Shows a clear (×) control while a value is set.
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
- `parseErrorMessage`: `string`; not set by default. Message the form field shows when either side's typed text can't be parsed as a date.
- `valueFormat`: `string`; not set by default. date-fns format of the string value.
- `displayFormat`: `string`; not set by default. date-fns format shown in (and parsed from) the fields.
- `locale`: `Locale`; not set by default.
- `mask`: `boolean`; default `false`. Opt-in typing mask: when `displayFormat` is fixed-width numeric (`dd.MM.yyyy`, `HH:mm`), typing gets guide placeholders (`__.__.____`), auto-inserted separators, and paste filtering.
- `minDate`: `Date`; not set by default. Forwarded to the picker calendar.
- `maxDate`: `Date`; not set by default.
- `dateFilter`: `(date: Date) => boolean`; not set by default.
- `startAt`: `Date`; not set by default. Month the picker calendar opens at while the range is empty.
- `precision`: `day`, `month`, `year`; default `day`. How precise the two dates are - `'month'` makes this a month range (`07/2025 – 03/2026`).
- `timeZone`: `string`; not set by default. IANA name of the zone whose calendar both fields read and write.
- `startView`: `month`, `year`, `multiYear`; default `month`. Which grid the picker calendar opens on - `'year'` to pick a month first, `'multiYear'` a year.
- `dateClass`: `CalendarDateClassFn`; not set by default. Per-cell classes for the picker calendar - busy days, holidays, markers of your own.
- `weekNumbers`: `boolean`; default `false`. Renders the picker calendar's week-number column.
- `firstDayOfWeek`: `CalendarWeekStartsOn`; not set by default. The first day of the picker calendar's rows, `0` for Sunday.
- `rangeSelectionStrategy`: `CalendarRangeSelectionStrategy`; not set by default. What a pick means in the picker calendar - snap to whole weeks, take a fixed number of days.
- `comparisonStart`: `Date`; not set by default. A period to band behind the selected range in the picker - "vs.
- `comparisonEnd`: `Date`; not set by default.
- `presets`: `readonly DateRangePreset[]`; default `[]`. Ranges offered beside the picker calendar - build them with the preset factories (`lastDaysPreset(7)`, `thisMonthPreset()`, …) or write your own.
- `[(pickerOpen)]`: `boolean`; default `false`.
- `startAriaLabel`: `string`; not set by default. Accessible name of the start field, which is the named widget - the group around both fields takes the projected `<et-label>` (or the control's own `aria-label`) instead.
- `endAriaLabel`: `string`; not set by default. Accessible name of the end field.
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).

## `[etDateRangeInput]`

A date range form control: one registered field-control containing two text inputs that share a single range-mode calendar picker.

- `parseErrorMessage`: `string`; not set by default. Message the form field shows when either side's typed text can't be parsed as a date.
- `displayFormat`: `string`; not set by default. date-fns format shown in (and parsed from) the fields.
- `precision`: `day`, `month`, `year`; default `day`. How precise the two dates are - `'month'` makes this a month range (`07/2025 – 03/2026`).
- `timeZone`: `string`; not set by default. IANA name of the zone whose calendar both fields read and write.
- `rangeSelectionStrategy`: `CalendarRangeSelectionStrategy`; not set by default. What a pick means in the picker calendar - snap to whole weeks, take a fixed number of days.
- `comparisonStart`: `Date`; not set by default. A period to band behind the selected range in the picker - "vs.
- `comparisonEnd`: `Date`; not set by default.
- `minDate`: `Date`; not set by default. Forwarded to the picker calendar.
- `maxDate`: `Date`; not set by default.
- `dateFilter`: `(date: Date) => boolean`; not set by default.
- `startAt`: `Date`; not set by default. Month the picker calendar opens at while the range is empty.
- `startView`: `month`, `year`, `multiYear`; default `month`. Which grid the picker calendar opens on - `'year'` to pick a month first, `'multiYear'` a year.
- `dateClass`: `CalendarDateClassFn`; not set by default. Per-cell classes for the picker calendar - busy days, holidays, markers of your own.
- `weekNumbers`: `boolean`; default `false`. Renders the picker calendar's week-number column.
- `firstDayOfWeek`: `CalendarWeekStartsOn`; not set by default. The first day of the picker calendar's rows, `0` for Sunday.
- `presets`: `readonly DateRangePreset[]`; default `[]`. Ranges offered beside the picker calendar - build them with the preset factories (`lastDaysPreset(7)`, `thisMonthPreset()`, …) or write your own.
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

## `input[etDateRangeInputField]`

One side of a date range input: shows the committed side value in the display format, commits typed text strictly on blur/Enter, keeps unparseable text visible, and opens the picker on Alt+ArrowDown.

- `side`: `start`, `end`; required. Which end of the range this field edits.
