# masonry

## `[etMasonry]`

Packs variable-height items into columns, each item going to whichever column is currently shortest - the layout a photo feed wants, where cropping every card to a common height would be the alternative.

- `columnWidth`: `number`; default `250`; per screen size too. The narrowest a column may be, in px - a minimum rather than a target.
- `gap`: `number`; default `16`; per screen size too. The space between columns and between stacked items, in px.

## `[etMasonryItem]`

One item in a masonry.

## Variables

`--et-masonry-appear-duration`, `--et-masonry-move-duration`, `--et-masonry-move-easing`
