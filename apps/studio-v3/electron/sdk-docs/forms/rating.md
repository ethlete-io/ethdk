# forms/rating

## `et-rating`

Displays a rating as stars and can accept half steps through `allowHalf`.

Takes as content: anything, `et-hint`.

- `[(value)]`: `number`; not set by default. The control's current value.
- `[(mixed)]`: `boolean`; default `false`. View state for a field whose source values disagree.
- `mixedLabel`: `string`; not set by default. `aria-valuetext` announced while `mixed` is set.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `max`: `number`; default `5`. Typed `number | undefined` because signal forms reserves `max` on value controls - a schema `max(...)` validator binds straight into this input.
- `allowHalf`: `boolean`; default `false`.
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `color`: `ColorThemeInput`; not set by default.

## `[etRating]`

Headless rating form control: a numeric `value` picked on a scale, with a mixed state.

- `[(value)]`: `number`; not set by default. The control's current value.
- `[(mixed)]`: `boolean`; default `false`. View state for a field whose source values disagree.
- `mixedLabel`: `string`; not set by default. `aria-valuetext` announced while `mixed` is set.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `max`: `number`; default `5`. Typed `number | undefined` because signal forms reserves `max` on value controls - a schema `max(...)` validator binds straight into this input.
- `allowHalf`: `boolean`; default `false`.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## `ng-template[etRatingIcon]`

Replaces the default star with a custom icon template - rendered once per rating step.

## Variables

`--et-rating-error-font-size`, `--et-rating-gap`, `--et-rating-hint-font-size`, `--et-rating-icon-size`, `--et-rating-label-font-size`, `--et-rating-support-duration`, `--et-rating-warning-font-size`
