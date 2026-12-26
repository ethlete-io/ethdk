# Select

`et-select` is a signal-forms-native dropdown select: a combobox-pattern trigger that opens an anchored listbox panel, with full keyboard support and virtual option focus. Multi-select renders the selection as removable [chips](/components/chip) in the trigger, and an optional search input turns it into a searchable combobox - filtering client-side data itself or driving an async option source (e.g. via [@ethlete/query](/query/)). It uses the same field shell as the other [form controls](/components/forms) and imports as `SELECT_IMPORTS`. This is the unified replacement for the legacy cdk `select`/`combobox` pair.

```ts
import { SELECT_IMPORTS } from '@ethlete/components';
```

```html
<et-form-field>
  <et-label>Fruit</et-label>
  <et-select [formField]="demoForm.fruit" placeholder="Pick a fruit">
    @for (fruit of fruits; track fruit.value) {
    <et-select-option [value]="fruit.value">{{ fruit.label }}</et-select-option>
    }
  </et-select>
</et-form-field>
```

## Live demo

@example select/select-default

## Options

On `et-select` (forwarded from the headless `[etSelect]` directive), plus the standard form-field contract set (`disabled`, `readonly`, `invalid`, `errors`, `required`, `name`, `touched`, and `pending` / `maxLength`, which signal forms binds so an async validator shows the field's [busy state](/components/forms#busy-state) and `<et-counter />` counts selected values against the schema's `maxLength()`):

