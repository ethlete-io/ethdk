# forms/phone-input

## `et-phone-input`

A phone number input with a country selector and formatting.

- `countryLabel`: `string`; not set by default. Leads the country trigger's accessible name, ahead of the active country and its dial code.
- `clearable`: `boolean`; default `true`. Shows a clear (×) control while a number is set.
- `clearLabel`: `string`; not set by default.
- `[(value)]`: `string`; default `''`. Normalized `+<dialCode><national digits>` - empty string while nothing is entered.
- `placeholder`: `string`; default `''`.
- `autocomplete`: `string`; default `tel`.
- `defaultCountry`: `string`; default `us`. ISO 3166-1 alpha-2 code, case-insensitive.
- `preferredCountries`: `string[]`; default `[]`. ISO codes listed on top of the country dropdown, case-insensitive.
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

## `[etPhoneInput]`

Headless phone number form control: formats the number for a country and keeps `defaultCountry` and `preferredCountries`.

- `[(value)]`: `string`; default `''`. Normalized `+<dialCode><national digits>` - empty string while nothing is entered.
- `placeholder`: `string`; default `''`.
- `autocomplete`: `string`; default `tel`.
- `defaultCountry`: `string`; default `us`. ISO 3166-1 alpha-2 code, case-insensitive.
- `preferredCountries`: `string[]`; default `[]`. ISO codes listed on top of the country dropdown, case-insensitive.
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

## `input[etPhoneInputField]`

The tel field of a phone input - displays the national number, grouped while unfocused.

## `ng-template[etPhoneInputFlag]`

Replaces the emoji flags of `et-phone-input` (in the country trigger and the option list) with custom art: `html <et-phone-input> <ng-template etPhoneInputFlag let-country> <img [src]="'/flags/' + country.iso2 + '.svg'" [alt]="''" /> </ng-template> </et-phone-input> `

## Functions

Called in the class, imported from `@ethlete/components`.

- `matchCountryByDialCode(digits: string): PhoneCountry | null` The country with the longest prefix of `+<digits>` (primary country wins shared codes).
- `matchedDialPrefix(country: PhoneCountry, digits: string): string | null` The longest of the country's `dialCode` and `additionalDialCodes` that `digits` starts with.
- `phoneCountryFlag(iso2: string): string` Regional-indicator emoji for an ISO alpha-2 code (`'de'` → 🇩🇪).
- `phoneCountryName(iso2: string, locale?: string): string` Localized display name via `Intl.DisplayNames` - falls back to the upper-cased code.
- `stripTrunkZero(nationalDigits: string, iso2: string): string` Strips the national trunk prefix `0` (`'0171…'` → `'171…'`) - in most countries it replaces the dial code in national notation and is never part of the international number. Countries that keep their leading `0` are exempt. A `00…` international prefix must be handled before calling this.

## Types

- `PhoneCountry`: Made by `matchCountryByDialCode`.
  - `iso2`: `string`. ISO 3166-1 alpha-2, lower case.
  - `dialCode`: `string`. International dialing code without the `+`.
  - `additionalDialCodes?`: `readonly string[]`. More prefixes (dial code plus leading digits, without the `+`) that identify this country: another NANP area code (`1829` → DO) or a range inside a shared dial code (`441481` → GG).

## Variables

`--et-select-option-gap`
