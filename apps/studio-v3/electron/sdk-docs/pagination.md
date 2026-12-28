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

## Functions

Called in the class, imported from `@ethlete/components`.

- `paginate(options: PaginateOptions): PaginationItem[]` Build the ordered `PaginationItem` list for a paginator: optional first/previous controls, a windowed set of page numbers with `ellipsis` gaps for large page counts (the `1 … 45 46 47 … 200` shape), then optional next/last controls. Pure and global-free - the caller turns page numbers into hrefs (or handles clicks) itself. The page-window algorithm mirrors the well-worn boundary/sibling approach: `boundaryCount` pages are always shown at each edge and `siblingCount` on each side of the current page, with ellipses only where they replace more than one page. Item `label`s come from the default English labels unless `options.labels` overrides them.

## Types

- `PaginateOptions`: Options for `paginate`.
  - `currentPage`: `number`. The active page (1-based).
  - `totalPages`: `number`. Total number of pages.
  - `siblingCount?`: `number`; default `1`. Pages shown on each side of the current page.
  - `boundaryCount?`: `number`; default `1`. Pages shown at each edge before an ellipsis.
  - `hideFirstLast?`: `boolean`; default `false`. Omit the first/last jump controls.
  - `hidePreviousNext?`: `boolean`; default `false`. Omit the previous/next controls.
  - `labels?`: `Partial<PaginationLabels>`. Overrides for the item `label`s, merged over the default (English) labels.
- `PaginationItem`: One rendered item of a paginator - a page number, a jump control, or an ellipsis gap. Made by `paginate`.
  - `type`: `ellipsis`, `first`, `last`, `next`, `page`, `previous`. What this item is.
  - `page`: `number | null`. The page this item navigates to; `null` for an `'ellipsis'` gap.
  - `current`: `boolean`. Whether this item is the current page.
  - `disabled`: `boolean`. Whether the control is unavailable (e.g. `'previous'` on the first page, or an ellipsis).
  - `label`: `string`. Accessible label, e.g. `'Page 3'`, `'Previous page'` - from the resolved `PaginationLabels`.
- `PaginationItemType`: `ellipsis`, `first`, `last`, `next`, `page`, `previous`. The kind of control a `PaginationItem` represents.
- `PaginationLabels`: Every string the paginator renders or announces itself.
  - `navigation`: `string`. Accessible label for the navigation landmark.
  - `first`: `string`. Accessible label for the "jump to first page" control.
  - `previous`: `string`. Accessible label for the "previous page" control.
  - `next`: `string`. Accessible label for the "next page" control.
  - `last`: `string`. Accessible label for the "jump to last page" control.
  - `ellipsis`: `string`. Accessible label for an ellipsis gap (inert, `aria-hidden` - kept for custom renderings).
  - `page`: `(page: number, totalPages: number) => string`. Accessible label for a page item, e.g. `'Page 3'`.
  - `range`: `(range: PaginationRangeContext) => string`. The "Showing X–Y of Z" readout shown when `totalItems`/`pageSize` are set.
  - `compactRange`: `(range: PaginationRangeContext) => string`. The compact pager's readout when `totalItems`/`pageSize` are set, e.g. `'1–10 of 40'`.
  - `compactPage`: `(page: number, totalPages: number) => string`. The compact pager's readout when the item range is unknown, e.g. `'1 / 5'`.
  - `jumpTo`: `string`. Label for the jump-to-page field (`showJumpTo`).
  - `pageSize`: `string`. Visible label for the page-size select (`<et-page-size-select>`).
  - `pageSizeOption`: `(size: number) => string`. How one page-size choice reads, e.g. `'25'` - override for `'All'` or `'25 per page'`.
- `PaginationRangeContext`: The item range a readout label describes - `start`/`end` are 1-based and inclusive.
  - `start`: `number`. First item shown on the current page (`0` when there are no items).
  - `end`: `number`. Last item shown on the current page.
  - `totalItems`: `number`. Total items across all pages.

## Variables

`--et-pagination-gap`, `--et-pagination-item-border-color`, `--et-pagination-item-hover-border-color`, `--et-pagination-item-size`, `--et-pagination-radius`
