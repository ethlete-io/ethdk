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

## Variables

`--et-focus-ring-offset`
