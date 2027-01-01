# forms/tag-input

## `et-tag-input`

An input that turns typed text into removable tags.

- `[(value)]`: `string[]`; default `[]`.
- `[(mixed)]`: `boolean`; default `false`. View state for a bulk-edit field whose source values disagree.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `maxLength`: `number`; not set by default. The bound field's `maxLength()` limit - for an array value that is the maximum number of tags.
- `pending`: `boolean`; default `false`. True while an async validator is in flight for the bound field - bound automatically by signal forms because this input exists.
- `placeholder`: `string`; default `''`.
- `autocomplete`: `string`; default `off`.
- `mixedLabel`: `string`; not set by default. Placeholder text shown while `mixed` is set - overrides the consumer placeholder.
- `separators`: `string[]`. What commits the pending text as a tag: multi-character entries are key names (`'Enter'`), single characters commit as soon as they are typed (and split pastes).
- `allowDuplicates`: `boolean`; default `false`.
- `normalizeValue`: `(raw: string) => string`. Maps raw text to the stored tag - return `null` to reject.
- `maxSelection`: `number`; not set by default. Maximum number of tags - further adds are ignored.
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).

## `[etTagInput]`

Headless tag input: turns typed text into a list of tag values using `separators`, with duplicate and length rules.

- `[(value)]`: `string[]`; default `[]`.
- `maxLength`: `number`; not set by default. The bound field's `maxLength()` limit - for an array value that is the maximum number of tags.
- `pending`: `boolean`; default `false`. True while an async validator is in flight for the bound field - bound automatically by signal forms because this input exists.
- `placeholder`: `string`; default `''`.
- `autocomplete`: `string`; default `off`.
- `separators`: `string[]`. What commits the pending text as a tag: multi-character entries are key names (`'Enter'`), single characters commit as soon as they are typed (and split pastes).
- `allowDuplicates`: `boolean`; default `false`.
- `normalizeValue`: `(raw: string) => string`. Maps raw text to the stored tag - return `null` to reject.
- `maxSelection`: `number`; not set by default. Maximum number of tags - further adds are ignored.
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

## `input[etTagInputField]`

The text field of a tag input - commits its text as a tag on separators and blur.