| Input                      | Type                                 | Default      | Description                                                                                                                                                                                                                                               |
| -------------------------- | ------------------------------------ | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `value`                    | `V` (inferred)                       | `null`       | The selected option's value, an array with `multiple`. Two-way bindable; `V` is the type of the bound signal or field, so `signal<string \| null>` and `signal<string[]>` bind as-is. Dev mode warns (`ET1015`) when the shape does not match `multiple`. |
| `open`                     | `boolean`                            | `false`      | Whether the panel is open. Two-way bindable.                                                                                                                                                                                                              |
| `mixed`                    | `boolean`                            | `false`      | Presents an unresolved bulk-edit selection independently of `value`. Two-way bindable; a user commit or clear resolves it to `false`.                                                                                                                     |
| `mixedLabel`               | `string \| null`                     | `null` ¹     | Value text shown while `mixed` is true.                                                                                                                                                                                                                   |
| `placeholder`              | `string`                             | `''`         | Shown while nothing is selected, or while the value has no label (an empty string no option matches) - in the trigger, or on a projected inline search input that brings no placeholder of its own.                                                       |
| `options`                  | `SelectOptionData[] \| null`         | `null`       | Data-driven options (`{ value, label, disabled? }`) - the select renders the rows itself, virtualizing long lists. See [large option lists](#large-option-lists-virtualization).                                                                          |
| `compareWith`              | `(optionValue, value) => boolean`    | `===`        | Decides whether an option's value and a model value are the same choice - set it for object values that are not the same instance. See [object values](#object-values).                                                                                   |
| `valueKey`                 | `(value) => string \| number`        | `null`       | Derives a value's stable identity; two values with the same key are the same choice. Takes precedence over `compareWith` and keeps large data-driven `options` lists fast. See [object values](#object-values).                                           |
| `displayWith`              | `(value) => string`                  | `null`       | Labels a value no loaded option carries - the trigger text in single mode, the chip label in multi mode. See [values without a loaded option](#values-without-a-loaded-option).                                                                           |
| `multiple`                 | `boolean`                            | `false`      | Multi-select: `value` is an array, options toggle (the panel stays open) and the trigger renders removable chips.                                                                                                                                         |
| `filterMode`               | `'none' \| 'internal' \| 'external'` | `'internal'` | How a search query filters: `internal` hides non-matching options, `external` leaves the option list to you (react to `queryChange`), `none` never filters.                                                                                               |
| `allowCustomValues`        | `boolean`                            | `false`      | Enter with a query that matches no option commits the raw string as the value.                                                                                                                                                                            |
| `separators`               | `string[]`                           | `[]`         | What commits the pending query as a custom value: multi-character entries are key names (`'Tab'`), single characters commit as typed and split pasted text in multi mode. Enter always commits. Only with `allowCustomValues`.                            |
| `normalizeValue`           | `(raw: string) => string \| null`    | trims        | Maps raw text to the stored custom value - return `null` to reject. The default trims and rejects empty text.                                                                                                                                             |
| `commitCustomValueOnClose` | `boolean`                            | `false`      | A pending query commits as a custom value when the panel closes via Tab or an outside click, instead of being discarded.                                                                                                                                  |
| `maxSelection`             | `number \| undefined`                | `undefined`  | Caps the number of selected values (multi mode); at the cap every still-unselected option renders disabled and no custom value commits, while the search input keeps filtering and Backspace still removes.                                               |
| `pickOnly`                 | `boolean`                            | `false`      | Command picker: committing an option emits `pickOption` and never writes `value`, and the field displays no value of its own. With `multiple` the panel stays open for repeated picks. See [command picker](#command-picker).                             |
| `selectAll`                | `boolean`                            | `false`      | Renders a tri-state "Select all" row as the first option of a multi select (not with `pickOnly`). See [select all](#select-all).                                                                                                                          |
| `allowAddNew`              | `boolean`                            | `false`      | Renders an "Add new" action row at the end of the panel that emits `addNew` (label via `addNewLabel`, else [`SELECT_LABELS.addNew`](/components/localization)).                                                                                           |
| `loading`                  | `boolean`                            | `false`      | Reports the wait: a spinner in the field while closed, and in the panel a loading row, a busy bar or a loading load-more row depending on what is on screen ([how a wait is reported](#how-a-wait-is-reported)).                                          |
| `loadError`                | `string \| null`                     | `null`       | Shows a failed-to-load row in the panel (override with `ng-template[etSelectError]`, error text as context). Validation messages come from the bound field's `errors`, not from here.                                                                     |
| `hasMoreItems`             | `boolean`                            | `false`      | Shows a load-more control emitting `loadMore` (label via `loadMoreLabel`, else [`SELECT_LABELS.loadMore`](/components/localization)).                                                                                                                     |
| `mirrorPanelWidth`         | `boolean`                            | `true`       | Panel matches the field's width. Set `false` for a compact trigger (page size, country code) whose option rows need more room than the field - the panel then sizes to its content, capped at `min(400px, 100vw - 24px)`.                                 |
| `loadMoreLabel`            | `string \| null`                     | `null` ²     | Text of the load-more control.                                                                                                                                                                                                                            |
| `addNewLabel`              | `string \| null`                     | `null` ²     | Text of the add-new action row.                                                                                                                                                                                                                           |
| `createLabel`              | `string \| null`                     | `null` ²     | Leading text of the "Create …" custom-value row.                                                                                                                                                                                                          |
| `clearable`                | `boolean`                            | `true`       | Shows a clear (×) button while a value is selected (never while `disabled` or `readonly`).                                                                                                                                                                |
| `clearLabel`               | `string \| null`                     | `null` ²     | Accessible label for the clear button.                                                                                                                                                                                                                    |
| `selectAllLabel`           | `string \| null`                     | `null` ²     | Text of the `selectAll` row.                                                                                                                                                                                                                              |
| `pending`                  | `boolean`                            | `false`      | True while an async validator runs on the bound field (signal forms binds it); the field shows its [busy state](/components/forms#busy-state).                                                                                                            |
| `maxLength`                | `number \| undefined`                | `undefined`  | Display-only cap that signal forms binds from the schema's `maxLength()` and `<et-counter />` shows. Use `maxSelection` to refuse picks.                                                                                                                  |
| `hidden`                   | `boolean`                            | `false`      | Hides the whole field. A schema `hidden(...)` rule does the same without the input.                                                                                                                                                                       |
| `warnings`                 | `string \| … \| null`                | `null`       | Advisories for a control not bound to signal forms - same shapes as a [`warn()`](/components/forms#warnings-valid-but-worth-a-look) rule returns.                                                                                                         |
| `aria-label`               | `string \| null`                     | `null`       | Names the combobox when no `et-label` is projected. The combobox and its listbox carry it, never the `et-select` element.                                                                                                                                 |
| `aria-labelledby`          | `string \| null`                     | `null`       | Ids naming the combobox. Takes precedence over a projected `et-label`.                                                                                                                                                                                    |

¹ `null` falls through to [`FORM_FIELD_LABELS.mixed`](/components/localization) (`'Mixed'`) - set it only for one-off wording.
² `null` falls through to the domain's label set - [`SELECT_LABELS`](/components/localization) for `loadMoreLabel`, `addNewLabel` and `createLabel`, [`FORM_FIELD_LABELS.clear`](/components/localization) for `clearLabel` and `FORM_FIELD_LABELS.selectAll` for `selectAllLabel`, both overridable for a whole subtree with `provideSelectLabels({ … })` / `provideFormFieldLabels({ … })`.

| Output          | Payload   | Emitted when                                                                                                                                                               |
| --------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `valueChange`   | `V`       | The value changes - user commits, clears and programmatic writes alike (the `value` model's change output).                                                                |
| `mixedChange`   | `boolean` | A user commit or clear resolves the controlled mixed state.                                                                                                                |
| `openChange`    | `boolean` | The panel opens or closes (the `open` model's change output).                                                                                                              |
| `touchedChange` | `boolean` | The field is blurred for the first time (the `touched` model's change output).                                                                                             |
| `touch`         | `void`    | The select becomes touched. Signal forms listens to it to mark the bound field touched.                                                                                    |
| `queryChange`   | `string`  | The search query changes (every keystroke).                                                                                                                                |
| `loadMore`      | `void`    | The load-more control is activated.                                                                                                                                        |
| `addNew`        | `string`  | The add-new row is picked; the payload is the current search query (prefill your dialog).                                                                                  |
| `pickOption`    | `unknown` | A single-select - or `pickOnly` multi-select - option is committed; the payload is the picked value. With `pickOnly` this is the only pick signal (`value` never changes). |
| `afterOpen`     | `void`    | The panel has finished mounting.                                                                                                                                           |
| `afterClose`    | `void`    | The panel has finished closing.                                                                                                                                            |

On `et-select-option`:

| Input               | Type      | Default | Description                                                                                                                                                                                                |
| ------------------- | --------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `value`             | `unknown` | -       | Required. The value this option commits.                                                                                                                                                                   |
| `label`             | `string`  | `''`    | Display label for the trigger and typeahead; falls back to the rendered text. An option with no projected content renders it as its row text, so `<et-select-option [value]="1" label="One" />` is enough. |
| `disabled`          | `boolean` | `false` | Skipped by keyboard navigation, not committable.                                                                                                                                                           |
| `customValueOption` | `boolean` | `false` | Marks the row as the "Create …" option for the current custom-value candidate, so the candidate doesn't hide itself as a duplicate label. Headless compositions only - `et-select` renders its own.        |

The trigger resolves the selected value's label from the options - including a preselected value that was set programmatically before the panel ever opened. Values are compared with reference equality unless you set [`compareWith`](#object-values).

In single mode, an option with `[value]="null"` labels a `null` value: the trigger shows its label and the panel marks it selected, like an empty option in a native `<select>`. A displayed null option counts as a value, so a floating label floats and the clear button stays hidden. Without such an option, a `null` value shows the placeholder.

## Object values

@example select/select-object-values

An option value can be any object, but by default the select matches it to the model with `===`, so a value that holds a _copy_ - a form model loaded from an API, a refetched option list - selects nothing. Pass `compareWith` to decide equality yourself:

```ts
protected readonly COMPARE_BY_ID = (a: Team, b: Team) => a.id === b.id;
```

```html
<et-select [formField]="demoForm.teams" [options]="teamOptions()" [compareWith]="COMPARE_BY_ID" multiple />
```

The comparator is used everywhere the select relates two values: the selected state of each option, the trigger label and chips, toggling and removing values in multi mode, the duplicate checks for custom values, and matching data-driven `options` across a reload - a refetched list of fresh instances keeps the active option and the selection instead of rebuilding every row. It is only called with two non-`null` values, and identical values always match. Values the comparator treats as equal count as duplicates in `options`; the first one wins.

When values carry an id, pass `valueKey` instead. It maps a value to its key once, so the select indexes data-driven `options` by key and syncs a refetched list in linear time. A comparator can only be checked pair by pair, so syncing thousands of fresh instances through `compareWith` costs a call per pair. Two non-`null` values with the same key are the same choice everywhere `compareWith` would apply, options with a repeated key count as duplicates, and a set `valueKey` takes precedence over `compareWith`:

```ts
protected readonly TEAM_KEY = (team: Team) => team.id;
```

```html
<et-select [formField]="demoForm.teams" [options]="teamOptions()" [valueKey]="TEAM_KEY" multiple />
```

A committed option writes _its own_ value into the model, so after the user picks, the model holds the option's instance rather than the copy you set.

## Multi-select

@example select/select-multiple

With `multiple`, each selected value renders as a removable chip in the trigger; a chip's remove button (or Backspace/Delete on a chip) deselects that value without opening the panel, and the chips row wraps, growing the field. Committing an option toggles it and keeps the panel open - Escape, Tab or clicking outside close it. While `readonly`, the chips keep their normal (non-disabled) look but drop the remove button; while `disabled`, they render dimmed without it.

### Select all

@example select/select-all

Set `selectAll` on a multi select to render a "Select all" row as the first option in the panel:

```html
<et-select [formField]="demoForm.fruits" multiple selectAll>
  <input etSelectSearch placeholder="Search fruits" />
  <et-select-option value="apple">Apple</et-select-option>
  <et-select-option value="banana">Banana</et-select-option>
</et-select>
```

The row acts on the options the panel currently shows, so with a search query it selects the matches only. Its check shows while every one of them is selected, and a dash in the theme accent while only some are. Activating it adds the unselected ones, or removes them all once every one is selected. Disabled options are never added or removed, and values without a visible option (custom values, options a search hides) stay in the model. With `maxSelection` it adds options in list order until the cap. Values are matched with [`compareWith`](#object-values), so the row works with object values too. In a mixed bulk-edit field the row replaces the hidden selection with every enabled option.

The row takes virtual focus like any option: <kbd>ArrowUp</kbd> from the first option or <kbd>Home</kbd> reaches it, and <kbd>Enter</kbd> or <kbd>Space</kbd> toggles it (with a search input, <kbd>Home</kbd> and <kbd>Space</kbd> stay with the text, as they do for every option). The panel still opens on the first selected option (or the first option), never on the row. Its text defaults to [`FORM_FIELD_LABELS.selectAll`](/components/localization); set `selectAllLabel` for one field. A headless composition renders its own row with `etSelectAllOption` as the first child of the listbox.

## Mixed values in bulk editors

Try it live in Storybook: `Components/Forms/Select` → `Mixed` / `Mixed multiple`.

Use `mixed` when one select edits several records whose current values differ - the select implements the SDK-wide [mixed state contract](/components/mixed-state). It is presentation state, not a sentinel form value: while mixed, the select shows `mixedLabel`, keeps the raw form value unchanged, hides selected chips, and does not mark any option as selected.

```html
<et-select
  [(mixed)]="categoryIsMixed"
  [formField]="form.category"
  mixedLabel="Different values"
  placeholder="Pick a category"
>
  @for (category of categories; track category.id) {
  <et-select-option [value]="category.id">{{ category.name }}</et-select-option>
  }
</et-select>
```

Treat `mixed` as explicitly controlled state. Updating the raw form value from application code does not change it; set `categoryIsMixed` to `false` yourself when external data establishes one value. Setting it to `false` reveals whatever raw value is currently in the form.

- Committing an option or custom value replaces the hidden raw value and resolves mixed. In multi mode, that first commit starts a new array containing the committed option; later commits use normal toggle behavior.
- Clear writes `null` for single select or `[]` for multi-select and resolves mixed. Opening, searching, or cancelling leaves it unchanged; closing only resolves mixed when `commitCustomValueOnClose` successfully commits pending text.
- Keyboard deletion never mass-clears: Backspace on an empty multi-select search input is a no-op while mixed (there is no visible chip to delete - the clear button is the destructive path). Erasing the displayed label text in a searchable _single_ select clears, exactly as it does for a committed value.
- Headless note: while mixed, every option reports unselected - including unbound options whose `checked` input the consumer set explicitly. Mixed is the stronger claim.
- `allowAddNew` only emits `addNew`; it neither writes a value nor resolves mixed. After creating the option, update the form value and set `mixed` to `false` explicitly.
- Signal Forms validation continues to inspect the raw form value. The mixed presentation by itself does not satisfy `required` or otherwise override validation.
- Listbox options use `aria-selected="false"` while mixed. They never expose `aria-selected="mixed"`, which is not a valid option state. The select host exposes `data-mixed` for consumer styling.

### Custom trigger value

Replace the default label/chips display entirely by projecting an `ng-template[etSelectValue]` - it renders inside the trigger with the selected items as context. While `mixed` is true, `mixedLabel` takes precedence and the custom value template is not rendered:

```html
<et-select [formField]="demoForm.fruits" multiple>
  <ng-template etSelectValue let-items>{{ items.length }} fruits picked</ng-template>

  @for (fruit of fruits; track fruit.value) {
  <et-select-option [value]="fruit.value">{{ fruit.label }}</et-select-option>
  }
</et-select>
```

A searchable country picker with flags in the options and in the trigger:

@example select/select-country

In a **searchable single** select the rich template is the _resting_ display only: while the field is focused (edit mode) it gives way to the selected option's plain-text label inside the search input, so keyboard editing behaves like any searchable single select - the label is selected on open (type to replace it), Backspace edits the visible text, and erasing it clears the selection. The rich template returns once the field is blurred. (This is what stops a lone Backspace on a rich, input-empty field from silently wiping the value.)

## Headless composition

The Tier 3 component wires `[etSelect]` + `[etSelectTrigger]` + `ng-template[etSelectSurface]` + `[etSelectListbox]` + `[etSelectOption]`. Compose them directly for custom markup - the surface template mounts into an anchored overlay (mirroring the anchor's width) when the select opens:

```html
<div #select="etSelect" [(value)]="value" etSelect>
  <button etSelectTrigger type="button">{{ select.displayValue() ?? 'Pick one' }}</button>

  <ng-template etSelectSurface>
    <et-select-panel>
      <div etSelectOption value="a">Option A</div>
      <div etSelectOption value="b">Option B</div>
    </et-select-panel>
  </ng-template>
</div>
```

`[etSelectTrigger]`, `ng-template[etSelectSurface]`, `[etSelectListbox]`, `[etSelectViewport]`, `ng-template[etSelectValue]` and the state templates (`etSelectLoading`, `etSelectError`, `etSelectEmpty`) take no inputs. `[etSelectOption]` takes the same four inputs as `et-select-option`. The rest:

| Directive                             | Input                   | Type                              | Default     | Description                                                                                                            |
| ------------------------------------- | ----------------------- | --------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------- |
| `[etSelectOptionGroup]`               | `label`                 | `string`                          | `''`        | Section label - used as the group's `aria-label` when no header element registers.                                     |
| `input[etSelectSearch]`               | `query`                 | `string`                          | `''`        | The search query. Two-way bindable.                                                                                    |
| `input[etSelectSearch]`               | `autocomplete`          | `string`                          | `'off'`     | The search input's `autocomplete` attribute. An empty string removes it.                                               |
| `ng-template[etSelectOptionTemplate]` | `options`               | `readonly TOption[] \| undefined` | `undefined` | Type witness only - bind the same array as the select's `options` to carry its element type into the template context. |
| `[etSelectOptions]`                   | `etSelectOptions`       | `SelectOptionsFromQuery<T>`       | -           | Required. The bundle from `selectOptionsFromQuery` / `selectOptionsFromV2Query` - see [async options](#async-options). |
| `[etSelectVirtualOption]`             | `etSelectVirtualOption` | `SelectItem`                      | -           | Required. The windowed item this row renders - see [large option lists](#large-option-lists-virtualization).           |

`et-select-panel` provides the styled panel chrome (it carries the `[etSelectListbox]` role and re-applies the surface/color theme context inside the detached overlay pane). One caveat for fully custom surfaces: options inside a lazy `ng-template` only bind once rendered, so a preselected value's label resolves after the first open. `et-select` avoids this by keeping the projected options rendered (hidden) while closed.

## Search

@example select/select-searchable

In a headless composition, `etSelectSearch` can also live inside the surface template (in the panel) - there it acts as a pure query box that always shows its placeholder, like the [menu](/components/menu)'s search (the phone input's country picker works this way).

Opt into search by projecting an `<input etSelectSearch />` - it renders **inline in the field** (combobox pattern): in multi mode it flows after the chips, tag-input style; in single mode **the input doubles as the value display** - it shows the selected label, which gets text-selected on open so typing replaces it, and is restored when the panel closes. The input becomes the field's tab stop and takes over the combobox ARIA from the trigger. Typing opens the panel; with the default `filterMode="internal"` it hides non-matching options (case-insensitive label match), and when nothing matches the panel shows an empty row (override with `ng-template[etSelectEmpty]`). The first <kbd>Escape</kbd> clears the query, the second closes the panel; the query also clears when the panel closes or a multi commit adds a value. Clicking into the input never closes the panel - the chevron toggles it. The panel animates its block size when content changes while open (filtering, async results).

Because the input replaces the trigger's value display, it also **inherits the select's `placeholder`** while nothing is selected - give the input its own (`<input etSelectSearch placeholder="Search users" />`) whenever the empty field should read as a search box rather than as the field's own prompt. While the select is `readonly` (or a multi selection hit `maxSelection`) the input is locked: no caret, no text cursor.

### Async options

Try it live in Storybook: `Components/Forms/Select` → `Async options`.

With `filterMode="external"` the select never hides options itself - react to `(queryChange)`, drive your data source and render the options with an `@for`. Bind `loading`, `loadError` and `hasMoreItems` for the panel's async states. `selectOptionsFromQuery` wires an `@ethlete/query` query up in one call:

```ts
users = selectOptionsFromQuery({
  queryCreator: searchUsers,
  args: (query, page) => (query() ? { queryParams: { q: query(), page: page() } } : null),
  toOptions: (res) => res.items,
  toHasMore: (res) => res.page < res.totalPages,
});
```

Bind the returned bundle with the `[etSelectOptions]` directive and it wires everything for you - `loading`, `loadError`, `hasMoreItems`, `filterMode="external"`, and the `setQuery`/`loadMore` plumbing - so you only render the options:

```html
<et-select [formField]="form.assignee" [etSelectOptions]="users">
  <input etSelectSearch placeholder="Search users" />
  @for (user of users.options(); track user.id) {
  <et-select-option [value]="user.id">{{ user.name }}</et-select-option>
  }
</et-select>
```

`[etSelectOptions]` accepts the bundle from either factory (both return the same shape), so the v2 adapter binds identically. Prefer it over wiring the inputs by hand; the explicit form below is equivalent and still supported when you need to intercept an individual binding:

```html
<et-select
  [formField]="form.assignee"
  [loading]="users.loading()"
  [loadError]="users.error()"
  [hasMoreItems]="users.hasMore()"
  (queryChange)="users.setQuery($event)"
  (loadMore)="users.loadMore()"
  filterMode="external"
>
  <input etSelectSearch placeholder="Search users" />
  @for (user of users.options(); track user.id) {
  <et-select-option [value]="user.id">{{ user.name }}</et-select-option>
  }
</et-select>
```

Upgrading from a version where this input was called `error`? `et update` renames it to `loadError` in templates, along with `customValueSeparators` → `separators` and `normalizeCustomValue` → `normalizeValue`. Or run the migration yourself:

```bash
yarn nx g @ethlete/components:migrate-select-input-renames
```

The factory debounces the query (`debounceTime`, default 300ms), skips requests below `minQueryLength`, and maps failures to the error row's text (`toErrorMessage`, default: the response's first error message, else `SELECT_LABELS.error`) instead of passing them to the app's `ErrorHandler`. **Pagination is built in:** `args` receives a `page` signal (starting at `initialPage`, default `1`) that resets on every query change and advances when you call `loadMore()`. Each page is its own query on a [paged query stack](/query/stacks#paged-queries): a query change drops the loaded pages and any page still in flight. Return only the current page's slice from `toOptions` - the factory appends each page to the accumulated `options`. Derive `hasMore` via `toHasMore` and wire `loadMore` to `(loadMore)`; it's a no-op while loading, when skipped, or once `hasMore` is false. To preload options so the panel isn't empty on first open, let `args` return request args for the empty query (return `null` instead to require a query first).

::: tip Derive `hasMore` exactly
Take it from a field that states the end (`res.nextPage !== null`, `res.currentPage < res.totalPageCount`), not from a heuristic like "a full page means there is more" - with the latter, a last page that happens to be full leaves the load-more control up for one page too many. The factory has a backstop for when that happens anyway: a page that comes back **empty**, or that repeats the previous page (which is what an API asked for a page past the end usually serves), is dropped instead of appended and ends the pagination - so the trail of options never duplicates and the control disappears.
:::

<kbd>Enter</kbd> never picks an option of an older search: while the shown options still answer the previous text (the debounce and the request), it does nothing and the panel stays open, also when no option is left on screen. A custom value still commits. Wired by hand, the select knows this from `loading`, so set it as soon as the search starts. It cannot tell what else `loading` may stand for there: text typed while `loading` is set picks nothing until it ends, even when a shown option matches.

#### How a wait is reported

`loading` is one input, but the select reports four different waits - the point being that a request
that answers quickly should leave no trace at all:

| Situation                                                          | What the reader sees                                                                                                             |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Nothing on screen yet (first page, new query with no matches left) | A row the height of an option, empty at first, with the spinner and `SELECT_LABELS.loading` fading in after ~200ms               |
| Options already on screen                                          | They stay exactly where they are; a 2px indeterminate bar runs along the panel's top edge, like the [table](/components/table)'s |
| The reader clicked load-more                                       | That control becomes a loading row in its own place, at its own height - no bar, because the wait is already reported there      |
| The panel is closed (the initial load, a reload after closing)     | A spinner in the trigger, fading in after ~200ms; if the panel opens while it shows, it still finishes its ~300ms first          |

The reserved row is what keeps a fast response from flickering: the panel opens at the height its
options will need, so a first page that lands inside those ~200ms replaces an empty row rather than a
spinner nobody had time to read. Every indicator holds for a moment once shown (~300ms), so it cannot
blink out either, and the spinners fade in and out on opacity alone. `ng-template[etSelectLoading]` still replaces the row's content wholesale - its own
height is yours to keep stable.

The control stays out of the tab order, since focus never leaves the trigger: from the keyboard, <kbd>ArrowDown</kbd> on the last loaded option loads the next page, and the next <kbd>ArrowDown</kbd> moves into it once it arrives.

While a load-more request is in flight the control is disabled (`requestLoadMore` is a no-op until it
settles), and the panel exposes which wait it is in through `SelectDirective`: `loading()` is the raw
flag, `showLoadingIndicator()` is the deferred one to paint from, `loadingMore()` says whether the
reader asked for the next page. A headless composition can read the same three.

#### Values without a loaded option

An edit form usually holds a stored id whose option is not on the first page (or `args` returns `null` for the empty query, so nothing loads before a search). With no option for the value, the select falls back to a label it saw earlier, then to the raw value itself if it is a string - so the trigger reads `u_42` - and shows nothing for a number. Pass `displayWith` to name such values; a loaded option's label always wins over it:

```html
<et-select [formField]="demoForm.assignee" [etSelectOptions]="users" [displayWith]="userName">…</et-select>
```

```ts
protected userName = (id: string) => this.assigneeName() ?? id;
```

Apps still on the [legacy `V2QueryClient`](/query/legacy) use `selectOptionsFromV2Query` instead - same config shape and returned signal bundle, but `queryCreator` takes a legacy creator (from `client.get(...)` or a `createLegacyQueryCreator` interop wrapper) and `args` builds the `prepare()` arguments. Options stay rendered while the next request loads, matching the current-system adapter. A wrapper over a creator cloned with `reportErrors: false` works the same: a failed search shows only in the select and never reaches the `ErrorHandler`.

### Custom values

@example select/select-custom-values

With `allowCustomValues`, the query becomes committable as a value of its own. Whenever the (normalized) query is neither an existing selection nor an exact label match of a visible option, the panel ends in a **"Create …" row** - a real listbox option, so it takes part in virtual focus: it holds <kbd>Enter</kbd> when nothing else matches, and stays one <kbd>ArrowDown</kbd> away while options still match (you can create `java` even while `javascript` is listed). In multi mode a committed custom value becomes a chip and the search clears, and the panel lists it as a checked option after the others (filtered like them) so it can be unchecked there; in single mode it becomes the value and the panel closes. The row's leading text is configurable via `createLabel` (else [`SELECT_LABELS.create`](/components/localization)); headless compositions render their own row bound to `customValueCandidate()` and mark it with `customValueOption` (or call the public `commitCustomValue(raw)` imperatively).

The tag-input ergonomics are available on top:

- **`separators`** - the same input as the tag input's, default `[]`. Single characters (e.g. `[',']`) commit the pending text the moment they are typed, and split pasted text on separators/newlines into several values (multi mode). A paste is spliced into the text already in the field at the caret, as in the tag input. Multi-character entries are key names (`['Tab']`) that commit the pending text on keydown. Enter always commits, listed or not. Text that matches the label of a visible option (case-insensitively) commits that option's value, never the label as a string - through a separator, a paste, or a close commit alike. Pasted pieces the select refuses (a duplicate, one past `maxSelection`, one `normalizeValue` rejects) stay in the search field so they can be fixed, as in the tag input.
- **`commitCustomValueOnClose`** - pending text commits instead of being discarded when the panel closes via <kbd>Tab</kbd> or an outside click (an <kbd>Escape</kbd> close never commits - it clears the query first).
- **`normalizeValue`** - maps raw text to the stored value, return `null` to reject; defaults to trimming.
- **`maxSelection`** - caps the number of selected values (multi mode); at the cap the search input locks (like the tag input's `maxSelection`) and every still-unselected option renders disabled (skipped by keyboard navigation, like any disabled option) until a value is removed. Selected options stay enabled for deselection.

Prefer this over [`et-tag-input`](/components/text-inputs#tag-input) whenever suggestions/autocomplete are involved - it is a superset of the tag input's behavior with an option list on top. The tag input remains the deliberately minimal variant for pure free-text entry with no panel at all.

### Adding new options

With `allowAddNew`, the panel ends in a distinct "Add new" action row (label via `addNewLabel`). Picking it emits `(addNew)` with the current search query and closes the panel - open a creation dialog (or create inline), then set the new value yourself:

```html
<et-select [formField]="form.project" (addNew)="openCreateProjectDialog($event)" allowAddNew>
  <input etSelectSearch placeholder="Search projects" />
  @for (project of projects(); track project.id) {
  <et-select-option [value]="project.id">{{ project.name }}</et-select-option>
  }
</et-select>
```

Unlike `allowCustomValues` (which commits the raw query string directly), the add-new flow leaves creating the value entirely to you - use it when new entries need real backing data. See the `AddNewOption` story for a working example.

### Command picker

@example select/select-pick-only

Set `pickOnly` to use a single select as a fire-and-forget "add" picker (search → pick → append to an external list): committing an option emits `(pickOption)` with the picked value **without ever writing `value`**, so the select stays empty and immediately ready for the next pick. Use it when the select feeds a list you own rather than holding a value of its own - it removes the set-then-clear dance (and its race with the `[(value)]` write-back) that a `valueChange`-based picker needs.

```html
<et-select [pickOnly]="true" (pickOption)="addMember($event)" placeholder="Add a member">
  <input etSelectSearch placeholder="Search people" />
  @for (person of people(); track person.id) {
  <et-select-option [value]="person.id">{{ person.name }}</et-select-option>
  }
</et-select>
```

Picking closes the panel, like any single select. For a picker the user runs several times in a row - adding people to a list - add `multiple`: the panel stays open with the search query cleared, ready for the next pick.

A `pickOnly` select never displays a value of its own - no chips, no trigger label, no clear button, and the field label does not float over a bound value. So bind `value` to the list you own and the panel checks the options it covers, exactly like a normal multi-select, while every add and remove still travels out through `(pickOption)`:

```html
<et-select [value]="memberIds()" (pickOption)="toggleMember($event)" pickOnly multiple placeholder="Add a member">
  <input etSelectSearch placeholder="Search people" />
  @for (person of people(); track person.id) {
  <et-select-option [value]="person.id">{{ person.name }}</et-select-option>
  }
</et-select>
```

`pickOption` fires on every commit, including one for an already-checked option - the select never toggles the value itself, so treat the payload as "the user acted on this one" and add or remove it in your own list.

`pickOption` also fires in normal (non-`pickOnly`) single selects - there it accompanies the value selection, as a "the user actively picked this" signal distinct from `valueChange` (which also fires on programmatic writes and clears).

## Option groups

Wrap options in `et-select-option-group` to render labelled sections in the listbox - filter bars, categorized lists. Grouping is purely presentational: options still register flat, so keyboard navigation and typeahead run across the whole list regardless of section.

```html
<et-select [formField]="form.player" filterMode="internal">
  <input etSelectSearch placeholder="Search players" />
  <et-select-option-group label="Forwards">
    <et-select-option value="mbappe">Kylian Mbappé</et-select-option>
    <et-select-option value="haaland">Erling Haaland</et-select-option>
  </et-select-option-group>
  <et-select-option-group label="Midfielders">
    <et-select-option value="bellingham">Jude Bellingham</et-select-option>
  </et-select-option-group>
</et-select>
```

Each group is a `role="group"` with `aria-labelledby` pointing at its header. With `filterMode="internal"` a group **hides itself once all of its options are filtered out**, so search never leaves an empty section header behind. The design token `--et-select-option-group-label-font-size` (default `12px`) sizes the header. For custom markup, the headless `[etSelectOptionGroup]` directive works the same way - set `label` (used for `aria-label` when no header element registers) around your projected `[etSelectOption]`s.

@example select/select-option-group 360px

## Large option lists (virtualization)

For big client-side lists, pass the options as data instead of projecting `et-select-option`s - the select renders the rows itself and **virtualizes** them: only the rows near the panel's viewport exist in the DOM (2000 options ≈ 15 rendered nodes), with block paddings standing in for the rest of the scroll height. Keyboard navigation, typeahead, internal filtering and label resolution still work across the **full** data set, because every entry registers as an option - only the rendering is windowed.

Windowing turns itself on **only past ~40 visible rows** - more than a panel shows at once. A shorter list (or a long one filtered down to a handful of matches) renders in full, so `options` is also the right input for small static lists: it costs nothing extra there, and no scroll listener, row churn or width floor is set up for it.

```html
<et-select [formField]="form.item" [options]="items" placeholder="Pick an item">
  <input etSelectSearch placeholder="Search 2000 items" />
</et-select>
```

```ts
items: SelectOptionData[] = hugeList.map((entry) => ({ value: entry.id, label: entry.name }));
```

Each entry is `{ value, label, disabled? }` (`SelectOptionData`); values must be unique. Extra fields on an entry are kept and handed to the row template. Rows render as the plain `label` by default - project an `ng-template[etSelectOptionTemplate]` to customize them, with the source entry as context (see the `OptionTemplate` story). `let-user`'s type widens to the base `SelectOptionData` unless the template's own `[options]` is also bound to the same array, which carries `users`'s element type - extra fields included - into the context:

```html
<et-select [formField]="form.assignee" [options]="users">
  <ng-template [options]="users" etSelectOptionTemplate let-user>
    <span class="user-row">{{ user.label }} - {{ user.email }}</span>
  </ng-template>
</et-select>
```

Notes:

- Rows are assumed to share one uniform height (the first rendered row is measured). Wildly varying row heights are not supported.
- With `[mirrorPanelWidth]="false"` the panel sizes to its content, which windowing would otherwise make it resize on every scroll (only the rows around the scroll offset exist to size it). While a list is windowed the viewport therefore keeps the widest width it has needed as a floor, so a scrolling panel only ever grows; a new search query drops the floor so the panel can fit the new rows again. An unwindowed (short) list needs none of that and sizes to its rows normally.
- Data-driven options can be combined with projected `et-select-option`s (e.g. a pinned entry), which render normally after the windowed rows and are not virtualized. Option groups are presentational wrappers around _projected_ options and don't apply to the flat `options` data.
- For unbounded/server-side datasets, the [async options](#async-options) pattern (`filterMode="external"` + `hasMoreItems`/`loadMore`) remains the right tool - `options` composes with it, since you control the array you bind.
- Headless: mark your scroll container with `[etSelectViewport]`, render `select.virtualizedItems()` with `[etSelectVirtualOption]="item"` rows, and apply `select.virtualWindow.paddingTop()/paddingBottom()` as block paddings around them. Without a registered viewport - or below the windowing threshold - every visible option renders (no windowing). `SelectItem.element()` is `null` while a data-driven option is outside the rendered window.

## Panel placement

The panel opens **below the field and stays there**, shrinking to the space it has (`--et-select-panel-max-height`, default `40vh`, is an upper bound - never a floor). It only moves above the field when less than `160px` are left below it, and if neither side has that much, the roomier one wins.

That is a deliberate trade against floating-ui's usual flip: a shorter scrollable list under the field beats a full-height one above it, and - because the decision reads only the space around the field, never the panel's own height - **a panel already open never jumps sides**. Filtering, async options arriving or the animated block-size that follows them all resize the panel in place. A panel above the field cannot avoid moving: it grows away from the field, so its top edge travels with every content change - one more reason to prefer below.

The threshold lives on the anchored overlay strategy as [`minAvailableSpace`](/components/overlays#anchored-overlays-and-the-arrow), which the [cascader](/components/cascader) panel uses the same way.

## Keyboard interaction

Focus stays on the trigger the whole time; options receive _virtual_ focus, exposed via `aria-activedescendant`.

| Key                                                                         | Closed                                                                                                                                           | Open                                                                                                                                                                    |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| <kbd>Enter</kbd> / <kbd>Space</kbd>                                         | Opens the panel                                                                                                                                  | Commits the active option and closes (multi: toggles it, stays open)                                                                                                    |
| <kbd>ArrowDown</kbd> / <kbd>ArrowUp</kbd>                                   | Opens the panel                                                                                                                                  | Moves virtual focus (no wrap); <kbd>ArrowDown</kbd> on the last option emits `loadMore` while `hasMoreItems` is set                                                     |
| <kbd>Home</kbd> / <kbd>End</kbd>                                            | -                                                                                                                                                | First / last enabled option (the [select-all](#select-all) row counts as the first)                                                                                     |
| <kbd>Escape</kbd>                                                           | Nothing, also in a search input: the selection and its label stay, and the key is not handled, so an enclosing dialog or overlay can close on it | Closes without committing                                                                                                                                               |
| <kbd>Tab</kbd>                                                              | Moves focus on                                                                                                                                   | Closes, focus moves on                                                                                                                                                  |
| Printable characters                                                        | Single: commits the first matching option directly (like a native `<select>`); multi: nothing                                                    | Moves virtual focus to the first match                                                                                                                                  |
| <kbd>Shift</kbd>+<kbd>ArrowDown</kbd> / <kbd>Shift</kbd>+<kbd>ArrowUp</kbd> | -                                                                                                                                                | Multi: moves virtual focus and toggles the option it lands on                                                                                                           |
| <kbd>Ctrl</kbd>+<kbd>A</kbd> / <kbd>Cmd</kbd>+<kbd>A</kbd>                  | -                                                                                                                                                | Multi: selects every visible, enabled option (up to `maxSelection`), or deselects them once all are selected. With text in the search input it selects the text instead |

Typeahead follows the listbox pattern: repeating one character (<kbd>b</kbd>, <kbd>b</kbd>) cycles through the options that start with it, and a <kbd>Space</kbd> typed within the typeahead window is part of the query ("new york"), not a commit.

Clicking anywhere on the form field's control frame - not just the trigger - opens the panel (the frame is the visual "input box", so all of it is clickable); clicking outside while open closes it. Hovering an option moves virtual focus to it, and the pointer highlight clears when the pointer leaves the list (like in the [menu](/components/menu)) - a keyboard-set highlight stays visible without hover. The keyboard outline shows only when the keyboard opened the panel or moved the highlight: a click-opened panel marks the selected option active without an outline, and moving the pointer after arrow-key navigation hands the highlight to the option under it.

## Accessibility

- The trigger is a `role="combobox"` element with `aria-haspopup="listbox"`, `aria-expanded`, `aria-controls` (the listbox id while open) and `aria-activedescendant` (the active option while open). It is not a native `<button>` - chips carry remove buttons, and buttons cannot nest - so the trigger directive manages `tabindex` (`0`, `-1` while disabled) and `aria-disabled` itself. It is labelled by the form field's `et-label` plus its own content, and carries `aria-required`/`aria-invalid`/`aria-describedby` from the form-field wiring. **With an inline search input, the input takes over the combobox role and all of this wiring** - the trigger element becomes a plain container.
- The panel content is a `role="listbox"` (`aria-multiselectable` when `multiple`); options are `role="option"` with `aria-selected`, `aria-disabled` and stable ids (an `id` you set on an option is kept and used for `aria-activedescendant`). The select-all row is an option too, but carries `aria-checked` (`true`, `false` or `mixed`) instead of `aria-selected`, since it reports how many options are selected rather than being a choice itself. Options are never tab stops, and neither are the chips or their remove buttons.
- The panel opens without moving DOM focus and closing restores nothing - focus simply never left the trigger. A press on a group label, a state row, "Load more" or "Add new" does not move it either. A focusable element in your own empty, loading or error template takes the focus on a press, and the panel stays open.
- `touched` is set on trigger blur, so errors display after the user leaves the field.
- Dev mode throws when the trigger or surface is missing, or when a sub-directive is placed outside `[etSelect]`.

## Theming

The trigger inherits the form field's chrome (border, focus ring, sizes, label modes - including floating labels). Colors come from the app-registered [surface/color theme systems](/core/theming); the panel re-applies the trigger location's theme context inside the overlay and elevates the surface one step. The check mark of a selected option and the keyboard-active outline use `--et-tone-text`, so both keep a 3:1 contrast on a light surface. A selected option shows only the check, with no fill.

### Ghost variant

Set `variant="ghost"` on the wrapping `et-form-field` for a select in a toolbar or table cell: no resting border, and a muted value that turns to the full text colour while active. Hover and focus still draw the frame. See the [form field variants](/components/forms#field-shell-variants).

```html
<et-form-field variant="ghost">
  <et-select [formField]="form.status" />
</et-form-field>
```

The clear button and the chevron render in the form field's [suffix slot](/components/forms#one-suffix-stack), on the shared `.et-input-clear` / `.et-input-picker-trigger` presentation every control's in-field affordances use - ahead of a consumer's own `[etInputSuffix]` and the busy spinner. Their size follows `--et-form-field-affix-icon-size`, so it tracks the field's `size` like every other control.

The panel scrolls under the library [scrollbar](/components/scrollbar) instead of the platform one: it fades in while the options scroll or the pointer is over the panel, and takes the `--et-scrollbar-*` tokens.

Public design tokens:

| Token                                      | Default   | Purpose                                                                   |
| ------------------------------------------ | --------- | ------------------------------------------------------------------------- |
| `--et-select-panel-max-height`             | `40vh`    | Panel max height (scrolls); capped further by the space next to the field |
| `--et-select-panel-padding`                | `6px`     | Panel inner padding                                                       |
| `--et-select-option-height`                | `36px`    | Option row min height                                                     |
| `--et-select-option-padding-inline`        | `10px`    | Option horizontal padding                                                 |
| `--et-select-option-gap`                   | `8px`     | Gap between check icon and label                                          |
| `--et-select-option-border-radius`         | `6px`     | Option row corner radius                                                  |
| `--et-select-option-font-size`             | `14px`    | Option font size                                                          |
| `--et-select-option-letter-spacing`        | inherited | Option letter spacing                                                     |
| `--et-select-option-check-size`            | `16px`    | Selected check icon size                                                  |
| `--et-select-option-group-label-font-size` | `12px`    | [Option group](#option-groups) header font size                           |

The panel and option group tokens inherit, so setting one on `et-select-panel`, `et-select-option-group` or any ancestor reaches the parts that read it.

The colour tokens below have no value of their own: unset, each falls back to the surface or colour theme as described above. Set them on `:root` or on any ancestor of the overlay pane, because the panel is rendered outside the field.

| Token                                      | Unset                           | Purpose                                                                |
| ------------------------------------------ | ------------------------------- | ---------------------------------------------------------------------- |
| `--et-select-panel-background`             | the elevated surface background | Panel and sticky search row background                                 |
| `--et-select-panel-border-color`           | `--et-surface-border`           | Panel border (always `1px`)                                            |
| `--et-select-panel-color`                  | `--et-surface-text`             | Panel text colour                                                      |
| `--et-select-option-hover`                 | 12% `--et-surface-tint` tint    | Background of the option under the pointer                             |
| `--et-select-option-hover-color`           | inherited                       | Text colour of the option under the pointer                            |
| `--et-select-option-active`                | `transparent`                   | Background of the keyboard-active option (the ink outline stays)       |
| `--et-select-option-active-color`          | inherited                       | Text colour of the keyboard-active option                              |
| `--et-select-option-active-outline-color`  | `--et-tone-text`                | Outline colour of the keyboard-active option; `transparent` hides it   |
| `--et-select-option-selected-color`        | inherited                       | Text colour of a selected option; hover and active colours win over it |
| `--et-select-option-check-color`           | `--et-tone-text`                | The selected check                                                     |
| `--et-select-option-check-order`           | `0` (after the label)           | CSS `order` of the check; `-1` moves it before the label               |
| `--et-select-option-divider-width`         | `0px`                           | Border between two adjacent option rows                                |
| `--et-select-option-divider-color`         | `--et-surface-border`           | Colour of that border                                                  |
| `--et-select-panel-action-color`           | `--et-tone-text`                | Text of the "Load more" and "Add new" rows                             |
| `--et-select-panel-action-hover`           | 12% `--et-surface-tint` tint    | Their hover background                                                 |
| `--et-select-panel-action-separator-color` | `--et-surface-border`           | The line above them                                                    |

The trigger's value reads the form field's `--et-form-field-value-color`, `--et-form-field-value-active-color`
and `--et-form-field-letter-spacing`, like an `et-input` (see [Forms › Theming](/components/forms#theming)).

### Icons

The select draws three glyphs of its own: the trigger chevron (also the rotated chevron on the "Load more"
row), the clear button and the selected check. `provideSelectIcons()` swaps them by icon name for every select
below that injector; register a name outside the built-in `et-*` set with `provideIconOverrides()`:

```ts
// app.config.ts
providers: [
  provideSelectIcons({ chevron: 'app-caret', check: 'app-tick' }),
  provideIconOverrides({ name: 'app-caret', data: caretSvg }, { name: 'app-tick', data: tickSvg }),
],
```

| Key       | Default        |
| --------- | -------------- |
| `chevron` | `'et-chevron'` |
| `clear`   | `'et-times'`   |
| `check`   | `'et-check'`   |

To replace a built-in glyph everywhere in the app instead, override its `et-*` name with `provideIconOverrides()`
alone.

## Error codes

The select domain owns the `ET1000`–`ET1099` range - see [error codes](/components/error-codes#select-et10xx).
