# tree

## `et-tree`

The default tree: an indented, themed, keyboard-navigable rendering of a hierarchy, driven by the headless {@link TreeDirective}.

- `labels`: `Partial<TreeLabels>`; not set by default. Per-instance overrides for the tree's strings, merged over the injected `TREE_LABELS`.
- `dataSource`: `TreeDataSource<T>`; not set by default. The hierarchical source the tree renders.
- `compareWith`: `TreeCompareWith<T>`. Value equality - override when node values are objects.
- `selectionMode`: `none`, `single`, `multiple`; default `single`. Whether rows select, and how many at a time.
- `[(value)]`: `TValue`. The selected value: `T | null` in single mode, an array of `T` in multiple.
- `[(expandedValues)]`: `readonly T[]`; default `[]`. The values of the expanded branches.
- `disabled`: `boolean`; default `false`. Refuse to expand, select or move focus with the arrow keys.
- `markerExpandsOnly`: `boolean`; default `false`. A click on the marker of a branch only expands or collapses it, or retries its failed load: nothing is selected and `nodeActivate` stays silent.
- `rowActivatesOnly`: `boolean`; default `false`. A click on the row of a branch, or Enter, only selects and activates it, without expanding or collapsing it.
- `toErrorMessage`: `(error: unknown) => string`. Turns a `loadChildren` failure into the message shown on the branch that failed.

## `[etTree]`

An ARIA tree over a lazily loaded hierarchy: owns the expansion state, the selection, roving focus and the keyboard model, and flattens the whole thing into the list of rows a template renders ({@link visibleRows}).

- `dataSource`: `TreeDataSource<T>`; not set by default. The hierarchical source the tree renders.
- `compareWith`: `TreeCompareWith<T>`. Value equality - override when node values are objects.
- `selectionMode`: `none`, `single`, `multiple`; default `single`. Whether rows select, and how many at a time.
- `[(value)]`: `TValue`. The selected value: `T | null` in single mode, an array of `T` in multiple.
- `[(expandedValues)]`: `readonly T[]`; default `[]`. The values of the expanded branches.
- `disabled`: `boolean`; default `false`. Refuse to expand, select or move focus with the arrow keys.
- `markerExpandsOnly`: `boolean`; default `false`. A click on the marker of a branch only expands or collapses it, or retries its failed load: nothing is selected and `nodeActivate` stays silent.
- `rowActivatesOnly`: `boolean`; default `false`. A click on the row of a branch, or Enter, only selects and activates it, without expanding or collapsing it.
- `toErrorMessage`: `(error: unknown) => string`. Turns a `loadChildren` failure into the message shown on the branch that failed.

## `et-tree-marker`

The slot in front of a tree row: its chevron, load spinner or failure mark.

- `marker`: `warning`, `none`, `chevron`, `spinner`; default `none`.

## `ng-template[etTreeNodeDef]`

Replaces the default tree's plain-text row label with a template, for rows that need markup - an icon per node type, a badge, a secondary line.

## `[etTreeNode]`

A single row of a tree.

- `row`: `TreeRow<T>`; required. The row this element renders - one entry of the tree's `visibleRows()`.

## `[etTreeNodeMarker]`

Marks the expand/collapse marker of an `etTreeNode` row, the part that `markerExpandsOnly` applies to.

## Variables

`--et-tree-check-size`, `--et-tree-duration`, `--et-tree-error-color`, `--et-tree-indent`, `--et-tree-marker-size`, `--et-tree-node-gap`, `--et-tree-node-padding-block`, `--et-tree-node-padding-inline`, `--et-tree-node-radius`
