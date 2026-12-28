# time-picker

## `et-time-picker`

Lets users select a time of day or a time range by moving handles around a clock ring.

- `mode`: `single`, `range`; default `single`. Whether the ring holds one time (`value`) or a range (`rangeValue`).
- `format`: `string`; not set by default. date-fns time format of the ring's labels and readout.
- `locale`: `Locale`; not set by default.
- `minuteStep`: `number`; default `5`.
- `min`: `Date`; not set by default. Earliest selectable time.
- `max`: `Date`; not set by default. Latest selectable time.
- `timeFilter`: `TimePickerTimeFilterFn`; not set by default. Return `false` to make a time unselectable.
- `startLabel`: `string`; not set by default. `range` mode: the names of the two ends, on their ring handles.
- `endLabel`: `string`; not set by default.
- `[(value)]`: `Date`; not set by default. The selected time of day, carried on a `Date`.
- `[(rangeValue)]`: `TimeRange`. `range` mode: the two selected times.
- `[(activeSide)]`: `start`, `end`; default `start`. `range` mode: the end the ring centre shows and whose blocked spans the track draws.
- `day`: `Date`; not set by default. The day the time falls on, from a calendar next to the picker.
- `rangeDays`: `TimeRange`; not set by default. `range` mode: the day of each end, from a calendar next to the picker.
- `disabled`: `boolean`; default `false`. Blocks every change: a press, a drag and the keys leave the time alone.

## `[etTimePicker]`

Headless time picker state behind a 24h ring: one time or a range, committed as `Date` values.

- `disabled`: `boolean`; default `false`. Blocks every change: a press, a drag and the keys leave the time alone.
- `mode`: `single`, `range`; default `single`. Whether the ring holds one time (`value`) or a range (`rangeValue`).
- `format`: `string`; not set by default. date-fns time format of the ring's labels and readout.
- `locale`: `Locale`; not set by default.
- `minuteStep`: `number`; default `5`.
- `min`: `Date`; not set by default. Earliest selectable time.
- `max`: `Date`; not set by default. Latest selectable time.
- `timeFilter`: `TimePickerTimeFilterFn`; not set by default. Return `false` to make a time unselectable.
- `startLabel`: `string`; not set by default. `range` mode: the names of the two ends, on their ring handles.
- `endLabel`: `string`; not set by default.
- `[(value)]`: `Date`; not set by default. The selected time of day, carried on a `Date`.
- `[(rangeValue)]`: `TimeRange`. `range` mode: the two selected times.
- `[(activeSide)]`: `start`, `end`; default `start`. `range` mode: the end the ring centre shows and whose blocked spans the track draws.
- `day`: `Date`; not set by default. The day the time falls on, from a calendar next to the picker.
- `rangeDays`: `TimeRange`; not set by default. `range` mode: the day of each end, from a calendar next to the picker.

## `[etTimePickerRing]`

The pointer surface of a 24h time ring, with midnight at the top.

## `[etTimePickerRingHandle]`

One handle of a time ring: carries the ARIA slider semantics and the keyboard model.

- `side`: `start`, `end`; default `start`. The end of a range this handle sets.
- `label`: `string`; not set by default. Accessible name.

## Variables

`--et-time-picker-handle-size`, `--et-time-picker-ring-size`
