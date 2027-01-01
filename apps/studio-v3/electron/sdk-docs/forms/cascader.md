# forms/cascader

## `[etCascaderColumn]`

One level of the hierarchy - a `role="group"` of tree items.

- `etCascaderColumn`: `number`; required. The column's zero-based level - column 0 shows the root.

## `et-cascader`

A select for hierarchical options: pick a value by drilling through levels in a panel, with search and clear.

- `clearable`: `boolean`; default `true`. Shows a clear (×) control while a value is selected.
- `clearLabel`: `string`; not set by default.
- `backLabel`: `string`; not set by default.
- `searchPlaceholder`: `string`; not set by default. Placeholder of the panel's search input (shown when the data source has a `search` hook).
- `[(value)]`: `TValue`. The committed value: `T | null` in single mode, an array of `T` with `multiple`.
- `[(mixed)]`: `boolean`; default `false`. View state for a field whose source values disagree.
- `[(touched)]`: `boolean`; default `false`.
- `[(open)]`: `boolean`; default `false`.
- `dataSource`: `CascaderDataSource<T>`; not set by default. The hierarchical source browsed by the cascader.
- `multiple`: `boolean`; default `false`. Multi-select: node activations toggle values instead of committing-and-closing.
- `selectableLevels`: `leaf`, `any`; default `leaf`. Whether only leaves (`'leaf'`, default) or any node (`'any'`) can be committed as the value.
- `compareWith`: `CascaderCompareWith<T>`. Value equality - override when values are objects.
- `toErrorMessage`: `(error: unknown) => string`. Turns a `loadChildren` / `search` failure into the error text shown in the panel.
- `mirrorPanelWidth`: `boolean`; default `false`. Whether the overlay panel mirrors the anchor's width (off - columns size themselves).
- `maxVisibleColumns`: `number`; default `3`. How many columns the browse view shows side by side before older levels collapse into the breadcrumb row (min 1).
- `mixedLabel`: `string`; not set by default. Trigger text shown while `mixed` is set.
- `placeholder`: `string`; default `''`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `maxLength`: `number`; not set by default. The maximum number of values of a multi cascader, bound by signal forms from the schema's `maxLength()` and shown by `<et-counter />`.
- `maxSelection`: `number`; not set by default. Maximum number of selected values (multi cascader) - further adds are ignored.
- `pending`: `boolean`; default `false`. True while an async validator runs on the bound field (bound by signal forms); the field shows it as busy.
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).

## `[etCascader]`

Headless cascader form control: single or multiple `value`, open state and the drill-down keyboard model, without styling.

- `[(value)]`: `TValue`. The committed value: `T | null` in single mode, an array of `T` with `multiple`.
- `[(mixed)]`: `boolean`; default `false`. View state for a field whose source values disagree.
- `[(touched)]`: `boolean`; default `false`.
- `[(open)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `multiple`: `boolean`; default `false`. Multi-select: node activations toggle values instead of committing-and-closing.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `placeholder`: `string`; default `''`.
- `mixedLabel`: `string`; not set by default. Trigger text shown while `mixed` is set.
- `maxLength`: `number`; not set by default. The maximum number of values of a multi cascader, bound by signal forms from the schema's `maxLength()` and shown by `<et-counter />`.
- `maxSelection`: `number`; not set by default. Maximum number of selected values (multi cascader) - further adds are ignored.
- `pending`: `boolean`; default `false`. True while an async validator runs on the bound field (bound by signal forms); the field shows it as busy.
- `dataSource`: `CascaderDataSource<T>`; not set by default. The hierarchical source browsed by the cascader.
- `selectableLevels`: `leaf`, `any`; default `leaf`. Whether only leaves (`'leaf'`, default) or any node (`'any'`) can be committed as the value.
- `compareWith`: `CascaderCompareWith<T>`. Value equality - override when values are objects.
- `toErrorMessage`: `(error: unknown) => string`. Turns a `loadChildren` / `search` failure into the error text shown in the panel.
- `mirrorPanelWidth`: `boolean`; default `false`. Whether the overlay panel mirrors the anchor's width (off - columns size themselves).
- `maxVisibleColumns`: `number`; default `3`. How many columns the browse view shows side by side before older levels collapse into the breadcrumb row (min 1).
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## `[etCascaderNode]`

A single tree item in a column.

- `node`: `{ value: T; label: string; isLeaf?: boolean; hasChildren?: boolean; disabled?: boolean; }`; required. The node this element represents.

## `et-cascader-panel`

The overlay-hosted panel surface: re-applies color/surface context (the pane is detached from the trigger's DOM), tracks whether focus is inside (gating the roving-focus moves), and animates its block size as columns load.

Takes as content: anything.

## `input[etCascaderSearch]`

Opts a cascader into flat search.

## `[etCascaderSearchOption]`

One flat search result - a full root → node path.

- `path`: `CascaderNode<T>[]`; required. The matching path (root → matching node) this element represents.
- `index`: `number`; required. The result's index in the cascader's `searchState().results`.

## `ng-template[etCascaderSurface]`

Marks the `ng-template` that holds the panel content of a cascader.

## `[etCascaderTrigger]`

The combobox trigger that opens the cascader panel.

## Variables

`--et-cascader-back-slot`, `--et-cascader-column-inline-size`, `--et-cascader-node-height`, `--et-cascader-panel-max-block-size`, `--et-floating-panel-distance`, `--et-floating-panel-enter-duration`, `--et-floating-panel-leave-duration`
