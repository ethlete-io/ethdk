# sortable

## `[etSortableHandle]`

Drags its `[etSortableItem]`, by pointer and by keyboard.

## `[etSortableItem]`

One item of an `[etSortableList]`.

- `sortableLabel`: `string`; default `''`. Names the item in the announcements and on its handle, for example its title.

## `[etSortableList]`

A vertical list whose `[etSortableItem]` elements the user sorts by dragging or by keyboard.

- `sortableDisabled`: `boolean`; default `false`. Turns sorting off.
- `labels`: `Partial<SortableLabels>`; not set by default. Overrides single strings of this list.

## Functions

Called in the class, imported from `@ethlete/components`.

- `moveItem<T>(list: readonly T[], options2: SortableSortChangeEvent): T[]` A copy of `list` with the item at `previousIndex` moved to `currentIndex`. Pass it a `sortChange` event as it is.

## Types

- `SortableSortChangeEvent`:
  - `previousIndex`: `number`. Where the item was, counted among the `[etSortableItem]` elements of the list.
  - `currentIndex`: `number`. Where the item was dropped.

## Variables

`--et-focus-ring-offset`
