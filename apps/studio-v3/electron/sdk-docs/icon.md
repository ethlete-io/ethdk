# icon

## `[etIcon]`

Renders a registered icon in the host by name, as `etIcon="et-name"`.

- `etIcon`: `string`; required.
- `variant`: `string`; not set by default.
- `allowHardcodedColor`: `boolean`; default `false`.
- `label`: `string`; not set by default. Give the icon an accessible name, for the case where it **is** the content rather than decoration: a status glyph alone in a table cell, a lone icon button's only child, a checkmark that is the whole answer.

## Functions

Called in the class, imported from `@ethlete/components`.

- `iconRegistryKey(name: string, variant?: string | null): string` Composite registry key for an icon `name` plus an optional `variant`.
