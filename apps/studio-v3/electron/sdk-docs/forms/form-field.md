# forms/form-field

## AccessibleNameControlDirective

The author-supplied accessible name every form-field control accepts: `aria-label` / `aria-labelledby` written on the control itself, for a control named by something outside its field - a shared caption over a filter row, a dense table cell, a page-size select.

- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## `et-counter`

The `x / N` character counter in a form field's support region.

- `max`: `number`. The limit to count towards.
- `lengthOf`: `(value: unknown) => number`. Measures the control's value.

## `et-form-error`

Shows the validation error of a control inside `et-form-field` with a translated message.

- `error`: `ValidationError.WithOptionalFieldTree`; required.

## `et-form-field`

The wrapper of a form control: label, hint, description, prefix and suffix, and the error and warning messages.

Takes as content: `et-label`, `[etInputPrefix]`, anything, `[etInputSuffix]`, `et-description`, `et-hint`, `et-counter`.

- `appearance`: `box`, `underline`.
- `fill`: `filled`, `transparent`, `sunken`.
- `labelMode`: `inline`, `static`, `floating-inside`, `floating-outside`.
- `size`: `sm`, `md`, `lg`.
- `variant`: `default`, `ghost`; default `default`. `'ghost'` draws no resting border and mutes the value, for toolbars and table cells.
- `labelPosition`: `start`, `top`; default `top`. `'start'` puts the label outside the control frame, before it and vertically centred, and the control takes the remaining width.
- `busy`: `boolean`; default `false`. Shows the busy spinner for work the form doesn't know about (saving, a lookup of your own).
- `color`: `ColorThemeInput`; not set by default.
- `surface`: `string`; not set by default.

## `[etFormField]`

Headless form field: connects a control with its label, hint, description and errors for assistive tech.

## `et-form-warning`

Shows a non-blocking warning of a control inside `et-form-field`.

- `warning`: `FieldWarning`; required.

## `et-hint`

Supplies help text that a form field can reference in its control's accessible description.

Takes as content: anything.

## `et-label`

Labels the associated form control and adds a marker when it is required.

Takes as content: anything.

## TextFieldControlDirective

Shared wiring for the native-input-backed controls that render inside the text-field shell (`et-input`, `et-number-input`, `et-password-input`, `et-color-input`, `et-textarea`).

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

## Variables

`--et-form-field-affix-icon-size`, `--et-form-field-control-affix-gap`, `--et-form-field-control-border-color`, `--et-form-field-control-border-color-readonly`, `--et-form-field-control-border-radius`, `--et-form-field-control-border-width`, `--et-form-field-control-column`, `--et-form-field-control-disabled-opacity`, `--et-form-field-control-focus-border-color`, `--et-form-field-control-focus-ring-width`, `--et-form-field-control-font-size`, `--et-form-field-control-hover-border-color`, `--et-form-field-control-line-height`, `--et-form-field-control-min-height`, `--et-form-field-control-min-height-lg`, `--et-form-field-control-min-height-md`, `--et-form-field-control-min-height-sm`, `--et-form-field-control-padding-block`, `--et-form-field-control-padding-inline`, `--et-form-field-counter-over-limit-font-weight`, `--et-form-field-error-font-size`, `--et-form-field-floating-inside-control-font-scale`, `--et-form-field-gap`, `--et-form-field-hint-font-size`, `--et-form-field-label-active-color`, `--et-form-field-label-color`, `--et-form-field-label-column`, `--et-form-field-label-font-size`, `--et-form-field-label-font-weight`, `--et-form-field-label-gap`, `--et-form-field-label-letter-spacing`, `--et-form-field-letter-spacing`, `--et-form-field-support-duration`, `--et-form-field-support-gap`, `--et-form-field-supporting-inset`, `--et-form-field-value-active-color`, `--et-form-field-value-color`, `--et-form-field-warning-font-size`, `--et-radius-md`, `--et-textarea-max-block-size`, `--et-textarea-min-rows`
