# forms/date-time

## `et-date-picker-panel`

Provides a labelled dialog surface for projected date or time picker content.

Takes as content: anything.

- `dialogLabel`: `string`; not set by default. Accessible name of the picker dialog.

## Functions

Called in the class, imported from `@ethlete/components`.

- `dateBounds(path: DateFieldPath, options?: DateOnlyBoundsOptions): void` Signal-forms validator for `et-date-input`: fails the value while it lies before `min` or after `max`, compared in whole `precision` units. The control's `minDate`/`maxDate` only shape the picker, so a typed or patched value needs this to be rejected. Reports `kind: 'rangeMin'` (with `min`) or `kind: 'rangeMax'` (with `max`), like `dateRangeBounds`. An empty or unparseable value passes; pair it with `required()`. `ts form(model, (s) => { dateBounds(s.birthday, { max: new Date() }); }); `. Only in a field or the constructor.
- `dateRangeBounds(path: RangeFieldPath, options: DateOnlyRangeBoundsOptions): void` Signal-forms validator for `et-date-range-input`: fails the range while either end lies before `min` or after `max`, compared in whole `precision` units. The control's `minDate`/`maxDate` only shape the picker, so a typed or patched value needs this to be rejected. Reports `kind: 'rangeMin'` (with `min`) or `kind: 'rangeMax'` (with `max`), so a custom error resolver can format the bound itself. An empty end is skipped. `ts form(model, (s) => { dateRangeBounds(s.stay, { min: new Date() }); }); `. Only in a field or the constructor.
- `dateRangeOrder(path: RangeFieldPath, options?: Omit<RangeOrderOptions, 'timeZone'>): void` Signal-forms validator for `et-date-range-input`: fails the range while its start lies after its end. The control does not reorder the two ends itself. Passes while either end is empty or unparseable; pair it with `required()` on the child paths. `ts form(model, (s) => { dateRangeOrder(s.stay); }); `. Only in a field or the constructor.
- `dateTimeBounds(path: DateFieldPath, options?: DateBoundsOptions): void` Signal-forms validator for `et-date-time-input`: fails the value while it lies before `min` or after `max`, compared to the millisecond. Same contract as `dateBounds`. `ts form(model, (s) => { dateTimeBounds(s.appointment, { min: () => new Date() }); }); `. Only in a field or the constructor.
- `dateTimeRangeBounds(path: RangeFieldPath, options: DateRangeBoundsOptions): void` Signal-forms validator for `et-date-time-range-input`: fails the range while either end lies before `min` or after `max`, compared to the millisecond. Same contract as `dateRangeBounds`. `ts form(model, (s) => { dateTimeRangeBounds(s.slot, { min: () => new Date() }); }); `. Only in a field or the constructor.
- `dateTimeRangeOrder(path: RangeFieldPath, options?: RangeOrderOptions): void` Signal-forms validator for `et-date-time-range-input`: fails the range while its start lies after its end. Same contract as `dateRangeOrder`, read against the `DATE_TIME_FORMAT` token. `ts form(model, (s) => { dateTimeRangeOrder(s.slot, { strict: true }); }); `. Only in a field or the constructor.
- `injectDateFormat(): string` Only in a field or the constructor.
- `injectDateLocale(): Locale` Only in a field or the constructor.
- `injectDateLocaleSignal(): Signal<Locale | null>` The date-fns locale as a signal that follows `injectLocale().currentLocale` for a function source. Only in a field or the constructor.
- `injectDateTimeFormat(): string` Only in a field or the constructor.
- `injectTimeFormat(): string` Only in a field or the constructor.
- `lastDaysPreset(count: number, options?: DateRangePresetOptions): DateRangePreset` The last `count` days, today included - `lastDaysPreset(7)` is today and the six days before it.
- `lastMonthPreset(options?: DateRangePresetOptions): DateRangePreset` The calendar month before the current one.
- `lastWeekPreset(options?: DateRangePresetOptions): DateRangePreset` The week before the current one.
- `nextDaysPreset(count: number, options?: DateRangePresetOptions): DateRangePreset` The next `count` days, tomorrow onwards - `nextDaysPreset(7)` is the coming week.
- `thisMonthPreset(options?: DateRangePresetOptions): DateRangePreset` The current calendar month.
- `thisWeekPreset(options?: DateRangePresetOptions): DateRangePreset` The current week, starting on the first day of the control's calendar rows.
- `thisYearPreset(options?: DateRangePresetOptions): DateRangePreset` The current calendar year.
- `timeBounds(path: DateFieldPath, options?: TimeBoundsOptions): void` Signal-forms validator for `et-time-input`: fails the value while its time of day lies before `min` or after `max`. The control's `minTime`/`maxTime` only shape the picker, so a typed or patched value needs this to be rejected. Like the picker, a `min` later than `max` is a window across midnight (`22:00`-`06:00`). Reports `kind: 'rangeMin'` (with `min`) or `kind: 'rangeMax'` (with `max`); outside a window across midnight, the nearer bound wins. An empty or unparseable value passes; pair it with `required()`. `ts form(model, (s) => { timeBounds(s.start, { min: openingTime, max: closingTime }); }); `. Only in a field or the constructor.
- `timeRangeBounds(path: RangeFieldPath, options?: TimeRangeBoundsOptions): void` Signal-forms validator for `et-time-range-input`: fails the range while the time of day of either end lies before `min` or after `max`. Same contract as `timeBounds`; an empty end is skipped. `ts form(model, (s) => { timeRangeBounds(s.openingHours, { min: openingTime, max: closingTime }); }); `. Only in a field or the constructor.
- `timeRangeOrder(path: RangeFieldPath, options?: TimeRangeOrderOptions): void` Signal-forms validator for `et-time-range-input`: fails the range while its start time lies after its end time. Same contract as `dateRangeOrder`, read against the `TIME_FORMAT` token. Pass `allowOvernight` to accept a range across midnight. `ts form(model, (s) => { timeRangeOrder(s.openingHours, { strict: true }); }); `. Only in a field or the constructor.
- `todayPreset(options?: DateRangePresetOptions): DateRangePreset` Today alone. Every factory's range starts at 00:00 and ends at 23:59.
- `yesterdayPreset(options?: DateRangePresetOptions): DateRangePreset` Yesterday alone.

