# kbd

## `et-kbd`

A keyboard shortcut rendered as keycaps, one cap per key, with the glyphs the current platform prints on them - `mod+k` reads `⌘ K` on Apple and `Ctrl K` everywhere else.

- `keys`: `string`; required. The shortcut, as keys joined by `+` - e.g. `mod+shift+k`.
- `platform`: `apple`, `other`; not set by default. Renders the glyphs of this platform instead of the detected one.

## Variables

`--et-kbd-color`, `--et-kbd-font-size`, `--et-kbd-font-weight`, `--et-kbd-gap`, `--et-kbd-key-border-radius`, `--et-kbd-key-min-inline-size`, `--et-kbd-key-padding-inline`
