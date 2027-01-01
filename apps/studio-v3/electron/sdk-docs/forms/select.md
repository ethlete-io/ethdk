# forms/select

## `et-select-all-option`

The styled "Select all" row `et-select` renders for `selectAll`.

Takes as content: anything.

## `[etSelectAllOption]`

The "Select all" row of a multi select (`selectAll`).

## `et-select`

A dropdown form control to pick one or several options, with search, clear, select all and creating new options.

Takes as content: `input[etSelectSearch]`, anything.

- `loadMoreLabel`: `string`; not set by default.
- `addNewLabel`: `string`; not set by default.
- `createLabel`: `string`; not set by default. Leading text of the "Create …" row rendered for `customValueCandidate`.
- `clearable`: `boolean`; default `true`. Shows a clear (×) control while a value is selected.
- `clearLabel`: `string`; not set by default.
- `selectAllLabel`: `string`; not set by default. Text of the `selectAll` row.
- `[(value)]`: `TValue`. The selected value: a single value or `null`, or an array with `multiple`.
- `[(mixed)]`: `boolean`; default `false`. View state for a field whose source values disagree.
- `[(touched)]`: `boolean`; default `false`.
- `[(open)]`: `boolean`; default `false`.
- `multiple`: `boolean`; default `false`.
- `placeholder`: `string`; default `''`.
- `mixedLabel`: `string`; not set by default. Trigger text shown while `mixed` is set.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `maxLength`: `number`; not set by default. The maximum number of values of a multi select, bound by signal forms from the schema's `maxLength()` and shown by `<et-counter />`.
- `pending`: `boolean`; default `false`. True while an async validator runs on the bound field (bound by signal forms); the field shows it as busy.
- `options`: `readonly SelectOptionData[]`; not set by default. Data-driven options: the select owns the option rows instead of the consumer projecting `et-select-option`s.
- `compareWith`: `SelectCompareWith<never>`. Decides whether an option's value and a value in the model are the same choice - set it when values are objects that are not the same instance (e.g. `(a, b) => a.id === b.id`).
- `valueKey`: `SelectValueKey<never>`; not set by default. Derives a value's stable identity (e.g. `(team) => team.id`): two non-null values with the same key are the same choice.
- `displayWith`: `SelectDisplayWith<never>`; not set by default. Labels a value no loaded option carries (e.g. a stored id whose option is on a page not yet fetched): the trigger text in single mode, the chip label in multi mode.
- `filterMode`: `none`, `internal`, `external`; default `internal`.
- `allowCustomValues`: `boolean`; default `false`. Enter with a search query that matches no option commits the raw query string as the value.
- `separators`: `string[]`; default `[]`. What commits the pending search query as a custom value: multi-character entries are key names (`'Tab'`), single characters commit as soon as they are typed and split pasted text in multi mode.
- `normalizeValue`: `(raw: string) => string`. Maps raw text to the stored custom value - return `null` to reject.
- `commitCustomValueOnClose`: `boolean`; default `false`. Commits a pending search query as a custom value when the panel closes (Tab, outside click) instead of discarding it.
- `maxSelection`: `number`; not set by default. Maximum number of selected values (multi select) - further adds are ignored.
- `allowAddNew`: `boolean`; default `false`. Renders an "Add new" row in `et-select`'s panel - clicking it emits `addNew`.
- `loading`: `boolean`; default `false`. Async option state - rendered by `et-select` as a loading row inside the panel.
- `loadError`: `string`; not set by default. Async option state - rendered by `et-select` as an error row inside the panel when the options fail to load.
- `hasMoreItems`: `boolean`; default `false`. Async option state - `et-select` renders a load-more control emitting `loadMore`.
- `pickOnly`: `boolean`; default `false`. Fire-and-forget picker mode: committing an option emits `pickOption` without ever writing `value`, so the field never displays a value of its own (no chips, no label, no clear) and can feed an external list without the set-then-clear dance.
- `selectAll`: `boolean`; default `false`. Renders a tri-state "Select all" row above the options of a multi select.
- `mirrorPanelWidth`: `boolean`; default `true`. Whether the panel mirrors the anchor's width.
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).