## Types

- `Bound`: `Date | null | LogicFn<TValue, Date | null>`.
- `CalendarPrecision`: `day`, `month`, `year`. How precise a selection is - which unit a picked value names, and which grid picks it.
- `CalendarWeekStartsOn`: `0`, `1`, `2`, `3`, `4`, `5`, `6`.
- `DateBoundsOptions`:
  - `timeZone?`: `string | null`. The `timeZone` of the date-time control: offset-less wire values are read in that zone's wall clock, and the message names the bound in it.
  - `message?`: `string`. Overrides the default "Choose dates on or after …" / "… on or before …" message.
  - `valueFormat?`: `string`. date-fns format of the two wire strings.
  - `min?`: `Bound<DateValue>`. The earliest date the value may name, or a function returning it.
  - `max?`: `Bound<DateValue>`. The latest date the value may name, or a function returning it.
- `DateFieldPath`: `Parameters<typeof validate<DateValue>>[0]`.
- `DateOnlyBoundsOptions`:
  - `min?`: `Bound<DateValue>`. The earliest date the value may name, or a function returning it.
  - `max?`: `Bound<DateValue>`. The latest date the value may name, or a function returning it.
  - `message?`: `string`. Overrides the default "Choose dates on or after …" / "… on or before …" message.
  - `valueFormat?`: `string`. date-fns format of the two wire strings.
  - `timeZone?`: `string | null`. The `timeZone` of the control: the value and the bounds are compared on that zone's calendar, the one the picker shows.
  - `precision?`: `day`, `month`, `year`; default `'day'`. The unit the value and the bounds are compared in - the control's `precision`.
