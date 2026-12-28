# query-error

## `ng-template[etQueryErrorActions]`

Replaces the actions row, retry button included.

## `et-query-error`

The default rendering of a failed query: a heading from the status, the message (or the violation list), and a retry button when the failure is one worth repeating.

- `color`: `string | ColorTheme`; not set by default. The colour theme for the panel and its retry button.
- `error`: `QueryErrorResponse`; required. The failed query's error, i.e. `query.error()`.
- `query`: `QueryErrorRetryTarget`; not set by default. The query to re-run when the reader retries.
- `alwaysAllowRetry`: `boolean`; default `false`. Show the retry button even for an error the retry policy considers final - a 404 will not fix itself, and offering to try again invites the reader to waste their time.
- `labels`: `Partial<QueryErrorLabels>`; not set by default. Per-instance label overrides, merged over the locale's set and any `provideQueryErrorLabels`.

## `[etQueryError]`

Turns a failed query into something renderable: a title, the messages, and whether retrying is worth offering.

- `error`: `QueryErrorResponse`; required. The failed query's error, i.e. `query.error()`.
- `query`: `QueryErrorRetryTarget`; not set by default. The query to re-run when the reader retries.
- `alwaysAllowRetry`: `boolean`; default `false`. Show the retry button even for an error the retry policy considers final - a 404 will not fix itself, and offering to try again invites the reader to waste their time.
- `labels`: `Partial<QueryErrorLabels>`; not set by default. Per-instance label overrides, merged over the locale's set and any `provideQueryErrorLabels`.

## `ng-template[etQueryErrorTitle]`

Replaces the title.

## Functions

Called in the class, imported from `@ethlete/components`.

- `queryErrorLabelsForLocale(locale: string): QueryErrorLabels` The label set for a locale. Only English and German ship with the SDK, since those are the only status tables `@ethlete/query` carries; any other locale needs `provideQueryErrorLabels`. Not the default: referencing it bundles both languages' status tables, so a German (or bilingual) app opts in with `provideQueryErrorLabels(queryErrorLabelsForLocale)`.

## Types

- `QueryErrorLabels`: Every string a query error renders. Made by `queryErrorLabelsForLocale`.
  - `title`: `(status: number) => string`. The heading for a status code, e.g. `'Not found'`.
  - `message`: `(status: number) => string`. The message for a status code.
  - `messageWithCode`: `(message: string, status: number) => string`. Appends the status code to the fallback message, e.g. `'Not found (Code: 404)'`.
  - `retry`: `string`. The retry button's label.
