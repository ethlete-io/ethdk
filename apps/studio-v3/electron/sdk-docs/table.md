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

## Functions

Called in the class, imported from `@ethlete/components`.

- `createTableRowsSource<TResponse, TRow, TKey extends string = string>(options: CreateTableRowsSourceOptions<TResponse, TRow, TKey>): TableRowsFromQuery<TRow, TKey>` Builds the shared adapter surface from a client driver + the reactive sort/page state. Only in a field or the constructor.
- `createTableRowsState<TKey extends string>(config: TableRowsStateConfig<TKey>): { initialPage: number; sort: WritableSignal<TableSort<TKey>[]>; filters: WritableSignal<TableFilter<TKey>[]>; page: WritableSignal<number>; pageSize: WritableSignal<number>; quickFilter: WritableSignal<string>; }` Resolves `TableRowsStateConfig` into the writable signals the core works on.
- `createTableStateStorage(options: TableStateStorageOptions): { load: () => TableState; save: (state: TableState) => void; clear: () => void; }` A `localStorage` / `sessionStorage` store for a table's `TableState` - the same serialized form `serializeTableState` produces for URLs, so a link and a stored setup are interchangeable. Every operation swallows its own failure (a full quota, private-mode restrictions, a hand-edited value): a table that can't remember its columns still has to show them.
- `deserializeTableState(raw: string | null | undefined): TableState | null` Parse a `TableState` from a string produced by `serializeTableState`. Returns `null` when the input is absent, malformed, or a version this build doesn't understand - so a stale or hand-edited link degrades to "no restore" instead of throwing.
- `filterRows<T>(options: FilterRowsConfig<T>): T[]` Filter rows by a `TableFilter` list, using each column's `filterValue` (or its `value` accessor). A row passes when, for **every** column with an active filter, its value is one of that column's selected values (AND across columns, OR within a column). Pure and tree-shakable - the base table applies it only in client filter mode; server-side callers let the backend filter.
- `filterValues<TValue = unknown, TKey extends string = string>(filters: readonly TableFilter<TKey>[], key: NoInfer<TKey>): TValue[]` The selected values of one filter key, typed as `TValue` - for turning a source's `filters()` into request params without a cast: `filterValues<Status>(filters(), 'status')`.
- `injectTableCsvExport(): <T>(table: TableCsvSource<T>, options?: TableCsvExportOptions<T>) => Observable<void>` The CSV as a file the browser downloads. Call it once from an injection context - a field initializer - and the function it hands back can then be called from anywhere, including a click handler. It hands back an observable that writes the file on subscribe and completes - **nothing happens until you subscribe**. That is what lets an export whose rows have to be fetched (`rows` as a provider, or `file`) be composed, cancelled and retried like any other request; `TableCsvExportDirective.export` is the fire-and-forget version for a button. A no-op where there is no browser (server-side rendering), so a toolbar button needs no platform check of its own. Use `tableToCsv` to get the same file as a string instead. Only in a field or the constructor.
- `injectTableFeatureHost(feature: string): TableFeatureHost` Inject the host table from inside a feature. Throws a labelled error when the feature was placed outside an `<et-table>`, where it could only ever silently do nothing. Only in a field or the constructor.
- `isRestorableTableState(value: unknown): value is TableState` Whether a value is a `TableState` this build can restore - a known version, and a `columns` array whose every entry carries a `key` and, where present, a valid `sort`, `filterValues`, `width` and `sortPriority`. `deserializeTableState` and `restoreState()` both apply it, so a state that reaches a table from anywhere else (a server payload, a hand-built object) can be checked the same way.
- `quickFilterRows<T>(options: QuickFilterRowsConfig<T>): T[]` Keep the rows in which every whitespace-separated word of `query` appears, case-insensitively, in at least one column's text. A column's text is its `quickFilterValue`, else its `value` when that is a string or a number; `quickFilter: false` leaves a column out. Pure and tree-shakable - the base table applies it in client filter mode; server-side callers pass the query to the backend instead.
- `reconcileColumnOrder(keys: string[], previous: string[] | undefined): string[]` The column order after a `columns` change: the user's order for the columns that survive, with newly declared ones slotted in next to the column they were declared after (so adding a column to the middle of a definition puts it in the middle, not at the end).
- `reconcileColumnWidths(columns: readonly ReconcilableColumn[], previous: Record<string, number> | undefined): Record<string, number>` The user's width overrides after a `columns` change, dropping the ones whose column is gone.
- `reconcileHiddenColumns(columns: readonly ReconcilableColumn[], previous: { columns: readonly ReconcilableColumn[]; hidden: ReadonlySet<string>; columnsAreRestored?: boolean } | undefined): Set<string>` The hidden-column set after a `columns` change: the last write wins. A column whose declared `hidden` changed takes the new declaration; otherwise a column the user hid stays hidden and one they revealed stays visible, while a column that wasn't there before takes its declared `hidden`. With `columnsAreRestored`, `previous.columns` carry a restored state rather than a declaration, so no declared change is read from them.
- `serializeTableState(state: TableState): string` Serialize a `TableState` to a compact string for a URL query param (or any string store), so a table setup - column order, visibility, sort, filters, expanded rows and any feature slices - is shareable as a link. Pair with `deserializeTableState`. `createTableStateStorage` uses the same form, so a link and a stored setup are interchangeable. The result is a raw JSON string; when you assign it to an Angular Router query param the router handles URL-encoding. Encode it yourself (`encodeURIComponent`) only when building a URL string by hand.
- `sortRows<T>(options: SortRowsConfig<T>): T[]` Sort rows by a `TableSort` list, using each column's `sortValue` (or its `value` accessor). Stable, multi-key, pure and tree-shakable - the base table doesn't apply it unless in client sort mode; import it directly for custom flows. Server-side callers ignore this and let the backend sort instead. Nullish values, `NaN` and invalid dates always sink to the bottom, regardless of direction. In dev mode, a column without `sortValue` whose `value` returns an object, list or function throws `ET3514`.
- `tableCsvRowsFromPages<T>(options: TableCsvRowsFromPagesOptions<T>): TableCsvRowsProvider<T>` Walks a paginated endpoint and concatenates every page, as a `rows` provider for a [CSV export](/components/table#exporting-more-than-the-loaded-page). This is the fallback for a backend with no "export everything" endpoint of its own. Prefer one when it exists - see the export's `file` option - because this makes N round trips for a file the server could stream in one, and holds the whole dataset in memory to do it. The pages are fetched **in order, one at a time**: page N+1 is only asked for once page N has come back, so a large export doesn't open fifty connections at once.
- `tableFeatureConfig<TConfig extends TableFeatureConfig>(value: TConfig | ''): TConfig` Read a feature's config input. A feature directive is usually written bare (`etTableResize`), which Angular binds as the empty string - normalize that to "no options given".
- `tableToCsv<T>(table: TableCsvSource<T>, options?: TableCsvSerializeOptions<T>): string` Build a table's rows as RFC 4180 CSV, without downloading anything - for uploading the file, putting it on the clipboard, or asserting on it in a test. `injectTableCsvExport` returns the same thing plus the download. A cell's text comes from the column's `exportValue`, else its `value` accessor. A column rendered through an `etTableCell` template needs `exportValue`: a template is DOM, and there is nothing to serialize it to. A column that declares `exportValue` is exported by it alone - an empty cell it reports as `null` is written as an empty field, not as the raw `value` behind it.

## Types

- `AnyTableColumn`: Any column definition, regardless of value type.
  - `header?`: `string`. Static header text.
  - `value`: `(row: T) => TValue`. Typed accessor for the cell's value.
  - `sortable?`: `boolean`; default `false`. Allow sorting by this column (renders a sortable header).
  - `disabled?`: `boolean`; default `false`. Turn off this column's own header controls: the sortable header, the filter menu and the column menu all render disabled.
  - `sortValue?`: `(row: T) => TableSortValue`. Comparable value to sort by.
  - `sortKey?`: `string`. The key a bound `rowsSource` receives for this column's sort, in place of the column key - for a backend whose sort field is named differently (`joined` sorts by `joined_at`).
  - `exportValue?`: `(row: T) => TableCsvValue`. The value a CSV export writes for this column.
  - `editable?`: `boolean`. Let this column's cells be edited in place.
  - `filterable?`: `boolean`. Show a filter menu on this column's header.
  - `filterOptions?`: `TableFilterOption[] | TableFilterOptionsProvider`. The selectable values shown in the filter menu - a static list or an async `TableFilterOptionsProvider`.
  - `filterSearch?`: `boolean`. Show a search box in the filter menu (client-side for a static list; drives `setQuery` for a provider).
  - `filterSelection?`: `multiple`, `single`; default `'multiple'`. Whether the filter menu picks one value or several.
  - `filterValue?`: `(row: T) => unknown`. The value matched against the selected filter values.
  - `filterKey?`: `string`. The key a bound `rowsSource` receives for this column's filter, in place of the column key.
  - `quickFilter?`: `boolean`; default `true`. Include this column in the table's `quickFilter` search.
  - `quickFilterValue?`: `(row: T) => TableQuickFilterValue`. The text the `quickFilter` searches in this column.
  - `sticky?`: `end`, `start`. Pin this column to the inline-start or inline-end edge while the table scrolls horizontally.
  - `interactive?`: `boolean`; default `false`. This column's cells hold controls of their own - a button, a menu trigger, a link.
  - `rowLinkLabel?`: `boolean`; default `false`. A [row link](/components/table#row-links) takes its accessible name from this column's cell.
  - `align?`: `center`, `end`, `start`; default `'start'`. Header/cell alignment.
  - `width?`: `string`; default `minmax(<minWidth>px, 1fr)`. The grid track size for this column (any `grid-template-columns` track value, e.g. `'1fr'`, `'200px'`, `'minmax(120px, 1fr)'`).
  - `minWidth?`: `number`; default `96`. Narrowest this column may get (px), whether it is dragged there or squeezed there by a wider neighbour.
  - `visibleFrom?`: `2xl`, `lg`, `md`, `sm`, `xl`, `xs`. Render this column only from this breakpoint up.
  - `hidden?`: `boolean`; default `false`. Hide the column initially.
  - `group?`: `string`. Group this column under a spanning header label.
- `Breakpoint`: `2xl`, `lg`, `md`, `sm`, `xl`, `xs`.
- `CreateTableRowsSourceOptions`:
  - `driver`: `TableRowsDriver<TResponse>`.
  - `sort`: `WritableSignal<TableSort<TKey>[]>`.
  - `filters`: `WritableSignal<TableFilter<TKey>[]>`.
  - `page`: `WritableSignal<number>`.
  - `pageSize?`: `WritableSignal<number>`.
  - `quickFilter?`: `WritableSignal<string>`.
  - `initialPage`: `number`.
  - `toRows`: `(response: TResponse) => TRow[]`.
  - `toTotal?`: `(response: TResponse) => number`.
  - `toHasMore?`: `(response: TResponse) => boolean`.
- `FilterRowsConfig`:
  - `rows`: `readonly T[]`.
  - `filters`: `readonly TableFilter[]`.
  - `columns`: `TableColumns<T>`.
- `QuickFilterRowsConfig`:
  - `rows`: `readonly T[]`.
  - `query`: `string | null | undefined`. The text to match.
  - `columns`: `TableColumns<T>`. The columns searched - pass only the visible ones to match what the reader sees.
- `ReconcilableColumn`: The part of a column definition this reconciliation reads - row-type agnostic.
  - `key`: `string`.
  - `hidden?`: `boolean`.
- `SortRowsConfig`:
  - `rows`: `readonly T[]`.
  - `sort`: `readonly TableSort[]`.
  - `columns`: `TableColumns<T>`.
- `TableColumnAlign`: `center`, `end`, `start`. Horizontal alignment of a column's header and cells.
- `TableColumnDef`: All of `AnyTableColumn` and: A column definition paired with the key it was declared under.
  - `key`: `string`.
- `TableColumnMeta`: The row-type-independent half of a `TableColumnDef` - everything a feature needs to read about the column it renders into, without the row type `T` leaking into the seam (the `T`-typed members are accessors and templates, which no feature touches).
  - `key`: `string`.
  - `group?`: `string`. Group this column under a spanning header label.
  - `header?`: `string`. Static header text.
  - `disabled?`: `boolean`; default `false`. Turn off this column's own header controls: the sortable header, the filter menu and the column menu all render disabled.
  - `minWidth?`: `number`; default `96`. Narrowest this column may get (px), whether it is dragged there or squeezed there by a wider neighbour.
  - `width?`: `string`; default `minmax(<minWidth>px, 1fr)`. The grid track size for this column (any `grid-template-columns` track value, e.g. `'1fr'`, `'200px'`, `'minmax(120px, 1fr)'`).
  - `hidden?`: `boolean`; default `false`. Hide the column initially.
  - `align?`: `center`, `end`, `start`; default `'start'`. Header/cell alignment.
  - `sticky?`: `end`, `start`. Pin this column to the inline-start or inline-end edge while the table scrolls horizontally.
  - `editable?`: `boolean`. Let this column's cells be edited in place.
  - `filterSearch?`: `boolean`. Show a search box in the filter menu (client-side for a static list; drives `setQuery` for a provider).
  - `sortable?`: `boolean`; default `false`. Allow sorting by this column (renders a sortable header).
  - `sortKey?`: `string`. The key a bound `rowsSource` receives for this column's sort, in place of the column key - for a backend whose sort field is named differently (`joined` sorts by `joined_at`).
  - `exportValue?`: `(row: T) => TableCsvValue`. The value a CSV export writes for this column.
  - `filterable?`: `boolean`. Show a filter menu on this column's header.
  - `filterOptions?`: `TableFilterOption[] | TableFilterOptionsProvider`. The selectable values shown in the filter menu - a static list or an async `TableFilterOptionsProvider`.
  - `filterSelection?`: `multiple`, `single`; default `'multiple'`. Whether the filter menu picks one value or several.
  - `filterKey?`: `string`. The key a bound `rowsSource` receives for this column's filter, in place of the column key.
  - `quickFilter?`: `boolean`; default `true`. Include this column in the table's `quickFilter` search.
  - `interactive?`: `boolean`; default `false`. This column's cells hold controls of their own - a button, a menu trigger, a link.
  - `rowLinkLabel?`: `boolean`; default `false`. A [row link](/components/table#row-links) takes its accessible name from this column's cell.
  - `visibleFrom?`: `2xl`, `lg`, `md`, `sm`, `xl`, `xs`. Render this column only from this breakpoint up.
- `TableColumnPin`: `end`, `start`. The inline edge a column is pinned to - see `TableColumn.sticky`.
- `TableColumns`: `Record<string, AnyTableColumn<T>>`. A table's column definitions, keyed by column key - the key each column is declared under is the one used for sorting, filtering, cell templates and serialized state.
- `TableColumnState`: Per-column entry of a serialized `TableState`.
  - `key`: `string`.
  - `hidden`: `boolean`.
  - `sort?`: `asc`, `desc`. This column's sort direction, when it is sorted.
  - `sortPriority?`: `number`. This column's 0-based position within the active multi-sort, so the sort priority round-trips.
  - `filterValues?`: `unknown[]`. This column's selected filter values.
  - `width?`: `number`. This column's user-resized width in pixels.
- `TableCsvRowsFromPagesOptions`: Options for `tableCsvRowsFromPages`.
  - `fetchPage`: `(page: number) => Promise<readonly T[]> | Observable<readonly T[]>`. Fetch one page and hand back its rows.
  - `hasMore?`: `(rows: readonly T[], page: number) => boolean`. Whether to ask for another page after this one.
  - `initialPage?`: `number`; default `1`. The first page's number, for a 0-based API.
  - `maxPages?`: `number`; default `1000`. Stop after this many pages, whatever `hasMore` says.
- `TableCsvRowsProvider`: `() => Promise<readonly T[]> | Observable<readonly T[]>`. A source of rows the export has to wait for - an "export everything" request, or `tableCsvRowsFromPages` walking a paginated endpoint. Made by `tableCsvRowsFromPages`.
- `TableCsvSerializeOptions`: Options for `tableToCsv` - the synchronous serializer, which only ever writes rows it is handed.
  - `columns?`: `'visible' | 'all' | readonly string[]`; default `'visible'`. Which columns to write, and in which order: `'visible'` follows what the table shows (column chooser + reorder), `'all'` adds the hidden ones, and an explicit key list writes exactly those, in the order given.
  - `rows?`: `readonly T[]`. The rows to write.
  - `header?`: `boolean`; default `true`. Write a header row of column labels.
  - `delimiter?`: `string`; default `','`. Field separator.
  - `formulaGuard?`: `boolean`; default `true`. Prefix a field whose text starts with `=`, `+`, `-`, `@`, a tab or a carriage return with a `'`, so a spreadsheet treats it as text instead of a formula.
- `TableCsvSource`: The part of an `et-table` a CSV export reads.
  - `rows`: `() => readonly T[]`. The rows the table would render, after client filtering and sorting.
  - `visibleColumns`: `() => readonly TableColumnDef<T>[]`. The columns currently shown, in display order (the column chooser's and reorder's result).
  - `allColumns`: `() => readonly TableColumnDef<T>[]`. Every declared column in display order, hidden ones included.
  - `totalRows?`: `() => number | null`. How many rows exist in total, when the table's source knows - see `TableCsvExportOptions.partial`.
- `TableCsvValue`: `string | number | boolean | Date | null | undefined`. What a column may hand back for export.
- `TableFeatureConfig`: Options every feature accepts on top of its own.
  - `enabled?`: `boolean`; default `true`. Turn the feature off without removing it - a directive can't be applied conditionally, so this is how `[etTableResize]="{ enabled: canResize() }"` toggles at runtime.
- `TableFeatureHost`: What an opt-in table feature can reach on its host table. Made by `injectTableFeatureHost`.
  - `registerHeaderAdornment`: `(adornment: TableHeaderAdornment) => void`. Add a component to every header cell.
  - `registerLeadColumn`: `(column: TableLeadColumn) => void`. Add a leading utility column.
  - `registerRowWindow`: `(window: TableRowWindow) => void`. Window the rendered rows (virtual scrolling).
  - `registerCellNavigation`: `(navigation: TableCellNavigation) => void`. Take over cell focus (keyboard grid navigation).
  - `registerCellEditing`: `(editing: TableCellEditing) => void`. Take over editing a cell in place.
  - `registerLayer`: `(layer: TableLayer) => void`. Add a floating layer rendered after the grid (a drag ghost).
  - `registerRowDetail`: `(detail: TableRowDetail) => void`. Render a full-width row under expanded rows.
  - `registerHeaderRow`: `(row: TableHeaderRow) => void`. Render a row above the column headers.
  - `registerPageStickyHeader`: `(header: TablePageStickyHeader) => void`. Use the split page-sticky header layout.
  - `registerBodyPlaceholder`: `(placeholder: TableBodyPlaceholder) => void`. Render the body while the table is loading with no rows yet.
  - `registerCellPlaceholder`: `(placeholder: TableCellPlaceholder) => void`. Replace the content of a cell that is loading on its own.
  - `registerColumnPinning`: `(pinning: TableColumnPinning) => void`. Pin columns to the table's inline edges.
  - `registerCellErrorMark`: `(mark: TableCellErrorMark) => void`. Replace the mark drawn in failed cells.
  - `registerRowNavigation`: `(navigation: TableRowNavigation) => void`. Resolve and follow row links given as router commands.
  - `registerStateSlice`: `(slice: TableStateSlice) => void`. Contribute the feature's own serializable state.
  - `resolvedLabels`: `() => TableLabels`. The wording in effect on this table - the injected `TABLE_LABELS` set with the table's own `labels` input applied.
  - `columnTemplate`: `(slot: TableTemplateSlot, key: string) => TemplateRef<unknown>`. A template a consumer registered for one of a column's slots, or `null`.
  - `detailTemplate`: `() => TemplateRef<unknown>`. The table's `expandedRowTemplate`, or `null`.
  - `cellRole`: `() => "gridcell" | "cell"`. The ARIA role a feature's own cells carry - `gridcell` while cell navigation is live, else `cell`.
  - `state`: `Signal<TableState>`. The table's serializable, versioned state - see `TableComponent.state`.
  - `restoreState`: `(next: TableState) => void`. Apply a previously captured state - see `TableComponent.restoreState`.
  - `rows`: `() => readonly unknown[]`. The rows the table would render, after client filtering/sorting.
  - `activateRowAt`: `(rowIndex: number) => void`. Emit `rowClick` for a `rowInteractive` table's row - Enter on a cell with nothing of its own to open.
  - `rowIdentity`: `(row: unknown) => unknown`. Stable identity for a row - `rowKey`'s value, else the row reference.
  - `hasRowKey`: `() => boolean`. Whether a `rowKey` is bound, i.e. whether row identity is stable enough to serialize.
  - `firstBodyCellElement`: `() => HTMLElement`. A rendered body cell, for a feature that needs to measure real row height.
  - `bodyCellElementAt`: `(rowIndex: number, columnIndex: number) => HTMLElement`. The rendered body cell at an absolute row index and a visible-column index, or `null` when that row is outside a virtual window's rendered range.
  - `bodyCellElements`: `() => HTMLElement[]`. Every rendered body cell, rows major - the list `bodyCellElementAt` indexes into.
  - `gridColumnCount`: `() => number`. How many columns a body row has, the leading and trailing utility columns included.
  - `gridCellElementAt`: `(rowIndex: number, columnIndex: number) => HTMLElement`. The rendered body cell at an absolute row index and a column index that counts the utility columns (leading ones first, trailing ones last), or `null` when that row is outside a window's range.
  - `gridCellElements`: `() => HTMLElement[]`. Every rendered body cell, utility cells included, rows major - the list `gridCellElementAt` indexes into.
  - `renderedRowOffset`: `() => number`. Absolute index of the first rendered row - nonzero only while a window is in play.
  - `detailAriaRowIndex`: `(row: unknown) => number`. The `aria-rowindex` an open row's detail row carries while a window renders a slice, else `null`.
  - `setDetailRowHeight`: `(row: unknown, height: number) => void`. Record the rendered height of a row's detail row, so a row window can count it once the row leaves.
  - `detailRowHeights`: `() => ReadonlyMap<number, number>`. The height each open detail row adds, by absolute row index - measured, else the average of the measured ones.
  - `scrollRowIntoView`: `(rowIndex: number) => boolean`. Bring an absolute row index into the viewport - through the registered row window when there is one (which also renders it), else by scrolling the rendered row element into view.
  - `rowsPerPage`: `() => number`. How many rows fit the scroll viewport - the step PageUp/PageDown moves by.
  - `editCell`: `(rowIndex: number, columnIndex: number) => boolean`. Hand a cell to a registered editing feature, if one wants it - see `TableCellEditing.editCell`.
  - `frozenInsets`: `() => { start: number; end: number; }`. Total frozen width (px) at each inline edge - what a pinned block covers of the table's own viewport, and so where the scrolling columns actually start and end.
  - `claimPointerGesture`: `(event: PointerEvent, feature: string) => void`. Claim the drag a pointer started, so the other features leave it alone until it ends.
  - `pointerGestureClaim`: `(event: PointerEvent) => string`. Which feature claimed the drag this pointer started, or `null` while it is unclaimed.
  - `element`: `HTMLElement`. The table's host element - a feature is a directive on it, so this is also the element it can listen on, measure or mark.
  - `scrollElement`: `() => HTMLElement`. The active scroll viewport: the host normally, or the body scroller in page-sticky mode.
  - `filterValuesFor`: `(key: string) => unknown[]`. The selected filter values for a column key (empty when unfiltered).
  - `setFilterValues`: `(key: string, values: unknown[]) => void`. Replace a column's selected filter values (an empty list clears the filter).
  - `visibleColumnsMeta`: `() => TableColumnMeta[]`. The visible columns, in render order - what a feature hit-tests or iterates over.
  - `leadColumnsMeta`: `() => { key: string; cellClass: string; }[]`. The leading utility columns (selection, expander) in render order, as much of each as a feature needs: a whole-row feature draws one cell per entry with its `cellClass`, and a pinning feature keys their offsets by `key`.
  - `trailColumnsMeta`: `() => { key: string; cellClass: string; }[]`. The trailing utility columns in render order - the same contract as `leadColumnsMeta`, for the columns that sit after the data columns (see `TableLeadColumn.side`).
  - `hasFillerTrack`: `() => boolean`. Whether a trailing slack track is in play - it carries an empty cell in every row so the table's chrome runs to the panel's edge instead of stopping at the last rigid column.
  - `hasRowBox`: `() => boolean`. Whether rows have a box of their own rather than being layout-transparent - a card row, a row link.
  - `hasCardRows`: `() => boolean`. Whether rows are cards - a box on a surface one elevation above the table's own.
  - `headerCellElements`: `() => HTMLElement[]`. The rendered header cells of the visible columns, in the same order as `visibleColumnsMeta()`.
  - `bodyCellElementsFor`: `(key: string) => HTMLElement[]`. The rendered body cells of one column, e.g. to animate a column into its new position.
  - `gridElement`: `() => HTMLElement`. The grid itself - every row and cell of the table, but not the footer bar around it.
  - `pageHeaderGridElement`: `() => HTMLElement`. The separate header grid in page-sticky mode, or `null` in the regular layout.
  - `setPageHeaderColumns`: `(columns: string) => void`. Apply the body grid's resolved column tracks to the page-sticky header grid.
  - `leadHeaderCellElements`: `() => HTMLElement[]`. The rendered header cells of the leading utility columns, in `leadColumnsMeta` order.
  - `trailHeaderCellElements`: `() => HTMLElement[]`. The rendered header cells of the trailing utility columns, in `trailColumnsMeta` order.
  - `columnWidths`: `() => Readonly<Record<string, number>>`. The user's column width overrides (px), keyed by column key.
  - `effectiveStickyOf`: `(key: string) => "start" | "end"`. A column's effective pinning - `null` when unpinned, when pinning is currently suppressed, or when nothing pins columns at all.
  - `canPinColumns`: `() => boolean`. Whether a live feature can pin columns at runtime (`etTableStickyColumns`).
  - `columnPin`: `(key: string) => TableColumnPin`. The edge a column is pinned to - its runtime pin, else its declared `sticky` - or `null`.
  - `pinColumn`: `(key: string, side: TableColumnPin) => void`. Pin a column to an edge at runtime, or unpin it with `null`.
  - `moveColumnNextTo`: `(key: string, target: { overKey: string; before: boolean; }) => void`. Move a column next to another one in the full column order (hidden columns stay put).
  - `renderedColumnWidth`: `(key: string) => number`. The column's current rendered header width in px - the baseline a resize drag starts from.
  - `setColumnWidth`: `(key: string, width: number) => void`. Override a column's width in px.
  - `columnWidthBounds`: `(key: string) => { min: number; max: number; }`. The range `setColumnWidth` clamps a column's width to, in px: its floor and the table's own width (`Infinity` before the table has laid out).
  - `resetColumnWidth`: `(key: string) => void`. Drop a column's width override, returning it to the width its definition asks for.
  - `hasColumnWidthOverride`: `(key: string) => boolean`. Whether the column carries a width override - i.e. whether there is one to reset.
  - `autosizeColumns`: `(keys: readonly string[]) => void`. Fit these columns to their widest rendered content, keeping the result as a width override.
  - `sortDirection`: `(key: string) => TableSortDirection`. A column's sort direction, or `null` when it isn't sorted.
  - `setSort`: `(key: string, direction: TableSortDirection) => void`. Set a column's sort direction outright, or clear it with `null`.
  - `setColumnVisible`: `(key: string, visible: boolean) => void`. Show or hide a column.
  - `allColumns`: `() => TableColumnMeta[]`. Every declared column in order, hidden ones included.
  - `availableColumns`: `() => TableColumnMeta[]`. The columns whose `visibleFrom` breakpoint is met, hidden ones included - what a "choose columns" panel lists.
  - `isColumnVisible`: `(key: string) => boolean`. Whether a column is currently shown.
  - `showAllColumns`: `() => void`. Show every hidden column again.
- `TableFilter`: One column's active filter - the selected values, by column `key`.
  - `key`: `TKey`.
  - `values`: `unknown[]`.
- `TableFilterOption`: A selectable value in a column's filter menu.
  - `label`: `string`.
  - `value`: `unknown`.
- `TableFilterOptionsProvider`: An async/dynamic source for a column's filter options - the shape `selectOptionsFromQuery` produces, so it can be reused directly (map its options to `TableFilterOption`s).
  - `options`: `Signal<TableFilterOption[]>`.
  - `loading?`: `Signal<boolean>`.
  - `hasMore?`: `Signal<boolean>`.
  - `setQuery?`: `(query: string) => void`.
  - `loadMore?`: `() => void`.
- `TableFilterSelection`: `multiple`, `single`. How many of a column's filter options can be picked at once: `'multiple'` (the default) is a checkbox menu, `'single'` a radio menu that holds at most one value.
- `TableLabels`: Every string the table and its features render or announce themselves.
  - `empty`: `string`. Body text when there are no rows and no empty template/slot is given.
  - `error`: `string`. Body text when `error` is set and no error template/slot is given.
  - `expandRow`: `string`. Accessible label for a row's expander while the row is collapsed.
  - `collapseRow`: `string`. Accessible label for a row's expander while the row is expanded.
  - `rowDetailColumn`: `string`. Visually hidden heading of the expander column.
  - `sortAction`: `(header: string, next: 'asc' | 'desc' | null) => string`. Accessible name for a sortable column's header button.
  - `sortPriority`: `(priority: number, count: number) => string`. Accessible description of a sorted column's place in a multi-column sort, 1-based.
  - `filterColumn`: `(header: string) => string`. Accessible label for a column's filter trigger.
  - `filterSearch`: `string`. Placeholder for a filter menu's search field (`filterSearch` columns).
  - `filterEmpty`: `string`. Shown in a filter menu that has no options to offer.
  - `filterLoadMore`: `string`. The "fetch the next page of options" button in an async filter menu.
  - `columnMenu`: `(header: string) => string`. Accessible label for a column's `⋮` menu trigger.
  - `sortAscending`: `string`. Column-menu entry: sort this column ascending.
  - `sortDescending`: `string`. Column-menu entry: sort this column descending.
  - `clearSort`: `string`. Column-menu entry: remove this column's sort.
  - `autosizeColumn`: `string`. Column-menu entry: fit this column to its content.
  - `autosizeAllColumns`: `string`. Column-menu entry: fit every column to its content.
  - `resetWidth`: `string`. Column-menu entry: drop a resized column's width override.
  - `resizeColumn`: `(header: string) => string`. Accessible name for a column's resize grip.
  - `hideColumn`: `string`. Column-menu entry: hide this column.
  - `pinColumnStart`: `string`. Column-menu entry: pin this column to the inline-start edge.
  - `pinColumnEnd`: `string`. Column-menu entry: pin this column to the inline-end edge.
  - `unpinColumn`: `string`. Column-menu entry: let this pinned column scroll again.
  - `columns`: `string`. The column chooser's trigger.
  - `showAllColumns`: `string`. The column chooser's "make every column visible again" entry.
  - `selectAllRows`: `string`. Accessible label for the header's select-all checkbox.
  - `selectRow`: `string`. Accessible label for a row's selection checkbox.
- `TableQuickFilterValue`: `string | number | null | undefined`. What a column hands the quick filter to search - see `TableColumn.quickFilterValue`.
- `TableRowsDriver`: A per-client view of a running query, normalized to three signals.
  - `response`: `Signal<TResponse | null>`. The latest settled response, or `null` while loading/failed (the core keeps the previous rows).
  - `loading`: `Signal<boolean>`. True while a request is in flight.
  - `errorText`: `Signal<string | null>`. The failure mapped to text, or `null`.
- `TableRowsFromQuery`: Made by `createTableRowsSource`.
  - `rows`: `Signal<TRow[]>`. The current page's rows.
  - `loading`: `Signal<boolean>`. True while a request is in flight.
  - `error`: `Signal<string | null>`. The mapped error text, or `null`.
  - `total`: `Signal<number | null>`. Total row count (via `toTotal`), or `null`.
  - `hasMore`: `Signal<boolean>`. Whether more pages exist (via `toHasMore`).
  - `sort`: `Signal<TableSort<TKey>[]>`. The current sort.
  - `filters`: `Signal<TableFilter<TKey>[]>`. The current filters.
  - `page`: `Signal<number>`. The current page.
  - `pageSize`: `Signal<number>`. The current rows per page.
  - `quickFilter`: `Signal<string>`. The current free-text search.
  - `setSort`: `(sort: TableSort<TKey>[]) => void`. Set the sort; resets the page to `initialPage`.
  - `setFilters`: `(filters: TableFilter<TKey>[]) => void`. Set the filters; resets the page to `initialPage`.
  - `setPage`: `(page: number) => void`. Set the page (wire a paginator).
  - `setPageSize`: `(pageSize: number) => void`. Set the rows per page (wire a page-size select); resets the page to `initialPage`.
  - `setQuickFilter`: `(quickFilter: string) => void`. Set the free-text search (wire a search field); resets the page to `initialPage`.
- `TableRowsStateConfig`: The state options both query adapters share.
  - `initialSort?`: `TableSort<TKey>[]`; default `[]`. Initial sort.
  - `initialFilters?`: `TableFilter<TKey>[]`; default `[]`. Initial filters.
  - `initialQuickFilter?`: `string`; default `''`. Initial free-text search.
  - `initialPage?`: `number`; default `1`. The page `args` receives on first load; `setSort`/`setFilters`/`setQuickFilter`/`setPageSize` reset to it.
  - `initialPageSize?`: `number`; default `25`. Initial rows per page.
  - `sort?`: `WritableSignal<TableSort<TKey>[]>`. An existing sort signal to use instead of an internal one.
  - `filters?`: `WritableSignal<TableFilter<TKey>[]>`. An existing filters signal to use instead of an internal one.
  - `page?`: `WritableSignal<number>`. An existing page signal to use instead of an internal one.
  - `pageSize?`: `WritableSignal<number>`. An existing page-size signal to use instead of an internal one.
  - `quickFilter?`: `WritableSignal<string>`. An existing free-text search signal to use instead of an internal one.
- `TableSort`: One column's sort, by column `key`.
  - `key`: `TKey`.
  - `direction`: `asc`, `desc`.
- `TableSortDirection`: `asc`, `desc`.
- `TableSortValue`: `string | number | Date | boolean | null | undefined`. A comparable value a column can be sorted by.
- `TableState`: A serializable snapshot of a table's configurable state - column order, visibility, sort and filters (per column) plus whatever the imported features own. Made by `deserializeTableState`, `isRestorableTableState`.
  - `v`: `1`, `2`, `3`. State schema version.
  - `columns`: `TableColumnState[]`. Columns in display order, each with its visibility, sort and filter.
  - `features?`: `Record<string, unknown>`. State owned by opt-in features, keyed by slice name (`'selection'`, …) - see `TableStateSlice`.
- `TableStateStorageKind`: `local`, `session`. Where a persisted `TableState` is kept.
- `TableStateStorageOptions`:
  - `key`: `string`. The storage key.
  - `kind?`: `local`, `session`; default `'local'`. `'local'` survives a browser restart, `'session'` the tab only.
  - `storage?`: `Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null`. The store to use.

## Variables

`--et-checkbox-size`, `--et-menu-item-icon-size`, `--et-table-cell-padding-block`, `--et-table-cell-padding-inline`, `--et-table-disabled-opacity`, `--et-table-header-background-color`, `--et-table-header-border-color`, `--et-table-header-color`, `--et-table-header-font-size`, `--et-table-header-font-weight`, `--et-table-header-letter-spacing`, `--et-table-header-line-height`, `--et-table-header-row-min-height`, `--et-table-header-text-transform`, `--et-table-pin-shadow-color`, `--et-table-pin-shadow-color-block`, `--et-table-pin-shadow-color-inline`, `--et-table-radius`, `--et-table-row-background`, `--et-table-row-border-color`, `--et-table-row-gap`, `--et-table-row-hover`, `--et-table-row-hover-radius`, `--et-table-row-min-block-size`, `--et-table-row-radius`, `--et-table-row-selected-tint`, `--et-table-scroll-fade-color`, `--et-table-scroll-fade-size`, `--et-table-sticky-header-offset`