- `DateOnlyRangeBoundsOptions`:
  - `min?`: `Bound<DateRangeValue>`. The earliest date either end may name, or a function returning it.
  - `max?`: `Bound<DateRangeValue>`. The latest date either end may name, or a function returning it.
  - `message?`: `string`. Overrides the default "Choose dates on or after …" / "… on or before …" message.
  - `valueFormat?`: `string`. date-fns format of the two wire strings.
  - `timeZone?`: `string | null`. The `timeZone` of the control: the value and the bounds are compared on that zone's calendar, the one the picker shows.
  - `precision?`: `day`, `month`, `year`; default `'day'`. The unit both ends and the bounds are compared in - the control's `precision`.
- `DateRangeBoundsOptions`:
  - `min?`: `Bound<DateRangeValue>`. The earliest date either end may name, or a function returning it.
  - `max?`: `Bound<DateRangeValue>`. The latest date either end may name, or a function returning it.
  - `valueFormat?`: `string`. date-fns format of the two wire strings.
  - `timeZone?`: `string | null`. The `timeZone` of the date-time control: offset-less wire values are read in that zone's wall clock, and the message names the bound in it.
  - `message?`: `string`. Overrides the default "Choose dates on or after …" / "… on or before …" message.
- `DateRangePreset`: One entry of a range input's `presets` list. Made by `lastDaysPreset`, `lastMonthPreset`, `lastWeekPreset`, `nextDaysPreset`, `thisMonthPreset`, `thisWeekPreset`, `thisYearPreset`, `todayPreset`, `yesterdayPreset`.
  - `label`: `string | ((labels: DateTimeLabels) => string)`. The button text, or a function reading it from the `DATE_TIME_LABELS` in effect.
  - `resolve`: `(now: Date, context: DateRangePresetContext) => DateRangePresetRange`.
- `DateRangePresetContext`: What a preset's `resolve` receives besides `now`.
  - `locale`: `Locale | null`. The control's date-fns locale in effect.
  - `weekStartsOn?`: `0`, `1`, `2`, `3`, `4`, `5`, `6`. The first day of the control's calendar rows, `0` for Sunday.
- `DateRangePresetOptions`: Options every preset factory takes.
  - `label?`: `string`. Replaces the label the factory reads from `DATE_TIME_LABELS`.
- `DateRangePresetRange`: The range a preset stands for, as local wall-clock dates.
  - `start`: `Date`.
  - `end`: `Date`.
- `DateRangeValue`: The two wire strings a range control holds; a side is `null` while empty/unparseable.
  - `start`: `string | null`.
  - `end`: `string | null`.
