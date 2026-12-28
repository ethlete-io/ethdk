# table

## `ng-template[etTableCell]`

Custom body-cell content for one column.

- `etTableCell`: `TableColumn<T, TValue>`; required. The column whose body cells this template renders.

## `ng-template[etTableCellEdit]`

The editor one column's cells swap to while they are being edited in place - what makes a column marked `editable` actually editable.

- `etTableCellEdit`: `TableColumn<T, TValue>`; required. The column whose cells this template edits.

## `[etTableCellErrorTooltip]`

Opt-in tooltips on failed cells: the message a `cellState` callback returns (`{ state: 'error', message }`) is shown on hover and focus instead of as a native `title`.

- `etTableCellErrorTooltip`: `TableFeatureConfig`. See {@link TableCellErrorTooltipConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.

## `ng-template[etTableCellSkeleton]`

What one column's cells look like while the table is loading with no rows yet.

- `etTableCellSkeleton`: `AnyTableColumn<T>`; required. The column whose loading placeholder this template renders.

## `et-table-column-chooser`

A "columns" button and menu for toggling column visibility, placed wherever you like - a toolbar above the table, the `[etTableFooter]` slot, a page header.

- `table`: `TableColumnVisibilityHost`; required. The table whose columns this toggles - bind a template ref to the `<et-table>`.
- `size`: `xs`, `sm`, `md`, `lg`, `xl`; default `sm`. Size of the trigger button.
- `variant`: `filled`, `tonal`, `outline`, `transparent`; default `transparent`. Shape of the trigger button, for the same reason as {@link size}: the default reads as table chrome, and a chooser standing among an app's own buttons has to read as one of them.

## `[etTableColumnMenu]`

Opt-in per-column menu for `et-table`: a `⋮` in every header cell opening the column's actions - sort ascending / descending / clear, reset a resized width, hide the column, and pin it to an edge when `etTableStickyColumns` is on the table.

- `etTableColumnMenu`: `TableColumnMenuConfig`. See {@link TableColumnMenuConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.
  - `autosize`: `boolean`; default `true`. Offer "Autosize this column" / "Autosize all columns".
  - `resetWidth`: `boolean`; default `true`. Offer "Reset width" when the column has been resized.
  - `hideColumn`: `boolean`; default `true`. Offer "Hide column".
  - `pinColumn`: `boolean`; default `true`. Offer "Pin to start" / "Pin to end" / "Unpin" while `etTableStickyColumns` is on the table.

## `et-table`

The default table.

Takes as content: `[etTableError]`, `[etTableEmpty]`, `[etTableFooter]`.

- `data`: `readonly T[]`; default `[]`. The rows to render.
- `rowsSource`: `TableRowsSource<T, any>`; not set by default. A rows source to drive the table from - what `tableRowsFromQuery` / `tableRowsFromV2Query` return, or any object of that shape.
- `columns`: `TableColumns<T>`; default `{}`. The column definitions, keyed by column key (see {@link TableColumns}).
- `rowKey`: `TableRowKey<T>`; not set by default. Stable per-row identity for change tracking and row-keyed state (selection, expansion).
- `labels`: `Partial<TableLabels>`; not set by default. Wording for this table only, on top of the injected {@link TABLE_LABELS } set.
- `loading`: `boolean`; default `false`. Whether the rows are being loaded.
- `error`: `unknown`; not set by default. The load's failure, if any - anything but `null`, `undefined` or `false` counts (an `HttpErrorResponse`, a message, `true`), so it takes a query's `error` signal as-is.
- `emptyTemplate`: `TemplateRef<TableEmptyContext<T>>`; not set by default. Body content for the empty state, in place of the `empty` label.
- `errorTemplate`: `TemplateRef<TableErrorContext>`; not set by default. Body content for the error state, in place of the `error` label.
- `cellState`: `(row: T, key: string) => TableCellStateValue`; not set by default. Per-cell async state, for a cell that loads or fails on its own (inline editing).
- `appearance`: `grid`, `enclosed`, `divided`, `zebra`, `bare`, `cards`; default `enclosed`. The table's visual frame.
- `density`: `sm`, `md`, `lg`; default `md`. Row density (cell padding): `'sm'` tight, `'md'` default, `'lg'` roomy.
- `headerHidden`: `boolean`; default `false`. Hide the header rows visually.
- `[(sort)]`: `TableSort[]`; default `[]`. The active sort, as an ordered list of `{ key, direction }`.
- `multiSort`: `TableMultiSort`; such as `shift`; default `false`. Allow more than one column to be sorted at once.
- `sortMode`: `client`, `server`; not set by default. `'client'` sorts the rows in the browser via {@link sortRows}; `'server'` leaves rows untouched so the backend can sort.
- `[(filters)]`: `TableFilter[]`; default `[]`. The active filters, as `{ key, values }` per filtered column.
- `filterMode`: `client`, `server`; not set by default. `'client'` filters the rows in the browser via {@link filterRows}; `'server'` leaves rows untouched so the backend can filter.
- `quickFilter`: `string`; default `''`. Free text that narrows the rows to those containing every word of it, in any visible column - see {@link quickFilterRows} for the matching and the column options.
- `expandedRowTemplate`: `TemplateRef<TableExpandedRowContext<T>>`; not set by default. The detail template rendered as a full-width row when a row is expanded.
- `rowInteractive`: `boolean`; default `false`. Make whole rows respond to clicks: adds a hover/pointer affordance and emits {@link rowClick} (clicks landing on interactive cell content are ignored - see `rowClick`).
- `rowLink`: `(row: T) => TableRowLink`; not set by default. Make every row a link, by saying where it goes: an `href` the browser follows, or the router commands to navigate to - which need `etTableRowRouterLink` on the table, since the base table depends on no router.

## `[etTableCsvExport]`

Downloads an `et-table` as CSV, from a button of your own.

- `etTableCsvExport`: `TableCsvExportConfig<T>`. See {@link TableCsvExportConfig}.
  - `header`: `boolean`; default `true`. Write a header row of column labels.
  - `columns`: `all`, `visible`; default `visible`. Which columns to write, and in which order: `'visible'` follows what the table shows (column chooser + reorder), `'all'` adds the hidden ones, and an explicit key list writes exactly those, in the order given.
  - `delimiter`: `string`; default `,`. Field separator.
  - `formulaGuard`: `boolean`; default `true`. Prefix a field whose text starts with `=`, `+`, `-`, `@`, a tab or a carriage return with a `'`, so a spreadsheet treats it as text instead of a formula.
  - `rows`: `readonly T[] | TableCsvRowsProvider<T>`. The rows to write - see {@link TableCsvSerializeOptions.rows}, plus a **provider** for rows the export has to go and get: a function returning a promise or an observable of them.
  - `file`: `TableCsvExportFile`. A CSV the **server** built - the usual answer for "export the whole dataset", since the backend already has the query and the file needs no client-side serialization at all.
  - `bom`: `auto`; default `auto`. Prefix the file with a UTF-8 BOM.
  - `partial`: `boolean`; default `false`. Write only the rows the table is holding, on purpose.
  - `filename`: `string`; default `table.csv`. Downloaded file name; `.csv` is appended when missing.

## `[etTableDragScroll]`

Opt-in drag-to-scroll for `et-table`: pressing anywhere in the table and dragging scrolls it, the way a map pans.

- `etTableDragScroll`: `TableFeatureConfig`. See {@link TableDragScrollConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.

## `ng-template[etTableFilterOption]`

Custom content for one column's filter options - a flag beside a country, a subtitle under a name, an avatar.

- `etTableFilterOption`: `AnyTableColumn<T>`; required. The column whose filter options this template renders.

## `[etTableFilters]`

Opt-in filter menus for `et-table`: renders a filter trigger on every `filterable` column and a checkbox menu of that column's `filterOptions`, with an optional in-menu search and async (provider-backed) options.

- `etTableFilters`: `TableFeatureConfig`. See {@link TableFiltersConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.

## `ng-template[etTableFooterCell]`

A footer cell for one column - a totals/summary row.

- `etTableFooterCell`: `AnyTableColumn<T>`; required. The column whose footer cell this template renders.

## `[etTableFooter]`

Marks projected content as the table's full-width footer slot - a region rendered below the grid and pinned to the bottom of the table's own scroll viewport.

## `[etTableGroupHeaders]`

Opt-in grouped column headers for `et-table`: a spanning row above the column headers, in which adjacent visible columns that share a `group` read under one label.

- `etTableGroupHeaders`: `TableFeatureConfig`. See {@link TableGroupHeadersConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.

## `ng-template[etTableHeaderCell]`

Custom header content for one column, replacing its `header` text.

- `etTableHeaderCell`: `AnyTableColumn<T>`; required. The column whose header cell this template renders.

## `[etTableInlineEdit]`

Opt-in inline cell editing for `et-table`: a cell of an `editable` column swaps its content for the column's `etTableCellEdit` template, and Enter or Escape puts it back.

- `etTableInlineEdit`: `TableInlineEditConfig<T>`. See {@link TableInlineEditConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.
  - `editableCell`: `(row: T, column: string) => boolean`. Gate individual cells on top of the column's `editable` - e.g. a row the current user may not change, or a field that is locked once it has a value.

## `[etTableKeyboardNav]`

Opt-in arrow-key navigation over an `et-table`'s cells, following the [ARIA grid pattern](https://www.w3.org/WAI/ARIA/apg/patterns/grid/): the body becomes a **single tab stop**, and the arrows move focus from cell to cell inside it - the selection and expander cells included, whose control takes the focus itself.

- `etTableKeyboardNav`: `TableFeatureConfig`. See {@link TableKeyboardNavConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.

## `[etTablePageStickyHeader]`

Keeps the header rows of an unbounded, page-scrolled `et-table` at the top of the viewport.

- `etTablePageStickyHeader`: `TablePageStickyHeaderConfig`. See {@link TablePageStickyHeaderConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.
  - `offset`: `number`. How far below the top of the viewport the header stops, in px.

## `[etTableReorder]`

Opt-in drag-to-reorder columns for `et-table`: dragging a header lifts a floating ghost, and the columns slide into the order they'd take on release, so the table itself previews the drop.

- `etTableReorder`: `TableFeatureConfig`. See {@link TableReorderConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.

## `[etTableResize]`

Opt-in column resizing for `et-table`: adds a grip to every header cell's trailing edge that drags the column's width, with a double-click to reset it.

- `etTableResize`: `TableFeatureConfig`. See {@link TableResizeConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.

## `[etTableRowExpansion]`

Opt-in row expansion for `et-table`: adds a leading expander column and renders the table's `[expandedRowTemplate]` as a full-width detail row under the row it belongs to.

- `etTableRowExpansion`: `TableRowExpansionConfig<T>`. See {@link TableRowExpansionConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.
  - `expanded`: `WritableSignal<Set<unknown>>`. The signal holding the expanded row keys (by the table's `rowKey`, else the row reference).
  - `expandableRow`: `(row: T) => boolean`. Gate which rows can expand.

## `[etTableRowRouterLink]`

Opt-in Angular routing for an `et-table`'s [row links](/components/table#row-links): with it, a `[rowLink]` may answer with router commands (`['/orders', order.id]`) instead of an `href` string, and a plain click navigates through the router rather than loading the page again.

- `etTableRowRouterLink`: `TableFeatureConfig`. See {@link TableRowRouterLinkConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.

## `[etTableSelection]`

Opt-in multi-row selection for `et-table`: adds a leading checkbox column whose header checkbox selects or clears every selectable row (indeterminate while only some are).

- `etTableSelection`: `TableSelectionConfig<T>`. See {@link TableSelectionConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.
  - `selection`: `WritableSignal<Set<unknown>>`. The signal holding the selected row keys (by the table's `rowKey`, else the row reference).
  - `selectableRow`: `(row: T) => boolean`. Gate which rows can be selected.
  - `side`: `start`, `end`; default `start`. Which inline edge the checkbox column sits at.

## `[etTableSkeleton]`

Opt-in loading placeholders for `et-table`: the body becomes a block of skeleton rows while the table is loading with nothing to show yet, and a cell that is loading on its own (see the table's `cellState`) shows a bone in place of its value.

- `etTableSkeleton`: `TableSkeletonConfig`. See {@link TableSkeletonConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.
  - `rows`: `number`; default `5`. How many placeholder rows to draw while loading with no rows yet.

## `[etTableStatePersistence]`

Opt-in persistence for a table's setup - column order, visibility, widths, sort, filters, expanded rows and whatever the imported features contribute (a selection).

- `etTableStatePersistence`: `TableStatePersistenceConfig`. See {@link TableStatePersistenceConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.
  - `key`: `string`. The storage key.
  - `storage`: `Pick<Storage, "getItem" | "setItem" | "removeItem">`. The store to use.
  - `kind`: `local`, `session`; default `local`. `'local'` survives a browser restart, `'session'` the tab only.

## `[etTableStickyColumns]`

Opt-in sticky columns for `et-table`: a column declaring `sticky: 'start' | 'end'` - or pinned at runtime with the table's `pinColumn` - stays put while the table scrolls horizontally, and the scroll fades move in to sit at the pinned column's inner edge.

- `etTableStickyColumns`: `TableFeatureConfig`. See {@link TableStickyColumnsConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.

## `[etTableVirtualScroll]`

Opt-in virtual scrolling for `et-table`: only the rows near the viewport are rendered, with spacers standing in for the rest so the scrollbar still reflects the whole row count.

- `etTableVirtualScroll`: `TableVirtualScrollConfig`. See {@link TableVirtualScrollConfig}.
  - `enabled`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.
  - `estimateRowHeight`: `number`; default `48`. Row height assumed before a real row is measured - tune it to your rows for a stable first paint.
  - `overscan`: `number`; default `6`. Rows kept rendered just outside the viewport on each side, to hide scroll flicker.

## Variables

`--et-checkbox-size`, `--et-menu-item-icon-size`, `--et-table-cell-padding-block`, `--et-table-cell-padding-inline`, `--et-table-disabled-opacity`, `--et-table-header-background-color`, `--et-table-header-border-color`, `--et-table-header-color`, `--et-table-header-font-size`, `--et-table-header-font-weight`, `--et-table-header-letter-spacing`, `--et-table-header-line-height`, `--et-table-header-row-min-height`, `--et-table-header-text-transform`, `--et-table-pin-shadow-color`, `--et-table-pin-shadow-color-block`, `--et-table-pin-shadow-color-inline`, `--et-table-radius`, `--et-table-row-background`, `--et-table-row-border-color`, `--et-table-row-gap`, `--et-table-row-hover`, `--et-table-row-hover-radius`, `--et-table-row-min-block-size`, `--et-table-row-radius`, `--et-table-row-selected-tint`, `--et-table-scroll-fade-color`, `--et-table-scroll-fade-size`, `--et-table-sticky-header-offset`
