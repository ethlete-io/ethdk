# forms/input

## `et-input[etInputClear]`

Adds a clear (×) button to an `et-input`'s suffix stack while the input holds a value.

- `etInputClear`: `boolean`; default `true`. Shows the button.
- `clearLabel`: `string`; not set by default. Accessible name of the button.

## `et-input`

Wraps a native input with configurable type, autocomplete and text alignment.

- `type`: `text`, `url`, `search`, `email`, `password`, `tel`; default `text`.
- `placeholder`: `string`; default `''`.
- `autocomplete`: `string`; default `''`.
- `textAlign`: `start`, `end`, `center`; default `start`.
- `[(value)]`: `string`; default `''`.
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

## `[etInput]`

Headless text input form control: `value`, `type`, placeholder and text alignment, without styling.

- `[(value)]`: `string`; default `''`.
- `type`: `text`, `url`, `search`, `email`, `password`, `tel`; default `text`.
- `placeholder`: `string`; default `''`.
- `autocomplete`: `string`; default `''`.
- `textAlign`: `start`, `end`, `center`; default `start`.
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

## `et-number-input`

A number input form control with optional stepper buttons.

- `stepper`: `boolean`; default `false`. Renders −/+ stepper buttons with press-and-hold auto-repeat.
- `incrementLabel`: `string`; not set by default. Accessible name of the increment stepper button.
- `decrementLabel`: `string`; not set by default. Accessible name of the decrement stepper button.
- `min`: `number`.
- `max`: `number`.
- `step`: `number`; not set by default.
- `decimals`: `number`; not set by default. The most fraction digits the user can type - `0` takes whole numbers only.
- `parseErrorMessage`: `string`; not set by default. Message the form field shows when the typed text is not a number.
- `placeholder`: `string`; default `''`.
- `autocomplete`: `string`; default `''`.
- `textAlign`: `start`, `end`, `center`; default `start`.
- `[(value)]`: `number`; not set by default.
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

## `[etNumberInput]`

Parses numeric input with a configurable decimal-place limit.

- `[(value)]`: `number`; not set by default.
- `min`: `number`.
- `max`: `number`.
- `step`: `number`; not set by default.
- `decimals`: `number`; not set by default. The most fraction digits the user can type - `0` takes whole numbers only.
- `parseErrorMessage`: `string`; not set by default. Message the form field shows when the typed text is not a number.
- `placeholder`: `string`; default `''`.
- `autocomplete`: `string`; default `''`.
- `textAlign`: `start`, `end`, `center`; default `start`.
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

## `et-password-input`

A password input with a reveal toggle and a caps lock warning.

- `revealable`: `boolean`; default `true`. Whether the reveal (show/hide) toggle renders.
- `revealLabel`: `string`; not set by default. Accessible name of the reveal toggle while the value is hidden (the "show" action).
- `hideLabel`: `string`; not set by default. Accessible name of the reveal toggle while the value is shown (the "hide" action).
- `capsLockWarning`: `boolean`; default `false`. Show a warning indicator while the field is focused and Caps Lock is on.
- `capsLockLabel`: `string`; not set by default. Text of the Caps Lock warning - announced by the live region and shown as the icon's `title`.
- `placeholder`: `string`; default `''`.
- `autocomplete`: `string`; default `current-password`.
- `[(value)]`: `string`; default `''`.
- `[(revealed)]`: `boolean`; default `false`. Whether the value is currently shown as plain text.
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

## `[etPasswordInput]`

Headless password input: a `value` that can be `revealed` as plain text.

- `[(value)]`: `string`; default `''`.
- `placeholder`: `string`; default `''`.
- `autocomplete`: `string`; default `current-password`.
- `[(revealed)]`: `boolean`; default `false`. Whether the value is currently shown as plain text.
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

## Functions

Called in the class, imported from `@ethlete/components`.

- `numberInputStepMultiplierFrom(event: { shiftKey: boolean; altKey: boolean }): 1 | 10 | 0.1` The step multiplier a modifier-carrying event asks for: `Shift` steps 10x, `Alt`/`Option` steps a tenth, and no modifier steps a plain `step`. `Ctrl`/`Cmd` is deliberately unused - it is a browser-zoom shortcut on several platforms.

## Variables

`--et-number-input-stepper-size`, `--et-password-input-reveal-size`