- `DateTimeLabels`: Every string the date/time inputs render or announce themselves - the picker triggers, the two halves of a range, the date/time tabs, and the parse errors a typed value can produce.
  - `openCalendar`: `string`. Accessible label for the control that opens a date picker.
  - `openTimePicker`: `string`. Accessible label for the control that opens a time picker.
  - `openDateTimePicker`: `string`. Accessible label for the control that opens a combined date & time picker.
  - `chooseDate`: `string`. Accessible label for the date picker's dialog.
  - `chooseTime`: `string`. Accessible label for the time picker's dialog.
  - `chooseDateTime`: `string`. Accessible label for the combined date & time picker's dialog.
  - `chooseDateRange`: `string`. Accessible label for the date range picker's dialog.
  - `chooseTimeRange`: `string`. Accessible label for the time range picker's dialog.
  - `chooseDateTimeRange`: `string`. Accessible label for the date & time range picker's dialog.
  - `startDate`: `string`. Accessible label for a range's start field.
  - `endDate`: `string`. Accessible label for a range's end field.
  - `startTime`: `string`. Accessible label for a time range's start field.
  - `endTime`: `string`. Accessible label for a time range's end field.
  - `startDateTime`: `string`. Accessible label for a date & time range's start field.
  - `endDateTime`: `string`. Accessible label for a date & time range's end field.
  - `dateTab`: `string`. The date & time picker's tab showing the calendar.
  - `timeTab`: `string`. The date & time picker's tab showing the clock.
  - `datesTab`: `string`. The date & time range picker's tab showing the calendar.
  - `timesTab`: `string`. The date & time range picker's tab showing the clock.
  - `paneSwitch`: `string`. Accessible name of the date/time tab switch in the date & time pickers' bottom sheet.
  - `presets`: `string`. Accessible label for the preset list in a range picker.
  - `presetToday`: `string`. `todayPreset`'s button.
  - `presetYesterday`: `string`. `yesterdayPreset`'s button.
  - `presetLastDays`: `(count: number) => string`. `lastDaysPreset`'s button.
  - `presetNextDays`: `(count: number) => string`. `nextDaysPreset`'s button.
  - `presetThisWeek`: `string`. `thisWeekPreset`'s button.
  - `presetLastWeek`: `string`. `lastWeekPreset`'s button.
  - `presetThisMonth`: `string`. `thisMonthPreset`'s button.
  - `presetLastMonth`: `string`. `lastMonthPreset`'s button.
  - `presetThisYear`: `string`. `thisYearPreset`'s button.
  - `timeZoneReading`: `(timeZone: string, localTime: string) => string`. The second reading under a field whose zone is not the reader's.
  - `invalidDate`: `string`. Validation message for text that isn't a date.
  - `invalidTime`: `string`. Validation message for text that isn't a time.
  - `invalidDateTime`: `string`. Validation message for text that isn't a date and time.
  - `invalidDateRange`: `string`. Validation message for text that isn't a date range.
  - `invalidTimeRange`: `string`. Validation message for text that isn't a time range.
  - `invalidDateTimeRange`: `string`. Validation message for text that isn't a date & time range.
  - `invalidDuration`: `string`. Validation message for text that isn't a duration.
  - `rangeOrder`: `string`. `dateRangeOrder`/`dateTimeRangeOrder`/`timeRangeOrder` message for a start after the end.
  - `rangeMin`: `(min: string) => string`. `dateRangeBounds`/`dateTimeRangeBounds`' message for an end before `min`, given the formatted bound.
  - `rangeMax`: `(max: string) => string`. `dateRangeBounds`/`dateTimeRangeBounds`' message for an end after `max`, given the formatted bound.
  - `timeMin`: `(min: string) => string`. `timeBounds`/`timeRangeBounds`' message for a time before `min`, given the formatted bound.
  - `timeMax`: `(max: string) => string`. `timeBounds`/`timeRangeBounds`' message for a time after `max`, given the formatted bound.
- `DateValue`: `string | null`.
- `RangeFieldPath`: `Parameters<typeof validate<DateRangeValue>>[0]`.
- `RangeOrderOptions`:
  - `valueFormat?`: `string`. date-fns format of the two wire strings - the control's `valueFormat`.
  - `strict?`: `boolean`; default `false`. Also fail while both ends are equal.
  - `timeZone?`: `string | null`. The `timeZone` of the date-time control, so an offset-less wire value is read in that zone's wall clock, as the control writes it.
  - `message?`: `string`. Overrides the default "The start must be before the end" message.
- `TimeBoundsOptions`:
  - `min?`: `Bound<DateValue>`. The earliest time of day the value may name, or a function returning it.
  - `max?`: `Bound<DateValue>`. The latest time of day the value may name, or a function returning it.
  - `valueFormat?`: `string`. date-fns format of the wire string - the control's `valueFormat`.
  - `message?`: `string`. Overrides the default "Choose a time at or after …" / "… at or before …" message.
- `TimeRangeBoundsOptions`:
  - `message?`: `string`. Overrides the default "Choose a time at or after …" / "… at or before …" message.
  - `valueFormat?`: `string`. date-fns format of the wire string - the control's `valueFormat`.
  - `min?`: `Bound<DateRangeValue>`. The earliest time of day either end may name, or a function returning it.
  - `max?`: `Bound<DateRangeValue>`. The latest time of day either end may name, or a function returning it.
- `TimeRangeOrderOptions`:
  - `message?`: `string`. Overrides the default "The start must be before the end" message.
  - `strict?`: `boolean`; default `false`. Also fail while both ends are equal.
  - `valueFormat?`: `string`. date-fns format of the two wire strings - the control's `valueFormat`.
  - `allowOvernight?`: `boolean`; default `false`. Accept an end before the start as a range across midnight (`22:00`-`06:00`), the way the time picker draws it.

## Variables

`--et-calendar-cell-size`, `--et-date-picker-panel-shadow`, `--et-date-range-presets-gap`, `--et-time-picker-ring-size`
