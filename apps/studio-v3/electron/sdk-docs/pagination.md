# pagination

## `et-page-size-select`

The "Items per page" control that sits beside a paginator, completing the Material-style controls row (`<et-pagination compact>` + a range readout + this).

- `sizes`: `readonly number[]`. The choices offered.
- `[(pageSize)]`: `number`; required. The current page size.
- `size`: `sm`, `md`; default `md`. Control density, to match the paginator it sits next to.
- `labels`: `Partial<PaginationLabels>`; not set by default. Override this instance's strings - see {@link providePaginationLabels } for the app-wide version.

## `et-pagination`

The default paginator.

- `renderAs`: `buttons`, `links`; default `buttons`. Render page items as `<button>`s (client state) or crawlable `<a href>` links.
- `size`: `sm`, `md`; default `md`. Control density.
- `responsive`: `boolean`; default `true`. Adapt to the paginator's own width (measured, not a viewport media query).
- `compact`: `boolean`; not set by default. Force the compact previous/next pager on (`true`) or off (`false`), instead of the width-based decision.
- `urlForPage`: `(page: number) => string`; not set by default. Maps a page number to its URL, used when `renderAs` is `'links'`.
- `totalItems`: `number`; not set by default. Total number of items across all pages.
- `pageSize`: `number`; not set by default. Items per page, used to compute the readout range.
- `showJumpTo`: `boolean`; default `false`. Show a jump-to-page number field (useful for very large page counts).
- `[(page)]`: `number`; default `1`. The active page (1-based).
- `totalPages`: `number`; default `1`. Total number of pages.
- `siblingCount`: `number`; default `1`. Pages shown on each side of the current page.
- `boundaryCount`: `number`; default `1`. Pages shown at each edge before an ellipsis.
- `hideFirstLast`: `boolean`; default `false`. Omit the first/last jump controls.
- `hidePreviousNext`: `boolean`; default `false`. Omit the previous/next controls.
- `ariaLabel`: `string`; not set by default. Accessible label for the navigation landmark.
- `labels`: `Partial<PaginationLabels>`; not set by default. Per-instance overrides for the paginator's strings, merged over the injected `PAGINATION_LABELS`.

## `[etPagination]`

Headless paginator: owns the current `page` (two-way) and derives the rendered {@link PaginationItem} list from `totalPages` and the window config.

- `[(page)]`: `number`; default `1`. The active page (1-based).
- `totalPages`: `number`; default `1`. Total number of pages.
- `siblingCount`: `number`; default `1`. Pages shown on each side of the current page.
- `boundaryCount`: `number`; default `1`. Pages shown at each edge before an ellipsis.
- `hideFirstLast`: `boolean`; default `false`. Omit the first/last jump controls.
- `hidePreviousNext`: `boolean`; default `false`. Omit the previous/next controls.
- `ariaLabel`: `string`; not set by default. Accessible label for the navigation landmark.
- `labels`: `Partial<PaginationLabels>`; not set by default. Per-instance overrides for the paginator's strings, merged over the injected `PAGINATION_LABELS`.

## Variables

`--et-pagination-gap`, `--et-pagination-item-border-color`, `--et-pagination-item-hover-border-color`, `--et-pagination-item-size`, `--et-pagination-radius`
