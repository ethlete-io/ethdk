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
