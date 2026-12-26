# Errors & retries

## The error object

Failed requests resolve to a **`QueryErrorResponse`** on [`query.error()`](/query/queries#the-query-object): `{ raw: HttpErrorResponse, code: number, retryState }` plus a normalized message - either a single message (a `QueryErrorResponseSingle`: `isList: false`, `error.message`) or, when the body carries two or more messages, a list (a `QueryErrorResponseList`: `isList: true`, `errors[].message`). Both halves hold `QueryErrorResponseItem`s, which are just `{ message }`.

Out of the box the normalizer reads the shapes every API has: `{ message }`, `{ detail }`, plain strings, string arrays, and lists of `{ message }` objects - bare (`[{ message }]`) or GraphQL-style (`{ errors: [{ message }] }`) - so templates can render error messages without caring about the backend flavor.

### Opt in to the shapes your API answers with

Everything beyond that ladder is a **query client feature**, because an app that never sees a shape should not ship the code that reads it:

| Feature                  | Teaches the pipeline                                                                                                          |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `withHtmlErrorParsing()` | [HTML error pages](#html-error-pages) - a proxy's `502`, a maintenance page (~0.9 kB gz).                                     |
| `withSymfonyErrors()`    | Symfony/API-Platform violation lists (`{ violations: [...] }`), bare violation arrays, and class-validator `{ message: [] }`. |
| `withDefaultRetry()`     | The [default retry policy](#retries). Without it nothing is retried automatically.                                            |
| `withEthleteApiErrors()` | All three at once - the pre-6.0 behavior, and the right default for a Symfony backend behind a proxy.                         |

```ts
export const MY_CLIENT = createQueryClient({
  name: 'my-api',
  baseUrl: API_URL,
  features: [withSymfonyErrors(), withDefaultRetry()],
});
```

The parsers are installed process-wide rather than per client: which body shapes an app understands is a property of the app, not of one of its APIs. The retry policy is not. It stays on the client whose `features` name it, so a second client keeps its own policy, or none at all. For a shape the SDK does not know, register your own parser - it runs ahead of the built-in ladder, and returning `null` passes the body on to the next one:

```ts
registerQueryErrorParser((detail) =>
  isObject(detail) && 'errorCode' in detail ? [translate(detail.errorCode as string)] : null,
);
```

A parser is a `QueryErrorParser`: `(detail: unknown, response: HttpErrorResponse) => string[] | null`.
Returning `null` means "not my shape" and passes the body to the next one; returning an **empty
array** means "my shape, nothing readable in it" - no further parser runs and the
`HttpErrorResponse`'s own message stands. The two built-in ones are exported as
`htmlQueryErrorParser` and `symfonyQueryErrorParser`, for an app that wants one of them without the
client feature that installs it.

### HTML error pages

With `withHtmlErrorParsing()` (or `withEthleteApiErrors()`) installed: not every failure answers with JSON - a proxy's `502`, a load balancer's maintenance page or a platform's "service temporarily unavailable" arrive as a full HTML document. Rendering that as the message would dump markup into the UI, so the normalizer picks the readable text out of it instead:

- the first **heading** (or the `<title>` when the page has none), plus the first **paragraph** that says something new - `Service Temporarily Unavailable: The server is currently restarting.`
- unusually structured pages fall back to the page's flattened text; `<script>`/`<style>` contents never make it in,
- the result is always **plain text** (entities decoded, tags dropped, capped at 300 characters), so bind it as text - never as `innerHTML`,
- a page with no readable text at all leaves the `HttpErrorResponse`'s own message in place.

Parsing is string-based, not `DOMParser`-based, so it works during SSR and the markup never touches a DOM. Both shapes that carry a page are covered: the raw string body of a failed response, and the `{ error, text }` wrapper Angular's XHR backend produces when a `200` response fails to parse as JSON (a proxy page served with a success status).

Reach for the underlying helpers if you handle a body yourself: **`isHtmlErrorPayload(value)`** (strict - a message containing a stray `<` is not markup), **`htmlErrorPayload(body)`** (unwraps either shape, `null` otherwise) and **`extractHtmlErrorMessage(html)`**.

### Rendering error messages

The single/list split exists because that is how APIs answer; UI almost never wants to branch on it. `queryErrorMessages(error)` flattens both into a plain `string[]` (empty for `null`), and `queryErrorMessage(error)` takes the first one:

```html
@for (message of queryErrorMessages(createUserQuery.error()); track message) {
<p class="error">{{ message }}</p>
}
```

Keep the `QueryErrorResponse` itself for anything that needs the status code (`code`), the retry state, or the raw `HttpErrorResponse`. `isQueryErrorResponse(value)` narrows an `unknown` to one - an error caught in a `catch`, or one handed to you untyped - and `createQueryErrorResponse(response)` builds one from an `HttpErrorResponse`, running the same parser pipeline a query does.

The shape guards behind `withSymfonyErrors()` are exported too, for code that branches on the body itself: `isSymfonyError` (a `SymfonyError`, with its `SymfonyErrorTrace` entries), `isSymfonyPagerfantaOutOfRangeError` (the dev-mode out-of-range `500`, also what [`withPageResetOnError`](/query/features#withpageresetonerror) matches), `isSymfonyFormViolationListError` (`{ violations: [...] }`), `isSymfonyListError` (a bare violation array) and `isClassValidatorError` (a `ClassValidatorError`, `{ message: string[] }`). Each one checks the payload it narrows to all the way down, so a body that only looks the part - `{ violations: null }`, `{ message: 'Bad Request' }` - is rejected and falls through to the built-in message ladder instead.

## Submitting a form through a mutation

`createQuerySubmission` is the whole submit path in one call: it creates the mutation, builds a signal form's `submission.action` around it, and maps a failed request's violations back onto the fields that caused them.

```ts
import { form } from '@angular/forms/signals';
import { createQuerySubmission } from '@ethlete/query';

private model = signal({ name: '', email: '' });

protected createUser = createQuerySubmission({
  queryCreator: createUser, // a createPostQuery creator, see the HTTP guide
  args: (value) => ({ body: value }),
  onSuccess: (user) => this.router.navigate(['/users', user.id]),
});

protected form = form(this.model, createUserSchema(), {
  submission: { action: this.createUser.action },
});
```

```html
<form [etForm]="form">…</form>
<et-query-error [error]="createUser.query.error()" [query]="createUser.query" />
```

Submitting executes the query, waits for it to settle, and only then resolves - so `form().submitting()` covers the whole round trip, and `[etForm]` keeps a second submit out while it does. A submit whose request is cancelled - a logout, an evicted cache entry, a destroyed component - settles as well, as a form-level error saying the request was cancelled, so the form never stays stuck submitting. An aborted submission does not call `onSuccess`. The request's args come from the submitted value rather than a `withArgs()` feature, which means no derivation runs per keystroke and the query no longer reads the form it belongs to (declare it above the form, not below).

| Option          | What it does                                                                                                                  |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `queryCreator`  | The mutation. Created once, here - a function route needs no `silenceMissingWithArgsFeatureError` of your own.                |
| `args`          | Builds the request args from the submitted value. Return `null` to abort without a request; omit for a route that takes none. |
| `onSuccess`     | Runs after the request succeeded, before the action resolves - notify, close the overlay, navigate. A `204` hands it `null`.  |
| `rewritePath`   | Rewrites a violation's property path before it is resolved against the field tree.                                            |
| `mapViolations` | Replaces the default violation → error mapping entirely; its result is used as-is, so returning `undefined` attaches nothing. |

It returns `{ query, action }` - a `QuerySubmissionRef` - from a `CreateQuerySubmissionConfig`: hand `action` to the form and keep `query` for an error banner - never execute it yourself, or the form's submitting state stops matching what the query is doing.

## Mapping violations onto signal forms

`createQuerySubmission` does this for you; reach for the pieces below when you submit through your own handler. When a mutation fails with a violation list (Symfony-style `{ violations: [{ propertyPath, message }] }`), `mapViolationsToFormErrors` turns it into signal-forms validation errors, resolved against your form's field tree - return its result from a [`submit()`](https://angular.dev/guide/forms) action and each violation lands on the field its `propertyPath` names:

```ts
import { form, submit } from '@angular/forms/signals';
import { executeUntilSettled, mapViolationsToFormErrors } from '@ethlete/query';

createUserQuery = createUser(); // a createPostQuery creator, see the HTTP guide

protected form = form(signal({ name: '', email: '' }));

protected async save() {
  await submit(this.form, async (field) => {
    const snapshot = await executeUntilSettled(this.createUserQuery, { args: { body: field().value() } });
    const error = snapshot.error();

    if (!error) return;

    return mapViolationsToFormErrors({ fieldTree: field, error });
  });
}
```

- **`executeUntilSettled(query, executeArgs?)`** executes the query and resolves with a settled [snapshot](/query/queries#the-query-object) once the execution completes - the snapshot is frozen to that execution, so a later one can't swap the `response()` / `error()` you read. A cancelled execution settles too, reporting an `error()` that says the request was cancelled. An execution stopped by [`query.abort()`](/query/queries#the-query-object) is not an error: it resolves with a snapshot that has no `error()` and no `response()`, and the Observable form below completes without a value. A call a parked query drops (a `withArgs` source returning `null`) settles the same way. On a query whose injector is already destroyed it sends nothing and resolves with a settled cancelled snapshot straight away.
- **`executeUntilSettled$(query, executeArgs?)`** is the same as a cold Observable, for RxJS code outside a `submit()` action: nothing is sent until you subscribe, it emits the settled snapshot once and completes, and unsubscribing before it settles aborts the request:

  ```ts
  executeUntilSettled$(this.deleteUserQuery, { args: { pathParams: { id } } })
    .pipe(takeUntilDestroyed(this.destroyRef))
    .subscribe((snapshot) => (snapshot.error() ? this.notifyFailure() : this.close()));
  ```

- **`mapViolationsToFormErrors({ fieldTree, error, rewritePath?, onUnmappedViolation? })`** accepts the error in any shape it may reach you: a `QueryErrorResponse`, a raw `HttpErrorResponse`, an error body, or a plain violation array (there's also a standalone `extractFormViolations(error)` if you only need the list). Each violation's `propertyPath` - dot and bracket notation, e.g. `items[2].name` - is resolved against `fieldTree`:
  - **Resolved** → an error with `kind: 'etServerViolation'`, the violation's `message`, and the matched field. Signal forms shows it on that field and clears it when the field is edited.
  - **Unresolved** (no matching field, or a `null` path) → a form-level error on the submitted field by default; pass `onUnmappedViolation` to replace it (return `null` to drop the violation).
  - **Path mismatch between API payload and form model?** `rewritePath: (path, violation) => string | null` rewrites paths before resolution.
- A failure **without** usable violations - a plain 500, or a body whose `violations` field is not a list of violations (`{ violations: null }`) - degrades to form-level errors with `kind: 'etServerError'` built from the normalized message - so a failed submit is never silently treated as success, and no error shape can make the mapping throw.

Both `kind`s are exported as `SERVER_VIOLATION_ERROR_KIND` and `SERVER_ERROR_KIND`, so a resolver that switches on them does not repeat the string, and the errors themselves are typed as `ServerViolationValidationError` (it carries the `violation` it was built from) and `ServerValidationError`. `MapViolationsToFormErrorsOptions` is the argument type of `mapViolationsToFormErrors`, and `ValidateWithQueryConfig` that of `validateWithQuery`.

The [forms guide](/components/forms#server-side-violations) shows the rendering side, including the `provideFormErrorMessageResolver` hook for centralizing/localizing error texts by `kind`.

### Validating against the server as the user types

The `submit()` flow above maps violations at write time. To validate a field
against the server **before** submit - uniqueness, cross-entity or server-clock
checks - use `validateWithQuery`, the query-backed counterpart of Angular's
[`validateAsync`](https://angular.dev/guide/forms). It runs your query through
the query client (so auth, base route, caching and error normalization all
apply, unlike a raw `httpResource`) and reuses `mapViolationsToFormErrors` to
place each violation on its field:

```ts
import { schema, form } from '@angular/forms/signals';
import { validateWithQuery } from '@ethlete/query';

emailValidate = postEmailValidate(); // a createPostQuery creator, see the HTTP guide

emailSchema = schema<{ email: string }>((p) => {
  validateWithQuery(p, {
    queryCreator: this.emailValidate,
    args: (ctx) => ({ body: { ...ctx.value() } }),
  });
});

protected form = form(signal({ email: '' }), this.emailSchema);
```

- **`queryCreator`** runs once and re-executes (debounced) as the field value
  changes - only after the field's synchronous validators pass. Point `args` at
  the field context: `(ctx) => ({ pathParams, body: { ...ctx.value() } })`.
- A **`204` / success** reports no errors; a **`422` violation list** maps onto
  the child fields by `propertyPath`; a **network / other error** degrades to a
  non-swallowed form-level error - the same mapping as `mapViolationsToFormErrors`.
- **`debounce`** (default `300` ms), **`when`** (gate the request) and
  **`mapViolations`** (override the violation → error step; a non-violation error
  keeps the form-level error) tune the behavior.
- **On the legacy `V2QueryClient`?** Use **`validateWithV2Query`** - same
  signature and behavior, for `V2Query` creators (`hubApiClient.post(...)`).

## Reporting to Angular's `ErrorHandler`

Every failed request is also passed to Angular's `ErrorHandler`, once per execution after the last retry, so an app-wide handler can log or display it. When the UI already shows the error itself, opt the creator out with `reportErrors: false`; `error()` and `executionState()` report the failure either way.

```ts
export const searchUsers = getQuery<SearchUsersArgs>('/users', { reportErrors: false });

// or only for one use of an existing creator
const quietSearchUsers = searchUsers.clone({ reportErrors: false });
```

Cached queries with the same key share one request, and that request follows the options of the creator that started it.

## A `transformResponse` that throws

The wire response arrived, but the creator's `transformResponse` could not map it. The query does not stay in `loading()` and `response()` does not throw on read: it reports a `failure` whose `error()` carries the thrown value as `raw.error` with code `0`, and `response()` stays at whatever the last good response was. It is never retried - the server did answer - and the next execution that transforms cleanly clears it. `withSuccessHandling` does not run for such a response - it would otherwise repeat the last good one. `withErrorHandling` and `events$` see the HTTP events the request received, so they report the response, not the transform failure.

## Retries

Retrying is opt-in: add `withDefaultRetry()` (or `withEthleteApiErrors()`) to the client's `features`, or bring your own `retryFn`. Without either, a failed request is not retried. The policy applies to that client only, and a `retryFn` on the client or on a creator wins over it. Every retry resolves the request's headers again, so a retry after a token refresh sends the new bearer and the current result of a header function.

The default policy (`shouldRetryRequest`) retries up to **3 times**, doubling the delay each time (2s, 4s, 8s) and spreading each one randomly over ±25% so the tabs that failed together do not retry together:

- status `0` - a connection failure: offline, DNS, CORS, a dropped request,
- `5xx` from `501` upwards (except a Symfony Pagerfanta out-of-range error),
- `408` (timeout), `425` (too early), `429` (honoring `retry-after` / `x-retry-after` headers, capped at the max delay).

`500` is deliberately not retried: an internal server error is a bug in the backend far more often than a blip, and repeating the request that triggered it does not make it go away.

### Only idempotent requests are retried

The default policy never retries a `POST`, a `PATCH` or a [GraphQL mutation](/query/gql) on its own, whatever the status. A `503` or a dropped connection does not tell whether the server applied the request before it failed, so sending it again can create a second order or charge a card twice. `GET`, `HEAD`, `OPTIONS`, `PUT` and `DELETE` are retried, and so is a GraphQL query sent via `POST`: it is a read, whatever its verb. The person who sent the request can still repeat it: [`retryState`](#retrystate-answers-is-a-manual-retry-worth-offering) offers the manual retry for all of them.

Opt in per endpoint, for one that deduplicates on its own (an idempotency key, an upsert):

```ts
const createOrder = myApiPost<CreateOrderArgs>('/orders').clone({
  retryFn: createDefaultRetryFn({ retryNonIdempotent: true }),
});
```

### Configuring it

`withDefaultRetry()` takes the policy's numbers, and `createDefaultRetryFn()` builds the same policy as a `retryFn` for a single client or creator:

```ts
features: [withDefaultRetry({ maxAttempts: 5, maxDelayMs: 10_000 })];
```

| Option                 | Default                          | What it does                                                                                                                                         |
| ---------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `maxAttempts`          | `3`                              | How many retries. `0` retries indefinitely - see the warning below.                                                                                  |
| `baseDelayMs`          | `1000`                           | The delay doubles per retry, starting at twice this.                                                                                                 |
| `maxDelayMs`           | `30000`                          | Upper bound of every delay, including one a `retry-after` asked for.                                                                                 |
| `jitter`               | `0.25`                           | How far the delay is spread around its computed value. `0` makes it exact.                                                                           |
| `retryableStatusCodes` | `0`, `408`, `425`, `429`, `501`+ | A list replaces the retryable statuses. A function `(status, byDefault) => boolean` decides per status, so `byDefault \|\| status === 500` adds one. |
| `retryNonIdempotent`   | `false`                          | Also retries a `POST`, a `PATCH` and a GraphQL mutation automatically.                                                                               |

That option bag is a `DefaultRetryOptions`. A hand-written policy is a `ShouldRetryRequestFn`: it takes `ShouldRetryRequestOptions` (`{ retryCount, error, method, idempotent, manual }`) and returns a `ShouldRetryRequestResult` - either `{ retry: false }` or `{ retry: true }` with the delay to wait.

`method` is the request's HTTP method (`null` for an error built outside a request, e.g. by `createQueryErrorResponse`). `idempotent` is `false` for a `POST`, a `PATCH` and a GraphQL mutation, `true` otherwise - check it before retrying automatically, as the default policy does:

```ts
const retryFn: ShouldRetryRequestFn = ({ error, retryCount, idempotent, manual }) =>
  (idempotent || manual) && error.status === 503 && retryCount <= 5 ? { retry: true, delay: 1000 } : { retry: false };
```

::: warning `maxAttempts: 0` never surfaces an error
A query that retries forever never resolves to a `failure`: it stays `loading()` for as long as the server stays down, so a screen gated on `executionState()` shows a spinner and nothing else - no error, no retry button. Only ever right for a request nothing renders, which is why the [token refresh](/query/auth#token-refresh) uses it and the default policy does not.
:::

### `retryState` answers "is a manual retry worth offering?"

`error.retryState.retry` is `true` for a failure that asking again can fix - a connection failure, a `408`, `425`, `429` or a 5xx above `500`, no matter how many automatic retries were already spent on it. That includes a `POST`, a `PATCH` and a GraphQL mutation, which the default policy never repeats on its own. With a configured policy (`withDefaultRetry()`, a client or creator `retryFn`) that policy alone decides, so a status its `retryableStatusCodes` leave out reads `false`; the built-in classification applies only when nothing is configured. `<et-query-error>` shows its Retry button from it. The `retryCount` a `retryFn` sees numbers the retry it decides on, from `1` for the first.

Override the policy per client (the `retryFn` [client option](/query/queries#the-query-client)) or per creator (the `retryFn` [creator option](/query/http#creator-options), or `.clone({ retryFn })`):

```ts
const getFlakyReport = myApiGet<GetReportArgs>('/report').clone({
  retryFn: createDefaultRetryFn({ maxAttempts: 8 }),
});
```

A `retryFn` belongs to the request, and a request is shared by every query with the same [cache key](/query/caching). When two creators for the same URL disagree, the `retryFn` of whichever consumer created the entry first governs it - a consumer binding to the existing entry later cannot change it.

### A different answer for the manual retry

The policy is asked with `manual: true` for `retryState`, and with `manual: false` before it repeats a request on its own. The default policy skips its idempotency rule for the manual one; the status and the response body decide as before. A `retryFn` of your own that ignores `manual` gives both the same answer. Read it when the two should differ, for example to offer the Retry button after a `500` that is never repeated automatically:

```ts
const defaultRetry = createDefaultRetryFn();

const retryFn: ShouldRetryRequestFn = (options) =>
  options.manual && options.error.status === 500 ? { retry: true, delay: 0 } : defaultRetry(options);
```

### A retry nobody is waiting for is dropped

A request retries only while something is bound to it. When the last consumer of a query goes away mid-retry, the cache entry keeps whatever response it already had - so a consumer coming back still renders instantly - but the request itself is cancelled rather than left retrying into an empty room. A returning consumer re-executes as usual.

## Error codes

Misuse throws `RuntimeError`s with numeric codes in every build, grouped by area. Only the paged-stack and WebSocket checks are dev mode only, and `ET204` is a dev mode `console.warn` rather than a throw:

| Code     | Thrown when                                                                                                                                                                                                                                                                      |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ET000`  | A query feature passed to one query twice.                                                                                                                                                                                                                                       |
| `ET001`  | A query created inside a `computed`, an `effect` or a template.                                                                                                                                                                                                                  |
| `ET002`  | `invalidates` on a read; give the read `tags` and invalidate them from a mutation.                                                                                                                                                                                               |
| `ET003`  | A query, stack or group created outside an injection context.                                                                                                                                                                                                                    |
| `ET010`  | A client `baseUrl` ending in `/`, thrown when the client is created.                                                                                                                                                                                                             |
| `ET011`  | A route not starting with `/`.                                                                                                                                                                                                                                                   |
| `ET012`  | A function route executed without `pathParams`.                                                                                                                                                                                                                                  |
| `ET100`  | A function route without a [`withArgs()`](/query/features) feature.                                                                                                                                                                                                              |
| `ET101`  | `withPolling()` on a method other than `GET`, `HEAD`, `OPTIONS` or a GraphQL query.                                                                                                                                                                                              |
| `ET102`  | `withAutoRefresh()` on a method other than `GET`, `HEAD`, `OPTIONS` or a GraphQL query.                                                                                                                                                                                          |
| `ET103`  | `withAutoRefresh()` on a query with `onlyManualExecution`, without `ignoreOnlyManualExecution`.                                                                                                                                                                                  |
| `ET104`  | `silenceMissingWithArgsFeatureError` set although a `withArgs()` feature is present.                                                                                                                                                                                             |
| `ET105`  | `withLongPolling()` on a method other than `GET`, `HEAD`, `OPTIONS` or a GraphQL query.                                                                                                                                                                                          |
| `ET106`  | `withLongPolling()` and `withPolling()` on the same query.                                                                                                                                                                                                                       |
| `ET107`  | `withOptimisticUpdate()` on a read.                                                                                                                                                                                                                                              |
| `ET200`  | [Auth](/query/auth#error-codes) - a login or refresh response that is not an object.                                                                                                                                                                                             |
| `ET201`  | Auth - a login or refresh response without a string `accessToken`.                                                                                                                                                                                                               |
| `ET202`  | Auth - a login or refresh response without a string `refreshToken`.                                                                                                                                                                                                              |
| `ET203`  | Auth - an auth provider feature used twice.                                                                                                                                                                                                                                      |
| `ET204`  | Auth - an access token without a numeric expiry claim, so it is never refreshed before it expires.                                                                                                                                                                               |
| `ET250`  | A client feature passed to `createQueryClient` twice.                                                                                                                                                                                                                            |
| `ET300`  | [Caching](/query/caching) - a `key` on a request that cannot be cached.                                                                                                                                                                                                          |
| `ET301`  | Caching - `allowCache` on a request that cannot be cached.                                                                                                                                                                                                                       |
| `ET400`  | [Paged query stacks](/query/stacks#paged-queries) - a page past the total page count. Dev mode only.                                                                                                                                                                             |
| `ET401`  | Paged query stacks - `fetchNextPage()` before the current page has loaded. Dev mode only.                                                                                                                                                                                        |
| `ET402`  | Paged query stacks - `fetchPreviousPage()` on the first page. Dev mode only.                                                                                                                                                                                                     |
| `ET500`  | [Query stacks](/query/stacks#query-stacks) - `withArgs()` passed as a stack feature.                                                                                                                                                                                             |
| `ET501`  | Query stacks - `withResponseUpdate()` passed as a stack feature.                                                                                                                                                                                                                 |
| `ET600`  | [GraphQL](/query/gql#typing-args) - a `200` with neither `data` nor `errors`, from the default `{ data }` unwrapping.                                                                                                                                                            |
| `ET601`  | GraphQL - a `200` with `errors` and no `data`; the server's errors are in `raw.error`.                                                                                                                                                                                           |
| `ET700`  | [Secure queries](/query/auth) - the tokens are gone inside the secure execute. A library bug: report it.                                                                                                                                                                         |
| `ET701`  | Secure queries - the secure execute reached an invalid state. A library bug: report it.                                                                                                                                                                                          |
| `ET800`  | A circular query dependency: the same query ran with identical args more than five times in a row, each run less than 100 ms after the last. Fast runs with _different_ args never count; repeated `execute({ skipCache: true })` calls do. The message names the query's route. |
| `ET900`  | [Query sequences](/query/batching) - `run()` while a run is in flight.                                                                                                                                                                                                           |
| `ET910`  | [Query batches](/query/batching) - `run()` or `retryFailed()` while a run is in flight.                                                                                                                                                                                          |
| `ET911`  | Query batches - a `withArgs()` feature inside a batch.                                                                                                                                                                                                                           |
| `ET950`  | [Legacy interop](/query/migrating-from-v2#prepare-needs-an-injector) - `prepare()`, `createSubject()` or `createSignal()` called with no injection context.                                                                                                                      |
| `ET951`  | Legacy interop - the query state already contains the key.                                                                                                                                                                                                                       |
| `ET952`  | Legacy interop - the query state does not contain the key.                                                                                                                                                                                                                       |
| `ET953`  | Legacy interop - the query state is not loading, so it cannot be transformed.                                                                                                                                                                                                    |
| `ET954`  | Legacy interop - a body that is not valid or not supported.                                                                                                                                                                                                                      |
| `ET1000` | [WebSockets](/query/ws#error-codes) - leaving a room that was never joined. Dev mode only.                                                                                                                                                                                       |
| `ET1001` | WebSockets - a malformed incoming message. Dev mode only.                                                                                                                                                                                                                        |
| `ET1002` | WebSockets - `auth` and `authProvider` set together. Dev mode only.                                                                                                                                                                                                              |

The error message names the problem and the fix; the codes exist so you can grep for them. Every code below `ET1000` is also a member of the exported `QueryRuntimeErrorCode` object (and of the union type of the same name), so a spec can assert on one by name rather than by number.
