# calendar

## `[etCalendarCell]`

One cell of whichever grid is showing - a day, a month or a year (place it on the cell's `<button>`): ARIA/data attributes, activation, hover preview, and the roving-tabindex focus pull.

- `cell`: `CalendarCellBase`; required.

## `et-calendar`

Renders day, month and year grids with optional week numbers.

- `weekNumbers`: `boolean`; default `false`. Renders a leading column of week numbers in the day grid.
- `previousMonthLabel`: `string`; not set by default. Only labels the nav buttons while the day grid is showing - the coarser views read the label set.
- `nextMonthLabel`: `string`; not set by default.
- `mode`: `single`, `range`, `multiple`; default `single`.
- `min`: `Date`; not set by default.
- `max`: `Date`; not set by default.
- `dateFilter`: `(date: Date) => boolean`; not set by default. Return `false` to make a date unselectable.
- `startAt`: `Date`; not set by default. Where an empty calendar opens (and which day it focuses first) - e.g. next month for a booking form.
- `monthsShown`: `number`; default `1`. How many consecutive months the day grid shows side by side - two for the classic range picker.
- `precision`: `day`, `month`, `year`; default `day`. How precise a selection is.
- `startView`: `month`, `year`, `multiYear`; default `month`. Which grid the calendar opens on - `'year'` to have the reader pick a month first, `'multiYear'` a year (a birth date, say).
- `dateClass`: `CalendarDateClassFn`; not set by default. Per-cell classes for markers of your own - busy days, holidays, an event dot.
- `rangeSelectionStrategy`: `CalendarRangeSelectionStrategy`; not set by default. What a pick means in `range` mode.
- `comparisonStart`: `Date`; not set by default. A second range to band behind the selection: the period the current one is being compared against ("vs.
- `comparisonEnd`: `Date`; not set by default.
- `firstDayOfWeek`: `CalendarWeekStartsOn`; not set by default. 0 = Sunday … 6 = Saturday.
- `locale`: `Locale`; not set by default.
- `[(value)]`: `Date`; not set by default. Selected date in `single` mode.
- `[(rangeValue)]`: `CalendarRange`. Selected range in `range` mode.
- `[(multipleValue)]`: `Date[]`; default `[]`. Selected dates in `multiple` mode, ascending.
- `[(activeMonth)]`: `Date`; not set by default. First of the displayed month.

## `[etCalendar]`

Headless calendar state: three stacked views (day grid, month grid, year grid), single or range selection, roving cell focus and the full ARIA-grid keyboard model.

- `mode`: `single`, `range`, `multiple`; default `single`.
- `min`: `Date`; not set by default.
- `max`: `Date`; not set by default.
- `dateFilter`: `(date: Date) => boolean`; not set by default. Return `false` to make a date unselectable.
- `firstDayOfWeek`: `CalendarWeekStartsOn`; not set by default. 0 = Sunday … 6 = Saturday.
- `locale`: `Locale`; not set by default.
- `startAt`: `Date`; not set by default. Where an empty calendar opens (and which day it focuses first) - e.g. next month for a booking form.
- `monthsShown`: `number`; default `1`. How many consecutive months the day grid shows side by side - two for the classic range picker.
- `precision`: `day`, `month`, `year`; default `day`. How precise a selection is.
- `startView`: `month`, `year`, `multiYear`; default `month`. Which grid the calendar opens on - `'year'` to have the reader pick a month first, `'multiYear'` a year (a birth date, say).
- `dateClass`: `CalendarDateClassFn`; not set by default. Per-cell classes for markers of your own - busy days, holidays, an event dot.
- `rangeSelectionStrategy`: `CalendarRangeSelectionStrategy`; not set by default. What a pick means in `range` mode.
- `comparisonStart`: `Date`; not set by default. A second range to band behind the selection: the period the current one is being compared against ("vs.
- `comparisonEnd`: `Date`; not set by default.
- `[(value)]`: `Date`; not set by default. Selected date in `single` mode.
- `[(rangeValue)]`: `CalendarRange`. Selected range in `range` mode.
- `[(multipleValue)]`: `Date[]`; default `[]`. Selected dates in `multiple` mode, ascending.
- `[(activeMonth)]`: `Date`; not set by default. First of the displayed month.

## `[etCalendarGrid]`

The ARIA grid hosting the cell rows of whichever view is showing: routes the keyboard model to the calendar and claims its focus while DOM focus is inside - which is what lets a cell pull DOM focus along, and a range preview anchor, only while the reader is really keyboard-navigating the grid.

## `ng-template[etCalendarHeader]`

Replaces `et-calendar`'s own header, keeping its grid.

## Variables

`--et-calendar-cell-size`, `--et-calendar-week-number-size`
