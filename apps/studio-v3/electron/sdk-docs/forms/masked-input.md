# forms/masked-input

## `[etInputMask]`

Layers input masking onto an existing input control - place it on the same element as `et-input` / `input[etInput]`, or any control providing `INPUT_MASK_HOST`.

- `etInputMask`: `string | MaskSpec`; required. The mask: a pattern string (`0` digit, `9` optional digit, `a` letter, `*` alphanumeric, `\` escapes, anything else literal) or a `MaskSpec` object (see `createCurrencyMask` / `createIbanMask` / `createCardMask`).
- `maskValueMode`: `raw`, `masked`; default `raw`. Whether the form value is the raw text (default) or the masked display text.
- `placeholderChar`: `string`; not set by default. Renders unfilled slots with this character while the field is focused (e.g. `12-__-____`).
