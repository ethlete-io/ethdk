# command-palette

## `et-command-palette`

The command palette: a search field over every registered command, ranked as the reader types.

- `closeOnRun`: `boolean`; default `true`. Whether choosing a command closes the palette.
- `[(query)]`: `string`; default `''`. What the reader typed.

## `[etCommandPalette]`

The palette's behavior: the query, the ranked results, which row is active, and running a command.

- `[(query)]`: `string`; default `''`. What the reader typed.
- `closeOnRun`: `boolean`; default `true`. Whether choosing a command closes the palette.

## `et-command-palette-item`

One row of the command palette.

- `result`: `CommandPaletteResult`; required.

## `input[etCommandPaletteSearch]`

The palette's search field.

## `[etCommandPaletteShortcut]`

Opens the command palette on a key chord, for as long as the host element lives, and closes it again on the same chord.

- `etCommandPaletteShortcut`: `string`; default `mod+k`. The chord, in `et-kbd` syntax.

## Variables

`--et-command-palette-item-border-radius`, `--et-command-palette-item-font-size`, `--et-command-palette-item-gap`, `--et-command-palette-item-height`, `--et-command-palette-item-icon-size`, `--et-command-palette-item-padding-inline`, `--et-command-palette-max-height`, `--et-command-palette-padding`, `--et-command-palette-search-font-size`, `--et-command-palette-search-height`
