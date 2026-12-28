# skeleton

## `et-skeleton`

A loading placeholder: a box (or several) standing in for content that hasn't arrived, with an optional shimmer sweeping across.

Takes as content: anything.

- `labels`: `Partial<LoaderLabels>`; not set by default. Per-instance overrides merged over the injected `LOADER_LABELS`.
- `animated`: `boolean`; default `true`. Run the shimmer.

## `et-skeleton-item`

One placeholder shape inside an `<et-skeleton>`.

- `shape`: `circle`, `rect`, `text`; default `text`. `'text'` (default) is a line of text's height, so it sits in running copy without changing the layout; `'rect'` is a block you size yourself; `'circle'` is square-and-round for an avatar.

## `et-skeleton-text`

A paragraph of placeholder lines - the shape almost every skeleton needs, so it isn't worth writing out.

- `lines`: `number`; default `3`. How many lines to draw.
- `lastLineWidth`: `number`; default `60`. Width (%) of the last line - a full-width final line reads as a block, not a paragraph.

## Variables

`--et-skeleton-color`, `--et-skeleton-direction`, `--et-skeleton-display`, `--et-skeleton-duration`, `--et-skeleton-gap`, `--et-skeleton-highlight-color`, `--et-skeleton-radius`, `--et-skeleton-size`
