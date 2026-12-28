# forms/masked-input

## `[etInputMask]`

Layers input masking onto an existing input control - place it on the same element as `et-input` / `input[etInput]`, or any control providing `INPUT_MASK_HOST`.

- `etInputMask`: `string | MaskSpec`; required. The mask: a pattern string (`0` digit, `9` optional digit, `a` letter, `*` alphanumeric, `\` escapes, anything else literal) or a `MaskSpec` object (see `createCurrencyMask` / `createIbanMask` / `createCardMask`).
- `maskValueMode`: `raw`, `masked`; default `raw`. Whether the form value is the raw text (default) or the masked display text.
- `placeholderChar`: `string`; not set by default. Renders unfilled slots with this character while the field is focused (e.g. `12-__-____`).

## Functions

Called in the class, imported from `@ethlete/components`.

- `createCardMask(): MaskSpec` Groups a payment-card number into blocks of four (uniform grouping - Amex-style 4-6-5 layouts are out of scope). The raw value is the plain digit string.
- `createCurrencyMask(options?: CurrencyMaskOptions): MaskSpec` A right-growing grouped number mask for locale-formatted amounts. The raw value is the ungrouped amount using the configured `decimalSeparator` (e.g. `'1234,56'` with the defaults) - parse it with `Number(raw.replace(decimalSeparator, '.'))`.
- `createIbanMask(): MaskSpec` Groups an IBAN into blocks of four, uppercasing as you type. Charset and length only - structural validation (country prefix, checksum) belongs to the schema/backend. The raw value is the ungrouped uppercase IBAN.

## Types

- `CurrencyMaskOptions`:
  - `decimalSeparator?`: `string`. Separator shown (and used in the raw value) before the fraction.
  - `groupSeparator?`: `string`. Separator grouping the integer digits in the display.
  - `decimals?`: `number`. Maximum fraction digits; `0` disables the decimal separator entirely.
  - `prefix?`: `string`. Static text rendered before the amount (e.g. `'€ '`).
  - `suffix?`: `string`. Static text rendered after the amount (e.g. `' €'`).
  - `allowNegative?`: `boolean`. Allow a leading minus.
- `MaskSpec`: A mask definition: a pair of pure text transforms plus caret metadata. Made by `createCardMask`, `createCurrencyMask`, `createIbanMask`.
  - `toRaw`: `(text: string) => string`. Filters arbitrary text down to the raw value - it defines which characters count as content (everything else is formatting or noise).
  - `toDisplay`: `(raw: string) => string`. Formats a raw value for display.
  - `isComplete?`: `(raw: string) => boolean`. Whether a raw value fills every required slot.
  - `toGuideDisplay?`: `(raw: string) => string`. Optional focused-state display that renders unfilled slots (e.g. `12-__`).
  - `placeholderChar?`: `string`. The character `toGuideDisplay` uses for unfilled slots - caret logic stops at it.
  - `caretAnchor?`: `end`, `start`. How the caret re-anchors after re-formatting: `'start'` preserves the content before the caret (pattern masks), `'end'` preserves the content after it (right-growing numbers like currency).
