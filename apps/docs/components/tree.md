# Tree

`et-tree` renders a hierarchy as an indented, keyboard-navigable [ARIA tree](https://www.w3.org/WAI/ARIA/apg/patterns/treeview/): one tab stop, arrow keys to move and expand, and children loaded per branch the first time they open. Reach for it when the shape of the data is what the user is navigating - a file browser, a category picker, an org chart. When the user is picking one value out of a hierarchy inside a form, use the [cascader](/components/cascader) instead: it commits a value and closes, where a tree stays open and browsable. Import `TREE_IMPORTS`.

```ts
import { TREE_IMPORTS, TreeDataSource } from '@ethlete/components';
```

```ts
const files: TreeDataSource<string> = {
  loadChildren: (parent) =>
    this.http.get<TreeNode<string>[]>('/api/files', { params: { parent: parent?.value ?? '' } }),
};
```

```html
<et-tree [(value)]="selectedPath" [dataSource]="files" aria-label="Project files" />
```

## Live demo

@example tree/tree-default 520px

## The data source

A tree never holds the hierarchy itself. It asks a `TreeDataSource` for one level at a time:

```ts
type TreeDataSource<T> = {
  loadChildren(parent: TreeNode<T> | null): TreeNode<T>[] | Promise<TreeNode<T>[]> | Observable<TreeNode<T>[]>;
};
```

`parent` is `null` for the root level. Returning a plain array covers a static tree; a `Promise` or `Observable` covers a remote one, and a branch is only ever asked for once it is expanded - so a hierarchy that is deep, wide or paid-for by the request costs only what the user actually opens. A level is loaded **once** and then kept: collapsing and re-expanding a branch is instant, and `retry(node)` is what reloads it. Only the first emission of an `Observable` counts, and one that completes without emitting loads an empty level.

This is the same shape as the cascader's `CascaderDataSource.loadChildren`, so one source object can drive an `et-tree` and an `et-cascader` over the same hierarchy.

Each node is a `TreeNode<T>`:

| Field         | Type      | Description                                                                                            |
| ------------- | --------- | ------------------------------------------------------------------------------------------------------ |
| `value`       | `T`       | Identifies the node. Expansion, selection and focus are tracked by it, so it must be unique tree-wide. |
| `label`       | `string`  | The visible text, and what type-ahead matches on.                                                      |
| `isLeaf`      | `boolean` | Marks the node terminal - it never expands and shows no chevron.                                       |
| `hasChildren` | `boolean` | `false` is the same as `isLeaf`. Omit it to discover children lazily by loading them.                  |
| `disabled`    | `boolean` | The node cannot be expanded or selected.                                                               |

A branch whose `hasChildren` is unknown gets a chevron and, if its load returns nothing, simply expands to nothing. Set `isLeaf: true` (or `hasChildren: false`) whenever the source already knows, and the chevron is right the first time.

::: warning `value` must be unique across the whole tree, not just among siblings
Two nodes sharing a value expand, select and focus as one. For a file tree that means the full path, not the file name.
:::

## Options

| Input               | Type                               | Default             | Description                                                                                                                                       |
| ------------------- | ---------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dataSource`        | `TreeDataSource<T> \| null`        | `null`              | The hierarchy to render. Required - a tree without one throws in dev mode.                                                                        |
| `selectionMode`     | `'none' \| 'single' \| 'multiple'` | `'single'`          | Whether rows select, and how many at a time.                                                                                                      |
| `value`             | `T \| null` or `T[]`               | `null`              | Two-way bindable selection. `T \| null` in single mode, `T[]` in multiple; the type follows the bound signal or field ([below](#selection)).      |
| `expandedValues`    | `readonly T[]`                     | `[]`                | Two-way bindable set of expanded branch values - the tree's only expansion state.                                                                 |
| `compareWith`       | `(a: T, b: T) => boolean`          | `(a, b) => a === b` | Value equality. Override when node values are objects.                                                                                            |
| `disabled`          | `boolean`                          | `false`             | Nothing expands or selects; rows stay readable and reachable.                                                                                     |
| `markerExpandsOnly` | `boolean`                          | `false`             | A click on the marker of a branch only expands or collapses it ([below](#selection)).                                                             |
| `rowActivatesOnly`  | `boolean`                          | `false`             | A click on the row of a branch, or <kbd>Enter</kbd>, only selects and activates it ([below](#selection)).                                         |
| `toErrorMessage`    | `(error: unknown) => string`       | `Error.message`     | Turns a failed load into the text shown on the branch.                                                                                            |
| `labels`            | `Partial<TreeLabels> \| null`      | `null`              | Per-instance overrides of `TREE_LABELS`: `loading` (root loading), `empty` (root loaded nothing), `retry` (appended to a failed level's message). |

The defaults are `'Loading…'`, `'Nothing to show'` and `'select to retry'`. Localize them app-wide with
`provideTreeLabels({ loading: 'Lädt…', empty: 'Keine Einträge', retry: 'zum Wiederholen auswählen' })` -
see the [localization guide](/components/localization).

`nodeActivate` fires with the `TreeNode<T>` whenever a row is clicked or <kbd>Enter</kbd>ed - branches included, and regardless of `selectionMode`. It is how a `selectionMode="none"` tree navigates somewhere instead of holding a value.

### Expansion is state you own

Nothing is inferred from the data: `expandedValues` is the whole expansion state, so it can be persisted and restored as-is.

```html
<et-tree [(expandedValues)]="openBranches" [dataSource]="files" />
```

Bind it to open a branch programmatically, or to restore a set from storage - a value whose branch has not loaded yet is kept rather than pruned, so it opens as soon as that node arrives. `expand()`, `collapse()`, `toggleExpansion()`, `expandAll()` and `collapseAll()` on the directive write the same signal. On a lazy source `expandAll()` reaches one level past what is currently loaded; call it again once the new branches arrive to keep going.

### Selection

| Mode         | Behavior                                                                                        |
| ------------ | ----------------------------------------------------------------------------------------------- |
| `'single'`   | Activating a row selects it. `value` is `T \| null`.                                            |
| `'multiple'` | Activating a row toggles it. `value` is `T[]`, and the host gets `aria-multiselectable="true"`. |

`value` takes the type of the signal you bind, so `signal<string | null>(null)` binds as-is in single mode and `signal<string[]>([])` in multiple mode - no widened union, and no `Array.isArray` when you read it back. The mode is not checked at compile time; in dev mode the tree warns ([`ET4602`](/components/error-codes#tree-et46xx)) when an array arrives in single mode or a non-array in multiple mode.
| `'none'` | Rows never select and emit no `aria-selected`. Expansion, focus and `nodeActivate` still work. |

Selections are independent per node - a branch is not implied by its children, and checking every child does not fill in the parent. A tree with tri-state checkbox semantics is the [cascader](/components/cascader) in `multiple` mode, which tracks that explicitly.

Activating a branch selects **and** expands it (a folder click is both), so `selectionMode="none"` is the way to get expansion-only rows.

Set `markerExpandsOnly` when selecting a row has an effect of its own, such as opening a page. A click on the chevron of a branch then only expands or collapses it: `value` stays and `nodeActivate` does not fire. The marker also gets a larger click area, up to the edge of the row and to the label. A click on the rest of the row still does both, a failed branch still reloads, and the keyboard does not change (<kbd>→</kbd> and <kbd>←</kbd> already expand without selecting).

```html
<et-tree [(value)]="openPage" [dataSource]="pages" markerExpandsOnly aria-label="Pages" />
```

Set `rowActivatesOnly` when selecting a branch must not fold it. A click on the row and <kbd>Enter</kbd> then only select it and fire `nodeActivate`; the marker, <kbd>→</kbd> and <kbd>←</kbd> still expand and collapse, and a click on a failed branch still reloads it. Without `markerExpandsOnly`, a click on the marker also selects, so set both to keep the two actions apart.

The two modes look different on purpose. `single` fills the one selected row with the accent and tints its label to match. `multiple` never fills a selected row at all - a run of adjacent selections would merge into one accent block - so it states the selection through a leading check box instead, the way [select](/components/select) and [cascader](/components/cascader) do, and keeps the fill for hover and press. The box renders on every row whether or not it is selected, so ticking one never shifts its label.

@example tree/tree-multi-select 520px

## Lazy loading, and what happens when it fails

While a branch loads, its chevron becomes a spinner and the row is `aria-busy`. The root level shows `labels.loading` instead of rows.

If a load fails, the branch keeps its place and shows the message from `toErrorMessage` alongside `labels.retry`. **Activating that row again reloads it** rather than collapsing it, which is why there is no separate retry button to reach for - the row is the control, and it works with the pointer and with <kbd>Enter</kbd> alike. A collapsed failed branch reloads as soon as it is expanded again, by click or <kbd>ArrowRight</kbd>. A failed root load becomes a single row that behaves the same way, and also retries on <kbd>Space</kbd>. `retry(node)` (or `retry(null)` for the root) does it programmatically, and doubles as "refresh this branch" for a level that loaded fine.

@example tree/tree-lazy-loading 520px

## Custom rows

By default a row shows `node.label`. Project an `<ng-template etTreeNodeDef>` to render it with markup instead - the node is the implicit value, and the full row is available as `let-row` for the level, expansion and load state:

```html
<et-tree [dataSource]="files">
  <ng-template etTreeNodeDef let-node let-row="row">
    <i [etIcon]="row.isExpandable ? 'folder' : 'file'"></i>
    {{ node.label }} @if (row.isExpandable) {
    <span class="count">{{ node.value | childCount }}</span>
    }
  </ng-template>
</et-tree>
```

The template is rendered with the DI of the place it was written, so an `etIcon` in it resolves against your own `provideIcons()` - not the tree's.

@example tree/tree-custom-rows 520px

## Headless

`[etTree]` is the behavior on its own: the expansion state, the selection, roving focus, the keyboard model and the loading, with no chrome. It flattens the hierarchy into `visibleRows()` - one entry per visible row, carrying everything a row needs to render - which you render with a single `@for` and `[etTreeNode]`:

```html
<div #tree="etTree" [dataSource]="files" etTree aria-label="Project files">
  @for (row of tree.visibleRows(); track row.node) {
  <div [row]="row" [style.padding-left.px]="row.level * 16" etTreeNode>{{ row.node.label }}</div>
  }
</div>
```

Rows are flat rather than nested on purpose: one `@for` over a computed list, no recursive component, and re-parenting a node moves a row instead of destroying a subtree. Each `TreeRow<T>` carries `node`, `level` (1-based), `path` (root → node), `isExpandable`, `isExpanded`, `isDisabled`, `childrenStatus`, `childrenError`, `posInSet` and `setSize`.

`[etTreeNode]` supplies the row's ARIA, its share of the roving tab stop and its interaction. `et-tree-marker` is the default component's chevron/spinner/warning slot, should you want the same marker in your own template. For a marker of your own, put `etTreeNodeMarker` on its element, so that `markerExpandsOnly` knows which part of the row it applies to.

## Accessibility

The host is `role="tree"` (plus `aria-multiselectable` in multiple mode, and `aria-busy` while the root loads). **Give it an accessible name** - `aria-label`, or `aria-labelledby` pointing at a visible heading.

Rows are `role="treeitem"` with `aria-level`, `aria-posinset`, `aria-setsize`, `aria-expanded` (branches only), `aria-selected` (unless `selectionMode="none"`) and `aria-disabled`. Because the DOM is flat rather than nested in `role="group"` elements, those position attributes are what tell assistive tech the shape of the tree - which is why `visibleRows()` computes them and `[etTreeNode]` binds them for you.

| Key                              | Action                                                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| <kbd>Tab</kbd>                   | Enters the tree on its single tab stop, or leaves it                                                                     |
| <kbd>↑</kbd> / <kbd>↓</kbd>      | Previous / next visible row, across levels                                                                               |
| <kbd>→</kbd>                     | Expands a collapsed branch, or moves into an expanded one                                                                |
| <kbd>←</kbd>                     | Collapses an expanded branch, or moves to the parent                                                                     |
| <kbd>Home</kbd> / <kbd>End</kbd> | First / last visible row                                                                                                 |
| <kbd>Enter</kbd>                 | Activates the row - selects, expands (not with `rowActivatesOnly`), or retries a failed branch                           |
| <kbd>Space</kbd>                 | Selects the row without expanding it; mid type-ahead, extends the query                                                  |
| <kbd>\*</kbd>                    | Expands every sibling of the focused row                                                                                 |
| any character                    | Type-ahead: focuses the next row whose label starts with what was typed; repeating one letter cycles through its matches |

<kbd>→</kbd> and <kbd>←</kbd> expand and collapse, so they follow the writing direction and swap under `direction: rtl` (as does the chevron). The tab stop stays on the row the user last focused, so <kbd>Shift</kbd>+<kbd>Tab</kbd> back into the tree re-enters where they left off; arrow navigation does not wrap, since running off the end of a tree is disorienting rather than helpful. Collapsing a branch that contains the focused row - by `collapse()`, `collapseAll()`, or a write to `[(expandedValues)]` - moves the tab stop up to the nearest surviving ancestor rather than back to the first row, and hands it DOM focus when the tree held focus at the time.

## Theming

Public design tokens: `--et-tree-indent` (default `18px`), `--et-tree-node-padding-block` (`5px`), `--et-tree-node-padding-inline` (`6px`), `--et-tree-node-gap` (`6px`), `--et-tree-node-radius` (`6px`), `--et-tree-marker-size` (`12px`), `--et-tree-check-size` (`16px`, `multiple` mode only), `--et-tree-duration` (`150ms`).

Indentation is padding on the flat row rather than nested boxes, which is what keeps the hover and selection tints spanning the full width at every depth - so `--et-tree-indent` is the one token to reach for when rows feel cramped or too far out.

Colors resolve from the app-registered surface and color themes: rows take their text from `--et-surface-text`, their hover and active tints from `--et-surface-tint`, and the selected state from `--et-tone-fill` and `--et-tone-text` (in `multiple` mode only the check box uses the accent, filling with `--et-tone-fill` and drawing its mark in `--et-tone-on-fill` - the row keeps its surface fill and `--et-surface-text` label). The keyboard focus outline uses `--et-tone-text`, so it keeps a 3:1 contrast on a light surface. In `single` mode a selected row that is hovered deepens its accent instead of falling back to the neutral tint; in `multiple` mode the neutral tint is the only fill there is. A disabled row - whether from the tree-wide `disabled` input or a node's own flag - drops to `opacity: 0.4` and takes no hover or press tint at all, in either selection mode. Failed-branch text uses `--et-tree-error-color`, which falls back to muted body text - point it at your error theme's ink color if you want a red one, since the tree deliberately does not require an app to register a `type: 'error'` theme just to render. See [theming](/core/theming).

## Error codes

The tree throws `ET46xx` in dev mode - a missing `[dataSource]`, or a tree part used outside an `[etTree]`. See [error codes](/components/error-codes#tree-et46xx).