## `[etSelect]`

Headless select form control: single or multiple `value`, open state, typeahead and keyboard model, without styling.

- `[(value)]`: `TValue`. The selected value: a single value or `null`, or an array with `multiple`.
- `[(mixed)]`: `boolean`; default `false`. View state for a field whose source values disagree.
- `[(touched)]`: `boolean`; default `false`.
- `[(open)]`: `boolean`; default `false`.
- `multiple`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `placeholder`: `string`; default `''`.
- `mixedLabel`: `string`; not set by default. Trigger text shown while `mixed` is set.
- `maxLength`: `number`; not set by default. The maximum number of values of a multi select, bound by signal forms from the schema's `maxLength()` and shown by `<et-counter />`.
- `pending`: `boolean`; default `false`. True while an async validator runs on the bound field (bound by signal forms); the field shows it as busy.
- `options`: `readonly SelectOptionData[]`; not set by default. Data-driven options: the select owns the option rows instead of the consumer projecting `et-select-option`s.
- `compareWith`: `SelectCompareWith<never>`. Decides whether an option's value and a value in the model are the same choice - set it when values are objects that are not the same instance (e.g. `(a, b) => a.id === b.id`).
- `valueKey`: `SelectValueKey<never>`; not set by default. Derives a value's stable identity (e.g. `(team) => team.id`): two non-null values with the same key are the same choice.
- `displayWith`: `SelectDisplayWith<never>`; not set by default. Labels a value no loaded option carries (e.g. a stored id whose option is on a page not yet fetched): the trigger text in single mode, the chip label in multi mode.
- `filterMode`: `none`, `internal`, `external`; default `internal`.
- `allowCustomValues`: `boolean`; default `false`. Enter with a search query that matches no option commits the raw query string as the value.
- `separators`: `string[]`; default `[]`. What commits the pending search query as a custom value: multi-character entries are key names (`'Tab'`), single characters commit as soon as they are typed and split pasted text in multi mode.
- `normalizeValue`: `(raw: string) => string`. Maps raw text to the stored custom value - return `null` to reject.
- `commitCustomValueOnClose`: `boolean`; default `false`. Commits a pending search query as a custom value when the panel closes (Tab, outside click) instead of discarding it.
- `maxSelection`: `number`; not set by default. Maximum number of selected values (multi select) - further adds are ignored.
- `allowAddNew`: `boolean`; default `false`. Renders an "Add new" row in `et-select`'s panel - clicking it emits `addNew`.
- `loading`: `boolean`; default `false`. Async option state - rendered by `et-select` as a loading row inside the panel.
- `loadError`: `string`; not set by default. Async option state - rendered by `et-select` as an error row inside the panel when the options fail to load.
- `hasMoreItems`: `boolean`; default `false`. Async option state - `et-select` renders a load-more control emitting `loadMore`.
- `mirrorPanelWidth`: `boolean`; default `true`. Whether the panel mirrors the anchor's width.
- `pickOnly`: `boolean`; default `false`. Fire-and-forget picker mode: committing an option emits `pickOption` without ever writing `value`, so the field never displays a value of its own (no chips, no label, no clear) and can feed an external list without the set-then-clear dance.
- `selectAll`: `boolean`; default `false`. Renders a tri-state "Select all" row above the options of a multi select.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## `ng-template[etSelectEmpty]`

Replaces the default empty row rendered when no options are visible.

## `ng-template[etSelectError]`

Replaces the default error row rendered while the select's `error` input is set.

## `[etSelectListbox]`

Registers a select's listbox and supplies its accessible name and multiselect state.

## `ng-template[etSelectLoading]`

Replaces the default loading row rendered while the select's `loading` input is true.

## `et-select-option`

One choice of an `et-select`, with a `value` and projected label.

Takes as content: anything.

