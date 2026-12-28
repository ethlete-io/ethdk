# grid

## `et-grid, [et-grid]`

A dashboard grid whose `et-grid-item` children can be dragged and resized across breakpoints.

Takes as content: anything.

- `items`: `GridItemConfig<string, TData>[]`; default `[]`. The items to render - a live input reconciled on every change, see `GridDirective.items`.
- `breakpoints`: `GridBreakpointConfig[]`.
- `rowHeight`: `number`; default `100`.
- `gap`: `number`; default `16`.
- `readOnly`: `boolean`; default `false`.

## `et-grid-debug`

Development-only debug overlay for an `et-grid` instance.

- `grid`: `GridComponent<TData>`; required.
- `externalItems`: `GridItemConfig<string, TData>[]`; not set by default.

## `[etGrid]`

Headless dashboard grid: lays items out per breakpoint with a row height and gap, handles drag and resize, and emits `layoutChange`.

- `breakpoints`: `GridBreakpointConfig[]`.
- `rowHeight`: `number`; default `100`.
- `gap`: `number`; default `16`.
- `items`: `GridItemConfig<string, TData>[]`; default `[]`. The items to render.
- `readOnly`: `boolean`; default `false`.

## `[etGridDrag]`

Makes the host the drag handle that moves its `[etGridItem]` within the grid.

## `et-grid-item, [et-grid-item]`

One tile of an `et-grid`: placed by the grid layout, draggable and resizable, with a toolbar and a `remove` output.

Takes as content: anything, `[etGridItemAction]`.

- `ariaLabel`: `string`; not set by default.
- `itemId`: `string`; required.
- `minColSpan`: `number`.
- `maxColSpan`: `number`.
- `minRowSpan`: `number`.
- `maxRowSpan`: `number`.
- `perBreakpointConstraints`: `Partial<Record<string, Partial<GridItemConstraints>>>`; not set by default. Span bounds that replace the four inputs above at one breakpoint: `[perBreakpointConstraints]="{ sm: { maxColSpan: 1 } }"`.

## `et-grid-item-default-actions`

Renders the default remove action in a grid item toolbar.

- `itemId`: `string`; required.
- `data`: `unknown`; not set by default.

## `[etGridItem]`

Headless grid tile: its `itemId` and its minimum and maximum column and row spans, including per-breakpoint limits.

- `itemId`: `string`; required.
- `minColSpan`: `number`.
- `maxColSpan`: `number`.
- `minRowSpan`: `number`.
- `maxRowSpan`: `number`.
- `perBreakpointConstraints`: `Partial<Record<string, Partial<GridItemConstraints>>>`; not set by default. Span bounds that replace the four inputs above at one breakpoint: `[perBreakpointConstraints]="{ sm: { maxColSpan: 1 } }"`.

## `et-grid-item-toolbar, [et-grid-item-toolbar]`

Projects grid-item actions into a toolbar and stops pointer-down events there from starting a tile drag.

Takes as content: anything.

## `[etGridResize]`

Makes the host the resize handle of its `[etGridItem]`.

## Functions

Called in the class, imported from `@ethlete/components`.

- `createGridAdapter<TExternal, TData, TBp extends GridBreakpointName>(options: CreateGridAdapterOptions<TExternal, TData, TBp>): GridAdapter<TExternal, TData, TBp>` Bridges a backend's item shape to the grid's `GridItemConfig` and back - one mapper per direction, each mapping a single item. `breakpoints` is the single source of truth for the layout keys; bind `adapter.breakpoints` into the grid's `breakpoints` input so the two cannot drift.
- `fromGridPosition(pos: GridItemPosition): { x: number; y: number; cols: number; rows: number }` Map a `GridItemPosition` to a backend position shaped as `{x, y, cols, rows}`.
- `mapGridLayout<TBp extends GridBreakpointName, TIn, TOut>(layout: Record<TBp, TIn>, map: (value: TIn, breakpoint: TBp) => TOut): Record<TBp, TOut>` Maps every breakpoint of a layout record through one function, keeping the keys. Use it in either adapter direction to avoid repeating the position mapping per breakpoint.
- `toGridPosition(pos: { x: number; y: number; cols: number; rows: number }): GridItemPosition` Map a backend position shaped as `{x, y, cols, rows}` to a `GridItemPosition`.

## Types

- `CreateGridAdapterOptions`:
  - `breakpoints`: `GridAdapterBreakpoints<TBp>`. The grid's breakpoints.
  - `fromExternal`: `(item: TExternal) => GridItemConfig<string, TData, NoInfer<TBp>>`.
  - `toExternal`: `(item: GridItemConfig<string, TData, NoInfer<TBp>>) => TExternal`.
- `GridAdapter`: Made by `createGridAdapter`.
  - `breakpoints`: `GridBreakpointConfig<TBp>[]`. The breakpoints the adapter was declared with, ready to bind into the grid's `breakpoints` input.
  - `fromExternal`: `(items: TExternal[]) => GridItemConfig<string, TData, TBp>[]`.
  - `toExternal`: `(items: GridItemConfig<string, TData>[]) => TExternal[]`.
- `GridAdapterBreakpoints`: `Record< TBp, Omit<GridBreakpointConfig, 'name'> >`. The grid's breakpoints, keyed by name: `{ lg: { columns: 12, minWidth: 1200 }, … }`.
- `GridBreakpointConfig`:
  - `name`: `TBp`.
  - `columns`: `number`.
  - `minWidth`: `number`.
- `GridBreakpointName`: `string`.
- `GridItemConfig`:
  - `id`: `string`.
  - `type`: `TType`.
  - `data`: `TData`.
  - `layout`: `Record<TBp, GridItemPosition>`.
- `GridItemPosition`: Made by `toGridPosition`.
  - `col`: `number`.
  - `row`: `number`.
  - `colSpan`: `number`.
  - `rowSpan`: `number`.

## Variables

`--et-grid-debug-error-color`, `--et-grid-debug-success-color`, `--et-grid-debug-warning-color`, `--et-grid-gap`, `--et-grid-item-actions-reserve`, `--et-grid-item-bg`, `--et-grid-item-radius`, `--et-grid-item-resize-bar-inset`, `--et-grid-item-resize-handle-color`, `--et-grid-item-resize-pip-inset`, `--et-grid-item-toolbar-background`, `--et-grid-item-toolbar-gap`, `--et-grid-item-toolbar-padding`, `--et-grid-item-toolbar-radius`, `--et-grid-padding`, `--et-resize-handles-outset`, `--et-resize-handles-side-bottom`
