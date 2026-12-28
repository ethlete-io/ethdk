# avatar

## `et-avatar, [et-avatar]`

A user/entity representation: an image, falling back to initials (`initials`, else derived from `name`), falling back to projected content (e.g. an icon) when neither is set.

Takes as content: anything.

- `src`: `string`; not set by default.
- `name`: `string`; not set by default.
- `initials`: `string`; not set by default. Rendered verbatim in place of the initials derived from `name`, e.g. `"AS"` or a team short code.
- `size`: `xs`, `sm`, `md`, `lg`, `xl`; default `md`.
- `shape`: `circle`, `square`; default `circle`.
- `color`: `ColorThemeInput`; not set by default.

## `et-avatar-group`

Overlaps a row of `et-avatar`s into a stack, each one ringed so it reads apart from its neighbor.

Takes as content: anything.

- `maxVisible`: `number`. How many of the projected avatars to show.

## Variables

`--et-avatar-background`, `--et-avatar-border-radius`, `--et-avatar-color`, `--et-avatar-font-size`, `--et-avatar-font-weight`, `--et-avatar-group-overlap`, `--et-avatar-group-ring-width`, `--et-avatar-size`
