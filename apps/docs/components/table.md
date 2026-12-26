# Table

A type-safe, light-by-default data table. The row type flows from your data
through the column definitions into every cell, and the base table renders typed
rows on a CSS grid with a sticky header and an empty state. Choose its look with
[appearance & density](#appearance-density), fill cells with
[any content you like](#custom-cells), group columns under
[spanning headers](#grouped-headers), and turn on
[sorting](#sorting), [filtering](#filtering), [row expansion](#row-expansion),
[selection](#selection), [column reordering & visibility](#column-visibility-reordering)
and [virtualization](#virtualization) as needed.

```ts
import { TABLE_IMPORTS, TableColumns } from '@ethlete/components';
```

## Opt-in features

`TABLE_IMPORTS` is deliberately lean: typed rows and cells, sort headers, the empty state
and the footer slot. Anything that would drag a heavier
dependency in ships as its own directive - import its array and put the attribute on
the table. A table that doesn't import a feature never pays for its code.

| Feature              | Import                             | Attribute                   | Brings in                                            |
| -------------------- | ---------------------------------- | --------------------------- | ---------------------------------------------------- |
| Filter menus         | `TABLE_FILTER_IMPORTS`             | `etTableFilters`            | the [menu](/components/menu) system                  |
| Column menu          | `TABLE_COLUMN_MENU_IMPORTS`        | `etTableColumnMenu`         | the [menu](/components/menu) system                  |
| Column chooser       | `TABLE_COLUMN_CHOOSER_IMPORTS`     | `<et-table-column-chooser>` | the [menu](/components/menu) system                  |
| Column resize        | `TABLE_RESIZE_IMPORTS`             | `etTableResize`             | the drag primitives                                  |
| Column reorder       | `TABLE_REORDER_IMPORTS`            | `etTableReorder`            | the drag primitives                                  |
| Drag to scroll       | `TABLE_DRAG_SCROLL_IMPORTS`        | `etTableDragScroll`         | the drag primitives                                  |
| Row selection        | `TABLE_SELECTION_IMPORTS`          | `etTableSelection`          | the [checkbox](/components/choice-inputs)            |
| Row expansion        | `TABLE_ROW_EXPANSION_IMPORTS`      | `etTableRowExpansion`       | the detail row's chrome + grow-open animation        |
| Row link routing     | `TABLE_ROW_ROUTER_LINK_IMPORTS`    | `etTableRowRouterLink`      | `@angular/router`                                    |
| Loading placeholders | `TABLE_SKELETON_IMPORTS`           | `etTableSkeleton`           | the [skeleton](/components/skeleton) component       |
| Sticky columns       | `TABLE_STICKY_COLUMNS_IMPORTS`     | `etTableStickyColumns`      | the offset measuring (nothing else)                  |
| Page-sticky header   | `TABLE_PAGE_STICKY_HEADER_IMPORTS` | `etTablePageStickyHeader`   | nothing                                              |
| Grouped headers      | `TABLE_GROUP_HEADERS_IMPORTS`      | `etTableGroupHeaders`       | the spanning header row + its chrome                 |
| Virtual scroll       | `TABLE_VIRTUAL_SCROLL_IMPORTS`     | `etTableVirtualScroll`      | the virtual-window utility                           |
| Cell error tooltip   | `TABLE_CELL_ERROR_TOOLTIP_IMPORTS` | `etTableCellErrorTooltip`   | the [tooltip](/components/tooltip) + overlay runtime |
| State persistence    | `TABLE_STATE_PERSISTENCE_IMPORTS`  | `etTableStatePersistence`   | nothing (local/session storage)                      |
| CSV export           | `TABLE_CSV_EXPORT_IMPORTS`         | `etTableCsvExport`          | nothing (a pure serializer)                          |
| Keyboard navigation  | `TABLE_KEYBOARD_NAV_IMPORTS`       | `etTableKeyboardNav`        | nothing                                              |
| Inline cell editing  | `TABLE_INLINE_EDIT_IMPORTS`        | `etTableInlineEdit`         | nothing (the editor is your own control)             |

```html
<et-table [data]="rows()" [columns]="COLUMNS" etTableFilters etTableResize />
```

Each feature takes its options as a single object, so nothing competes with the table's
own input names, and every one accepts `enabled` to switch it off at runtime (a directive
can't be applied conditionally):

```html
<et-table
  [data]="rows()"
  [columns]="COLUMNS"
  [etTableResize]="{ enabled: canResize() }"
  [etTableVirtualScroll]="{ estimateRowHeight: 52 }"
/>
```

Features register themselves with the table, and the serializable state they drive
(filter values, column widths) lives on the table - so
[`state()` / `restoreState()`](#table-state) round-trip it whether or not the feature is
imported. State a feature _owns_ - a selection, the expanded rows - travels in the same
snapshot under `features`, so it round-trips too. Sorting, the footer slot and the empty state
are part of the base: they cost nothing beyond the table itself.

## Usage

Declare the columns as a record keyed by column key, checked with
`satisfies TableColumns<T>` - that binds the row type once, so every `value` accessor is
typed against `T`, and each column's key is the key it is declared under:

```ts
type User = { id: string; name: string; email: string; role: string };

@Component({
  imports: [TABLE_IMPORTS],
  template: `<et-table [data]="users()" [columns]="COLUMNS" />`,
})
export class UsersComponent {
  protected users = signal<User[]>([]);

  protected readonly COLUMNS = {
    name: { header: 'Name', value: (user) => user.name },
    email: { header: 'Email', value: (user) => user.email },
    role: { header: 'Role', value: (user) => user.role },
  } satisfies TableColumns<User>;
}
```

@example table/table-default 360px

A column's key is a stable identity used for state serialization (column order,
visibility, sort, filters, width) and for matching [cell templates](#custom-cells) to
their column. The typed `value` accessor is the only link between a column and the row -
nothing is wired by string.

Keep the record a plain `readonly` field (or a module-level `const`) where you can. It
may be a `computed()` when the definitions really depend on other state; the table
reconciles a user's column order, widths and hidden columns across such a change rather
than resetting them.

## Inputs

| Input                 | Default      | Description                                                                                                                                          |
| --------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data`                | `[]`         | The rows to render.                                                                                                                                  |
| `rowsSource`          | -            | A server-side source such as `tableRowsFromQuery` - rows, loading, error, sort and filters in one binding. See [below](#one-binding-instead-of-six). |
| `columns`             | `{}`         | The column definitions, keyed by column key - see [Columns](#columns).                                                                               |
| `rowKey`              | reference    | `(row: T) => string \| number` for stable change tracking (and later row-keyed state).                                                               |
| `appearance`          | `'enclosed'` | Visual frame: `'enclosed'`, `'divided'`, `'zebra'`, `'grid'`, `'bare'`, `'cards'`. See [below](#appearance-density).                                 |
| `density`             | `'md'`       | Cell padding: `'sm'` (tight), `'md'`, `'lg'` (roomy).                                                                                                |
| `headerHidden`        | `false`      | Hide the header rows visually; screen readers still announce the column headers. See [below](#hidden-header).                                        |
| `labels`              | injected set | Partial wording override for this table - see [Localization](#localization).                                                                         |
| `emptyTemplate`       | -            | Template for the empty state. Context: `{ $implicit: rows }`.                                                                                        |
| `loading`             | `false`      | Placeholder rows when there are no rows yet, a busy bar over existing ones. See [below](#loading-error-states).                                      |
| `error`               | `null`       | Anything but `null`, `undefined` or `false` replaces the body with the error state.                                                                  |
| `errorTemplate`       | -            | Template for the error state. Context: `{ $implicit: error }`.                                                                                       |
| `cellState`           | -            | `(row: T, key: string) => 'loading' \| 'error' \| null` for [per-cell states](#per-cell-states).                                                     |
| `sort`                | `[]`         | Two-way bindable sort state - an ordered `{ key, direction }[]`. See [Sorting](#sorting).                                                            |
| `multiSort`           | `false`      | `true` layers a key per header click, `'shift'` per Shift + click - see [below](#multi-column-sorting).                                              |
| `sortMode`            | `'client'`   | `'client'` sorts rows in the browser; `'server'` leaves them for the backend to sort. `'server'` while a `rowsSource` is bound.                      |
| `filters`             | `[]`         | Two-way bindable filter state - `{ key, values }[]`. See [Filtering](#filtering).                                                                    |
| `filterMode`          | `'client'`   | `'client'` filters rows in the browser; `'server'` leaves them for the backend to filter. `'server'` while a `rowsSource` is bound.                  |
| `quickFilter`         | `''`         | Free text; keeps the rows containing every word of it. See [Quick filter](#quick-filter).                                                            |
| `expandedRowTemplate` | -            | Detail template for [row expansion](#row-expansion) - needs `etTableRowExpansion`. Context: `{ $implicit: row }`.                                    |
| `rowInteractive`      | `false`      | Make rows clickable, emitting `(rowClick)`. See [Row clicks](#row-clicks).                                                                           |
| `rowLink`             | -            | `(row: T) => string \| unknown[] \| object \| null` - make every row a real link. See [Row links](#row-links).                                       |

## Appearance & density

Two independent presentation inputs. `appearance` is the frame; `density` is the
row rhythm. They compose with every feature.

```html
<et-table [data]="rows()" [columns]="COLUMNS" appearance="zebra" density="sm" />
```

@example table/table-appearance 360px

| `appearance` | Looks like                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------- |
| `enclosed`   | **Default.** Bordered, rounded surface panel with a tinted header band and subtle elevation. |
| `divided`    | Borderless; rows separated by hairline dividers. Sits flat inline in a page.                 |
| `zebra`      | Alternating row backgrounds; good for wide, scannable tables.                                |
| `grid`       | Full cell borders - spreadsheet density.                                                     |
| `bare`       | No chrome at all; hover only. For dashboards and cards.                                      |
| `cards`      | Every row a card of its own - raised one surface elevation, bordered, rounded, gapped.       |

### Card rows

`appearance="cards"` gives each body row a **box of its own** instead of the
layout-transparent row every other appearance uses, and paints that box: a border, a radius,
a gap to the next row, and a surface one elevation above the one the table sits on. The card is
therefore painted by a registered [surface theme](/core/theming), not by a tint over the table -
and everything inside the row that resolves an elevation of its own (an `etAutoSurface`, a form
field in an editing cell) resolves it from the card. Where the app registers no surface themes, or
the table already sits on the top elevation, the card falls back to a tint so it still reads as a
card.

@example table/table-card-rows 420px

Three custom properties tune it:

| Property                      | Default               | Sets                                                           |
| ----------------------------- | --------------------- | -------------------------------------------------------------- |
| `--et-table-row-gap`          | `8px`                 | The space between two cards.                                   |
| `--et-table-row-radius`       | `10px`                | The card's corner radius.                                      |
| `--et-table-row-border-color` | `--et-surface-border` | The card's 1px ring, and the corner it holds at a pinned edge. |

Set `--et-table-row-border-color: transparent` for cards that read by their surface alone, which is
what a design whose other cards carry no border wants. The rounded corner survives it: the corner
a pinned column holds is cut from the page's own background, not drawn from the ring.

The columns still line up with the header, because the row box is a
[`subgrid`](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Subgrid) of the
table's own column tracks - the same shape the [detail row](#row-expansion) already uses. The
leading and trailing cell take the row's corner radii, so a cell background (hover, a selected
row, a pinned column) can't square off a corner, whichever column happens to be first after a
reorder or a hidden column.

**A card's ends follow its pinned columns.** A card wider than the viewport has its own ends
off-screen, so a corner layer in the row holds each end at the [pinned](#sticky-columns-footer) edge and
draws it there: the corner, its border arc, and the leading line between them. The card therefore
reads as a card at every scroll offset, rather than as a box cut off square at the pinned column.
The layer is a child of the row rather than of the end cell, because a pinned cell is a stacking
context and a corner drawn inside one cannot rise over the card's own ring.

The row box is what a [row link](#row-links) stretches over, so `rowLink` turns it on in any
appearance. Two things it changes, both by design:

- **A pinned column positions against the row**, not against the table. Pinning still works
  (the offsets are unchanged), but a pinned cell paints above a row link's hit area - see
  [Row links](#row-links).
- **[Loading placeholders](#loading-error-states) are not cards.** `etTableSkeleton` draws its
  own rows, which stay layout-transparent.

`density` is `'md'` (default), `'sm'` (tight), or `'lg'` (roomy) - it sets the
`--et-table-cell-padding-block` / `--et-table-cell-padding-inline` custom properties,
which you can also override directly for a bespoke value.

The table is **its own scroll container**: give it a bounded height to scroll its
body with the header pinned (see [Sticky header](#sticky-header)), rather than
wrapping it in a scroller.

### Hidden header

A list that needs no visible column headers sets `headerHidden`. The header rows (and
[grouped headers](#grouped-headers)) stay in the DOM and in the accessibility tree, so a
screen reader still names each column; they only take no space on screen.

```html
<et-table [data]="rows()" [columns]="COLUMNS" headerHidden />
```

## Columns

Each value of the `TableColumns<T>` record:

A cell without an `etTableCell` template clips a long value with an ellipsis and carries the full value as its `title`.

| Field              | Default               | Description                                                                                                                        |
| ------------------ | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `value`            | - (required)          | `(row: T) => V` - the typed cell accessor. Rendered directly unless an `etTableCell` template is registered.                       |
| `sortable`         | `false`               | Render a sortable header for this column.                                                                                          |
| `sortValue`        | `value`               | Comparable to sort by (`string`/`number`/`Date`/`boolean`/`null`) when the display value isn't comparable.                         |
| `filterable`       | `false`               | Render a filter menu on this column's header.                                                                                      |
| `filterOptions`    | -                     | The `{ label, value }[]` choices - a static list or an async provider (see [below](#searchable-async-filter-options)).             |
| `filterSearch`     | `false`               | Add a search box to the filter menu.                                                                                               |
| `filterSelection`  | `'multiple'`          | `'single'` picks one value (radio items), `'multiple'` several. See [below](#one-value-or-several).                                |
| `filterValue`      | `value`               | The value matched against the selected filter values, when the display value isn't the one to match on.                            |
| `quickFilter`      | `true`                | Search this column with the table's [`quickFilter`](#quick-filter); `false` leaves it out.                                         |
| `quickFilterValue` | `value`               | `(row: T) => string \| number \| null` - the text the [quick filter](#quick-filter) searches in this column.                       |
| `exportValue`      | `value`               | What a [CSV export](#what-each-cell-says) writes for this column. Required when the cell is a template or `value` is no primitive. |
| `editable`         | `false`               | Let the cells be [edited in place](#inline-cell-editing) - needs `etTableInlineEdit` and an `etTableCellEdit` template.            |
| `header`           | -                     | Static header text. Ignored when an `etTableHeaderCell` template is registered.                                                    |
| `group`            | -                     | Group label; adjacent columns sharing it span a header - needs `etTableGroupHeaders`. See [Grouped headers](#grouped-headers).     |
| `sticky`           | -                     | `'start' \| 'end'` - pin the column while scrolling, with `etTableStickyColumns`. See [Sticky columns](#sticky-columns-footer).    |
| `interactive`      | `false`               | This column's cells hold their own controls: a [row link](#row-links) never covers them, nor is it hosted here.                    |
| `rowLinkLabel`     | `false`               | A [row link](#row-links) takes its accessible name from this column's cell.                                                        |
| `align`            | `'start'`             | `'start' \| 'center' \| 'end'`.                                                                                                    |
| `width`            | `'minmax(96px, 1fr)'` | Any `grid-template-columns` track value (`'200px'`, `'minmax(120px, 1fr)'`, …). See the notes below.                               |
| `minWidth`         | `96`                  | The column's floor in px, for squeezing and resizing alike. See the notes below.                                                   |
| `visibleFrom`      | -                     | A breakpoint (`'xs'` to `'2xl'`) - the column renders only from it up. See [below](#show-a-column-from-a-breakpoint).              |
| `hidden`           | `false`               | Hide the column. A new `columns` value that changes it applies, like `setColumnVisible` - the last write wins.                     |
| `disabled`         | `false`               | Turn off this column's header controls: its sortable header, its filter menu and its column menu.                                  |

`filterable`, `sticky`, `group` and `editable` are read by an opt-in feature; setting one on a table
without that feature is a dev-mode error ([`ET3512`](/components/error-codes#table-et35xx)).

**Every column has a floor**, `minWidth` (96px by default), and it applies whether the
column is squeezed by a wider neighbour or dragged there by a
[resize](#resizable-columns) - one number, so the two can't disagree. It's sized to
keep the header readable: a cell spends 24px on its own inline padding and up to
another 24px on a [column-menu](#column-menu) trigger, so much less than this is all
chrome and no label. Lower it per column where that's genuinely fine:

```ts
status: { header: '', value: (o) => o.status, minWidth: 40 },
```

A fixed `width` such as `'40px'` renders as written, but [resizing](#resizable-columns) it
still stops at `minWidth` - give a narrow fixed column a matching `minWidth` too.

Past the floor the table scrolls horizontally rather than squeezing further, which the
edge gradients advertise. **A flexible `width` you write yourself needs its own floor**

- a bare `1fr` or `minmax(0, 2fr)` overrides `minWidth` and can be squeezed to
  nothing, at which point the cell's padding bursts out of the empty track and columns
  visibly overlap. Prefer `minmax(96px, 2fr)`.

Leave at least one column flexible (`fr` or `auto`) if you can - a flexible track is
what lets the grid fill its container exactly. If every column ends up a rigid
length (declaring them all in px, or a user resizing them all), the table adds a
trailing slack track carrying an empty cell per row, so the header band, dividers
and rules still run to the panel's edge. The exception is a table with an
[end-pinned column](#sticky-columns-footer), which already owns that edge.

### Custom cells

A cell is whatever you put in an `<ng-template>` - text, avatars, badges, buttons,
charts, nested components. The table ships **no** opinionated cell components on
purpose: write your own template inside the table, bind it to the column it renders,
and compose the pieces you already have.

Binding the **column object** is what types the template: `let-row` is your row type
and `let-value` the column's `value` type - inferred, not declared.

```ts
@Component({
  imports: [TABLE_IMPORTS],
  template: `
    <et-table [data]="users()" [columns]="COLUMNS">
      <ng-template [etTableCell]="COLUMNS.role" let-row let-value="value">
        <span class="badge">{{ value }}</span>
      </ng-template>
    </et-table>
  `,
})
export class UsersComponent {
  protected readonly COLUMNS = {
    name: { header: 'Name', value: (user) => user.name },
    role: { header: 'Role', value: (user) => user.role },
  } satisfies TableColumns<User>;
}
```

Three template directives, each matched to its column the same way:

| Directive             | Renders                          | Context                                                                                               |
| --------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `etTableCell`         | the column's body cells          | `let-row` (the row), `let-value="value"`, `let-i="index"`                                             |
| `etTableHeaderCell`   | the column's header cell         | `let-header` - the column's `header` text                                                             |
| `etTableFooterCell`   | the column's footer/summary cell | `let-rows` - every rendered row. See [Sticky footer](#sticky-columns-footer).                         |
| `etTableCellSkeleton` | the column's cells while loading | `let-index`, `let-width` - ships with `TABLE_SKELETON_IMPORTS`. See [Loading](#loading-error-states). |

A template bound to a column the table doesn't render throws
[`ET3504`](/components/error-codes#table-et35xx) in dev, so a typo can't silently render
nothing. A hidden column (`hidden: true`, or hidden at runtime) is
still one of the table's columns: its templates throw nothing and show once it is
visible again. A template inside a control-flow block registers and unregisters with that
block, so `@if` around one turns that cell off.

**Sort and filter still work on rich cells.** The display template is decoupled
from the values sorted/filtered on - set `sortValue` / `filterValue` on the column
so a cell that renders an avatar can still sort by name, or a badge by status. A sortable column
whose `value` returns an object, list or function and has no `sortValue` throws
[`ET3514`](/components/error-codes#table-et35xx) in dev mode rather than sort as a silent no-op.

#### Cookbook

Common cell shapes. Compose the library's existing components (`et-badge`,
`et-button`, `et-menu`) rather than reaching for table-specific ones:

```html
<et-table [data]="players()" [columns]="COLUMNS">
  <!-- Avatar + two-line identity (the whole row object is this column's value) -->
  <ng-template [etTableCell]="COLUMNS.player" let-player>
    <div class="flex items-center gap-2">
      <img [src]="player.avatarUrl" class="size-8 rounded-full" alt="" />
      <span class="flex flex-col leading-tight">
        <b>{{ player.name }}</b>
        <small class="opacity-70">{{ player.handle }}</small>
      </span>
    </div>
  </ng-template>

  <!-- Status badge - reuse the badge component -->
  <ng-template [etTableCell]="COLUMNS.status" let-value="value">
    <et-badge [color]="value === 'active' ? 'success' : 'neutral'">{{ value }}</et-badge>
  </ng-template>

  <!-- Row actions - inline buttons (right-aligned via the column's align: 'end') -->
  <ng-template [etTableCell]="COLUMNS.actions" let-player>
    <span class="flex gap-1">
      <button (click)="edit(player)" et-button variant="transparent" size="sm">Edit</button>
      <span etMenu>
        <button etMenuTrigger et-icon-button variant="transparent" size="sm" aria-label="More actions">
          <i etIcon="et-chevron"></i>
        </button>
        <ng-template etMenuSurface>
          <et-menu>
            <button (activate)="archive(player)" et-menu-item type="button">Archive</button>
          </et-menu>
        </ng-template>
      </span>
    </span>
  </ng-template>
</et-table>
```

```ts
protected readonly COLUMNS = {
  // sorts by name even though the cell renders an avatar + handle
  player: { header: 'Player', value: (player) => player, sortValue: (player) => player.name },
  status: { header: 'Status', value: (player) => player.status },
  // right-align an actions column and give it a fixed width; pin it with sticky: 'end' if the table scrolls
  actions: { header: '', value: (player) => player, align: 'end', width: '120px' },
} satisfies TableColumns<Player>;
```

### Action cells

There's no `actionsColumn()` helper or built-in edit/delete components - a plain
`etTableCell` template **is** the action-column API. Its context already carries
everything an action needs: the whole `row` (`$implicit`), the accessor `value`,
and the row `index`. Render your own [`[et-button]`](/components/button) /
[`et-menu`](/components/menu) and call your handlers directly. Right-align the
column with `align: 'end'` and give it a fixed `width`; pin it with `sticky: 'end'`
when the table scrolls horizontally.

Action cells **compose with [row navigation](#row-navigation)**: when the table is
`rowInteractive`, a click on any button, link, form control, label, editable text,
menu trigger (anything with `aria-haspopup`) or element with a control role inside a
cell is ignored by `(rowClick)` (it's detected via `composedPath`), so "Edit" fires its
own handler without also triggering row navigation - no `stopPropagation` needed.

With [`rowLink`](#row-links) the row is a real link stretched over the whole row, so an action
column has to say that it holds controls: `interactive: true` keeps the link's hit area out of
its cells.

## Grouped headers

Grouped headers are **opt-in**: import `TABLE_GROUP_HEADERS_IMPORTS` and put
`etTableGroupHeaders` on the table. Adjacent columns sharing a `group` then render beneath
a single spanning label in a second header row. Each sub-column stays a normal
column - independently [sortable](#sorting), [filterable](#filtering), reorderable.
Columns without a `group` span both header rows.

```ts
@Component({
  imports: [TABLE_IMPORTS, TABLE_GROUP_HEADERS_IMPORTS],
  template: `<et-table [data]="players()" [columns]="COLUMNS" etTableGroupHeaders />`,
})
export class StandingsComponent {
  protected readonly COLUMNS = {
    name: { header: 'Name', value: (p) => p.name },
    gp: { header: 'GP', value: (p) => p.gp, sortable: true, group: 'Season 24/25' },
    pts: { header: 'PTS', value: (p) => p.pts, sortable: true, group: 'Season 24/25' },
    ast: { header: 'AST', value: (p) => p.ast, sortable: true, group: 'Season 24/25' },
  } satisfies TableColumns<Player>;
}
```

A `group` without the feature is a dev-mode error ([`ET3512`](/components/error-codes#table-et35xx)), as are
`filterable`, `sticky` and `editable` without `etTableFilters`, `etTableStickyColumns` and
`etTableInlineEdit`. `enabled: false` turns the row off without removing the attribute, and keeps the
columns legal.

@example table/table-grouped-headers 360px

Grouping follows the **visible column order**: a label spans each contiguous run
of columns that share it, so dragging a column out of a group (with `reorderable`)
simply splits the label into two runs - no separate group-move step. Both header
rows stay pinned when the table scrolls.

## Sorting

Mark columns `sortable` and the **header itself becomes the sort control** - click it
to cycle **unsorted → ascending → descending → unsorted**. It manages `aria-sort` and
drives the two-way `sort` state (`{ key, direction }[]`):

```ts
protected readonly COLUMNS = {
  name: { header: 'Name', value: (u) => u.name, sortable: true },
  joined: { header: 'Joined', value: (u) => u.joinedLabel, sortValue: (u) => u.joinedAt, sortable: true },
} satisfies TableColumns<User>;
```

The only sort affordance is an accented arrow beside the label showing the direction
the column is sorted by; an unsorted header is just its label, with nothing reserving
space. The arrow fades in only for a sort the reader just asked for on this table. A
sort that arrives with the table - from a URL, a restored state or a bound source - is
already there on the first paint.

For explicit "sort ascending / descending / clear" entries, add the
[column menu](#column-menu). `setSort(key, direction | null)` does the same
programmatically, without `toggleSort`'s cycle; `setSort(key, null)` drops only that
column's entry and leaves the rest of a multi-sort in place.

- **Client mode** (default) sorts rows in the browser. Nullish values, `NaN` and
  invalid dates always sink to the bottom.
- **Server mode** (`sortMode="server"`) leaves rows untouched - read `sort()` and
  feed it into your query args:

```html
<et-table [(sort)]="sort" [data]="users()" [columns]="COLUMNS" sortMode="server" />
```

To keep the sort in the URL, bind it to a query form's
[`tableSortQueryField()`](/query/query-forms#binding-pagination-page-size-and-a-table-sort) -
`[(sort)]="qf.fields.sort().value"` - which holds the same `{ key, direction }` list.

### Multi-column sorting

`sort()` is an ordered list: the first entry is the primary key, and each later one breaks
the ties the keys before it leave. `multiSort` decides how a header adds to it:

| `multiSort`       | Plain click / Enter              | Shift + click / Shift + Enter    |
| ----------------- | -------------------------------- | -------------------------------- |
| `false` (default) | replaces the sort                | replaces the sort                |
| `true`            | adds or cycles this column's key | adds or cycles this column's key |
| `'shift'`         | replaces the sort                | adds or cycles this column's key |

A key that is already sorted keeps its place when its direction flips; the third step of its
cycle removes it and moves the keys after it up. Once more than one column is sorted, each
sorted header shows its priority - `1` for the primary key - beside the arrow, and its button
carries the `sortPriority` label as its accessible description. `sortPriority(key)` returns the
same number, or `null`.

@example table/table-shift-multi-sort 360px

`toggleSort(key, { additive: true })` is the same Shift gesture from code; the flag does
nothing unless `multiSort` is `'shift'`. `setSort(key, direction)` layers like a plain
activation, so to set several keys at once write the list to `sort` directly.

The backend gets the whole list. Map it in the order it comes:

```ts
users = tableRowsFromQuery({
  queryCreator: getUsers,
  args: ({ sort, page }) => ({
    queryParams: {
      // "role,-joinedAt": role ascending, then newest first within each role
      sort: sort()
        .map(({ key, direction }) => (direction === 'desc' ? `-${key}` : key))
        .join(','),
      page: page(),
    },
  }),
  toRows: (res) => res.items,
});
```

The `sortRows({ rows, sort, columns })` helper the client mode uses is exported
and tree-shakable, for custom flows where you sort outside the table.

## Filtering

Filter menus are **opt-in**: they carry the whole [`menu`](/components/menu) system, so
they live in a separate component rather than in the base table. Import
`TABLE_FILTER_IMPORTS` and put `etTableFilters` on the table - a table
without it never pulls the menu into your bundle.

```ts
import { TABLE_FILTER_IMPORTS, TABLE_IMPORTS } from '@ethlete/components';
```

```html
<et-table [data]="users()" [columns]="COLUMNS" etTableFilters />
```

Then mark columns `filterable` and give them `filterOptions`; each such header renders a
filter menu (a multi-select checkbox list) that drives the two-way `filters` state
(`{ key, values }[]`). Filter state lives on the table itself, so `state()` /
`restoreState()` round-trip filter values whether or not the feature is imported:

```ts
protected readonly COLUMNS = {
  name: { header: 'Name', value: (u) => u.name },
  role: {
    header: 'Role',
    value: (u) => u.role,
    filterable: true,
    filterOptions: [
      { label: 'Admin', value: 'admin' },
      { label: 'Editor', value: 'editor' },
    ],
  },
} satisfies TableColumns<User>;
```

- **Client mode** (default) filters rows in the browser: a row passes when, for
  every filtered column, its value is one of the selected values (AND across
  columns, OR within a column).
- **Server mode** (`filterMode="server"`) leaves rows untouched - read `filters()`
  and feed it into your query args.

The `filterRows({ rows, filters, columns })` helper is exported and tree-shakable.
Use `filterValue` when the value to match on differs from the displayed value.

### Quick filter

Bind free text to `quickFilter` and the table keeps the rows in which **every word** of it
appears in at least one visible column - case-insensitively, a word never spanning two
columns. The table ships no search field: bind the one your toolbar already has.

```html
<et-form-field>
  <et-label>Search people</et-label>
  <et-input [formField]="search" type="search" />
</et-form-field>

<et-table [data]="users()" [columns]="COLUMNS" [quickFilter]="search().value()" />
```

@example table/table-quick-filter 420px

A column is searched through its `value` when that is a string or a number. Anything else -
an object, a `Date`, a boolean - is searched only once the column says what its text is with
`quickFilterValue`, and `quickFilter: false` leaves a column out. A hidden column is never
searched, so a row never matches on text the reader cannot see.

```ts
protected readonly COLUMNS = {
  player: { header: 'Player', value: (p) => p, quickFilterValue: (p) => p.name },
  joined: { header: 'Joined', value: (p) => p.joinedAt, quickFilterValue: (p) => p.joinedLabel },
  id: { header: 'Id', value: (p) => p.id, quickFilter: false },
} satisfies TableColumns<Player>;
```

It applies in client filter mode, after the column filters, and a match that leaves nothing
shows the [empty state](#empty-state). In server mode the table leaves the rows alone:
`tableRowsFromQuery` carries a `quickFilter` signal and a `setQuickFilter` that resets the page,
so wire your search field to the source and read the text in `args`:

```ts
users = tableRowsFromQuery({
  queryCreator: getUsers,
  args: ({ quickFilter, page }) => ({ queryParams: { search: quickFilter() || undefined, page: page() } }),
  toRows: (res) => res.items,
});
```

```html
<et-input [formField]="search" (input)="users.setQuickFilter(search().value())" type="search" />
```

Debounce the calls yourself if every keystroke should not reach the server. The
`quickFilterRows({ rows, query, columns })` helper is exported and tree-shakable.

### Searchable & async filter options

Set `filterSearch` to add a search box to the filter menu (client-side for a
static list). For **async, paginated options**, pass `filterOptions` as a
provider instead of an array - the exact shape
[`selectOptionsFromQuery`](/query/) already returns, so you can reuse it:

```ts
roleOptions = selectOptionsFromQuery({
  queryCreator: searchRoles,
  args: (query, page) => ({ queryParams: { q: query(), page: page() } }),
  toOptions: (res) => res.items.map((r) => ({ label: r.name, value: r.id })),
  toHasMore: (res) => res.hasMore,
});

protected readonly COLUMNS = {
  role: { header: 'Role', value: (u) => u.role, filterable: true, filterOptions: this.roleOptions },
} satisfies TableColumns<User>;
```

The menu wires its search to the provider's `setQuery`, shows its `loading`, and
renders a **Load more** button when `hasMore` is true. (A provider implies a search box
even without `filterSearch`.) Its strings - the search placeholder, "no options", "Load
more" - live in the table's [label set](#localization).

### One value or several

A column filters by many values by default (a checkbox menu). Give it
`filterSelection: 'single'` and the menu renders radio items instead: picking replaces the
selection, and picking the selected option again clears the filter - the only way out of a radio
group, which has no "none" row. Filter state stays a list of values either way, so client
filtering, `state()` and a server request are unchanged.

```ts
protected readonly COLUMNS = {
  status: {
    header: 'Status',
    value: (order) => order.status,
    filterable: true,
    filterSelection: 'single',
    filterOptions: STATUSES,
  },
} satisfies TableColumns<Order>;
```

@example table/table-single-select-filter 420px

### Templating an option

`etTableFilterOption` fills one column's option rows with whatever you like - a flag, an avatar,
a subtitle. `let-option` is the option (`label` and `value`; look anything else up by its value) and
`let-selected` whether it is currently picked; the menu keeps the row, its checkbox/radio mark
and its keyboard behaviour.

```html
<et-table [data]="rows()" [columns]="COLUMNS" etTableFilters>
  <ng-template [etTableFilterOption]="COLUMNS.country" let-option>
    <img [src]="flagOf(option.value)" alt="" width="16" /> {{ option.label }}
  </ng-template>
</et-table>
```

@example table/table-templated-filter-options 420px

## Column menu

Opt in with `TABLE_COLUMN_MENU_IMPORTS` and `etTableColumnMenu` to give every header
a `⋮` holding that column's actions. It carries the [menu](/components/menu) system,
which it shares with [filtering](#filtering) when both are used.

```html
<et-table [data]="rows()" [columns]="COLUMNS" etTableColumnMenu />
```

@example table/table-column-menu 420px

The entries adapt to the column, so the menu never offers a no-op:

| Entry                                               | Shown when                                                                   |
| --------------------------------------------------- | ---------------------------------------------------------------------------- |
| **Sort ascending** / **descending**                 | the column is `sortable`                                                     |
| **Clear sort**                                      | the column is currently sorted                                               |
| **Autosize this column** / **Autosize all columns** | always                                                                       |
| **Pin to start** / **Pin to end** / **Unpin**       | `etTableStickyColumns` is on - see [Pinning at runtime](#pinning-at-runtime) |
| **Reset width**                                     | the column carries a [resize](#resizable-columns) override                   |
| **Hide column**                                     | it isn't the last visible column                                             |

Turn any of the last four off per table with
`[etTableColumnMenu]="{ autosize: false }"`, `{ pinColumn: false }`, `{ resetWidth: false }` or
`{ hideColumn: false }`. Bringing a hidden column _back_ is the
[column chooser](#column-chooser)'s job, not this menu's.

**Hide column** also clears the column's filter and its sort entry: both controls lived in the
header that goes away, and rows filtered or ordered by a column nobody can see have no visible
cause. Other columns' sort entries stay. Keyboard focus moves to the next column's menu button, and
pinning or unpinning keeps it on the moved column's own.

**Autosize** fits a column to its widest _rendered_ content and keeps that as a width
override, so it round-trips through [`state()`](#table-state) like a manual resize.
It's also callable directly - `autosizeColumn(key)`, `autosizeColumns(keys)`,
`autosizeAllColumns()` - with no need for the menu feature. The measurement lets the
tracks out to `max-content` for one frame and reads back what the browser gave them,
rather than adding up text metrics, so arbitrary cell content (a badge, an avatar, a
nested component) is measured as it actually lays out. On a
[virtualized](#virtualization) table that means the current window: rows outside it
aren't in the DOM to measure. Results are still clamped to the column's
[`minWidth`](#columns) and the table's own width. Hidden columns are ordinary
[column-visibility state](#column-visibility-reordering), so `state()` round-trips
them and your own "columns" chooser can bring one back.

The menu's controls - it and the filter trigger - are **permanently visible** rather
than revealed on hover: a control you have to discover by hovering isn't
discoverable, and one that appears under the pointer makes the header twitch. They
sit in the header's muted ink, with the accent reserved for state that is actually
active (a sorted arrow, a filtered column).

## Column chooser

`<et-table-column-chooser [table]="…" />` (from `TABLE_COLUMN_CHOOSER_IMPORTS`) is a
"Columns" button and menu for toggling column visibility. Bind a template ref to the
table and place it wherever you like:

```html
<et-table #table [data]="rows()" [columns]="COLUMNS" etTableColumnMenu>
  <!-- … -->
</et-table>
```

```html
<div class="toolbar">
  <et-table-column-chooser [table]="table" />
</div>
```

@example table/table-column-chooser 460px

It lists **every declared column, hidden ones included** - it is the way back from the
column menu's "Hide column" - and stays open as you toggle, so several columns can go in
one visit. "Show all columns" resets; it's always present, disabled when nothing is
hidden, so the menu never resizes mid-use. The last visible column's checkbox is
disabled: a table with no columns has nothing to show.

Its trigger takes a `size` (`sm`) and a `variant` (`transparent`). Both defaults suit the
table's own chrome; set them to match the other controls when the chooser sits in a toolbar
of yours, so it reads as one of them rather than as a stray link.

::: warning Don't put a visibility list inside the header
This is a separate component, not an entry in the per-column `⋮`, on purpose. A list
that hides columns cannot hang off a control inside the header it edits: hiding a
column relays that header out and drags the menu with it, and hiding the column the
menu was opened from destroys its own anchor, leaving it stranded. Anchor it to a
control the table can't move - a toolbar above the table is the most stable spot, since
even the `[etTableFooter]` bar shifts when the table's own height changes.
:::

## Server-side rows (query)

`tableRowsFromQuery` feeds the table from an [`@ethlete/query`](/query/) query,
server-side. The query is created once and re-executes reactively as sort/page
change, and the table binds the whole source in one input:

```ts
users = tableRowsFromQuery({
  queryCreator: getUsers,
  args: ({ sort, page }) => ({
    queryParams: { sortBy: sort()[0]?.key, sortOrder: sort()[0]?.direction, page: page() },
  }),
  toRows: (res) => res.items,
  toTotal: (res) => res.totalHits,
  toHasMore: (res) => res.hasMore,
});
```

```html
<et-table [rowsSource]="users" [columns]="COLUMNS" />
```

`hasMore` comes from your `toHasMore`, with one backstop: a page that comes back with no
rows reports `hasMore: false` regardless, so a load-more control can't survive one page
past the end when the end can only be inferred. Prefer an exact derivation anyway
(`res.nextPage !== null`, `res.currentPage < res.totalPageCount`).

It returns `rows`, `loading`, `error`, `total`, `hasMore`, `sort`, `filters`,
`quickFilter`, `page` and `pageSize` signals plus `setSort`/`setFilters`/`setQuickFilter`/`setPage`/`setPageSize` - the
`args` builder reads `sort`/`filters`/`quickFilter`/`page`/`pageSize` to build the request. `rows` keeps
the previous page visible while the next one loads (no empty flash); `setSort`/`setFilters`/
`setQuickFilter`/`setPageSize` reset to `initialPage`, and `hasMore` likewise keeps its last answer while a page loads.
Call it from a field initializer / constructor, like a query or query stack.

| Config                                                   | Default             | Description                                                                                                                           |
| -------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `queryCreator`                                           | - (required)        | The query creator. The query is created once and re-executes as `args` changes.                                                       |
| `args`                                                   | - (required)        | `(state) => args \| null` - build the request from `sort`/`filters`/`quickFilter`/`page`/`pageSize`; `null` skips it.                 |
| `toRows`                                                 | - (required)        | Maps a response to the page's rows.                                                                                                   |
| `toTotal` / `toHasMore`                                  | -                   | Map a response to the total row count / whether more pages exist.                                                                     |
| `toErrorMessage`                                         | first error message | Turns a query failure into the `error` text.                                                                                          |
| `initialSort` / `initialFilters` / `initialQuickFilter`  | `[]` / `[]` / `''`  | The state `args` sees on first load.                                                                                                  |
| `initialPage`                                            | `1`                 | The first page, and the one `setSort`/`setFilters`/`setQuickFilter`/`setPageSize` reset to.                                           |
| `initialPageSize`                                        | `25`                | The first page size.                                                                                                                  |
| `sort` / `filters` / `page` / `pageSize` / `quickFilter` | internal signals    | Existing `WritableSignal`s to read and write instead - see [URL-backed table](#url-backed-table). The matching `initial*` is ignored. |
| `columns`                                                | -                   | The table's columns, to type the state's keys - see [Typed keys](#typed-keys). Not read at runtime.                                   |

For the legacy `V2QueryClient`, use **`tableRowsFromV2Query`** - the same config
and return shape, backed by the legacy `queryComputed` container. Both adapters
share one client-agnostic core (`createTableRowsSource`), so they stay in lockstep.

### URL-backed table

To keep the sort, page, page size and search in the URL, hand the fields of a
[`defineQueryForm`](/query/query-forms) to the adapter. It then reads and writes those signals instead
of its own, so a reload or a shared link restores the table, and a header click or a page-size change
lands in the URL:

```ts
export class UsersComponent {
  qf = defineQueryForm({
    fields: {
      sort: tableSortQueryField(),
      search: searchQueryField(),
      limit: queryField<number>({ defaultValue: 25 }),
      page: queryField<number>({ defaultValue: 1, isResetBy: ['sort', 'search', 'limit'] }),
    },
  }).observe();

  users = tableRowsFromQuery({
    queryCreator: getUsers,
    sort: this.qf.fields.sort().value,
    quickFilter: this.qf.fields.search().value,
    pageSize: this.qf.fields.limit().value,
    page: this.qf.fields.page().value,
    args: ({ sort, quickFilter, page, pageSize }) => ({
      queryParams: {
        sortBy: sort()[0]?.key,
        sortOrder: sort()[0]?.direction,
        q: quickFilter(),
        page: page(),
        limit: pageSize(),
      },
    }),
    toRows: (res) => res.items,
    toTotal: (res) => res.totalHits,
  });
}
```

```html
<et-table [rowsSource]="users" [columns]="COLUMNS" />
<et-page-size-select [pageSize]="users.pageSize()" (pageSizeChange)="users.setPageSize($event)" />
```

The setters still reset the page signal to `initialPage`, and the form's `isResetBy` resets it as well when
a field changes from anywhere else - a URL edit, a form control bound with `[formField]` - so the two never
disagree. Keep `initialPage` equal to the page field's default.

### Typed keys

`sort`, `filters` and the setters carry `string` keys by default. Pass the table's `columns` and they
carry the column keys instead, so a renamed column fails to compile instead of sending a stale key:

```ts
users = tableRowsFromQuery({
  queryCreator: getUsers,
  columns: this.COLUMNS,
  args: ({ sort, filters }) => ({
    queryParams: {
      sortBy: sort()[0]?.key, // 'name' | 'joined_at' | 'status'
      status: filterValues<Status>(filters(), 'status'), // Status[], no cast
    },
  }),
  toRows: (res) => res.items,
});
```

When the backend names a field differently from the column, set `sortKey` (or `filterKey`) on the
column. A bound `rowsSource` receives that key in `setSort` / `setFilters`, and the table maps the
source's `sort` / `filters` back to column keys; client sorting and the table's own `sort()` keep the
column key. Write it `sortKey: 'joined_at' as const` for the typed keys to include it - a plain string
widens every key to `string`. The adapter can only infer the keys from `columns`: TypeScript has no
partial type arguments, so an explicit `tableRowsFromQuery<typeof getUsers, User, typeof COLUMNS>(…)`
must name all three. A query form's `tableSortQueryField()` holds `string` keys, so leave `columns` out
when binding one.

### One binding instead of six

Binding the source itself, as above, wires the rest - rows, `loading`, `error`, and the table's own
sort/filter changes routed back through the source's setters - in place of `[data]`, `[sort]`,
`(sortChange)`, `[filters]`, `(filtersChange)` and `sortMode`.

`rowsSource` takes anything of the `TableRowsSource` shape, so both query adapters satisfy it
as they are and a hand-rolled object works too - the table never imports `@ethlete/query`.
Because such a source has already sorted and filtered on the server, `sortMode` and
`filterMode` default to `'server'` while one is bound; set either explicitly to override, and
read `resolvedSortMode()` / `resolvedFilterMode()` for what is actually in effect. The
source's `sort`/`filters` are mirrored into the table's own `sort()` / `filters()`, so
features, `state()` and the header keep a single read path.

A state signal and its setter are a **pair**. Publish both and the source owns the value;
publish only the setter and the table keeps its own `sort()` / `filters()` in step with
what it handed over, so a header still cycles through every direction. Publishing `sort`
without `setSort` (or `filters` without `setFilters`) leaves the matching control with
nothing to write to - the table names that in dev mode ([`ET3510`](/components/error-codes#table-et35xx))
rather than rendering a header that does nothing.

## Row expansion

Expansion is **opt-in**: import `TABLE_ROW_EXPANSION_IMPORTS` and put
`etTableRowExpansion` on the table. It prepends an expander column, and each row toggles a
**lazily-instantiated** full-width detail row rendered from the table's
`expandedRowTemplate`. Nest another `<et-table>` in that template for **sub-tables**. Set
`rowKey` so expansion state survives data changes.

The template stays a **table** input while everything else is a feature option, because
only the table knows the row type - that is what gives `let-order` below a type instead of
`any`. Bind the template with no feature and the table says so in dev mode rather than
silently rendering nothing.

| Option          | Default  | What it does                                                                                            |
| --------------- | -------- | ------------------------------------------------------------------------------------------------------- |
| `expanded`      | internal | `WritableSignal<Set<unknown>>` the expanded row keys are kept in - pass your own to drive or read them. |
| `expandableRow` | all rows | `(row: T) => boolean` gating which rows can expand.                                                     |
| `enabled`       | `true`   | Turn the feature off without removing the attribute.                                                    |

The detail row **grows open** - its grid track animates from `0fr` to `1fr` while the
content fades in, so the rows below glide down with it - and it does so only for the
row the user just toggled: a detail row that re-mounts because the rows changed
(paging, sorting, a refetch) appears instantly rather than replaying the reveal. The
animation is reduced-motion-aware. Note that an `fr` track re-resolves the table's
layout every frame, so a very long table on a slow device pays for the effect.

```ts
@Component({
  imports: [TABLE_IMPORTS, TABLE_ROW_EXPANSION_IMPORTS],
  template: `
    <et-table
      [data]="orders()"
      [columns]="COLUMNS"
      [rowKey]="orderId"
      [expandedRowTemplate]="detail"
      [etTableRowExpansion]="{ expanded: expanded }"
    >
      <ng-template #detail let-order>
        <!-- nest another table for a sub-table -->
        <et-table [data]="order.lines" [columns]="LINE_COLUMNS" />
      </ng-template>
    </et-table>
  `,
})
export class OrdersComponent {
  protected expanded = signal<Set<unknown>>(new Set());
}
```

A nested table needs no dedicated API - it is an ordinary `<et-table>` with its own
columns, `rowKey`, sorting and empty state. Put `etAutoSurface` on it so it paints one
elevation above the table it sits in; keep the `data` array's identity stable (look it
up, don't rebuild it per read) so the sub-table's derived state doesn't churn.

@example table/table-expandable-sub-table 460px

The `expanded` signal holds the open row keys, so you can drive or persist which rows are
open. `isExpanded(row)`, `canExpand(row)` and `toggle(row)` are on the feature - reach it
with `exportAs`:

```html
<et-table #expansion="etTableRowExpansion" [etTableRowExpansion]="{}" … />
<button (click)="expansion.toggle(row)">Toggle</button>
```

## Selection

Selection is **opt-in**: import `TABLE_SELECTION_IMPORTS` and put `etTableSelection` on
the table to add a checkbox column. Its header checkbox selects or clears every
selectable row (indeterminate when only some are). Pass your own signal as `selection`
and the feature writes the selected row keys into it - set the table's `rowKey` so a
selection survives sorting, filtering and data changes.

```ts
protected selected = signal<Set<unknown>>(new Set());
```

```html
<et-table [data]="users()" [columns]="COLUMNS" [rowKey]="userId" [etTableSelection]="{ selection: selected }" />
```

| `etTableSelection` option | Default  | Description                                                           |
| ------------------------- | -------- | --------------------------------------------------------------------- |
| `selection`               | internal | The `WritableSignal<Set<unknown>>` the selected row keys live in.     |
| `selectableRow`           | all rows | `(row: T) => boolean` gating which rows can be selected.              |
| `side`                    | `start`  | Which inline edge the checkbox column sits at - `'start'` or `'end'`. |

`side: 'end'` puts the checkbox column after the data columns, where it ends every row. With
[`etTableStickyColumns`](#sticky-columns-footer) on it is pinned to that edge and stays put while the
table scrolls sideways - a column moved there is one meant to stay reachable, so it does not
wait for a data column to be pinned the way the leading utility columns do.

Its two accessible labels (`selectAllRows`, `selectRow`) come from the table's
[label set](#localization).

On the feature instance (reachable with `#sel="etTableSelection"`): `isSelected(row)`,
`setSelected(row, checked)`, `toggleAll()`,
and the `selectedRows()` / `isAllSelected()` / `isPartiallySelected()` signals.
Select-all and the "all/some" state consider only the rows currently in view (after
filtering), while `selection` keeps keys for filtered-out rows.

## Row navigation

A list of entities is usually a list of links, so reach for
[row links](#row-links) first: `rowLink` gives every row a real `<a href>`. Use
[`rowInteractive`](#row-clicks) for a row whose click is an action rather than a
destination.

### Row links

`rowLink` says where a row goes, and the table renders **one real anchor per row**,
stretched over the whole row:

```html
<et-table [data]="orders()" [columns]="COLUMNS" [rowLink]="orderLink" etTableRowRouterLink />
```

```ts
protected orderLink = (order: Order) => ['/orders', order.id];
```

@example table/table-row-links 420px

Because it is a genuine link, the browser's own behaviour comes for free - and none of it can
be had from a click handler:

- middle click, and Ctrl/Cmd-click, to open the row in a new tab,
- "Open in new tab" and "Copy link address" from the context menu,
- a crawlable `href`, and a status-bar preview on hover.

**The link's name.** The link is named by one cell of its row. `rowLinkLabel: true` on a column picks
that column; without it, the link is named by the first cell with text, so an image-only cell (an avatar
or a logo) is skipped instead of being announced as "Image of ...":

```ts
const COLUMNS = {
  avatar: { header: '', value: (user) => user.avatarUrl },
  name: { header: 'Name', value: (user) => user.name, rowLinkLabel: true },
} satisfies TableColumns<User>;
```

A column marked `interactive` never names the link.

The callback answers with one of four things:

| Answer                     | What happens                                                                                          |
| -------------------------- | ----------------------------------------------------------------------------------------------------- |
| a string                   | Rendered as the `href` and followed by the browser - an external URL, or an app without routing.      |
| an array (router commands) | Resolved and navigated by `etTableRowRouterLink`; needs that feature, else the table throws `ET3509`. |
| an object                  | `{ commands, queryParams?, fragment?, title? }` or `{ href, title? }` - see below.                    |
| `null` / nothing           | That row links nowhere and stays a plain row.                                                         |

The object forms mirror `routerLink`. `title` becomes the anchor's `title` attribute, and the
`commands` form takes `queryParams` and `fragment`, which land in both the `href` and the navigation:

```ts
protected orderLink = (order: Order) => ({
  commands: ['/orders', order.id],
  queryParams: { tab: 'items' },
  fragment: 'summary',
  title: `Open order ${order.id}`,
});
```

An object with `href` cannot also carry `commands`, `queryParams` or `fragment` - it does not compile.

**In-app navigation needs the feature.** Import `TABLE_ROW_ROUTER_LINK_IMPORTS` and add
`etTableRowRouterLink`: it turns the commands into the `href` and routes a plain left click
through the router, while leaving a modified click to the browser. Without it the base table
depends on no router at all, which is why it is a feature and not built in.

#### Cells that keep their own clicks

The link covers the row, so anything else that must be clickable has to sit above it. The
table does that for the [selection](#selection) and [expander](#row-expansion) cells; a column
of your own says so with `interactive: true`:

```ts
actions: { header: '', value: (o) => o, interactive: true, align: 'end', width: '120px' },
```

The anchor takes its accessible name from the **first visible column that isn't `interactive`** -
so that column should be the one a reader identifies the row by, which the leftmost usually is.
An `interactive` column is never picked for it.

The link covers the row whichever columns are [pinned](#sticky-columns-footer): the anchor is a
child of the row box rather than of a cell, so a pinned cell - which is `position: sticky`, and
would otherwise be the anchor's containing block - cannot shrink the hit area to its own column.

#### Keyboard and assistive tech

The row is **one** stop in the tab order and **one** link in the accessibility tree: the anchor
is it, and a linked row is never itself focusable (even with `rowInteractive` set). `role="row"`
stays on the row and `role="cell"` (`gridcell` under keyboard navigation) on its cells, so the
table semantics are unchanged.

With [`etTableKeyboardNav`](#keyboard-navigation) the link behaves like any other control in a
cell: `Enter` drills into it from the focused cell, `Escape` comes back out. Clicking a row
lands the focus on the link for the same reason.

Text selection inside a linked row is not possible - a stretched link takes the drag. Mark the
columns whose text has to be selectable `interactive: true`.

### Row clicks

Set `rowInteractive` to make whole rows respond to clicks: rows get a pointer
affordance and emit `(rowClick)` with the row. The table performs **no** navigation
itself - you wire it, keeping the SDK action-agnostic:

```html
<et-table [data]="orders()" [columns]="COLUMNS" [rowInteractive]="true" (rowClick)="open($event)" />
```

```ts
open(order: Order) {
  this.router.navigate(['/orders', order.id]);
}
```

Clicks that land on interactive cell content - a `<button>`, `<a>`, `<input>`,
`<select>`, a menu trigger, or the selection/expander cells - are ignored (detected
by walking `event.composedPath()`), so in-row controls and the row's own checkbox
keep working without also triggering navigation. Interactive rows are keyboard
focusable and activate on Enter/Space.

A row that _navigates_ belongs to [`rowLink`](#row-links) instead: a real link is better for
SEO, for the keyboard and for assistive tech, and it is what makes middle click work. Keep
`(rowClick)` for a row whose click is an action - opening an overlay, selecting a record.

The two compose: on a linked row, a click that went through the link emits no `(rowClick)`, so
`rowInteractive` still catches clicks on the cells the link stays out of.

## Sticky header

The table is its own scroll container, so you don't wrap it - just give it a
bounded height and the header row stays pinned (`position: sticky`) while the body
scrolls:

```html
<et-table [data]="rows()" [columns]="COLUMNS" [style.block-size.px]="320" />
```

### On a page that scrolls instead

A list that fills a page is often better left unbounded: the table grows to its rows and the
document scrolls, so there is no box within a box and no second scrollbar. The header then leaves
with the page - a bounded height is what its `position: sticky` pins against, and the table has
none.

`etTablePageStickyHeader` pins it to the viewport instead. It renders the header outside the body's
horizontal scroller, keeps both grids on the same resolved column tracks, and stops the header at the
end of the table:

```html
<et-table [data]="rows()" [columns]="COLUMNS" etTablePageStickyHeader />
```

Horizontal scrolling keeps the header aligned with the body, including pinned columns. Grouped
headers, column menus, resize grips, reordering, drag scrolling, and keyboard navigation continue to
work in this layout.

Set `--et-table-sticky-header-offset` to stop it lower than the top of the viewport - under a page
header or a toolbar that is pinned there itself:

```css
.my-list-table {
  --et-table-sticky-header-offset: 6.4rem;
}
```

The feature's `offset` option sets the same property in px: `[etTablePageStickyHeader]="{ offset: 64 }"`.

Not for a bounded table: one with a height of its own already pins its header, and
[virtualization](#virtualization) needs that bounded height to work at all.

## Drag to scroll

A wide table is reachable by the scrollbar and by a horizontal wheel, and a mouse user has
neither close to hand. `etTableDragScroll` adds the third way: press anywhere in the table
and drag, and it pans.

```html
<et-table [data]="rows()" [columns]="COLUMNS" etTableDragScroll />
```

A press that does not travel is still a click, so rows, row links and header controls behave
exactly as they did. A press that becomes a drag swallows the click it would have ended on, so
panning off a row link does not also follow it. Dragging inside a text field selects text as
usual, and a touch pointer keeps the browser's own scrolling - the feature only takes over for
a mouse or a pen.

## Sticky columns & footer

Pinning is **opt-in**: import `TABLE_STICKY_COLUMNS_IMPORTS` and put `etTableStickyColumns`
on the table. Columns then pin to an edge with `sticky: 'start' | 'end'` and stay put while
the table scrolls horizontally. A pinned column renders in its edge's block - the start pins
first, the end pins last, each block in column order - whatever its place in the column order;
give pinned columns explicit widths so the table has something to scroll.

The offsets are **measured**, not declared - each pinned column stacks after the ones before
it - so the feature re-measures the header cells after a render in which the table or a
column was resized or the rows changed, which keeps a content-sized (`'auto'`) pinned column's
neighbours in place when new data widens it.
That is why it is a feature rather than part of the base: a table that pins nothing runs none
of that on resize. Without it a `sticky` column simply renders unpinned, and `enabled: false`
turns pinning off at runtime.

### Pinning at runtime

A user can pin a column too. `pinColumn(key, 'start' | 'end' | null)` pins a column to an
edge or unpins it - a column that declares `sticky` included - and `columnPin(key)` reads the
edge in effect. The [column menu](#column-menu) offers the same as **Pin to start**, **Pin to
end** and **Unpin** once `etTableStickyColumns` is on the table:

```html
<et-table #table [data]="rows()" [columns]="COLUMNS" etTableStickyColumns etTableColumnMenu />

<button (click)="table.pinColumn('email', 'start')" type="button">Pin email</button>
```

@example table/table-pin-columns-at-runtime 420px

Unpinned, a column goes back to its place in the column order, which pinning never changes.
The pins travel in [`state()`](#table-state) as the `pinning` feature slice - only the ones
that differ from the declaration - so a stored or linked setup restores them. `pinColumn`
throws `ET3511` in dev on a table without `etTableStickyColumns`; `canPinColumns()` says whether
one is live.

On a viewport too narrow for the pinned columns to leave room - where they would
otherwise cover the whole width and horizontal scrolling would reveal nothing -
pinning is **automatically suspended** and every column scrolls normally. It
resumes once there's room again, so the same table works on desktop and mobile
without a breakpoint of your own.

A pinned column casts a **shadow at its inner edge** - the boundary rows disappear
under - so it is obvious where the pinned part ends and the scrolling part begins. Two pinned
columns at the same edge cast one shadow, at the boundary of the pair, not one each. An
edge with nothing pinned gets a **soft gradient** instead, on the same boundary and for
the same reason; the two are never drawn together, since two marks on one boundary read
as a smear. Size the gradient with `--et-table-scroll-fade-size` (`28px`) and recolour it
with `--et-table-scroll-fade-color`; the shadow takes `--et-table-pin-shadow-color`, which is
the same mark the sticky header and the footer bar cast. By default all three mix the surface's
own `--et-surface-tint`, so they darken a light table and lighten a dark one.

On `cards` the mark stays beside a pinned cell and never reaches the gaps above and below it,
so the cards keep their ends.

A table with a bounded height marks its other two edges the same way: while rows are
passing under the sticky header, or under the footer bar, that bar casts a shadow. A row
cut off mid-height reads as a row behind a bar rather than as a broken one - which matters
most on `cards`, where the cut goes straight through a card.

Each axis also takes a colour of its own - `--et-table-pin-shadow-color-inline` for a pinned
column's edge, `--et-table-pin-shadow-color-block` for the two bars - and both fall back to
`--et-table-pin-shadow-color`. Take the inline one to `transparent` where your own design
draws a rule at that edge: a shadow beside a rule reads as a second border.

```ts
@Component({
  imports: [TABLE_IMPORTS, TABLE_STICKY_COLUMNS_IMPORTS],
  template: `<et-table [data]="users()" [columns]="COLUMNS" etTableStickyColumns />`,
})
export class UsersComponent {
  protected readonly COLUMNS = {
    name: { header: 'Name', value: (user) => user.name, width: '220px', sticky: 'start' },
    email: { header: 'Email', value: (user) => user.email, width: '280px' },
    actions: { header: '', value: (user) => user, width: '96px', sticky: 'end' },
  } satisfies TableColumns<User>;
}
```

An `etTableFooterCell` template adds a **summary row pinned to the bottom** of the
scroll viewport. Its context is the rendered rows, so it can aggregate:

```ts
@Component({
  imports: [TABLE_IMPORTS],
  template: `
    <et-table [data]="orders()" [columns]="COLUMNS" [style.block-size.rem]="24">
      <ng-template [etTableFooterCell]="COLUMNS.id" let-rows>{{ rows.length }} orders</ng-template>
      <ng-template [etTableFooterCell]="COLUMNS.total" let-rows>{{ sum(rows) | currency }}</ng-template>
    </et-table>
  `,
})
export class OrdersComponent {
  protected readonly COLUMNS = {
    id: { header: 'Order', value: (order) => order.id },
    total: { header: 'Total', value: (order) => order.total, align: 'end' },
  } satisfies TableColumns<Order>;
}
```

Any column with a footer template shows the footer row; columns without one render an
empty footer cell. Both work with the other features - a pinned column's footer
cell is pinned in both directions.

## Pagination & page size

For controls that span the whole table - a paginator, a page-size picker - project
them into the **`[etTableFooter]` slot**. It renders a full-width bar below the grid,
pinned to the bottom of the table's scroll viewport (and only appears when you
actually project something). The table bakes in **no** pager; you drop in
[`<et-pagination>`](/components/pagination) and an
[`<et-page-size-select>`](/components/pagination#page-size) and wire them to your data source.

With the `tableRowsFromQuery` adapter, bind the paginator's `page` / `(pageChange)`
to the adapter's `page` / `setPage`, and the page-size select to its `pageSize` / `setPageSize`. The
`args` builder reads `pageSize()` for the query's `limit`, and a new page size resets the page, so a
reader on page 9 who switches to 100 rows does not ask for a page past the end:

```ts
@Component({
  imports: [TABLE_IMPORTS, PAGINATION_IMPORTS, PAGE_SIZE_SELECT_IMPORTS],
  template: `
    <et-table [rowsSource]="rows" [columns]="COLUMNS" [style.block-size.rem]="32">
      <div class="flex flex-wrap items-center justify-end gap-3" etTableFooter>
        <et-page-size-select [pageSize]="rows.pageSize()" (pageSizeChange)="rows.setPageSize($event)" size="sm" />
        <et-pagination
          [page]="rows.page()"
          [totalPages]="totalPages()"
          [totalItems]="rows.total()"
          [pageSize]="rows.pageSize()"
          (pageChange)="rows.setPage($event)"
          compact
        />
      </div>
    </et-table>
  `,
})
export class UsersComponent {
  rows = tableRowsFromQuery({
    queryCreator: getUsers,
    args: ({ page, pageSize }) => ({ queryParams: { page: page(), limit: pageSize() } }),
    toRows: (res) => res.items,
    toTotal: (res) => res.totalHits,
  });
  totalPages = computed(() => Math.ceil((this.rows.total() ?? 0) / this.rows.pageSize()));
}
```

The slot is layout-only, so its arrangement is yours: the example above is a
right-aligned Material-style row with the "Items per page" select beside the paginator. In a table with a bounded
`block-size`, the bar sits at the bottom of the box even when the rows don't fill it. With `compact` the paginator renders as a
range readout plus previous/next chevrons that sit inline and hold their position
across page changes. For its other options (links mode, paged SEO, jump-to-page,
the width-driven auto-collapse) and the page-size select, see the [pagination guide](/components/pagination).

## Empty state

When `data` is empty the table renders a single full-width row carrying the `empty`
label. It is centred on the **scroll viewport**, not on the columns, and stays there while the
table scrolls sideways - a message centred on the tracks of a wide table sits half a scroll
extent away from the reader. The error state works the same way. Replace either with structure -
a template (which gets the row list) or projected content:

```html
<et-table [data]="rows()" [columns]="COLUMNS" [emptyTemplate]="nothing">
  <ng-template #nothing>
    No results - <button (click)="clearFilters()" et-button variant="transparent">clear the filters</button>
  </ng-template>
</et-table>

<!-- or, without a template ref -->
<et-table [data]="rows()" [columns]="COLUMNS">
  <div etTableEmpty>No results - try adjusting your filters.</div>
</et-table>
```

Just changing the wording? That is the `empty` [label](#localization), not a template.

An [`<et-empty-state>`](/components/empty-state) fills the cell with the app's usual empty layout
(import `EMPTY_STATE_IMPORTS`):

```html
<et-table [data]="rows()" [columns]="COLUMNS" [emptyTemplate]="nothing">
  <ng-template #nothing>
    <et-empty-state heading="No users" description="Nobody matches these filters.">
      <button (click)="clearFilters()" et-button etEmptyStateAction type="button">Clear filters</button>
    </et-empty-state>
  </ng-template>
</et-table>
```

## Loading & error states

`loading` and `error` take a query's own signals as they are, so a fetched table needs
two bindings and no wrapper:

```html
<et-table [data]="src.rows()" [columns]="COLUMNS" [loading]="src.loading()" [error]="src.error()" />
```

**`loading` renders differently depending on whether there is anything to show.** Over rows
that are already on screen it leaves them alone and runs an **indeterminate bar under the
header**: that is the state a paged or refetching table is in most of the time, and blanking
the body there costs the user their place for nothing. With no rows yet the body is left to
whatever draws a loading state - `etTableSkeleton` fills it with **placeholder rows**, one bone
per column, so the layout doesn't jump when the data lands. Either way the host carries
`aria-busy`, and the placeholder rows are `aria-hidden`.

The bar itself waits ~200ms before it appears and then stays ~300ms
([`signalDeferredLoading`](/core/signal-utils#deferred-loading)), so a page that arrives quickly leaves
nothing behind but the new rows. `aria-busy` is not deferred - it reports the request from the first
moment. Placeholder rows are not deferred either: they are what holds the layout still, so they have to
be there from the first frame.

Placeholders are **opt-in** because they carry the [skeleton](/components/skeleton) component:
import `TABLE_SKELETON_IMPORTS` and put `etTableSkeleton` on the table. Its `rows` option
(default `5`) sets how many to draw, and `enabled` turns it off at runtime. Without it a first
load leaves the body blank rather than showing a misleading empty state - the busy bar and
`aria-busy` are part of the base either way.

```html
<et-table [data]="src.rows()" [columns]="COLUMNS" [loading]="src.loading()" etTableSkeleton />
```

@example table/table-loading 360px

**Matching a row's real height.** Placeholder rows exist to keep the layout still, so they have
to be as tall as the rows they stand in for. Two things get that right:

- The feature **remembers the height of a real row** and hands it to later placeholder rows, so a
  refetch or a page change keeps the table exactly as tall as the data the user was just looking at.
- For the **first** load there is nothing to measure, so a column whose cells are taller than a line
  of text - a chip, an avatar, a button - says what its placeholder looks like with
  `etTableCellSkeleton`:

```html
<et-table [data]="rows()" [columns]="COLUMNS" [loading]="loading()" etTableSkeleton>
  <ng-template [etTableCell]="COLUMNS.role" let-value>
    <et-chip>{{ value }}</et-chip>
  </ng-template>

  <!-- the same cell while loading: the chip's own height and pill radius -->
  <ng-template [etTableCellSkeleton]="COLUMNS.role">
    <et-skeleton-item
      [style.inline-size.px]="64"
      [style.block-size.px]="24"
      [style.--et-skeleton-radius.px]="999"
      shape="rect"
    />
  </ng-template>
</et-table>
```

`let-index` is the placeholder row's index and `let-width` the width the default bone would have
used, so a custom shape can stay in the same rhythm. Columns without one keep the default
line-of-text bone (`<et-skeleton-item shape="text">` from the
[Skeleton](/components/skeleton) component), whose widths cycle so a block of them reads as text.

**`error` replaces the body.** Anything but `null`, `undefined` or `false` counts (an
`HttpErrorResponse`, a message, `true`), and it outranks `loading` - stale rows sitting under an unreported
failure are worse than an honest empty table. The `error` [label](#localization) is the
default text; for anything more use `errorTemplate` (it gets the error value) or project
`[etTableError]`:

```html
<et-table [data]="src.rows()" [columns]="COLUMNS" [error]="src.error()" [errorTemplate]="failure">
  <ng-template #failure let-error>
    {{ error.message }}
    <button (click)="src.refetch()" et-button size="sm" type="button">Retry</button>
  </ng-template>
</et-table>
```

@example table/table-errored 300px

For the app's standard failure panel - status heading, message or violation list, and a retry
that re-executes the query - put an [`<et-query-error>`](/components/query-error) in the template
(import `QUERY_ERROR_IMPORTS`). The template's `error` is typed `unknown`, so bind the query's own
`error()`, which is what `et-query-error` expects:

```html
<et-table
  [data]="usersQuery.response()?.items ?? []"
  [columns]="COLUMNS"
  [loading]="usersQuery.loading()"
  [error]="usersQuery.error()"
  [errorTemplate]="failure"
>
  <ng-template #failure>
    <et-query-error [error]="usersQuery.error()" [query]="usersQuery" />
  </ng-template>
</et-table>
```

The error mark takes the app's **error color theme** (the one registered with
`type: 'error'`). A table in an app that registers none still renders - the mark just
stays on the surface's own color rather than throwing.

### Per-cell states

A cell can be busy or failed on its own - an inline edit saving, one field rejected by the
server. `cellState` is called per rendered cell and returns `'loading'`, `'error'`, or
nothing. Both mark the cell with `data-state` for styling; `'error'` also keeps the value and
draws a mark next to it. The rest of the row stays live.

`'loading'` swaps that cell's value for a bone **when `etTableSkeleton` is on the table** - the
bone is the [skeleton](/components/skeleton) component, so it ships with that feature rather
than with every table. Without it the value stays put and `data-state="loading"` carries the cue
on its own.

```ts
protected cellState = (row: User, key: string) =>
  this.saving().get(row.id) === key ? 'loading' : this.failed().get(row.id) === key ? 'error' : null;
```

```html
<et-table [data]="users()" [columns]="COLUMNS" [cellState]="cellState" etTableSkeleton />
```

Return `{ state: 'error', message }` and the message rides along on the mark - as its accessible
name (`aria-label`) in the base table, and as a real tooltip once
`TABLE_CELL_ERROR_TOOLTIP_IMPORTS` / `etTableCellErrorTooltip` is on the table. That is a
separate feature because a tooltip means the overlay runtime, which no table should pay for to
render a list; its mark is stamped only into cells that are actually failing.

`cellState` is resolved once per rendered cell (with the rest of the render model), not per
binding - but keep it a lookup rather than a search. An errored cell also carries
`data-state="error"`, which an app can style further.

@example table/table-cell-states 360px

### Show a column from a breakpoint

`visibleFrom` renders a column only at that breakpoint and above. Below it the column is left out of the
header, the cells, the footer, the [column chooser](#column-chooser) and a `'visible'` [CSV export](#csv-export):

```ts
role: { header: 'Role', value: (user) => user.role, visibleFrom: 'md' },
```

It is a separate layer from the user's hidden columns and never writes into them, so a column a user hid
stays hidden after the viewport crosses the breakpoint, and one they revealed reappears.

## Column visibility & reordering

Drag-to-reorder is **opt-in**: import `TABLE_REORDER_IMPORTS` and put
`etTableReorder` on the table to let users **drag column headers** sideways.
A floating ghost of the header follows the pointer, and the columns **slide into the
order they would take on release** - the table itself is the preview, so nothing is
drawn over (or past) its panel. Dropping commits that order with no visual jump,
because the columns are already sitting where it puts them. Reduced-motion drops the
sliding, not the preview. It's pure column-order state - no DOM surgery, since the
grid re-lays-out from the order. A gesture the browser takes away mid-drag - a system
gesture, an incoming call, the tab going to the background - slides back to the resting
order instead of committing; a cancelled column resize likewise leaves the column as it
was grabbed - a column that carried no width override keeps none, so it stays flexible.

```html
<et-table [data]="rows()" [columns]="COLUMNS" etTableReorder />
```

On **touch**, a **long press** (about 400 ms) on a header starts the reorder: the
ghost appears while the finger is still down, and from then on the gesture drags the
column instead of scrolling. A finger that moves or lifts sooner is left to the
browser, so a quick swipe across the header still scrolls the table. Mouse and pen
drags start as soon as the pointer moves. A press on a control inside the header (the
filter or column-menu button) never starts a reorder.

[Pinned columns](#sticky-columns-footer) are excluded from dragging - they anchor
to an edge, so moving one into the scrolling middle would strand the layout -
though `moveColumn` can still reposition anything programmatically.

Column **order and visibility** are also fully programmatic, so you can build a
"columns" chooser with the [menu](/components/menu):

| Method / signal                  | Description                                                                                     |
| -------------------------------- | ----------------------------------------------------------------------------------------------- |
| `moveColumn(key, toIndex)`       | Move a column within the order.                                                                 |
| `allColumns()`                   | Every declared column in order, **hidden ones included**.                                       |
| `availableColumns()`             | The columns whose `visibleFrom` breakpoint is met, hidden ones included - what a chooser lists. |
| `visibleColumns()`               | Only the shown ones, in order.                                                                  |
| `hiddenColumnKeys()`             | The keys of the hidden columns, in declared order.                                              |
| `isColumnVisible(key)`           | Whether a column is shown.                                                                      |
| `setColumnVisible(key, visible)` | Show/hide a column.                                                                             |
| `toggleColumnVisibility(key)`    | Flip a column's visibility.                                                                     |
| `showAllColumns()`               | Show every hidden column again.                                                                 |

::: tip Bringing a hidden column back
The [column chooser](#column-chooser) already does this. Without it, nothing in the
table's own chrome lists a column that isn't rendered, so expose `availableColumns()` + `toggleColumnVisibility()` yourself (or a "Show all columns"
action calling `showAllColumns()`) - otherwise a user can strand a hidden column until
the page reloads.
:::

```html
<!-- a columns chooser: every column, checked when visible -->
<et-menu>
  <et-menu-checkbox-group>
    @for (column of table.availableColumns(); track column.key) {
    <et-menu-checkbox-item
      [value]="column.key"
      [checked]="table.isColumnVisible(column.key)"
      (activate)="table.toggleColumnVisibility(column.key)"
    >
      {{ column.header }}
    </et-menu-checkbox-item>
    }
  </et-menu-checkbox-group>
  <et-menu-separator />
  <button (activate)="table.showAllColumns()" et-menu-item type="button">Show all columns</button>
</et-menu>
```

Both order and visibility are captured by [`state()`](#table-state) and restored
by `restoreState()`.

## Resizable columns

Resizing is **opt-in**: import `TABLE_RESIZE_IMPORTS` and put `etTableResize` on the
table, and each header grows a grip on its trailing edge. Drag it to resize
the column; **double-click** it to reset that column to its default width. The grip is
hidden while only one column is visible - a lone column already spans the table, so
there is nothing for it to trade width with.

```html
<et-table [data]="rows()" [columns]="COLUMNS" etTableResize />
```

Resized widths are pixel overrides on top of each column's declared `width` (or the
default `minmax(96px, 1fr)` track), clamped between the column's `minWidth` and the table's
own width (a column can't be dragged wider than the viewport). They're captured by
[`state()`](#table-state) as `TableColumnState.width` and restored by
`restoreState()`, so a user's column widths persist alongside order, visibility,
sort and filters. Resizing **composes with reordering** - the grip is its own drag
handle that swallows its pointer gesture, so grabbing it resizes instead of starting
a header reorder, and because widths are keyed by column they travel with a column
when it's moved. On touch pointers the grip's hit area widens so it's grabbable with
a finger.

The grip is also a keyboard control: a focusable `role="separator"` (the
[window splitter](https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/) pattern) with its
own Tab stop after the header's other controls, named by the `resizeColumn` label
(`Resize Name`). `aria-valuenow`, `aria-valuemin` and `aria-valuemax` carry the column's width
and its range in px. A key press takes the same path as a drag, so the width lands in
`state()` the same way.

| Key                   | Does                                               |
| --------------------- | -------------------------------------------------- |
| `→` / `←`             | widen / narrow the column by 10px (swapped in RTL) |
| `Shift+→` / `Shift+←` | the same by 50px                                   |
| `Home` / `End`        | the column's `minWidth` / the table's own width    |

## Virtualization

For long lists, import `TABLE_VIRTUAL_SCROLL_IMPORTS` and drop
`etTableVirtualScroll` on the table: only the rows near the viewport render -
a few dozen `<div role="row">`s stay in the DOM no matter how many rows `data` holds,
with block-padding spacers standing in for the rest so the scrollbar still reflects the
full count.
Screen readers get the full count too: while a window is active the table carries
`aria-rowcount` and every rendered row (detail rows included) its true `aria-rowindex`.

As always, the table is its own scroll container - give it a bounded height so the
window has a viewport to track:

```html
<et-table [data]="rows()" [columns]="COLUMNS" [style.block-size.rem]="24" etTableVirtualScroll />
```

@example table/table-virtualized 440px

The sticky header pins to the table's own scroll container, so it keeps working.
Row heights are measured from a rendered row and assumed uniform; set the feature's
`estimateRowHeight` (default `48`) close to your real row height for the steadiest first
paint, and raise `overscan` (default `6`) if fast scrolling reveals blank rows before they
render - both options on the directive:

```html
<et-table [etTableVirtualScroll]="{ estimateRowHeight: 52, overscan: 10 }" … />
```

Virtualization composes with [row expansion](#row-expansion) - expanded rows
render within the window as you scroll to them. The window measures each open
detail row and keeps its height in the spacers once its row scrolls out, so the
view holds still. A row expanded while far outside the window is counted at the
average measured detail height until it first renders.

## CSV export

Import `TABLE_CSV_EXPORT_IMPORTS`, put `etTableCsvExport` on the table and call `export()`
from a button of your own - the feature renders no UI, so the button is yours to place,
label and translate:

```ts
@Component({
  imports: [TABLE_IMPORTS, TABLE_CSV_EXPORT_IMPORTS, BUTTON_IMPORTS],
  template: `
    <et-table [data]="people()" [columns]="COLUMNS" [etTableCsvExport]="{ filename: 'people.csv' }" #csv="etTableCsvExport" />

    <button et-button (click)="csv.export()">Export CSV</button>
  `,
})
```

By default it writes the **visible columns in their displayed order** - so hiding a column
in the [chooser](#column-chooser) or [dragging one](#column-visibility-reordering) changes
the file - and the table's **own rows**, client-filtered and sorted. What is off screen
because of [virtualization](#virtualization) is still written; virtualization only decides
what renders.

@example table/table-csv-export 520px

### What each cell says

A cell's text comes from the column's `value` accessor. A column whose cell is an
[`etTableCell` template](#custom-cells) needs an **`exportValue`** - a template renders DOM,
which has no text form to serialize - as does a column whose `value` isn't a primitive:

```ts
protected readonly COLUMNS = {
  name: { header: 'Name', value: (person) => person.name },
  // rendered as a chip; the file gets the plain label
  role: { header: 'Role', value: (person) => person.role, exportValue: (person) => person.role },
  // several fields joined into one column
  tags: { header: 'Tags', value: (person) => person.tags, exportValue: (person) => person.tags.join(' | ') },
} satisfies TableColumns<Person>;
```

`exportValue` returns a `string | number | boolean | Date | null | undefined`. Dates are
written as ISO 8601 (the only form that survives a spreadsheet's locale) and nullish
becomes an empty field rather than the text `null` - a column that declares `exportValue`
is exported by it alone, so an empty cell never falls back to a non-primitive `value`. A column
without `exportValue` whose `value` returns an object, a list or a function throws
[`ET3513`](/components/error-codes#table-et35xx) in dev mode rather than write `[object Object]`.

### Options

Pass them on the directive, or per call - `export(overrides)` wins over the bound config,
so one directive can serve both an "export everything" and an "export the selection"
button:

```html
<button (click)="csv.export({ rows: selection.selectedRows(), filename: 'selection.csv' })" et-button>
  Export selection
</button>
```

| Option         | Type                             | Default       | What it does                                                                                                          |
| -------------- | -------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------- |
| `columns`      | `'visible' \| 'all' \| string[]` | `'visible'`   | `'all'` adds hidden columns; a key list writes exactly those, in the order given                                      |
| `rows`         | `readonly T[]` \| a **provider** | table's rows  | Any list - a [selection](#selection) - or a function fetching them, see [below](#exporting-more-than-the-loaded-page) |
| `file`         | query \| promise \| observable   | -             | A CSV the **server** built - see [below](#exporting-more-than-the-loaded-page)                                        |
| `partial`      | `boolean`                        | `false`       | Write only the loaded page, on purpose - see [below](#exporting-more-than-the-loaded-page)                            |
| `header`       | `boolean`                        | `true`        | Write the header row of column labels                                                                                 |
| `delimiter`    | `string`                         | `','`         | Use `';'` for locales where Excel expects it                                                                          |
| `bom`          | `boolean \| 'auto'`              | `'auto'`      | UTF-8 BOM - see below                                                                                                 |
| `formulaGuard` | `boolean`                        | `true`        | See below                                                                                                             |
| `filename`     | `string`                         | `'table.csv'` | `.csv` is appended when missing                                                                                       |

### The BOM

A UTF-8 BOM is what tells **Excel** the file is UTF-8. Without one Excel reads a CSV in the
system's legacy code page, and `Jürgen` arrives as `JÃ¼rgen`. The catch is that not every
reader strips the marker: a text editor on the wrong encoding, most hand-rolled CSV parsers -
and Google Sheets - surface it as a literal `ï»¿` glued to the first header cell.

So the default is `'auto'`: the BOM is written **only when the file actually contains a
non-ASCII character**, which is the only case where it changes anything. A pure-ASCII CSV
reads identically with or without one, so it simply doesn't get it - no stray `ï»¿`, in any
reader. Pass `bom: true` or `bom: false` to force it.

One residue worth knowing: a file that _does_ carry non-ASCII text still gets the BOM, so
opening that one in Google Sheets shows `ï»¿` on the first header. Sheets assumes UTF-8
anyway and never needed the marker - if your exports are headed there rather than to Excel,
set `bom: false` on the directive and be done with it.

`tableToCsv()` never adds a BOM: it hands back a string, and how that gets encoded is the
caller's business.

`formulaGuard` prefixes a field whose text starts with `=`, `+`, `-` or `@` (also after
leading whitespace), a tab or a carriage return with a `'`, so the spreadsheet shows it instead of running it. This is CSV
injection: without it, a row someone else authored can execute when a colleague opens the
file. Numbers, booleans and dates are never touched, and neither is a string that is simply
a number (`-5`), so ordinary exports are unaffected.

### Without the directive

`injectTableCsvExport()` is the same thing from TypeScript - call it once in a field
initializer, then from anywhere:

```ts
private exportCsv = injectTableCsvExport();
protected table = viewChild.required(TableComponent);

protected download() {
  // Nothing is written until you subscribe - see below.
  this.exportCsv(this.table(), { columns: 'all', delimiter: ';' }).subscribe();
}
```

`tableToCsv(table, options)` builds the same file as a string without downloading it - for
uploading it, putting it on the clipboard, or asserting on it in a test. Both are pure of
any table dependency: they read the table through its columns and rows, so a test can pass
a plain object.

One boundary worth stating outright: **Excel's own `.xlsx` is not supported** - this writes
CSV, and nothing else.

### Exporting more than the loaded page

A **server-paginated** table only ever holds the current page. An export that says nothing
would write page 3 of 200 as if it were the data - a plausible, wrong file, which is worse
than an error. So when the table's [`rowsSource`](#server-side-rows-query) reports a
`total`, the export checks it and throws **`ET3506`** in dev mode rather than write it.
Production stays silent and writes the page.

@example table/table-csv-export-beyond-the-page 480px

There are three honest answers, in the order they matter in practice.

**1. The server built the file.** Backends usually grow a `GET /people/export?filters=…`
that returns the whole dataset as `text/csv`, and it is the best answer: nothing is
serialized client-side, and the server already has the query. Pass it as `file` - an
`@ethlete/query` query, a promise, or an observable resolving to a `Blob` or a string:

```html
<button [disabled]="csv.exporting()" (click)="exportAll()" et-button>Export everything</button>
```

```ts
protected exportQuery = createQuery(…);
protected csv = viewChild.required(TableCsvExportDirective);

protected exportAll() {
  // The query is *followed*, never executed - trigger it yourself, as you would anywhere else.
  this.exportQuery.execute({ args: { queryParams: this.filters() } });
  this.csv().export({ file: this.exportQuery, filename: 'people.csv' });
}
```

The file is saved exactly as it came: the server chose the columns, the delimiter and the
encoding, so this side adds no BOM and applies no options. Passing `file` together with
`rows`, `columns`, `header`, `delimiter`, `formulaGuard` or `bom` **in the same call** is a
dev-mode error (`ET3507`) rather than a silently ignored option. Options bound on the
directive are not part of that: `file` and the options that build a file are exclusive, so
whichever of the two a call asks for drops the other from the config - a directive with
`bom: false` on it still serves an `export({ file })` button.

**2. Walk the pages.** Without such an endpoint, `tableCsvRowsFromPages` fetches every page
in order and concatenates them, producing exactly what `rows` consumes:

```ts
protected allPeople = tableCsvRowsFromPages<Person>({
  fetchPage: (page) => this.http.get<Person[]>('/people', { params: { page, size: 200 } }),
  // Optional. The default stops at the first page that comes back empty.
  hasMore: (rows) => rows.length === 200,
});
```

```html
<button [disabled]="csv.exporting()" (click)="csv.export({ rows: allPeople })" et-button>
  {{ csv.exporting() ? 'Exporting…' : 'Export all pages' }}
</button>
```

`hasMore` also gets the page number, `initialPage` (default `1`) serves a 0-based API, and
`maxPages` (default `1000`) stops a `hasMore` that never turns false.

It makes N round trips for a file the server could stream in one, and holds the whole
dataset in memory to do it - prefer route 1 where it exists.

**3. Say you meant the page.** `partial: true` is the opt-in for a deliberate "export what
is on screen", and what an explicit second button passes:

```html
<button (click)="csv.export({ partial: true, filename: 'people-page.csv' })" et-button>Export this page</button>
```

Exporting a **selection** needs none of this: a selection is by definition rows the table is
already holding, so an explicit `rows` list never warns.

#### Waiting, and the busy state

`rows` as a provider and `file` both have to fetch, so an export is no longer instant. The
directive's `export()` stays fire-and-forget - it starts the work, keeps `exporting()` true
while it runs, and stops with the component - so a `(click)` handler is still the whole call
site. Bind `exporting()` to the button's `disabled` and its label. An export of rows the
table already holds writes the file in the same tick, so `exporting()` never flickers on for
it. A failure reaches the app's `ErrorHandler`.

`injectTableCsvExport()` is the composable form: it returns an **observable that writes the
file on subscribe**, so nothing happens until you subscribe and the export can be piped,
cancelled and retried like any other request. `toCsv()` likewise returns an observable of the
string, because `rows` may be a provider it has to wait for; it has no `file` equivalent,
since the whole point of `file` is that this side never builds the string.

## Keyboard navigation

Import `TABLE_KEYBOARD_NAV_IMPORTS` and add `etTableKeyboardNav`, and the arrows move between
cells. The table then switches from `role="table"` / `role="cell"` to `role="grid"` /
`role="gridcell"`, which promise exactly that:

```html
<et-table [data]="rows()" [columns]="COLUMNS" etTableKeyboardNav />
```

The body becomes a **single tab stop** - Tab moves onto the last-focused cell and Tab
again leaves the table entirely, rather than walking every cell - and inside it:

| Key                      | Moves to                                     |
| ------------------------ | -------------------------------------------- |
| `←` `→` `↑` `↓`          | the neighbouring cell (clamped at the edges) |
| `Home` / `End`           | first / last cell of the row                 |
| `Ctrl+Home` / `Ctrl+End` | first / last cell of the grid                |
| `PageUp` / `PageDown`    | one viewport of rows up / down               |
| `Enter`                  | into the cell's own control, if it has one   |
| `Escape`                 | back out of that control, onto the cell      |

@example table/table-keyboard-navigation 520px

In a right-to-left document `←` and `→` swap, so each still moves to the visually
neighbouring cell. Clicking a cell moves the tab stop there too, so the arrows always
carry on from where the user actually is.

### Cells that hold controls

`Enter` hands the keyboard to the first focusable thing in the cell - a link, a button, an
[action cell](#action-cells) - and while focus is in there the arrows belong to that
control, not to the grid. `Escape` gives the cell its focus back. This is what keeps a
cell's own content operable without the grid stealing its keys.

### With virtualization

It composes with [virtual scrolling](#virtualization). A row the arrows ask for that isn't
rendered is scrolled into the window first and focused once it exists - so `Ctrl+End` on a
100 000-row table lands on the real last cell. The tab stop is re-anchored after any render
that replaces the cell it was on, which is every scroll of a windowed table and every sort,
filter or page change of any table.

### What it changes

Two things, both deliberate:

- **`rowInteractive` rows stop being tab stops.** The grid body is one tab stop; a row that
  was also one would make it two. The rows stay clickable, and their `rowClick` still fires -
  from a click, or from `Enter` on a cell that has nothing of its own to open. `Enter` on a
  cell holding a control drills into the control instead of activating the row.
- **Utility cells are in the arrow order.** The [selection](#selection) checkbox and the
  [expander](#row-expansion) are grid cells like the rest: the arrows reach them, and their
  control takes the focus itself, so `Space` toggles the checkbox and `Enter` the expander.
  Neither is a tab stop of its own any more. The error mark of
  [`etTableCellErrorTooltip`](#per-cell-states) leaves the Tab order too; `Enter` on its cell drills
  into it when the cell holds no other control, which opens the tooltip.

### The header

The header row stays outside the arrow order: its sort buttons, filter and column-menu
triggers and [resize grips](#resizable-columns) keep a Tab stop each, before the body's one.

### Column indexes

`activeCell()` and `focusCell()` address a cell by absolute row index and a column index that
counts **every** body column in rendered order: the leading utility columns first, then the
visible data columns, then the trailing ones. With only selection on, column `0` is the
checkbox and `1` the first data column:

```ts
nav.focusCell({ row: 0, column: 0 }); // the first row's checkbox
```

## Inline cell editing

Import `TABLE_INLINE_EDIT_IMPORTS`, mark a column `editable`, and give it an
`etTableCellEdit` template. That template **is** the editor - while the cell is being
edited the table renders it in place of the value:

```ts
const COLUMNS = {
  name: { header: 'Name', value: (person: Person) => person.name, editable: true },
  email: { header: 'Email', value: (person: Person) => person.email, editable: true },
  role: { header: 'Role', value: (person: Person) => person.role },
} satisfies TableColumns<Person>;
```

```html
<et-table [data]="people()" [columns]="COLUMNS" (cellCommit)="save($event)" etTableInlineEdit etTableKeyboardNav>
  <ng-template [etTableCellEdit]="COLUMNS.name" let-field="field">
    <et-form-field size="sm">
      <et-input [formField]="field" aria-label="Name" />
    </et-form-field>
  </ng-template>
</et-table>
```

`let-field` is the draft, as a **signal-forms field** - bind it with `[formField]` exactly
as you would in a form. There is no cell-editor interface to implement: every control in
this library is already signal-forms native, so any of them can be an editor.

@example table/table-inline-editing 560px

A column marked `editable` with no `etTableCellEdit` template stays read-only, so the flag
is safe to leave on while the template is behind an `@if`.

### The flow

| Key / gesture       | Does                                                            |
| ------------------- | --------------------------------------------------------------- |
| double-click        | starts editing that cell                                        |
| `Enter`             | starts editing the focused cell, and saves the one being edited |
| `Escape`            | cancels, restoring the value                                    |
| `Tab` / `Shift+Tab` | saves and moves to the next cell in the row, editing it too     |

**One cell is in edit mode at a time.** Opening another one saves the first - abandoning
what someone just typed is not what moving on means. Row-edit mode (a whole row of editors
with one Save button) is not part of this feature.

`Enter` needs cell focus, which is [keyboard navigation](#keyboard-navigation) - pair
`etTableKeyboardNav` with it for the full flow. Without it the double-click path still
works. The two features agree on `Enter` through the table: navigation offers the cell to
the editor first and only [drills into the cell's content](#cells-that-hold-controls) when
the column isn't editable.

Committing is explicit. Clicking away from the table does **not** save - a control whose UI
lives in an overlay (a select's panel) moves focus out of the cell legitimately, and
guessing would throw the edit away. Use `Enter`, `Tab`, or open another cell.

### Saving is yours

`cellCommit` **reports** the change; it does not write to your data:

```ts
type TableCellEditCommit<T> = {
  row: T;
  /** the column's key */
  column: string;
  previous: unknown;
  next: unknown;
};
```

Perform the mutation, and report its progress back through the table's
[`cellState`](#per-cell-states) - that is what draws the cell's pending bar and its error
mark, so a failed save is visible on the cell it belongs to instead of in a toast:

```ts
protected save(change: TableCellEditCommit<Person>) {
  const cell = `${change.row.id}:${change.column}`;

  this.saving.update((saving) => new Set(saving).add(cell));

  this.api.patch(change.row.id, { [change.column]: change.next }).subscribe({
    next: () => this.settle(cell),
    error: (error) => this.fail(cell, error.message),
  });
}

// bound as [cellState]
protected cellStateOf = (person: Person, key: string): TableCellStateValue | null => { … };
```

`cellCancel` fires for an abandoned edit - `Escape`, or the edited row leaving the table
(a refetch, a filter, a page change), which closes the editor rather than leaving the draft
floating over whatever row moved into that position.

### Gating individual cells

`editableCell` narrows `editable` per cell - a row the current user may not change, a field
that locks once it has a value:

```html
<et-table [etTableInlineEdit]="{ editableCell: canEdit }" … />
```

```ts
protected canEdit = (person: Person, column: string) => person.id !== LOCKED_ID;
```

## Table state

`state()` is a serializable, versioned snapshot of the table's configurable
state - column **order**, **visibility**, **sort**, **filters** and **width** (per
column), plus whatever the imported **features** own. `restoreState(state)` applies one
back. The two round-trip losslessly, so it's the basis for persisting and sharing a table
setup.

```ts
const snapshot = table.state();
// {
//   v: 3,
//   columns: [
//     { key: 'name', hidden: false, sort: 'asc' },
//     { key: 'role', hidden: true, filterValues: ['Admin'] },
//   ],
//   features: { expansion: ['42'] }, // present only when a feature contributed
// }
table.restoreState(snapshot);
```

A column the state does not name - one declared after the state was stored - keeps its declared
`hidden` and slots in next to the column it is declared after, so a stored setup or an old link
never hides a newly added column.

A bound [`rowsSource`](#server-side-rows-query) owns the sort and the filters it publishes, so
`restoreState` keeps those and applies only the layout and the feature slices. Restore that half
wherever the source reads it from - a query form, the URL - and leave it out of the stored state:
a second copy would drift from the one the source answers with.

The per-column shape maps 1:1 onto typical server-side list-view config (`hidden`,
sort direction, `filterValues`), so bridging to a backend is mechanical. With
`multiSort`, each sorted column also carries a `sortPriority` so the sort order
survives the round-trip. Feature-owned keys - a selection, the expanded rows - serialize by
their `rowKey`, so set a [`rowKey`](#inputs) for them to be captured at all. Runtime [column pins](#pinning-at-runtime) travel as
`features.pinning`, a `{ [key]: 'start' | 'end' | null }` record.

### Persist it to local or session storage

`etTableStatePersistence` (from `TABLE_STATE_PERSISTENCE_IMPORTS`) restores the stored setup when
the table first renders - and again when `enabled` turns on or `key`, `kind` or `storage` changes -
then saves on every change:

```html
<et-table [data]="rows()" [columns]="COLUMNS" [etTableStatePersistence]="{ key: 'users-table' }" />
```

| Option    | Default   | Description                                                                   |
| --------- | --------- | ----------------------------------------------------------------------------- |
| `key`     | -         | Storage key. Namespace it per table _and_ per meaning.                        |
| `kind`    | `'local'` | `'local'` survives a browser restart, `'session'` the tab.                    |
| `storage` | the store | Your own `Storage`-like object - an escape hatch for SSR, and what specs use. |
| `enabled` | `true`    | Switch persistence off at runtime.                                            |

A feature rather than an input because storing state is a side effect not every table wants - one
whose columns depend on the route or a permission set should start from its definitions each time.
Use `createTableStateStorage({ key })` (`load` / `save` / `clear`) to drive it yourself; every
operation swallows its own failure, so a blocked or full store never stops a table from rendering.
The directive's `table` field is typed as the `TableFeatureHost` it runs against, not
`TableComponent`; `state()` and `restoreState()` are part of that contract.

**Feature state.** `state()` carries a `features` bag alongside the columns - a selection lives in
`features.selection` and the expanded rows in `features.expansion`, each contributed by its feature
through a `TableStateSlice`. That is what lets feature-owned state round-trip without the base table
knowing the feature exists; a slice whose feature isn't imported on restore is left alone rather than
dropped. The bag is why the schema went to `v: 2`, and expansion moving into it why it is now `v: 3`.
Older snapshots still restore: a `v: 1` or `v: 2` state brings back its columns, sort and filters, and
a `v: 2`'s top-level `expanded` list is ignored (it predates the slice), leaving whatever is open
alone.

### Restore a table from a link

`serializeTableState()` / `deserializeTableState()` turn a snapshot into a string
you can put in a URL query param (and back), so a filtered, sorted, reordered
table is shareable as a link. Deserialize returns `null` for an absent, malformed
or unknown-version value - including one whose `columns` carry entries that are not
columns, or a malformed `sort`, `filterValues` or `width` - so a stale or hand-edited link just falls back to the default view.
`restoreState()` applies the same check (`isRestorableTableState()`, exported for a
state that reaches you from somewhere else) and ignores a state it cannot read rather
than applying half of it.

```ts
import { deserializeTableState, serializeTableState } from '@ethlete/components';

@Component({
  template: `<et-table #table [data]="rows()" [columns]="COLUMNS" />`,
})
export class UsersComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  table = viewChild.required<TableComponent<User>>('table');

  constructor() {
    // Restore from the URL on load.
    const restored = deserializeTableState(this.route.snapshot.queryParamMap.get('table'));
    if (restored) afterNextRender(() => this.table().restoreState(restored));

    // Reflect changes back into the URL (the router encodes the value).
    effect(() => {
      const table = serializeTableState(this.table().state());
      this.router.navigate([], { queryParams: { table }, queryParamsHandling: 'merge', replaceUrl: true });
    });
  }
}
```

## Localization

Every string the table and its features render or announce lives in one **label set**
(`TableLabels`) - the empty and error text, the expander and selection `aria-label`s, the
expander column's visually hidden heading (`rowDetailColumn`), the
sort announcement, the filter menu's search placeholder / "no options" / "Load more", the
column menu's entries, the resize grip's name, and the column chooser's trigger. No feature carries wording of its
own, so localizing the table localizes all of it.

```ts
import { provideTableLabels } from '@ethlete/components';

// app-wide
provideTableLabels({
  empty: 'Keine Daten',
  filterSearch: 'Suchen…',
  sortAscending: 'Aufsteigend sortieren',
});
```

Anything you leave out keeps its English default (`DEFAULT_TABLE_LABELS`). Strings that
name a column take it as an argument rather than being concatenated, so the translation
decides the word order:

```ts
provideTableLabels({
  sortAction: (header, next) =>
    next === null
      ? `Sortierung nach ${header} aufheben`
      : `${header} ${next === 'asc' ? 'aufsteigend' : 'absteigend'} sortieren`,
  sortPriority: (priority, count) => `Sortierpriorität ${priority} von ${count}`,
  filterColumn: (header) => `${header} filtern`,
});
```

**Driven by an i18n library.** Pass a function instead of an object and it is called with
the active locale - the one `injectLocale()` exposes and `provideLocale()` updates - and
re-called whenever that locale changes, so a language switch re-renders the wording in
place:

```ts
provideTableLabels((locale) => ({
  empty: translate('table.empty', locale),
  filterSearch: translate('table.filter.search', locale),
  sortAction: (header, next) => translate(`table.sort.${next ?? 'clear'}`, locale, { header }),
}));
```

For a one-off wording on a single table, bind `labels` - partial, layered over whatever is
provided:

```html
<et-table [data]="rows()" [columns]="COLUMNS" [labels]="{ empty: 'No people found' }" />
```

The resolved set is readable as `resolvedLabels()` on the table instance, which is also how
features and the column chooser get their strings.

## Accessibility

The table uses the ARIA table pattern: `role="table"` on the container, `role="row"`
on each row, `role="columnheader"` on header cells and `role="cell"` on body
cells. With [keyboard navigation](#keyboard-navigation) live it becomes an ARIA grid
(`role="grid"`, `role="gridcell"`). Sortable headers are real `<button>`s (keyboard-operable) and set
`aria-sort` on their column header.

With a [page-sticky header](#on-a-page-that-scrolls-instead) the table role sits on the host
and the separate header and body grids are `rowgroup`s owned by it; the strip and the scroller
between them are `role="presentation"`, so the rows are owned by the table in either layout.

Cell-by-cell keyboard navigation is [opt-in](#keyboard-navigation): without it Tab
skips past the body, which is what a read-only display table usually wants.

A [row link](#row-links) is one `<a href>` in the row, named by one cell (see [the link's name](#row-links)) -
so a linked row reads as one link, in one tab stop. The link sits in a cell of its own at the end of the row
(`role="cell"`, no box and no column header), since a row may only own cells.

## Theming

Colors come from the [surface theming](/core/theming) tokens of the nearest
surface scope - header/body text from `--et-surface-text*`, separators
from `--et-surface-border`, and the row hover tint from
`--et-surface-tint`. The hover tint fades in over 120 ms (none under
`prefers-reduced-motion`); set `transition` on `.et-table-cell` to change it. Cell padding is tunable via the
`--et-table-cell-padding-block` (`10px`) / `--et-table-cell-padding-inline`
(`12px`) custom properties, a disabled column's header label dims by
`--et-table-disabled-opacity` (`0.4`), and the utility columns via `--et-table-expander-width`
(`32px`) / `--et-table-select-width` (`44px`, matching the ≥44px touch-target
guideline the bare label-less checkbox otherwise falls short of) - both sized to
their control, so the expander button and the checkbox keep their own size even
if you set these narrower. The panel appearances (`enclosed`, `zebra`, `grid`) round their
corners by `--et-table-radius` (`10px`). [Card rows](#card-rows) add `--et-table-row-gap` (`8px`),
`--et-table-row-radius` (`10px`) and `--et-table-row-border-color`, and paint the row itself from the
surface one elevation above the table's.

`--et-table-header-background-color` paints the two bars rows pass under - the sticky
header row and the footer bar - over whatever the appearance would have used. Both read
it, so recolouring one cannot leave the other behind. Reach for it where the appearance's
own band is too close to the surface under it to read as a header: `cards` on a near-black
page, for one, where the band and the page are the same near-black.

`--et-table-header-border-color` colours the 1px rule under the header row, and under the group
header tier when there is one. It defaults to `--et-surface-border` (`transparent` in `bare`)
and wins over every appearance, so `--et-table-header-border-color: transparent` drops the rule from
`cards` or any other appearance.

These knobs cover what apps restyle most:

| Property                           | Default                   | Sets                                                                                                                  |
| ---------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `--et-table-header-color`          | `--et-surface-text-muted` | The header labels' ink.                                                                                               |
| `--et-table-header-border-color`   | `--et-surface-border`     | The rule under the header row and the group header tier. `transparent` drops it.                                      |
| `--et-table-header-font-size`      | inherited                 | The header labels' font size.                                                                                         |
| `--et-table-header-font-weight`    | `600`                     | The header labels' weight.                                                                                            |
| `--et-table-header-line-height`    | inherited                 | The header labels' line height.                                                                                       |
| `--et-table-header-letter-spacing` | inherited                 | The header labels' letter spacing.                                                                                    |
| `--et-table-header-text-transform` | inherited                 | The header labels' text transform, e.g. `uppercase`.                                                                  |
| `--et-table-header-row-min-height` | `auto`                    | A height floor for the header row's cells.                                                                            |
| `--et-table-row-background`        | the row's surface         | The paint of a card row, and of a pinned cell. Set it on a row (or a class) to colour that row alone.                 |
| `--et-table-row-hover`             | the hover tint            | The paint of a hovered row's cells, and of its pinned cells. Wins over the table-level default when set on a row.     |
| `--et-table-row-hover-radius`      | the row's corner          | The outer corners of a hovered row's paint.                                                                           |
| `--et-table-row-min-block-size`    | `auto`                    | A height floor for every body row, skeleton placeholder rows included. Taller content still grows the row.            |
| `--et-table-row-selected-tint`     | `--et-tone-fill`          | The accent a selected row mixes in: 32% / 12% at rest, 38% / 18% hovered, and 44% / 26% held in light / dark schemes. |

The header's filter and column-menu triggers are `xs` icon buttons with a 24px floor, so an
app that scales its own `xs` below the [WCAG 2.2 target size
minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) doesn't take
them with it. Each icon keeps its own size, and an app whose `xs` is larger keeps that.

All of the table's metrics are px, not `rem`, so they don't shift with the host app's
root font size.

## Error codes

See [`ET35xx`](/components/error-codes#table-et35xx).
