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

## Variables

`--et-grid-debug-error-color`, `--et-grid-debug-success-color`, `--et-grid-debug-warning-color`, `--et-grid-gap`, `--et-grid-item-actions-reserve`, `--et-grid-item-bg`, `--et-grid-item-radius`, `--et-grid-item-resize-bar-inset`, `--et-grid-item-resize-handle-color`, `--et-grid-item-resize-pip-inset`, `--et-grid-item-toolbar-background`, `--et-grid-item-toolbar-gap`, `--et-grid-item-toolbar-padding`, `--et-grid-item-toolbar-radius`, `--et-grid-padding`, `--et-resize-handles-outset`, `--et-resize-handles-side-bottom`
