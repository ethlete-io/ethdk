# forms/color-input

## `et-color-input`

A colour field with a swatch trigger and a picker panel, for hex, RGB and HSL values with optional alpha.

- `[(value)]`: `string`; not set by default. Hex color in `#rrggbb` notation - `#rrggbbaa` while `alpha` is on - or `null` when nothing was picked yet.
- `alpha`: `boolean`; default `false`. Adds an opacity track to the picker and widens the emitted value to `#rrggbbaa`.
- `swatches`: `readonly string[]`; default `[]`. Preset colors offered in the picker, in any notation the color validators accept.
- `notations`: `readonly ColorNotation[]`. The notations the picker's entry field offers, in the order its switch cycles through them.
- `[(pickerOpen)]`: `boolean`; default `false`. Whether the picker overlay is open.

## `[etColorInput]`

Headless colour form control: a `value` with optional `alpha`, `swatches` and `notations`, plus the picker open state.

- `[(value)]`: `string`; not set by default. Hex color in `#rrggbb` notation - `#rrggbbaa` while `alpha` is on - or `null` when nothing was picked yet.
- `alpha`: `boolean`; default `false`. Adds an opacity track to the picker and widens the emitted value to `#rrggbbaa`.
- `swatches`: `readonly string[]`; default `[]`. Preset colors offered in the picker, in any notation the color validators accept.
- `notations`: `readonly ColorNotation[]`. The notations the picker's entry field offers, in the order its switch cycles through them.
- `[(pickerOpen)]`: `boolean`; default `false`. Whether the picker overlay is open.
- `maxLength`: `number`; not set by default. The bound field's `maxLength()` limit, bound automatically by signal forms because this input exists - so `<et-counter />` needs no `[max]` for a schema-validated field.
- `enforceMaxLength`: `boolean`; default `false`. Stops typing and pasting at `maxLength` through the native `maxlength` attribute.
- `pending`: `boolean`; default `false`. True while an async validator is in flight for the bound field - bound automatically by signal forms because this input exists.
- `[(touched)]`: `boolean`; default `false`.
- `[(mixed)]`: `boolean`; default `false`. View state for a bulk-edit field whose source values disagree.
- `mixedLabel`: `string`; not set by default. Placeholder text shown while `mixed` is set - overrides the consumer placeholder.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## `[etColorPickerArea]`

The two-dimensional saturation and brightness surface of a color picker: saturation along the inline axis, brightness up the block axis.

## `input[etColorPickerChannel]`

Binds a native range input to one channel of the picker's color.

- `etColorPickerChannel`: `saturation`, `brightness`, `hue`, `alpha`; required.

## `et-color-picker-panel`

The colour picker panel: saturation area, hue and alpha sliders, swatches and notation inputs.

## `ng-template[etColorPickerSurface]`

The template rendered inside a color control's picker overlay pane.

## `button[etColorPickerTrigger]`

The button that opens a color control's picker overlay, and the field's single tab stop.

- `fallbackAriaLabel`: `string`; not set by default. The accessible name used while the color input has no `aria-label` of its own.

## Variables

`--et-color-input-swatch-radius`, `--et-color-input-swatch-size`, `--et-color-picker-area-size`, `--et-color-picker-font-size`, `--et-color-picker-thumb-size`, `--et-color-picker-track-size`
