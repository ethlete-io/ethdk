# kbd

## `et-kbd`

A keyboard shortcut rendered as keycaps, one cap per key, with the glyphs the current platform prints on them - `mod+k` reads `⌘ K` on Apple and `Ctrl K` everywhere else.

- `keys`: `string`; required. The shortcut, as keys joined by `+` - e.g. `mod+shift+k`.
- `platform`: `apple`, `other`; not set by default. Renders the glyphs of this platform instead of the detected one.

## Functions

Called in the class, imported from `@ethlete/components`.

- `canonicalKbdKey(key: string): string` The canonical name of a key, with spelling aliases resolved - `cmd` and `command` both give `meta`, `escape` gives `esc`. An unknown key is returned lowercased and trimmed.
- `detectKbdPlatform(): KbdPlatform` Whether the current environment uses Apple's modifier glyphs. Returns `'other'` where there is no `navigator`, so a server render and a non-Apple client agree.
- `kbdKeyLabel(key: string, context: KbdKeyContext): string` The glyph or word printed on a key for the given platform, e.g. `mod` → `⌘` on Apple, `Ctrl` elsewhere.
- `kbdKeyName(key: string, context: KbdKeyContext): string` The spoken name of a key, for the text a screen reader reads in place of the glyph.
- `matchesKbdChord(event: KeyboardEvent, options: MatchesKbdChordOptions): boolean` Whether a keydown event is the chord written in `et-kbd`'s syntax - `mod+k`, `shift+alt+up`. The modifiers must match exactly, so `mod+k` does not fire on `Ctrl+Shift+K`, and `mod` resolves to Command on Apple platforms and Control everywhere else. A chord of modifiers alone never matches; it needs one real key.
- `parseKbdKeys(keys: string): string[]` Splits a chord such as `mod+shift+k` into its keys. Whitespace around a key is ignored. The literal `+` key is spelled `plus`, or written as a `+` standing alone in a key's place: `+`, `mod++`, `mod+++shift`. Any other empty segment is dropped, so `mod++k` is `mod+k`.

## Types

- `KbdKeyContext`: `KbdPlatform | { platform: KbdPlatform; labels?: KbdLabels }`. The platform to render for, or the platform plus a localized label set (see `provideKbdLabels`).
- `KbdKeyLabels`: A key's rendering on Apple platforms and everywhere else.
  - `apple`: `KbdKeyRendering`.
  - `other`: `KbdKeyRendering`.
- `KbdKeyRendering`: What one key looks like on one platform: the glyph or word printed on the cap, and the name a screen reader says.
  - `label`: `string`.
  - `name`: `string`.
- `KbdLabels`: The named keys `et-kbd` knows, by canonical name (`plus` for the `+` key).
  - `mod`: `KbdKeyLabels`.
  - `meta`: `KbdKeyLabels`.
  - `ctrl`: `KbdKeyLabels`.
  - `alt`: `KbdKeyLabels`.
  - `shift`: `KbdKeyLabels`.
  - `enter`: `KbdKeyLabels`.
  - `tab`: `KbdKeyLabels`.
  - `backspace`: `KbdKeyLabels`.
  - `delete`: `KbdKeyLabels`.
  - `esc`: `KbdKeyLabels`.
  - `space`: `KbdKeyLabels`.
  - `up`: `KbdKeyLabels`.
  - `down`: `KbdKeyLabels`.
  - `left`: `KbdKeyLabels`.
  - `right`: `KbdKeyLabels`.
  - `pageup`: `KbdKeyLabels`.
  - `pagedown`: `KbdKeyLabels`.
  - `home`: `KbdKeyLabels`.
  - `end`: `KbdKeyLabels`.
  - `plus`: `KbdKeyLabels`.
- `KbdPlatform`: `apple`, `other`. Made by `detectKbdPlatform`.
- `MatchesKbdChordOptions`:
  - `keys`: `string`. The chord, in the same syntax `et-kbd` prints.
  - `platform`: `apple`, `other`. Which platform `mod` means Command on.

## Variables

`--et-kbd-color`, `--et-kbd-font-size`, `--et-kbd-font-weight`, `--et-kbd-gap`, `--et-kbd-key-border-radius`, `--et-kbd-key-min-inline-size`, `--et-kbd-key-padding-inline`
