# Query forms

A **query form** binds on-screen controls (a search input, a sort select, filter
checkboxes) to typed fields that debounce, serialize to the URL query params, and
feed your query args - so a filtered, sorted, paged list is fully described by its
URL and survives reload, share and back/forward.

There are two implementations:

- **`defineQueryForm`** - the signals-first form (recommended for new code).
  Built on [Angular signal forms](https://angular.dev/guide/forms/signals), so
  fields bind to `@ethlete/components` controls with `[formField]` and everything
  is a signal.
- **`QueryForm`** - the deprecated reactive-forms class. It remains exported for
  migration; see [below](#legacy-queryform).

## Quickstart

```ts
import { Component } from '@angular/core';
import { FormField } from '@angular/forms/signals';
import { InputDirective } from '@ethlete/components';
import { defineQueryForm, searchQueryField, sortQueryField, queryField, withArgs } from '@ethlete/query';

@Component({
  imports: [FormField, InputDirective],
  template: `<input [formField]="qf.fields.search" etInput placeholder="Search" />`,
})
export class UsersComponent {
  qf = defineQueryForm({
    fields: {
      search: searchQueryField(),
      sort: sortQueryField(),
      page: queryField<number>({ defaultValue: 1, isResetBy: ['search', 'sort'] }),
    },
  }).observe();

  users = getUsers(
    withArgs(() => {
      const { search, sort, page } = this.qf.value();

      return { queryParams: { query: search, sortBy: sort?.active, sortOrder: sort?.direction, page } };
    }),
  );
}
```

- `fields` maps a name to a **field creator**. Each field is exposed on
  `qf.fields.<name>` as a signal-forms field - bind it to any control that
  implements the signal-forms control contract (every `@ethlete/components` form
  control does) with `[formField]`.
- `qf.value()` is the **committed** value signal - debounced and reset-resolved -
  ready to feed straight into query args.
- `.observe()` starts syncing with the URL. Call it once, after construction.

## Field creators

| Creator                            | Value type          | Notes                                                                                                                                                                 |
| ---------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `queryField<T>()`                  | `T` / `T \| null`   | Generic field - see [Generic fields](#generic-fields).                                                                                                                |
| `searchQueryField()`               | `string`            | Empty is `''`, which writes no param. Debounced 300ms; clearing applies immediately. Reads the URL back as a string, so `?search=2024` stays `'2024'`.                |
| `sortQueryField()`                 | `Sort \| null`      | Serialized as `active:direction` (e.g. `name:asc`).                                                                                                                   |
| `tableSortQueryField()`            | `TableSortEntry[]`  | The table's multi-column sort; `[]` when unsorted. One `key:direction` param per column - see [Binding a table sort](#binding-pagination-page-size-and-a-table-sort). |
| `stringArrayQueryField()`          | `string[] \| null`  |                                                                                                                                                                       |
| `numberArrayQueryField()`          | `number[] \| null`  |                                                                                                                                                                       |
| `booleanArrayQueryField()`         | `boolean[] \| null` |                                                                                                                                                                       |
| `dateQueryField()`                 | `Date \| null`      | Writes an ISO string (`2026-09-01T08:00:00.000Z`) to the URL and reads back any `Date`-parseable one; `2026-09-01` reads as local midnight.                           |
| `dateQueryField({ as: 'string' })` | `string \| null`    | For the date and time controls: the URL carries the control's `valueFormat` string verbatim - see [Binding a date control](#binding-a-date-control).                  |
| `dateArrayQueryField()`            | `Date[] \| null`    | Writes each date as an ISO string, like `dateQueryField()`.                                                                                                           |

Every creator accepts the same options:

| Option                    | Default                                          | Description                                                                                                             |
| ------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `defaultValue`            | `null` (`''` for search, `[]` for table sort)    | Value the field starts at. Elided from the URL and ignored by the filter count. A function is evaluated lazily.         |
| `debounce`                | - (`300` for `searchQueryField`)                 | Milliseconds to wait before committing a change.                                                                        |
| `disableDebounceIfFalsy`  | `false` (`true` for search)                      | Commit immediately when the new value is falsy (e.g. clearing a search).                                                |
| `appendToUrl`             | `true`                                           | Write the field to the URL. `false` makes the field a read-only mirror: it still tracks the param another owner writes. |
| `appendDefaultValueToUrl` | `false`                                          | Write the field even when it holds its default.                                                                         |
| `isResetBy`               | -                                                | Sibling field(s) whose change resets this field to its default (single key or list). Transitive - see below.            |
| `skipInFilterCount`       | `false` (`true` for search, sort and table sort) | Exclude from `activeFilterCount`.                                                                                       |
| `skipAutoTransform`       | `false`                                          | Keep the raw URL value: no number/boolean coercion and no `ET_NULL__`/`ET_EMPTY_ARRAY__` sentinels.                     |
| `queryParamToValue`       | -                                                | Custom URL → value transform.                                                                                           |
| `valueToQueryParam`       | -                                                | Custom value → URL transform.                                                                                           |

### Generic fields

`queryField<T>()` is typed by its `defaultValue`:

| Declaration                                                    | Value type       | Reads the URL back as                                                     |
| -------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------- |
| `queryField<number>({ defaultValue: 1 })`                      | `number`         | a number; `?page=abc` falls back to the default                           |
| `queryField<boolean>({ defaultValue: false })`                 | `boolean`        | `true` for `'true'`, `false` for `'false'`, the default for anything else |
| `queryField<string>({ defaultValue: 'all' })`                  | `string`         | the string as written, so `?status=7` stays `'7'`                         |
| `queryField<string[]>({ defaultValue: [] })`                   | `string[]`       | a list; a single value reads as a one-item list                           |
| `queryField<string>()`                                         | `string \| null` | the string as written; `null` when absent                                 |
| `queryField<number>({ queryParamToValue: transformToNumber })` | `number \| null` | whatever `queryParamToValue` returns                                      |

On a field with a non-null default, a reset, an unreadable URL value and a `queryParamToValue` that
returns `null` all fall back to the default. Declare `T | null` to allow an
explicit `null` beside a default - `queryField<string | null>({ defaultValue: 'all' })` - which the URL
carries as `ET_NULL__`. A native `<input type="number">` writes `null` when cleared, so a field bound
to one needs `number | null`.

Any other type needs a `queryParamToValue`, and the type check says so: `queryField<number>()`
without a default, and a `Date` or object default. The URL does not say whether `?id=123` is a
number or a string, so the field does not guess.

### Binding pagination, page size and a table sort

`et-pagination` and `et-page-size-select` are not signal-forms controls, so `[formField]` does not
bind them. Both take a two-way `model`, which binds to the field's writable value signal. The edit
commits like a bound control's, so `isResetBy` applies:

```ts
qf = defineQueryForm({
  fields: {
    limit: queryField<number>({ defaultValue: 25 }),
    page: queryField<number>({ defaultValue: 1, isResetBy: ['search', 'limit'] }),
  },
}).observe();
```

```html
<et-page-size-select [(pageSize)]="qf.fields.limit().value" />
<et-pagination [(page)]="qf.fields.page().value" [totalPages]="totalPages()" />
```

The table's `sort` is a two-way `model` too; bind it to a `tableSortQueryField()`. Its `TableSortEntry`
(`{ key, direction }`) has the shape of the table's `TableSort`, so nothing maps between them:

```ts
qf = defineQueryForm({
  fields: {
    sort: tableSortQueryField(),
    page: queryField<number>({ defaultValue: 1, isResetBy: 'sort' }),
  },
}).observe();
```

```html
<et-table [(sort)]="qf.fields.sort().value" sortMode="server" … />
```

The URL carries one `key:direction` param per sorted column, in priority order
(`?sort=rank:desc&sort=name:asc`). An entry with an empty key or a direction other than `asc`/`desc` is
dropped, and so is a repeat of a key, so a hand-edited URL keeps the readable columns; with none left the
field falls back to its default. A default sort (`defaultValue: [{ key: 'date', direction: 'desc' }]`)
stays out of the URL, and clearing it below that default writes `ET_EMPTY_ARRAY__`.

`sortQueryField()` stays the single-column field for a sort select.

### Binding a date control

The `@ethlete/components` date and time controls (`et-date-input`, `et-date-time-input`,
`et-time-input`) hold a `string | null` in their `valueFormat`, not a `Date`, so a plain
`dateQueryField()` does not bind to them under `strictTemplates`. Pass `as: 'string'`:

```ts
@Component({
  imports: [FormField, DATE_INPUT_IMPORTS],
  template: `<et-date-input [formField]="qf.fields.from" valueFormat="yyyy-MM-dd" />`,
})
export class EventsComponent {
  qf = defineQueryForm({ fields: { from: dateQueryField({ as: 'string' }) } }).observe();
}
```

The field writes the control's string to the URL as is (`?from=2026-09-01`) and reads it back
unchanged, so a year-precision `2026` stays a string. Empty is `null`, which writes no param.

### The transforms the typed creators use

Every creator above is `queryField()` with a `queryParamToValue` (and, for the sorts and dates, a
`valueToQueryParam`) already set. Those functions are exported, so a custom field can reuse one
instead of re-deriving it - a `queryField<Date | null>()` inside a wrapper, or a transform that runs
one of them and then narrows further:

`transformToString`, `transformToStringArray`, `transformToNumber`, `transformToNumberArray`,
`transformToBoolean`, `transformToBooleanArray`, `transformToDate`, `transformToDateArray`,
`transformToSort`, `transformToSortQueryParam`, `transformToTableSort` and
`transformToTableSortQueryParam`.

Each takes an `unknown` and returns `null` when the raw value is not something it can read - a
non-numeric string, an unparseable date - rather than throwing, so a hand-edited URL degrades to the
field's default instead of breaking the page. The array ones also accept a single value and wrap it,
which is what makes `?tag=a` and `?tag=a&tag=b` both work.

## Form API

| Member                                            | Description                                                                                                                                                                                                     |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fields`                                          | The bindable signal-forms field tree (`qf.fields.search`).                                                                                                                                                      |
| `value: Signal`                                   | The committed (debounced, reset-resolved) value.                                                                                                                                                                |
| `previousValue: Signal`                           | The committed value before the most recent change.                                                                                                                                                              |
| `changes: Signal`                                 | `{ previousValue, currentValue }` of the most recent change.                                                                                                                                                    |
| `activeFilterCount: Signal<number>`               | Count of non-default fields, excluding the ignored keys and `skipInFilterCount`.                                                                                                                                |
| `defaultValue`                                    | The default value of the whole form.                                                                                                                                                                            |
| `setValue(value, { skipResets?, debounce? })`     | Replace the whole value. Commits at once - see [Writes from code](#writes-from-code).                                                                                                                           |
| `patchValue(partial, { skipResets?, debounce? })` | Merge a partial value. Commits at once.                                                                                                                                                                         |
| `resetFieldToDefault(key, { skipResets? })`       | Reset one field.                                                                                                                                                                                                |
| `resetFieldsToDefault(keys, …)`                   | Reset several fields.                                                                                                                                                                                           |
| `resetAllFieldsToDefault({ skipFields? })`        | Reset everything (optionally skipping some fields).                                                                                                                                                             |
| `branch()`                                        | A detached editor over the same fields - see [Filter overlays](#filter-overlays).                                                                                                                               |
| `observe(options?)`                               | Start URL sync. Returns the form for chaining.                                                                                                                                                                  |
| `unobserve()`                                     | Stop syncing and remove this form's params from the URL, unless a navigation to another route is already in flight - that route's own params are left alone. A pending debounced edit still commits to `value`. |

### Writes from code

`setValue`, `patchValue` and the reset methods commit synchronously: `value()`,
`previousValue()` and `activeFilterCount()` reflect the write - `isResetBy` resolved - on
the next line, and so does a query whose args read `value()` on its next run. That holds
before `observe()` too, so a seed written ahead of it is what the first request carries.

A write from code also skips the field's `debounce`. The debounce exists to batch
keystrokes from a bound control; a write from code is one discrete change (an "apply"
button, a seed, a chip removal), and waiting 300 ms for it only delays the request and
leaves `value()` stale. A control that forwards every keystroke through `patchValue`
instead of `[formField]` passes `{ debounce: true }` to keep the field's debounce:

```ts
onInput(text: string) {
  this.qf.patchValue({ search: text }, { debounce: true });
}
```

The URL follows asynchronously, through a router navigation, and an edit in a bound
control still waits its field's debounce.

### `isResetBy` is transitive

A reset counts as a change for the next hop, so a chain clears all the way down. Declare each field's **direct** dependency only - the closure is resolved for you:

```ts
defineQueryForm({
  fields: {
    country: queryField<string>(),
    league: queryField<string>({ isResetBy: 'country' }),
    team: queryField<string>({ isResetBy: 'league' }),
  },
});
// changing `country` clears `league` and `team`
```

The whole cascade settles before the value is committed, so it drives **one** query execution, not one per hop. Each pass clears one hop and passes repeat until nothing moves, so a cyclic graph simply converges once the fields it names sit at their default. Only a chain deeper than ten hops runs out of passes: it stops at the tenth, every field below it keeps its value, and dev mode warns `defineQueryForm: isResetBy did not settle within 10 passes`. A child whose value the same commit also changes keeps that value instead of resetting.

### `activeFilterCount`

Counts fields that differ from their default, excluding navigation state:
`page`, `skip`, `take`, `limit`, `sort`, `sortBy`, `sortOrder`, `query`, `search`
are always ignored, plus any field created with `skipInFilterCount` - which
`searchQueryField()`, `sortQueryField()` and `tableSortQueryField()` set, so a search named `q` does not
count either. That list is
exported as `IGNORED_FILTER_COUNT_FIELDS`, so a UI that explains the count can read
it rather than repeat it.

## URL sync

`observe()` accepts:

| Option               | Default | Description                                                    |
| -------------------- | ------- | -------------------------------------------------------------- |
| `writeToQueryParams` | `true`  | Sync the committed value to the URL.                           |
| `syncOnNavigation`   | `true`  | Apply URL → form at `observe()` and on every navigation.       |
| `replaceUrl`         | `false` | Replace the history entry instead of pushing a new one.        |
| `persistence`        | -       | Keep the value in a storage - see [Persistence](#persistence). |
| `navigationExtras`   | -       | `scroll` and `state` for every navigation that writes the URL. |

The two sync options are independent. A form that must not touch the URL at all, for example a
search in a dialog that opens over a list page, passes both `writeToQueryParams: false` and
`syncOnNavigation: false`. With only the first, it still reads the page's `page` or `search` param.

With `withInMemoryScrolling` or `withViewTransitions`, each URL write scrolls the page and plays
the transition, so a search field jumps to the top on every debounced keystroke. Pass
`navigationExtras` to stop both:

```ts
const qf = defineQueryForm({ fields: { search: searchQueryField({ debounce: 300 }) } }).observe({
  navigationExtras: { scroll: 'manual', state: { skipViewTransition: true } },
});

provideRouter(
  routes,
  withInMemoryScrolling({ scrollPositionRestoration: 'top' }),
  withViewTransitions({
    onViewTransitionCreated: ({ transition }) => {
      if (inject(Router).currentNavigation()?.extras.state?.['skipViewTransition']) {
        transition.skipTransition();
      }
    },
  }),
);
```

While a navigation to **another route** is in flight, the form skips its URL write
entirely - superseding it would resolve that navigation `false` and drop the landing
route's own params. A write during a navigation on the **same** route is merged onto the
pending URL, so a foreign param set by that navigation survives.

Serialization rules:

- **Defaults are elided** - a field at its default is removed from the URL (unless
  `appendDefaultValueToUrl` is set), keeping URLs clean. A cleared text (`''`) or an
  emptied list (`[]`) on a field whose default is `null` commits as `null`.
- **`null`** is written as the `ET_NULL__` sentinel and an empty list as `ET_EMPTY_ARRAY__` (only when
  it isn't the default), so both survive a reload.
- **Sort** is `active:direction` (`name:asc`); a **table sort** is one `key:direction` param per column
  (`?sort=rank:desc&sort=name:asc`).
- **`queryParamPrefix`** (a string, or a function evaluated whenever a key is built) namespaces every key
  (`prefix-page`), so two forms can share a route:

```ts
defineQueryForm({ fields: { page: queryField<number>({ defaultValue: 1 }) }, queryParamPrefix: 'users' });
// → ?users-page=2
```

## Persistence

A list that should come back the way the user left it - after a reload, or a
visit to a detail page and back through a plain link - opts in with `persistence`:

```ts
qf = defineQueryForm({ fields: PLAYER_LIST_FIELDS }).observe({
  persistence: { key: 'players-list', storage: 'session', fields: ['search', 'sort', 'filter', 'page'] },
});
```

- Every commit writes the persisted fields to `storage` under `key`, serialized the
  way the URL serializes them (a field at its default is left out).
- `observe()` restores them - before the first commit, so the first request carries
  them - **only when the URL carries none of the persisted fields**. A URL asks for
  one exact list; merging stored state into it would show something its sender
  never saw.
- The restored state replaces the current history entry, so one Back leaves the page.
  Every later change gets its own entry, unless `replaceUrl` is set.
- `fields` names what is persisted and what the URL is checked for; it defaults to
  every field. A field left out (e.g. a layout toggle) neither restores nor blocks a
  restore. It is typed against the form's fields, and an unknown name also warns in dev
  mode. A variable annotated with the bare `QueryFormPersistence` type is a list of any
  strings; annotate it `QueryFormPersistence<'search' | 'page'>` instead.
- `storage` is `'session'`, `'local'`, or any object with `getItem(key)` and
  `setItem(key, value)` (`QueryFormStorage`). The two strings resolve to the
  browser's Web Storage and to nothing on the server. A storage that throws (a
  privacy mode, a full quota) or holds unreadable data is ignored.
- Restored values go through each field's `queryParamToValue`, like a URL, so a
  stale entry is coerced or dropped the same way a stale link would be. To
  invalidate old entries after a field change, change the `key`.

Nothing is persisted without the option.

## Seeing a form in the devtools

With [`provideQueryDevtools()`](/query-devtools/) installed, every form
registers itself in the panel's **Forms** tab: its fields, their committed and live
values, what each writes to the URL, and the query it drives - the last one discovered
from the `qf.value()` read inside `withArgs`, not from a naming convention.

`name` is what the tab calls the form. It defaults to a string `queryParamPrefix`, and
to `form` without one, so a route with several forms is worth naming:

```ts
defineQueryForm({ name: 'users', queryParamPrefix: 'users', fields: { … } });
```

Outside of devtools `name` does nothing - it is never read at runtime.

## Reset the page on an out-of-range error

When a filter shrinks a result set below the current page, the backend returns an
out-of-range error. The [`withPageResetOnError`](/query/features#withpageresetonerror)
query feature resets the form's page field so the query re-runs on a valid page:

```ts
import { withArgs, withPageResetOnError } from '@ethlete/query';

users = getUsers(
  withArgs(() => ({ queryParams: this.qf.value() })),
  withPageResetOnError({ reset: () => this.qf.resetFieldToDefault('page') }),
);
```

It reacts to HTTP `416`, and to a `500` carrying a Pagerfanta out-of-range detail
(the dev-mode shape); override the trigger with `when`.

## Filter overlays

`branch()` returns a **detached editor** over the same fields, seeded with the
current committed value and with no URL sync. Bind it inside a filter overlay,
let the user edit freely, then write it back on "apply" - or drop it on "cancel":

```ts
draft = this.qf.branch();

apply() {
  this.qf.setValue(this.draft.liveValue());
}
```

The branch exposes `fields`, `value`, `liveValue`, `activeFilterCount`, `setValue`,
`patchValue`, `resetFieldToDefault` and `resetAllFieldsToDefault`. Its `value` is
committed the way the source form's is - debounced per field and with the
`isResetBy` graph applied - so a preview query bound to it does not fire per
keystroke. Its write methods commit at once too, unless passed `{ debounce: true }`. `liveValue` is the raw value of the bound controls right now - including a
text field the user has just cleared to `''` - so apply that on an explicit submit; a click inside
the debounce window would otherwise lose the last keystrokes.

By default it shares the source form's injector lifetime. Code that creates a branch in a shorter-lived injection context can pass that context's `Injector` to `branch(inject(Injector))`; the filter overlay does this so every draft is released when its overlay closes.

## Types

| Type                             | What it is                                                                                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `QueryFormSignals<TFields>`      | What `defineQueryForm` returns.                                                                                                                        |
| `QueryFormFields`                | The constraint on a `fields` map - `Record<string, QueryFieldDef<unknown>>`. `TFields` throughout is one of these.                                     |
| `QueryFieldDef<T>`               | One field definition, as a creator returns it. `QueryFieldConfig<T>` is what a creator _accepts_ (everything optional, `isResetBy` also a single key). |
| `QueryFieldValue<F>`             | The value type of a field definition.                                                                                                                  |
| `QueryFormModel<TFields>`        | The form's value object - what `value()`, `previousValue()` and `setValue()` deal in.                                                                  |
| `QueryFormChange<TFields>`       | `{ previousValue, currentValue }` - what `changes()` holds.                                                                                            |
| `QueryFormBranch<TFields>`       | What [`branch()`](#filter-overlays) returns.                                                                                                           |
| `DefineQueryFormConfig<TFields>` | The argument of `defineQueryForm`.                                                                                                                     |
| `QueryFormSignalsObserveOptions` | The argument of [`observe()`](#url-sync); `QueryFormSignalsWriteOptions` is the `{ skipResets, debounce }` bag the write methods take.                 |
| `QueryFormPersistence`           | The [`persistence`](#persistence) option; `QueryFormStorage` is the `getItem`/`setItem` storage it accepts.                                            |
| `QueryFormBranchWriteOptions`    | The `{ debounce }` bag a branch's write methods take.                                                                                                  |
| `Sort`, `SortDirection`          | The sort field's value (`{ active, direction }`) and its `'asc' \| 'desc' \| ''` direction.                                                            |
| `TableSortEntry`                 | One column of the table sort field's value (`{ key, direction }`), the shape of the table's `TableSort`.                                               |

## Legacy `QueryForm`

The original `QueryForm` class (with `QueryField`, `SearchQueryField`,
`SortQueryField`, … and a reactive-forms `FormGroup`) is deprecated but remains
exported. It works with both query clients but grew up alongside the
[legacy client](/query/legacy). Prefer `defineQueryForm` for new code - it binds
to `@ethlete/components` controls directly and is signals-native throughout.

::: warning Superseded by `defineQueryForm`
The class remains for apps on classic reactive forms; everything else should use
the signals-first form documented above. The concepts map one to one:

| Legacy                                                                                                                                                                  | Current                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `new QueryForm({ … })`                                                                                                                                                  | [`defineQueryForm({ fields })`](#quickstart)                                                             |
| `QueryField`, `SearchQueryField`, `SortQueryField`, `StringArrayQueryField`, `NumberArrayQueryField`, `BooleanArrayQueryField`, `DateQueryField`, `DateArrayQueryField` | the lowercase [field creators](#field-creators) of the same names (`queryField`, `searchQueryField`, …)  |
| `form` (a `FormGroup`) + `controls`, bound with `[formControl]`                                                                                                         | `fields`, bound with `[formField]` - any signal-forms control, including every `@ethlete/components` one |
| `changes$` / `currentValue$` / `previousValue$` / `activeFilterCount$`                                                                                                  | the `changes`, `value`, `previousValue` and `activeFilterCount` signals                                  |
| `defaultFormValue`                                                                                                                                                      | `defaultValue`                                                                                           |
| Cloning the `FormGroup` for a filter overlay draft                                                                                                                      | [`branch()`](#filter-overlays)                                                                           |

`observe()` / `unobserve()`, the per-field options and the URL serialization rules
are the same on both, with two exceptions:

- An empty string in a field whose default is `null`: `defineQueryForm` commits it as
  `null` and writes no param, while the legacy class commits `''` and writes `?field=`.
- `isResetBy`: the legacy class also resets a field the _same_ commit set, while
  `defineQueryForm` never resets a field that commit changed itself.

Its types are exported under their own names, none of which the signals form uses:
`QueryFormOptions` (the constructor argument), `AnyQueryForm` (`QueryForm<any>`),
`QueryFormValue<T>` and `QueryFormValueEvent<T>`, `QueryFormGroup` and
`QueryFormGroupControls<T>` for the underlying `FormGroup`, `QueryFormOf<T>` to derive a field
map from an existing `FormGroup`, `QueryFieldOptions<T>` / `OptionalQueryFieldOptions<T>` for a
field, and `QueryFormObserveOptions` / `QueryFormWriteOptions` for `observe()` and the write
methods.

For the filter panel this used to sit behind, see
[filter overlay](/components/filter-overlay) in `@ethlete/components`.
:::
