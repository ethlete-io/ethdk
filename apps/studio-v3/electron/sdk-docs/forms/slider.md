# forms/slider

## `et-range-slider`

Lets the user pick a range with two thumbs and supports custom thumb labels and tick marks.

Takes as content: anything, `et-hint`.

- `startLabel`: `string`; not set by default. Accessible name of the start thumb.
- `endLabel`: `string`; not set by default. Accessible name of the end thumb.
- `[(value)]`: `RangeSliderValue`. The control's current value.
- `[(mixed)]`: `boolean`; default `false`. View state for a field whose source values disagree.
- `mixedLabel`: `string`; not set by default. `aria-valuetext` both thumbs announce while `mixed` is set.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `minValue`: `number`; default `0`.
- `maxValue`: `number`; default `100`.
- `step`: `number`; default `1`.
- `minDistance`: `number`; default `0`. Minimum gap kept between the two thumbs - should be a multiple of `step`.
- `orientation`: `vertical`, `horizontal`; default `horizontal`. Axis the slider runs along.
- `marks`: `SliderMarks`; default `false`. Tick stops: `true` for one per `step`, or an explicit list of (optionally labelled) values.
- `snapToMarks`: `boolean`; default `false`. Snaps commits onto the marks instead of the `step` grid.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `color`: `ColorThemeInput`; not set by default.

## `[etRangeSlider]`

Headless range slider form control: a start and end `value` on a scale, with a mixed state.

- `[(value)]`: `RangeSliderValue`. The control's current value.
- `[(mixed)]`: `boolean`; default `false`. View state for a field whose source values disagree.
- `mixedLabel`: `string`; not set by default. `aria-valuetext` both thumbs announce while `mixed` is set.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `minValue`: `number`; default `0`.
- `maxValue`: `number`; default `100`.
- `step`: `number`; default `1`.
- `minDistance`: `number`; default `0`. Minimum gap kept between the two thumbs - should be a multiple of `step`.
- `orientation`: `vertical`, `horizontal`; default `horizontal`. Axis the slider runs along.
- `marks`: `SliderMarks`; default `false`. Tick stops: `true` for one per `step`, or an explicit list of (optionally labelled) values.
- `snapToMarks`: `boolean`; default `false`. Snaps commits onto the marks instead of the `step` grid.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## `et-slider`

Lets the user pick a number with one thumb and supports custom thumb labels and tick marks.

Takes as content: anything, `et-hint`.

- `[(value)]`: `number`; default `0`. The control's current value.
- `[(mixed)]`: `boolean`; default `false`. View state for a field whose source values disagree.
- `mixedLabel`: `string`; not set by default. `aria-valuetext` the thumb announces while `mixed` is set.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `min`: `number`.
- `max`: `number`.
- `step`: `number`; default `1`.
- `orientation`: `vertical`, `horizontal`; default `horizontal`. Axis the slider runs along.
- `marks`: `SliderMarks`; default `false`. Tick stops: `true` for one per `step`, or an explicit list of (optionally labelled) values.
- `snapToMarks`: `boolean`; default `false`. Snaps commits onto the marks instead of the `step` grid.
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `color`: `ColorThemeInput`; not set by default.

## `[etSlider]`

Headless slider form control: a numeric `value` on a scale, with a mixed state.

- `[(value)]`: `number`; default `0`. The control's current value.
- `[(mixed)]`: `boolean`; default `false`. View state for a field whose source values disagree.
- `mixedLabel`: `string`; not set by default. `aria-valuetext` the thumb announces while `mixed` is set.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `min`: `number`.
- `max`: `number`.
- `step`: `number`; default `1`.
- `orientation`: `vertical`, `horizontal`; default `horizontal`. Axis the slider runs along.
- `marks`: `SliderMarks`; default `false`. Tick stops: `true` for one per `step`, or an explicit list of (optionally labelled) values.
- `snapToMarks`: `boolean`; default `false`. Snaps commits onto the marks instead of the `step` grid.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## `[etSliderThumb]`

A slider thumb: carries the ARIA slider semantics and the keyboard model.

- `label`: `string`; default `''`. Accessible name of the thumb - range thumbs need one each (e.g. "Minimum").

## `ng-template[etSliderThumbLabel]`

Opts the slider into value labels - rendered once per thumb with its current value.

## `[etSliderTrack]`

The pointer surface of a slider: its rect maps pointer positions along the slider's axis onto the value range.

## Variables

`--et-slider-error-font-size`, `--et-slider-hint-font-size`, `--et-slider-label-font-size`, `--et-slider-mark-label-font-size`, `--et-slider-mark-size`, `--et-slider-support-duration`, `--et-slider-thumb-shadow`, `--et-slider-thumb-size`, `--et-slider-thumb-value-font-size`, `--et-slider-track-size`, `--et-slider-vertical-size`, `--et-slider-warning-font-size`
