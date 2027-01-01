# forms/color-input

## `et-color-input`

A colour field with a swatch trigger and a picker panel, for hex, RGB and HSL values with optional alpha.

- `[(value)]`: `string`; not set by default. Hex color in `#rrggbb` notation - `#rrggbbaa` while `alpha` is on - or `null` when nothing was picked yet.
- `alpha`: `boolean`; default `false`. Adds an opacity track to the picker and widens the emitted value to `#rrggbbaa`.
- `swatches`: `readonly string[]`; default `[]`. Preset colors offered in the picker, in any notation the color validators accept.
- `notations`: `readonly ColorNotation[]`. The notations the picker's entry field offers, in the order its switch cycles through them.
- `[(pickerOpen)]`: `boolean`; default `false`. Whether the picker overlay is open.
- `[(touched)]`: `boolean`; default `false`.
- `[(mixed)]`: `boolean`; default `false`. View state for a bulk-edit field whose source values disagree.
- `mixedLabel`: `string`; not set by default. Placeholder text shown while `mixed` is set - overrides the consumer placeholder.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `hidden`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `maxLength`: `number`; not set by default. The bound field's `maxLength()` limit, bound automatically by signal forms because this input exists - so `<et-counter />` needs no `[max]` for a schema-validated field.
- `enforceMaxLength`: `boolean`; default `false`. Stops typing and pasting at `maxLength` through the native `maxlength` attribute.
- `pending`: `boolean`; default `false`. True while an async validator is in flight for the bound field - bound automatically by signal forms because this input exists.
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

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

## Functions

Called in the class, imported from `@ethlete/components`.

- `colorContrast(path: ColorFieldPath, options2: ColorContrastOptions): void` Signal-forms rule: reports the field while its color does not reach `min` contrast against another color - a second field of the same form (`against: s.background`) or a fixed color (`against: '#ffffff'`). `severity: 'warning'` routes the same check through `warn` instead, which leaves the field valid and lets `submit()` through. Either way it reports `kind: 'colorContrast'`. Passes while **either** color is blank or unparseable. Alpha is ignored - see `getColorContrastRatio`. `ts form(model, (s) => { colorContrast(s.textColor, { against: s.backgroundColor }); colorContrast(s.iconColor, { against: s.backgroundColor, min: WCAG_CONTRAST_RATIOS.nonText }); colorContrast(s.brandColor, { against: '#ffffff', severity: 'warning' }); colorContrast(s.headingColor, { against: s.backgroundColor, min: ({ valueOf }) => (valueOf(s.largeText) ? WCAG_CONTRAST_RATIOS.aaLarge : WCAG_CONTRAST_RATIOS.aaNormal), }); }); `. Only in a field or the constructor.
  - `options2`: defaults: `min` `WCAG_CONTRAST_RATIOS.aaNormal`, `severity` `'error'`.
- `getColorContrastRatio(color: string | null, other: string | null): number | null` The WCAG contrast ratio between two colors, as the `n` in `n:1` - 1 for a color against itself, 21 for black against white. Accepts hex (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`) and functional `rgb()`/`rgba()` in either the comma or the space form, and returns `null` if either color is blank or unparseable. **Alpha is ignored**: the result is for the two colors at full opacity. `ts getColorContrastRatio('#767676', '#ffffff'); // 4.54 `.
- `hexColor(path: ColorFieldPath, options2?: HexColorOptions): void` Signal-forms validator: fails the field unless the value is a hex color. Strict `#rrggbb` by default. An empty or `null` value passes; pair it with `required()` if the field is mandatory. `ts form(model, (s) => { hexColor(s.brandColor); hexColor(s.overlayTint, { allowAlpha: true }); }); `. Only in a field or the constructor.
- `rgbColor(path: ColorFieldPath, options2?: RgbColorOptions): void` Signal-forms validator: fails the field unless the value is a functional `rgb()` color, in either the comma or the space form, with each channel in 0-255. An empty or `null` value passes; pair it with `required()` if the field is mandatory. `ts form(model, (s) => { rgbColor(s.overlayTint, { allowAlpha: true }); }); `. Only in a field or the constructor.

## Types

- `ColorContrastOptions`:
  - `against`: `ColorFieldPath | string`. The color to measure against: another color field's path, or a fixed color string.
  - `min?`: `number | LogicFn<string | null, number>`; default `4.5`. The contrast ratio the pair has to reach, as the `n` in `n:1`, or a function returning it.
  - `severity?`: `error`, `warning`; default `'error'`. `'error'` fails the field and blocks `submit()`; `'warning'` reports through `warn`, which leaves the field valid.
  - `message?`: `string`. Overrides the default "Contrast is …" message.
- `ColorFieldPath`: `Parameters<typeof validate<string | null>>[0]`.
- `HexColorOptions`:
  - `allowShorthand?`: `boolean`; default `false`. Also accept the three-digit form (`#f00`), and `#f00c` when `allowAlpha` is on.
  - `allowAlpha?`: `boolean`; default `false`. Also accept a trailing alpha pair (`#ff0000cc`).
  - `message?`: `string`. Overrides the default "Enter a color as …" message.
- `RgbColorOptions`:
  - `allowAlpha?`: `boolean`; default `false`. Also accept `rgba(…)` and a fourth alpha component.
  - `message?`: `string`. Overrides the default "Enter a color as …" message.

## Variables

`--et-color-input-swatch-radius`, `--et-color-input-swatch-size`, `--et-color-picker-area-size`, `--et-color-picker-font-size`, `--et-color-picker-thumb-size`, `--et-color-picker-track-size`