- `value`: `unknown`; required.
- `label`: `string`; default `''`. Display label.
- `disabled`: `boolean`; default `false`.
- `customValueOption`: `boolean`; default `false`. Marks the option as the select's "Create …" row for the current `customValueCandidate` - it is excluded from the candidate's duplicate-label check (it would otherwise hide itself, since its label _is_ the candidate).

## `[etSelectOption]`

Headless select option: a `value` and label that can be disabled or be the custom-value option.

- `value`: `unknown`; required.
- `label`: `string`; default `''`. Display label.
- `disabled`: `boolean`; default `false`.
- `customValueOption`: `boolean`; default `false`. Marks the option as the select's "Create …" row for the current `customValueCandidate` - it is excluded from the candidate's duplicate-label check (it would otherwise hide itself, since its label _is_ the candidate).

## `et-select-option-group`

Groups projected select options under a visible label and uses that label as the group's accessible name.

Takes as content: anything.

- `label`: `string`; default `''`. The group's accessible name - also the default header text in `et-select-option-group`.

## `[etSelectOptionGroup]`

Groups a set of `[etSelectOption]`s under a labelled `role="group"` section.

- `label`: `string`; default `''`. The group's accessible name - also the default header text in `et-select-option-group`.

## `[etSelectOptions]`

Wires an async options bundle - the return value of `selectOptionsFromQuery` or `selectOptionsFromV2Query` - into a select with a single binding, replacing the manual per-input wiring.

- `etSelectOptions`: `SelectOptionsFromQuery<unknown>`; required. The bundle from `selectOptionsFromQuery` / `selectOptionsFromV2Query`.

## `ng-template[etSelectOptionTemplate]`

Custom render template for the rows of a data-driven (`options` input) select.

- `options`: `readonly TOption[]`; not set by default. Type witness only, to type `let-option` - bind the same array passed to the select's `[options]`.

## `et-select-panel`

Provides a scrollable listbox for projected options and a separate slot for `[etSelectPanelExtras]`.

Takes as content: anything, `[etSelectPanelExtras]`.

## `input[etSelectSearch]`

Opts a select into search.

- `[(query)]`: `string`; default `''`.
- `autocomplete`: `string`; default `off`.

## `ng-template[etSelectSurface]`

Marks the `ng-template` that holds the panel content of a select.

## `[etSelectTrigger]`

Connects a host element to the select's opening, keyboard and accessibility behavior.

## `ng-template[etSelectValue]`

Custom render template for the trigger's value area.

## `[etSelectViewport]`

Marks the scrollable element that data-driven (`options` input) rendering windows against.

## `et-select-virtual-option`

One windowed row of a data-driven (`options` input) select.

- `item`: `SelectItem`; required.

## `[etSelectVirtualOption]`

Renders one select-owned item (an entry of `virtualizedItems()`, data-driven `options` mode) as a listbox option.

- `etSelectVirtualOption`: `SelectItem`; required.

## Variables

`--et-floating-panel-distance`, `--et-floating-panel-enter-duration`, `--et-floating-panel-leave-duration`, `--et-form-field-affix-icon-size`, `--et-select-option-active`, `--et-select-option-active-color`, `--et-select-option-active-outline-color`, `--et-select-option-border-radius`, `--et-select-option-check-color`, `--et-select-option-check-order`, `--et-select-option-check-size`, `--et-select-option-divider-color`, `--et-select-option-divider-width`, `--et-select-option-font-size`, `--et-select-option-gap`, `--et-select-option-group-label-font-size`, `--et-select-option-height`, `--et-select-option-hover`, `--et-select-option-hover-color`, `--et-select-option-letter-spacing`, `--et-select-option-padding-inline`, `--et-select-option-selected-color`, `--et-select-panel-action-color`, `--et-select-panel-action-hover`, `--et-select-panel-action-separator-color`, `--et-select-panel-background`, `--et-select-panel-border-color`, `--et-select-panel-color`, `--et-select-panel-max-height`, `--et-select-panel-padding`
