# @ethlete/query

## 6.0.0-next.69

### Minor Changes

- Paged query stack: `retryFailed()` fetches the failed pages again, for a retry button shown while `error()` is set.

### Patch Changes

- The default retry policy keeps the manual Retry button after a transient failure of a `POST`, `PATCH` or GraphQL mutation. When a login fails that way, secure queries keep running with a valid token that is still held.
- Query forms: a filter restored by `persistence` replaces the history entry, so the first Back leaves the page instead of emptying the filter.
- Secure queries: send with the current access token while it is still valid once the first attempt of a token refresh failed on a transient error, instead of staying in `loading` until the retries end.

## 6.0.0-next.68

### Minor Changes

- A `retryFn` now receives `manual`, so it can refuse the automatic retry of a `POST` or `PATCH` and still keep the manual Retry button.

### Patch Changes

- Legacy `QueryForm`: going back to a URL with both a search and a page keeps that page instead of resetting it.
- Paged query stack: `fetchNextPage()` and `fetchPreviousPage()` called in an `effect` fetch one page per trigger instead of loading every page.
- Paged query stack: `isFirstLoad` stays `false` while a list with one loaded page refreshes, so polling or an invalidation no longer brings the skeleton back.
- Paged query stack: once the next page is out of range (`416`), `canFetchNextPage` turns `false` and `isLastPageLoaded` turns `true`, so a rail of two stacks moves on to the second.
- Paged query stack: `reset({ initialPage })` holds for that reset only, so a later filter change or plain `reset()` starts at the created `initialPage` again.
- Paged query stack: `fetchNextPage()` and `fetchPreviousPage()` retry a page that failed instead of skipping it and leaving a gap in the list.
- Paged query stack: a last page that is out of range (`416`) after deletions leaves `items` and `error` instead of showing deleted rows and an error.
- A second run of the `prep-for-query-v3` generator no longer renames the v3 `Query`, `QueryClient` and similar names to their `V2` names, once the workspace also imports a v3-only name such as `createQueryClient` or `withArgs`.
- A second run of the `migrate-query-client-features` generator keeps its open tasks and adds new ones. For a call added above a reported one in the same file, the new task can name the old call.
- With the query devtools on, a feature option such as `enabled` or `interval` that reads a required input no longer throws `NG0950` in the component's constructor.
- Query forms: `persistence` now restores a field when the previous page had a param of the same name in its URL.
- A second run of the `migrate-query-opt-in-features` generator keeps its open tasks and adds new ones. For a call added above a reported one in the same file, the new task can name the old call.
- Secure queries: keep sending requests with the current access token after a token refresh gave up on a transient failure, instead of failing with the refresh's error.
- Secure queries: stop leaving signal watchers behind each time a query waits for a login or token refresh.
- Web sockets: a login no longer opens the connection a second time when a retry of a rejected handshake was still waiting.
- Web sockets: a room held by the app shell is joined again after a login when another component joined and left the same room while logged out.

## 6.0.0-next.67

### Patch Changes

- Raise the `@ethlete/core` peer range to `^5.0.0-next.80`. The old `^5.0.0-beta.11` let a fresh install pair the package with a core from before the surface API it imports.

## 6.0.0-next.66

### Patch Changes

- A secure query that waits on a running token refresh now sends the refreshed token, not the one it replaces.

## 6.0.0-next.65

### Patch Changes

- The interactive colour and surface styles, the favicon dot and the deprecated `provideColorThemes` read and write the new theme token names (`--et-tone-*`, `--et-surface-*` colours).
- Server rendering no longer throws in `InfinityQueryTriggerDirective` and `withPolling` arms no timer or window/document listener on the server.

## 6.0.0-next.64

### Patch Changes

- A `QueryConfig` passed after the feature arguments of a query creator is now a type error that says the config must come first, instead of a bare TS2345.

## 6.0.0-next.63

### Minor Changes

- `provideQueryDevtools({ ui: () => import('@ethlete/query-devtools/lazy') })` mounts the devtools once the app has rendered, with no template tag. `@ethlete/query-devtools/lazy` exports `mountQueryDevtools`.
- The `migrate-from-ngrx-toolkit` generator rewrites `facade.on(x.success)` on a migrated facade to `toolkitOnSuccess(x)`.
- The ngrx-toolkit interop adds `toolkitOnSuccess(creatorOrCreators)`, which emits the response on every success of a `toolkitCall` handle of those creators - the replacement for `facade.on(action.success)`.

### Patch Changes

- `migrate-to-query-v3` writes `provideQueryDevtools({ ui })` and removes the v2 devtools tag and component import. Without a legacy provider call it still switches to the lazy component.
- The ET800 error names the query's route and says that repeated `execute({ skipCache: true })` calls count, e.g. a test that fakes responses in a tight loop.
- The v3 migration names every `gqlQuery` and `gqlMutate` call in a task, also on an aliased client, in a class property or
  inside a function, and warns about the implicit-any errors (TS7006) they leave.
- A legacy `prepare()` on `createLegacyQueryCreator` queries now honours its `mock` argument: the query settles with the mock response or error after the delay and reports its progress.
- A legacy query from `createLegacyQueryCreator` types `rawState` with the response of the wrapped creator again, not `unknown`. Templates that read it, such as `*etInfinityQuery`, typecheck again.
- A subscriber that attaches to a legacy query's `state$` right after `execute()` no longer receives the previous `Success` after `Loading`, so `filterSuccess(), take(1)` waits for the new response.
- The query v3 migration now casts the `responseAdapter` result in the scaffolded `extractTokens`, so the generated code no longer fails with TS2339 on `token`.
- The `migrate-to-query-v3` report now flags a legacy `<et-query-devtools>`, `QueryDevtoolsComponent` or `provideQueryClientForDevtools` that the migration left behind.
- The `migrate-from-ngrx-toolkit` generator no longer leaves a whole consumer file on the toolkit when it also names converted creators.
- `migrate-from-ngrx-toolkit` reuses a creator whose args name the same branded type, and `NTK-DUPLICATE-ROUTE-MISMATCH` names the member that differs and where both types are declared.
- The `NTK-SERVICE-HEADERS` task of the `migrate-from-ngrx-toolkit` generator now names the headers, the service property they come from, and the condition the service set them under, with the line of the request.
- The `migrate-from-ngrx-toolkit` generator no longer keeps a whole feature store when code outside the feature uses only its service. It keeps the used file and the store files it imports, converts the rest, and names each kept file in `NTK-STORE-FILE-KEPT`.
- `migrate-from-ngrx-toolkit`: `NTK-MODULE-RESOLUTION` now also flags a project that resolves modules with `node` and reaches a file importing `@ethlete/query/ngrx-toolkit` through a workspace `paths` alias, and names that alias.
- `migrate-from-ngrx-toolkit` records an `NTK-MODULE-RESOLUTION` task for each project tsconfig that resolves modules with `node`, which cannot find `@ethlete/query/ngrx-toolkit`.
- `migrate-to-query-v3` now migrates a creator declared next to its client, adds `destroyOnResponse` to `prepare()` inside async validators returned by a factory, and drops imports the devtools and `queryComputed` rewrites leave unused.
- `migrate-to-query-v3` reports every tsconfig that resolves modules with `node` while its project imports an `@ethlete/*` subpath such as `@ethlete/query-devtools/lazy`, directly or through a `paths` alias.

## 6.0.0-next.62

### Patch Changes

- Add the manifest field `addsWhenFound`: `et update` adds a package only when a `.ts` file names one of the listed identifiers. The `to-query-v3` migration adds `@ethlete/query-devtools` only for repos that use `QueryDevtoolsComponent`.
- A migration can list `adds`, packages its codemod imports. `et update` adds a missing one before the codemod, and `to-query-v3` adds `@ethlete/query-devtools`.
- A migrated query writes its response to the entity store before `onSuccess` and `state$` subscribers see the success.
- `migrate-to-query-v3` turns a plain `computed` that returns a prepared query into `queryComputed`, and adds `destroyOnResponse` to a `prepare()` in an async validator.
- `migrate-to-query-v3` adds the injector member before the leading comments of the first class member, so an `eslint-disable-next-line` comment stays on its member.
- `et migrations` now lists `migrate-create-destroy`, `migrate-color-theme-variants` and `migrate-from-ngrx-toolkit`, all at level `optional`.
- The v2 migration adds `destroyOnResponse` only to a query that is provably one-shot, so a stored, returned or re-executed query keeps working after its first response.
- The v2 migration writes `reportErrors: false` into migrated creators and copies `cookieDomain` into `cookie.domain`.
- `withPersistentAuth` retries a rejected refresh once with the token a sibling host wrote to the shared cookie, instead of deleting it.
- The devtools panel, toggle and pills hide under `navigator.webdriver`. Set `provideQueryDevtools({ showInAutomation: true })` to keep them.
- A legacy creator's `prepare()` returns the same query for equal arguments in one injector scope, as v2 did. A `queryComputed` that calls `prepare()` no longer loops on NG0103.
- `V2BearerAuthProvider` writes the refresh cookie on the parent domain of the host again when `refreshConfig.cookieDomain` is not set. An earlier 6.0.0 prerelease wrote a host-only cookie, so apps on sibling subdomains lost the session and looped back to the login.
- The `state$` of a legacy query no longer replays its previous `Success` to a subscriber that attaches right after `execute()`. Like v2, the subscriber now sees `Loading` first.
- `toQuerySignal` subscribes its source once. A cold source no longer runs twice, so the template no longer shows a query that no container manages.
- The `migrate-to-query-v3` report lists every call site of the v2 auth hooks (`setAuthProvider`, `clearAuthProvider`, `authProvider$`, `isBearerAuthProvider`) and every `HttpInterceptor` that sets an `Authorization` header.
- The `migrate-to-query-v3` generator writes `retryConfig: { maxAttempts: 8 }` into the refresh query of the auth scaffold and warns that the login cookie is per host. The migration guide names both behaviors.
- The `migrate-to-query-v3` auth provider scaffold imports the names its copied config uses (adapters, cookie name and domain) into the client file, and reports a name that the v2 file declares at its top level.
- The `migrate-to-query-v3` generator maps the v2 `responseAdapter` result `{ token, refreshToken }` to `{ accessToken, refreshToken }` in `extractTokens`, and writes `defaultRememberMe: true` so the login cookie stays as long as in v2.
- `migrate-to-query-v3` no longer copies a v2 `retryFn` into `createQueryClient` and no longer adds `withEthleteApiErrors()` to Contentful, Shopify or Bynder clients. It reports a task for each instead.
- `migrate-to-query-v3` also passes an injector to `createSubject()`, `createSignal()` and `behaviorSubject()` calls on a legacy creator that run outside an injection context, as it did for `prepare()`.
- The `migrate-to-query-v3` generator keeps `AnyV2Query` in a file that already names `AnyLegacyQuery`, so a union of both no longer collapses into one type with a duplicate import.
- The `migrate-to-query-v3` generator moves `QueryDevtoolsComponent` to `QueryDevtoolsLazyComponent` from `@ethlete/query-devtools/lazy` and rewrites `<et-query-devtools>` to `<et-query-devtools-lazy>`, so the panel loads on first open.
- `migrate-to-query-v3` names `createGqlQueryViaGet` in the task for a GraphQL creator whose v2 client set `request.gql.transferVia: 'GET'`, and no longer warns about that dropped option.
- The `migrate-to-query-v3` report flags every `new V2QueryClient(...)` left after a run as a migrator error, and the migration guide no longer presents a client that stays on v2 as supported.
- `migrate-to-query-v3` reports each `prepare()`, `createSignal()` and `behaviorSubject()` call on a `legacy*` property receiver outside an injection context, with `file:line`.
- `migrate-to-query-v3` now points a consumer at the right `legacy*` wrapper when two projects declare a creator with the same name. Before, the last declaration in the workspace won and consumers of the other one were left on the v3 creator.
- The `migrate-to-query-v3` task for a `prepare()` call in a standalone function now names the fix: add `const injector = inject(Injector)` at the top of the factory and pass `{ injector }`, or use `provideLegacyPrepareFallback()`.

## 6.0.0-next.61

### Patch Changes

- The `@nx/devkit` peer range is now `>=23.0.0`, matching the Nx floor of the migration guide.

## 6.0.0-next.60

### Patch Changes

- Update all dependencies to their latest versions (Nx 24, Vitest 5, jsdom 30, ts-morph 28, @types/node 26 and others). The optional `@nx/devkit` peer dependency now requires `^24.0.0`, and the optional `ts-morph` peer of `@ethlete/core` requires `^28.0.0`.

## 6.0.0-next.59

### Patch Changes

- Migrations: show zero-file scans as done, include failed detection output, and detect remaining legacy query wrappers before recommending deprecation.

## 6.0.0-next.58

### Patch Changes

- Skip the router navigation of a query form URL write when the URL already holds the form values. The skipped same-URL navigation made the router scroll to the top after a back navigation restored the scroll position.

## 6.0.0-next.57

### Minor Changes

- `defineQueryForm().observe()` takes `navigationExtras` (`scroll`, `state`) for each navigation that writes the form's params. With `scroll: 'manual'`, a debounced search no longer scrolls the page to the top under `withInMemoryScrolling`.

## 6.0.0-next.56

### Minor Changes

- A web socket client with an `authProvider` now reconnects on user switches and logouts, rejoins rooms after login and drops stale emits; the bearer auth provider gains `sessionId()`.

### Patch Changes

- Add the internal `ɵresetQueryDevtoolsForTesting()`, which undoes `provideQueryDevtools()` so a spec that shares a worker with another sees the devtools disabled again.
- Fix a query form's `activeFilterCount` staying stale when a function `defaultValue` re-resolves to the value already committed.
- Fix `keepUnusedFor: Infinity` evicting at once, hanging `executeUntilSettled`, leftover optimistic updates, `gql` printing `false`, GET variable order splitting the cache, and legacy `request()` bugs.

## 6.0.0-next.55

### Major Changes

- The devtools contract moved from `@ethlete/query` to the new `@ethlete/query/devtools-contract` entry point, and `et update` rewrites the imports; `provideQueryDevtools` and its option types stay put.
- `setupQueryTest` rethrows non-request errors, `setupAuthTest` retries 401s by default, `mintTestToken` is exported, `isExpiringSoon` ignores routine refreshes, and dates reach the URL as ISO strings.
- Route errors are renumbered to `ET010`-`ET012` and invalidation URLs must start with `/`; `withResponseUpdate` now works on GraphQL and transformed queries, and misconfigured clients and creators fail early.

### Minor Changes

- Add `createQueryGroup`, a fixed set of queries of which the one executed last drives `loading()`, `error()`, `latest()`, the retry target `execute()` and `succeeded$`.
- Add `invalidates` to mutation creators and `tags` to read creators, plus `invalidateQueries({ tag })`, so a mutation declares what it makes stale.
- Add `withOptimisticUpdate`, which writes a mutation's expected result into the cached reads its `target` matches before the request and rolls it back on failure.
- Add the optional, report-only `report-legacy-query-apis` generator (`nx g @ethlete/query:report-legacy-query-apis`; `et update` does not run it), which lists every query collection, infinity query and entity store in `query-v3-migration-tasks.md`, and point the entity follow-up of `migrate-to-query-v3` at `invalidates`, `tags` and `withOptimisticUpdate`.
- Queries expose the resolved request URL as `url()` (interop queries as `query.url`), and `retryableStatusCodes` also takes a `(status, isRetryableByDefault) => boolean` predicate to add a status to the defaults.
- `createWebSocketClient` accepts an `authProvider`: the handshake carries its access token, the socket waits for the session restore, reconnects on login, and disconnects and completes its rooms on logout.

### Patch Changes

- Peer dependencies are ranges (`^22.1.0` for Angular, `^7.8.0` for RxJS, ...) instead of the workspace's exact versions. The test-only `vite` and `@analogjs/vite-plugin-angular` peers are gone. `report-legacy-query-apis` now lists every `*etQuery` / `[etQuery]` template site.
- Queries and snapshots no longer create ten effects each up front: one shared effect starts on the first `asObservable()` call, and a late subscriber gets the current value synchronously.
- Mark every migration with a `level`, so `et update` runs only the required ones.
- Fix bearer auth event handlers that end the session or create a query throwing NG0602. The handlers now run untracked. The query devtools also skip an invalid stored account, and the provider that registers no longer fails.
- Document `latestExecutedQuery` and `latestNonInternalQuery` on the bearer auth provider.
- `createQueryBatch`: a `concurrency` of `NaN` falls back to the default of 4 instead of leaving the run stuck forever.
- Creators that differ in `responseType`, `withCredentials`, `reportErrors`, `reportProgress` or `retryFn` no longer share one cache entry on the same URL.
- Keep queries that differ only in `responseType` or `withCredentials` in separate cache entries.
- The `migrate-query-client-features` migration no longer records a "createQueryClient already has a features array" task for a client that has a `features` array and neither `multiTabSync` nor `persistence`, so running it again over its own output reports nothing.
- `queryErrorMessages` and `queryErrorMessage` drop blank messages and fall back to the raw response message, and the devtools token TTL override honors a custom `expiresInPropertyName`.
- Serve a devtools mock whose declared query parameter is one of several values the request repeats.
- Skip a pasted or stored devtools override that lacks a field its type replays with, instead of arming it and corrupting the response.
- Fall back to five retained bodies when `provideQueryDevtools({ responseHistory })` is `NaN`, instead of dropping every body.
- Keep a placeholder or realistic devtools seed inside a schema's `maximum`, and a placeholder string inside its `minLength`/`maxLength`.
- Keep the args, response and execution state of `execute({ args })` on a query whose `withArgs` returns `null`.
- A query form now commits `undefined`, `NaN` or an invalid `Date` as the field default, and reads a repeated or non-finite URL param for a single-value field as the default.
- Stop a GraphQL field named `query` or `mutation` inside an anonymous operation from being sent as its `operationName`.
- Mark an unused entry waiting out `keepUnusedFor` stale on an invalidation, so an `allowCache` execution refetches it instead of serving pre-mutation data.
- Legacy `*etQuery`: `scope` now holds the collection key when the directive is given a query collection, instead of always `null`.
- Freshness: a `cache-control` carrying both `s-maxage` and `max-age` now takes its window from `max-age`.
- Freshness: a `cacheAdapter` answering `NaN` no longer keeps the response fresh forever; it counts as no freshness window, like `null`.
- `createPagedQueryStack`: `direction()` reads `'next'` again after an args change reloads the stack, as it already did after `reset()`.
- A bare `execute()` on a query whose `withArgs` source returns `null` now does nothing and warns in dev mode, instead of a request with `null` args.
- `et migrations` offers `report-legacy-query-apis` as an optional migration, with the number of files that still use a legacy query collection, infinity query or entity store.
- Routes with an existing query string now append params with `&`, sort fields keep colons, and GraphQL operations with directives send their `operationName`.
- Restart a read once when a mutation's refresh and its `invalidates` targets all match it, in the mutating tab and in the other tabs.
- The JSDoc example of the `createWebSocketClient` `auth` option no longer reads the token from the auth provider: the function runs outside an injection context, so it reads the token from the app's own store.
- Stop a reactive `joinRoom` from joining its room a second time when a signal it reads changes without changing the room name, which left the room joined after the consumer was destroyed.
- `RawResponseType` resolves to the `response` type when the args declare no `rawResponse`, instead of `unknown`.

## 6.0.0-next.54

### Patch Changes

- Stop a legacy `InfinityQuery` from aborting a non-cacheable page (such as a POST) that is still loading when it is reset or destroyed; the page now finishes and is destroyed once it settles.
- A legacy query container or collection destroyed while its mutation is in flight now lets the request finish instead of cancelling it.
- An interop mutation whose prepare injector is destroyed while its request is in flight now finishes before it is destroyed, as it did in v2.
- Destroying the owner of a legacy mutation that waits to settle after its container let go no longer throws NG0205.
- A mutation whose `withArgs` source returns `null` while its request is in flight is no longer aborted; it finishes and the query parks once it has settled.

## 6.0.0-next.53

### Major Changes

- Calling a query creator whose route uses `pathParams` without `withArgs` is now a type error; opt out with the literal `silenceMissingWithArgsFeatureError: true`, and let a stored `withArgs` feature's type be inferred rather than annotated `QueryFeature`.

### Minor Changes

- Add the `reportErrors` creator option: set it to `false` to keep a query's failed requests away from Angular's `ErrorHandler`.
- `tableSortQueryField()` holds the `et-table` sort and keeps it in the URL, so `[(sort)]="qf.fields.sort().value"` binds it with no mapping.

### Patch Changes

- Legacy v2 queries that differ only in headers are now cached separately, `InfinityQuery` retries a failed page instead of skipping it, and `poll()` works again after `stopPolling()` ran while polling was blur-paused.
- An aborted execution no longer counts as a success: `createQuerySubmission` skips `onSuccess`, `querySequence` stops with `error: null`, and `executeUntilSettled` on a destroyed query resolves a cancelled snapshot instead of throwing NG0205.
- Auth: `createPersistentAuthFeature` and `createTrackingFeature` run in the feature context's injector, so calling them outside an injection context no longer throws NG0203.
- Auth: `AuthQueryConfig.retryFn` is now part of the published type declarations.
- Auth fixes: `redirectOnSessionEnd` fires with `withTokenRevocation`, only the tab a logout started in revokes tokens, a logout during an in-flight revocation still revokes, and multi-tab sync is inert on the server.
- Auth: the `withPersistentAuth` guide now says the remember-me cookie token is obfuscated with a per-origin key, not encrypted.
- Query batch: `retryFailed()` no longer resends a mutation that an unsubscribe aborted in flight, since the server may already have applied it.
- Query: `queryParams` written in a different key order now share one cache entry, in the current and the legacy client, while the URL keeps the written order.
- `prep-for-query-v3` rewrites `CLEAR_QUERY_ARGS` to `null` and drops its import, and warns about each `withArgs` callback that returns `null`, which now parks the query instead of keeping the previous args.
- A `Date` in `queryParams` is now sent as its ISO string and keys the cache, retries resolve headers again per attempt, and a root-path devtools override no longer invents a response while nothing has settled.
- The devtools serialize a response body once for the stats and the event log, and an event row finds its query only when it renders.
- Devtools mocks now match clients whose `baseUrl` has a path, batch item tombstones stay bounded, bad stored overrides and vault values are ignored, and `setupAuthTest().refresh` honours `buildRefreshArgs`.
- A query error's `retryState.retry` now says whether a manual retry is worth offering, even after automatic retries are exhausted or without `withDefaultRetry()`; a configured retry policy alone decides it, so `<et-query-error>` shows Retry without `alwaysAllowRetry`.
- Two signal query forms on one route that commit in the same tick no longer re-parse their own URL write, so no spurious commit, refetch or dropped debounce follows and a committed `Date` keeps its milliseconds.
- `migrate-to-query-v3` now renames only identifiers bound to the migrated client, keeps default and `type` imports, resolves `.js` and `baseUrl` imports, rewrites `.prepare()` only on legacy creators, and merges a scoped run into the existing report.
- `execute({ args })` without `withArgs` now records the args so a bare `execute()` re-sends them and polling does not execute twice; refreshes update `lastTimeExecutedAt()` and `triggeredBy()`, and `subtle.setResponse` no longer re-runs `transformResponse`.
- Legacy `[etInfinityQuery]`: `canLoadMore` stays `true` while the current page has failed or is retrying, so a trigger shown only when it is `true` can retry the first or last page.
- A secure interop query that waits for a token no longer reports its own request as an `auto` refresh once the token arrives; the load keeps the trigger it was started with.
- Auth: a negative numeric `refreshStrategy` now counts as `0`, so the proactive refresh fires at token expiry instead of after it.
- The ngrx-toolkit interop no longer shares a handle between `FormData`, `Blob`, `Map` or `Set` args it cannot tell apart, keys `Date` args by time value, and every `toolkitCall` sends its own headers and args.
- `migrate-from-ngrx-toolkit` now reports `on()` / `once()` calls on a migrated facade as `NTK-FACADE-ON`, and `NTK-UNCONVERTED-ACTION-GROUP` says the file does not typecheck against migrated facades.
- A response that cannot be structured-cloned is now skipped with a dev warning instead of disabling persistence writes; in `@ethlete/query/testing`, the fake `BroadcastChannel` delivers as a task (await `flushMultiTabSync()`) and fake store reads are consistent.
- Auth: `withPersistentAuth` no longer sends a garbled token, or deletes the shared cookie, when a sibling subdomain finds a remember-me cookie another origin wrote under `cookie.domain`.
- `prep-for-query-v3` now handles re-exported `CLEAR_QUERY_ARGS`, leaves shadowing local names alone, and checks `withArgs` callbacks passed by reference, listing the ones it cannot follow.
- Query repository: the `unbind` JSDoc now says an entry with a response is kept for `keepUnusedFor` instead of destroyed.
- `withTokenRevocation` no longer sends a logout revocation queued behind another one when its tokens are live again by the time its turn comes.
- Paged query stacks now report `isLastPageLoaded` for empty and shrunk results and allow `fetchNextPage()` during a load with `blockExecutionDuringLoading: false`; a query batch unsubscribed mid-flight settles as `cancelled` and `retryFailed()` resends it.
- `refresh()` and `startPolling()` on a toolkit handle a newer unhashable-args call released now do nothing and warn once, naming the release, instead of warning on every call or polling tick.
- The web socket client now reconnects with backoff and the current `auth` after a server disconnect or rejected handshake, resets its backoff after 10 s of uptime, and opens no connection during a server render.

## 6.0.0-next.52

### Major Changes

- **Breaking:** `queryField<T>()` with a default is typed `T`, not `T | null`, and reads the URL into the default's type instead of guessing; without a default, a non-string `T` needs a `queryParamToValue`.
- **Breaking:** `searchQueryField()` is typed `string` and starts at `''` instead of `null`, so `[formField]` binds it to `<et-input>` under `strictTemplates`; write `''` where you wrote `search: null`.

### Minor Changes

- Add `query.abort()`, which stops the execution in flight and puts `response()`, `error()` and `executionState()` back to where they were before it.
- `dateQueryField({ as: 'string' })` types the field `string | null`, so `[formField]` binds it to `<et-date-input>`, `<et-date-time-input>` and `<et-time-input>` under `strictTemplates`; the URL carries the control's `valueFormat` string verbatim. `dateQueryField()` without the option still holds a `Date`.
- Query: add `executeUntilSettled$`, a cold Observable that executes on subscribe, emits the settled snapshot and aborts the request when unsubscribed early; the dropzone delete executor now uses it.
- Every query request now carries the exported `IS_QUERY_REQUEST` `HttpContextToken`, so an app `HttpInterceptor` can skip requests sent by `@ethlete/query`.
- Queries keep the previous response while new `withArgs` args load (as `executionState().cachedResponse`) and clear it when parked; opt out per query with `keepPreviousResponse: false`.
- Add the `@ethlete/query:migrate-from-ngrx-toolkit` generator, which moves `@tomtomb/ngrx-toolkit` features onto v3 query creators and `toolkitCall` facades, points their consumers at `@ethlete/query/ngrx-toolkit`, and lists what is left in `query-toolkit-migration-tasks.md`.
- New `@ethlete/query/ngrx-toolkit` entry point runs `@tomtomb/ngrx-toolkit` facades and templates on query v3: `toolkitCall`, `toolkitSelect`, the `suspense` pipes, `joinLoading` and `joinErrors`.
- Query: `withPolling`, `withLongPolling` and `withAutoRefresh` take an `enabled` signal and run only while it is `true`, which replaces stopping a poll with `takeUntil`.
- `activeFilterCount` no longer counts a `searchQueryField()` or `sortQueryField()`, whatever its key.

### Patch Changes

- `*etQuery` over an interop legacy query no longer reports each failed request to the `ErrorHandler` a second time.
- `*etInfinityQuery` over an interop legacy query no longer reports each failed page to the `ErrorHandler` a second time.
- Interop queries now report a load they did not start (`refreshQueriesInUse()`, an invalidation) as an `auto` refresh, so `*etQuery` shows `refreshing` instead of `loading` and `ignoreAutoRefresh()` filters it.
- Legacy `queryComputed` no longer runs its computation twice on creation, which sent a mutation twice and replaced the query it returned synchronously.
- The legacy `QueryForm` no longer re-emits its unchanged value one debounce after `observe()`, which sent a second identical request from a `queryComputed` reading `currentValue()`.
- Legacy `QueryForm`: a debounced field that resets an `isResetBy` field (a search resetting the page) keeps its debounce instead of committing its first keystroke at once.
- Calling `execute()` or `reset()` on a query inside an `effect` no longer re-runs the effect in an endless request loop.
- `withPolling` executions now report `triggeredBy()` as `'polling'` and `withAutoRefresh` executions as `'auto-refresh'`, so a UI can tell a background refresh from a user-started load.
- `prep-for-query-v3` now warns about installed dependencies whose declarations import names `@ethlete/query` v3 renames, so they can be rebuilt before the upgrade.
- Stack, paged-stack and auth `execute()` calls, `createSnapshot()` and `asObservable({ injector })` now work inside an effect or computed, `queryComputedTillTruthy` stops after its first query, and creating a query there throws `ET001`.
- A migration task covers the `searchQueryField()` change from `null` to `''`.
- `migrate-to-query-v3` now adds `withEthleteApiErrors()` to migrated clients, carries `entity` and more auth options, and reports the v2 defaults, gql creators and `ExperimentalQuery` helpers it cannot migrate.
- The `ET100` error now says mutations need `withArgs` too and calls `silenceMissingWithArgsFeatureError` an escape hatch; the query skill recommends `withArgs` for mutations.

## 6.0.0-next.51

### Patch Changes

- The devtools pills' stylesheet now carries the application's `CSP_NONCE`, so it passes a strict `style-src`.

## 6.0.0-next.50

### Patch Changes

- Legacy interop: `execute()` and `abort()` read the query state untracked again, so `queryComputed(() => legacyQuery.prepare(...).execute())` no longer re-runs on every state change and floods the API until the tab runs out of memory.

## 6.0.0-next.49

### Minor Changes

- `withPersistentAuth`'s `autoLogin.buildArgs` and `withTokenExpirationWarning`'s `expiresInPropertyName` now default to the refresh query's own config.
- `createAuthGuard` gets `redirectOnSessionEnd`, to send a visitor on a protected route to the login, and `redirectOnSessionStart`, to send a visitor on the login route to the return URL once a session starts.
- `createAuthGuard` stops waiting for a session restore after `restoreTimeoutMs` (default 10s) and gets `canMatchWith`/`canActivateWith` permission guards; the refresh query now retries at most 8 times by default instead of forever (`retryConfig.maxAttempts: 0` restores that).
- The bearer auth provider gets `session()`, its session status, end cause and execution state as one signal, so a consumer no longer combines three.
- Add the `persistence` option to `defineQueryForm().observe()`, which stores the committed value and restores it when the URL carries none of the persisted fields.
- `defineQueryForm` writes from code (`setValue`, `patchValue`, resets) now commit at once, skipping the field debounce, so `value()` is current on the next line; pass `{ debounce: true }` to keep the debounce.
- GraphQL queries can keep the server's `errors` next to partial data with `transformResponse: unwrapGqlResponseWithErrors`.
- `withPolling` accepts a signal `interval` and opt-in `pauseWhileHidden`, `refetchOnFocus` and `refetchOnReconnect`.
- Client `headers` and per-request `args.headers` accept a plain record as well as `HttpHeaders`, for secure queries too, so a client needs no `@angular/*` import to set a header.
- Behavior change: the default retry policy no longer retries a `POST`, a `PATCH` or a GraphQL mutation; opt back in with `createDefaultRetryFn({ retryNonIdempotent: true })`, and a `retryFn` now receives the request's `method` and `idempotent`.
- `withTokenRevocation` gets `revokeOn`, to revoke automatically only for some session end causes, and `bearer`, to send the revoked access token as an `Authorization` header. `buildArgs` is now optional.
- Add `send`, `auth` and `withCredentials` to `createWebSocketClient`, and a `messages$` stream of every room message next to `latestMessage`.

### Patch Changes

- Outside a development build the devtools session vault now defaults to `none`, so a plain login no longer leaves tokens in `sessionStorage`, and a vault left in either store is removed on load.
- An unreadable URL value in a query form field now falls back to the field's `defaultValue` instead of `null`.
- Mark `setupQueryDependencies`, `createQuerySyncEngine`, `createGqlExecuteFn` and `createSecureGqlExecuteFn` internal, so they leave the published types.

## 6.0.0-next.48

### Patch Changes

- `prep-for-query-v3` renames symbols and flattens `ExperimentalQuery` when they are reached through a namespace import such as `import * as q from '@ethlete/query'`.
- The v3 migration rewrites a legacy `prepare()` call inside an anonymous `export default class`, instead of leaving it unmigrated behind an unused `Injector` import.
- The v3 migration now warns about a creator whose `secure` value is not a literal `true` or `false`, instead of silently generating a non-secure creator.
- The v3 migration reports a shorthand creator config property it cannot carry over, such as `{ secure }`, instead of dropping it silently.

## 6.0.0-next.47

### Patch Changes

- `QueryRuntimeErrorCode` no longer has `QUERY_STACK_TOTAL_QUERIES_AND_EXPECTED_QUERIES_MISMATCH` (502). A paged query stack could no longer throw it.
- `migrate-query-opt-in-features` no longer adds `withEthleteApiErrors()` or `withBearerAuthMultiTabSync()` to a config that already lists it.
- `migrate-to-query-v3`: query clients with aliased imports, shorthand or spread options, a non-literal config, or no variable now migrate correctly or get a report task instead of producing broken code.
- The v3 migration handles a shorthand `route`, a spread config, several creators in one statement, a creator inside a function and barrel re-exports regardless of file order.
- `migrate-to-query-v3`: a query polled through `this.x.poll()` no longer gets `destroyOnResponse: true`, and the inserted injector lines keep the surrounding indentation.
- The v3 migration keeps a shorthand property and a local `export { … }` of a renamed creator import pointing at its legacy wrapper.
- The v3 migration adds a missing value import to the first value import of a module instead of a type-only one.

## 6.0.0-next.46

### Minor Changes

- The Angular peer dependency moves from 22.0.7 to 22.1.6. Angular 22.0.x is affected by
  GHSA-hh8m-fm6v-7cvg, a sanitization bypass through directive host bindings, fixed in 22.1.0.
- `<et-query-devtools-lazy>` renders nothing without `provideQueryDevtools()` - no floating button, no
  shortcut, no panel download - and the now-public `isQueryDevtoolsEnabled()` is what it gates on.
- A GraphQL `200` with `errors` and no `data` now fails with `ET601` carrying the server's errors, and the error-message ladder reads `{ errors: [{ message }] }` and `[{ message }]` bodies.
- GQL over POST sends `variables` as a JSON object, as the spec requires, instead of a JSON string. A server that relied on the string must accept the map. GET is unchanged.
- `withDefaultRetry()` and `withEthleteApiErrors()` now retry only the client they are on. Before, the first call installed the policy process-wide. Migration: add the feature to every client that should retry - a second client without it no longer retries.
- `defineQueryForm`: `branch()` now debounces and runs the reset graph like the source form and exposes `liveValue`; the filter overlay applies `liveValue` on submit.
- HTTP queries gain `createHeadQuery` and `createOptionsQuery` with their secure twins, and `createFakeQueryPersistenceStore()` can fail a removal with `failNextRemoves(count)`.
- WebSocket client: a room joined after the ping expired, or held across a recovered reconnect, is no longer joined twice. `WebSocketClientSocket` now requires `onAnyOutgoing` and `recovered`; add both to a hand-written fake.
- Auth: `withTokenExpirationWarning` reads the expiry claim named by its new `expiresInPropertyName` option, so a token that carries the expiry under another name no longer reports no expiry at all.

### Patch Changes

- The panel drops a client's Cache, Faults and Events entries once that client's injector is destroyed,
  instead of keeping them alive for as long as one of its queries has a tombstone.
- Query persistence now opens the IndexedDB database again after the browser closes the connection, for example when the user clears the site data. Before, every later write failed and persistence stopped for the rest of the session.
- Legacy `V2BearerAuthProvider`: a new token now replaces the pending refresh timer instead of adding a second, parallel refresh chain.
- Legacy query: variables that differ only by whitespace or braces inside a string, or by nesting, no longer share one cached query instance.
- Legacy `etInfinityQueryTrigger`: a trigger that stays visible after a page lands now keeps loading the next page instead of stalling.
- Legacy interop: `abort()` publishes `Cancelled`, a second `execute()` while loading is a no-op again, a poll reports `refreshing`, `triggerImmediately` runs at once, and `state$` replays `Prepared`.
- `createLegacyQueryCreator`: `prepare({ variables })` now forwards the variables to a wrapped gql creator.
- Legacy query: a secure query that refreshes after a 401 now stays loading until the retry lands, instead of reporting a failure first.
- Legacy query containers: teardown destroys an uncacheable query, stops the poll of the last container, tracks dependents per injector, tears down the store's listeners, and leaves a superseded mutation to settle.
- Legacy `QueryForm`: a value arriving through a navigation (back/forward, a link) now commits at once instead of waiting out the field's debounce, matching `defineQueryForm`.
- Legacy `QueryForm`: values track control writes without `observe()`, a commit no longer cancels an in-flight route change, and a committed value keeps its type through the form's own URL write.
- Legacy query: polling no longer resumes on window focus when its `takeUntil` notifier fired while polling was paused.
- Legacy query: a `false`, `0` or `''` body is now sent with its content type instead of being dropped.
- Legacy query: a secure query executed while logged out returns to `Prepared` instead of staying `Loading`, so executing it after login sends the request.
- Legacy query client: calling `setAuthProvider` again with the provider already set no longer cancels its scheduled token refresh.
- Legacy: `[etInfinityQueryTrigger]` no longer throws NG0200, `v2BuildQueryCacheKey` takes the method, `setAuthProvider` keeps the refresh cookie, the prepare fallback survives several applications, and the barrel's re-exports carry `@deprecated`.
- `validateWithV2Query`: a secure validate query run while logged out now reports a form-level error instead of leaving the field pending forever.
- `validateWithV2Query`: a shared GET query cancelled by another consumer is re-run instead of leaving the field pending forever.
- `fetchNextPage()` on a paged stack returns `null` and keeps its position when its args repeat an already loaded page, like `fetchPreviousPage()` does.
- Multi-tab auth: a follower waits for the leader's in-flight refresh and spends one token per rotation, a cached login is no longer broadcast, and `withTracking` honors `trackInternalEvents`.
- Bearer auth: a login that races the cookie restore, an empty `2xx` body and a refresh that yields no tokens now settle the session instead of stranding it, and the cookie clears in every reachable scope.
- Caching: the key covers the request method and case-folds header names, and an entry's secure, refreshable and retention flags follow the queries still bound to it rather than the one that made it.
- Cache keys no longer merge request bodies that differ only in whitespace or braces inside strings (GraphQL POST variables like `'new york'` vs `'newyork'`); persisted entries of requests with a body miss once after upgrading.
- Query: the `ET800` circular-dependency guard counts only executions with identical args and measures its window with its own clock, so a fast-typed search no longer trips it.
- Destroying a query client's injector now releases its retained unused cache entries and their eviction timers.
- Query devtools: a tombstone drops the destroyed view, override recorders and host elements are released, the floating pills settle after first paint, and the Forms tab links every reader of a form.
- Error handling: a malformed `violations` body degrades to a form-level `etServerError` instead of throwing, and the `416`, `408`, `410` and `425` status texts are corrected.
- Query: `execute()` after destroy warns instead of throwing NG0205, `executeUntilSettled` settles on cancel, `reset()` detaches the request, a batch records a throwing item, and snapshots keep their own signals.
- A follower tab whose refresh takeover was made moot by a new token pair now re-asks and takes over its next unanswered delegated refresh again.
- Query forms: an array field with a non-null default now survives a reload holding an empty list or `null`, instead of restoring its default or `['ET_NULL__']`.
- Query forms: a date-only URL value like `2026-09-01` now reads as local midnight of that day instead of shifting a day west of UTC.
- A deprecated `QueryForm` field with a function `defaultValue` treats a value equal to its result as the default again, so it is neither written to the URL nor counted in `activeFilterCount$`.
- Query forms: URL writes no longer break under an app-level `defaultQueryParamsHandling` of `'merge'` or `'preserve'`.
- Query forms: writing to the URL no longer drops its `#fragment`.
- `defineQueryForm`: an emptied array commits as its `null` default, `skipResets` and `skipFields` no longer leak into the next change, a value written before `observe()` survives, and `liveValue` reports the controls.
- Query forms: `skipResets` now applies only to the fields that write changes, so a pending debounced edit to another field still resets its dependents.
- Query forms: `unobserve()` now commits a pending debounced edit to `value` instead of dropping it.
- Query forms: restoring an empty or unparseable URL value no longer counts as a change, so `?search=&page=3` keeps page 3 instead of resetting it.
- Query forms: `searchQueryField` restores `?search=2024` as a string, and a field with an array default restores a single URL value as a one-item array.
- `defineQueryForm`: two forms writing in one tick keep each other's params, `appendToUrl: false` leaves a foreign param alone, `0` reads back as a number, and a commit no longer cancels a route change.
- GraphQL: a document is parsed once and minified without breaking on comments or string literals, `rawResponse` can declare its own envelope, and secure queries over POST cache like the rest.
- GraphQL: the `operationName` sent with a document no longer comes from an operation that only appears in a comment above the real one.
- Query persistence: a response body IndexedDB cannot store no longer leaves a metadata record without a body on disk.
- Query persistence: mutations are never stored, one opted-in consumer is enough, GraphQL over POST persists, a failed IndexedDB open is retried, and a purge always beats a hydration or index load in flight.
- Query persistence: only a `QuotaExceededError` frees the oldest half of the store before the write is retried; any other write failure retries without deleting entries.
- Persistence: a tab no longer hydrates a body that a build with another `version` wrote over the same key; custom adapters should return `version` from `read`.
- Query persistence: entries written under another `version` are ignored instead of deleted, so two tabs on either side of a deploy no longer wipe each other's store; they are removed once past `maxAge`.
- Persistence: a logout now also removes secure responses another tab persisted after this one started.
- Persistence: secure responses are held back until the session is known and purged when a tab starts without one, so a session that ended without a logout no longer hydrates the previous user's data.
- Persistence: `whenPersistenceReady` now resolves when a custom adapter's `loadIndex` throws synchronously instead of rejecting.
- Persistent auth: a session now survives a page reload when `localStorage` refuses writes or is unavailable, instead of silently logging the user out.
- Query types: `QueryContext` and `setDefaultQueryRetryFn` leave the published types, `createQueryFeature()` takes any `type` string, and `createQuerySubmission`'s `onSuccess` allows the `null` a `204` hands it.
- `withRefreshQuery`'s `retryConfig.maxAttempts` now retries a failed refresh that many times, instead of one fewer.
- Query stacks and sequences: `deduplicateArgs` applies without `append`, each response runs its features once, `fetchPreviousPage()` returns the page it made, and every link reports the built `total`.
- `createQuerySubmission`: a custom `mapViolations` that returns `undefined` or `null` no longer gets the default violation mapping attached to the form.
- Testing entry point: `setupQueryTest` now installs one console filter instead of nesting a
  new one per call, and exposes `restoreConsole`. `installFakeWebLocks` removes the `abort`
  listeners it adds. The websocket double reports `withCredentials()`.
- Query: a `transformResponse` that throws lands in `error()` with code `0`, keeps the last good `response()`, and no longer re-runs `withSuccessHandling`.
- `validateWithQuery`: the in-flight request stops when the field goes idle, and the internal query's cache entry and resource are released with the form that owns them.
- `validateWithQuery` / `validateWithV2Query`: a network or other non-violation error keeps its form-level error when a custom `mapViolations` is set, instead of validating the field as clean.
- WebSockets: a room joined before the socket connects sends one `join-room`, and a frame carrying no `room` string is reported as malformed without flooding production logs.
- The devtools session vault no longer uses `localStorage` outside a development build, so a deployed
  app can mount the panel without leaving tokens and credentials behind.
- A room left while the web socket is down no longer sends a `leave-room` to a fresh session that never joined it; after a recovered reconnect the leave is still sent.

## 6.0.0-next.45

### Patch Changes

- [`cd8956e`](https://github.com/ethlete-io/ethdk/commit/cd8956ed2303074e4de564e6a2763e385acb17ee) Thanks [@TomTomB](https://github.com/TomTomB)! - Query: `withPersistentAuth` no longer leaves a second auth cookie behind on a subdomain, and logout removes the one it wrote.

## 6.0.0-next.44

### Patch Changes

- [#3077](https://github.com/ethlete-io/ethdk/pull/3077) [`8c2cb3a`](https://github.com/ethlete-io/ethdk/commit/8c2cb3a7b8a311363255d66b0f3c07fcfc4f6bdb) Thanks [@github-actions](https://github.com/apps/github-actions)! - Auth: `onRefreshFailure` and the `logout()` it triggers now run outside the reactive context of the effect that detects the failure. A consumer reacting to the session ending could otherwise throw `NG0602` instead of handling the logout.

- [`f7d6bb1`](https://github.com/ethlete-io/ethdk/commit/f7d6bb12a799b680ce72c90cbdcfd96ae3ea2fc0) Thanks [@TomTomB](https://github.com/TomTomB)! - A secure query now waits for the token refresh instead of sending an access token that is already expired, so a session seeded by SSO no longer costs a `401` and a retry.

## 6.0.0-next.43

### Patch Changes

- [#3075](https://github.com/ethlete-io/ethdk/pull/3075) [`48488fb`](https://github.com/ethlete-io/ethdk/commit/48488fbdc0d61bafe5e8117844e5efa2c31c330a) Thanks [@github-actions](https://github.com/apps/github-actions)! - Auth: a rejected cookie auto-login now ends the session through `onRefreshFailure` with `sessionEndCause()` `'expired'`, and `setTokens()` supersedes an auto-login still in flight so its late `401` no longer overwrites the seeded session.

- [`a533863`](https://github.com/ethlete-io/ethdk/commit/a533863ce73cbb9e3454b6016be39487aa965c7a) Thanks [@TomTomB](https://github.com/TomTomB)! - Query devtools: a session that ends as expired is dropped from the auth vault, so a tab seeded with it no longer meets the same dead token on every reload.

- [#3075](https://github.com/ethlete-io/ethdk/pull/3075) [`1d38e7e`](https://github.com/ethlete-io/ethdk/commit/1d38e7e0a025769f065d8ca7d506cb75ad89139a) Thanks [@github-actions](https://github.com/apps/github-actions)! - `et update` moves the `@ethlete/*` packages to a newer version, runs the codemods those versions
  declare in their own `migrations.json`, and reports what needs a decision or an agent.

- [#3075](https://github.com/ethlete-io/ethdk/pull/3075) [`f9fbd3a`](https://github.com/ethlete-io/ethdk/commit/f9fbd3a6959a99af7c6de60d7ceaf2781e8a58d2) Thanks [@github-actions](https://github.com/apps/github-actions)! - Re-export types explicitly with `export type` so the barrels type-check under `isolatedModules`.

## 6.0.0-next.42

### Minor Changes

- [#3074](https://github.com/ethlete-io/ethdk/pull/3074) [`ee8e7d1`](https://github.com/ethlete-io/ethdk/commit/ee8e7d12b6ef06245f18df017c217d2bbe66e616) Thanks [@github-actions](https://github.com/apps/github-actions)! - The devtools' floating API env and session pickers are now folded into one small chip, which reads
  the current values and unfolds every picker on a click. A production pick keeps them unfolded.

- [#3074](https://github.com/ethlete-io/ethdk/pull/3074) [`ee8e7d1`](https://github.com/ethlete-io/ethdk/commit/ee8e7d12b6ef06245f18df017c217d2bbe66e616) Thanks [@github-actions](https://github.com/apps/github-actions)! - The devtools session vault keeps one session per user on a backend that issues no `sub` claim, and
  the panel logs in as an account with the body keys that login needs.

### Patch Changes

- [`67b6128`](https://github.com/ethlete-io/ethdk/commit/67b6128035bcafa21539a7d69b8f0dd4df2737be) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix the devtools **Log in as** landing one login behind: the previous user's cached data is now dropped once the login's tokens are in force, not while the old token is still the one every secure query re-runs on.

- [#3074](https://github.com/ethlete-io/ethdk/pull/3074) [`6b00cbe`](https://github.com/ethlete-io/ethdk/commit/6b00cbe0d09d44dbc292a9c1d8173021cf88a5d7) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: the floating pills now share one height, one set of edges and one set of picker
  columns, and the fold control reads as a button instead of a lone caret.

## 6.0.0-next.41

### Minor Changes

- [`acc396a`](https://github.com/ethlete-io/ethdk/commit/acc396aa73313204fc09d54b083562cea5afb5b1) Thanks [@TomTomB](https://github.com/TomTomB)! - `provideQueryDevtools({ apiEnvs })` puts an API environment picker beside the floating toggle and on the Settings tab; a pick writes the app's own `localStorage` key and reloads. An env marked `production` makes the picker shout.

- [`d8fea59`](https://github.com/ethlete-io/ethdk/commit/d8fea594beb1094b0715ce24e308862d2ddd4f21) Thanks [@TomTomB](https://github.com/TomTomB)! - The devtools Auth tab now keeps every session you log in as and switches between them, logs in as an
  account declared through `provideQueryDevtools({ authAccounts })`, and can hold one tab's session
  apart from the rest.

## 6.0.0-next.40

### Minor Changes

- [#3069](https://github.com/ethlete-io/ethdk/pull/3069) [`a9113cb`](https://github.com/ethlete-io/ethdk/commit/a9113cb6ce63942ffce0e26ca7df7f0556a14838) Thanks [@github-actions](https://github.com/apps/github-actions)! - The legacy `QueryStateType` and `AuthBearerRefreshStrategy` are const objects instead of
  `const enum`s, so a transpile-only build can consume them.

- [#3069](https://github.com/ethlete-io/ethdk/pull/3069) [`56e301f`](https://github.com/ethlete-io/ethdk/commit/56e301f6e3b455b1e7e2de54f101206bb890b557) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query: harden auth, caching, forms, GraphQL, WebSockets and legacy lifecycle behavior; add lifecycle-scoped form branches and secure host-only auth cookies.

### Patch Changes

- [#3069](https://github.com/ethlete-io/ethdk/pull/3069) [`0c324b0`](https://github.com/ethlete-io/ethdk/commit/0c324b0d765fb6a07ec9a5766638bd5b52006651) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: list a query's request headers in their own section, so a secure query's `Authorization` is readable however its args reached it.

- [#3069](https://github.com/ethlete-io/ethdk/pull/3069) [`55736ec`](https://github.com/ethlete-io/ethdk/commit/55736ec21189efa86fd107043579fc4c65e4452e) Thanks [@github-actions](https://github.com/apps/github-actions)! - Correct reactive state mutability declarations across Query, Contentful and Query Devtools.

## 6.0.0-next.39

### Minor Changes

- [`194e668`](https://github.com/ethlete-io/ethdk/commit/194e668efec08272b5a6fc82c16f1593b03d4584) Thanks [@TomTomB](https://github.com/TomTomB)! - Queries: omit response metadata from request args and expose retained responses on loading and failed execution states.

### Patch Changes

- [`a9bf390`](https://github.com/ethlete-io/ethdk/commit/a9bf390952d78d436bd23d33c86b57369a990fce) Thanks [@TomTomB](https://github.com/TomTomB)! - Auth multi-tab sync: a tab the browser froze now gives the leadership up instead of holding it while it refreshes nothing, and a follower whose token goes stale takes the refresh over when the leader does not answer.

- [`4c97b3e`](https://github.com/ethlete-io/ethdk/commit/4c97b3e584aed96f905ec48e409f90ab8e334af8) Thanks [@TomTomB](https://github.com/TomTomB)! - The bearer auth leadership now follows the visible tab: a hidden leader gives way, and one that stopped running has the lock taken off it, so a sleeping tab no longer strands the others on a dead token.

- [`78e46fa`](https://github.com/ethlete-io/ethdk/commit/78e46fa8643d37c11e13d3f50065dea29f5c3e46) Thanks [@TomTomB](https://github.com/TomTomB)! - `defineQueryForm().observe()` now merges the URL onto the form's live model, so a value written
  before `observe()` survives and only the fields the URL names are overwritten.

## 6.0.0-next.38

### Minor Changes

- [`9c64031`](https://github.com/ethlete-io/ethdk/commit/9c64031cb39f6ac9f5932cb32b31ab98742a9391) Thanks [@TomTomB](https://github.com/TomTomB)! - A query batch registers itself with the devtools, and each item's query is attributed to the run that
  created it. Batch tombstones are capped per batch, so a bulk run cannot evict the others.

- [`9c64031`](https://github.com/ethlete-io/ethdk/commit/9c64031cb39f6ac9f5932cb32b31ab98742a9391) Thanks [@TomTomB](https://github.com/TomTomB)! - A query batch reports `itemsPerSecond()` and `remainingTime()`, so a long bulk edit can show an ETA
  next to its progress. Both are `null` until the run has settled enough items to measure.

- [`9c64031`](https://github.com/ethlete-io/ethdk/commit/9c64031cb39f6ac9f5932cb32b31ab98742a9391) Thanks [@TomTomB](https://github.com/TomTomB)! - `createQueryBatch` runs one mutation over a list of items with bounded concurrency, a per-item
  outcome and a `retryFailed()` that resends only what did not succeed.

- [`3bc10d1`](https://github.com/ethlete-io/ethdk/commit/3bc10d12430def3315a17a3051b14624edc591cc) Thanks [@TomTomB](https://github.com/TomTomB)! - `createQuerySubmission` submits a signal form through a mutation, mapping a failed request's
  violations back onto the fields that caused them.

- [`5cb3e5e`](https://github.com/ethlete-io/ethdk/commit/5cb3e5e6ff61aea87dbca0481fbf48b8634183f6) Thanks [@TomTomB](https://github.com/TomTomB)! - `querySequence` now reports `completed()` and `progress()` (`0`-`100`), so a waterfall can drive a
  progress bar or a determinate button spinner without deriving it from `currentStep()`.

## 6.0.0-next.37

### Minor Changes

- [#3058](https://github.com/ethlete-io/ethdk/pull/3058) [`b6c106e`](https://github.com/ethlete-io/ethdk/commit/b6c106e17d8925fd881eb94974782e94ae03686d) Thanks [@github-actions](https://github.com/apps/github-actions)! - The Mocks tab seeds a body in a placeholder, realistic or stress value style, and `provideQueryDevtools({ schema })` takes one API description per query client.

## 6.0.0-next.36

### Patch Changes

- [#3056](https://github.com/ethlete-io/ethdk/pull/3056) [`3595aa0`](https://github.com/ethlete-io/ethdk/commit/3595aa0e847afcd23b294027fc5daaceb8fcf0f2) Thanks [@github-actions](https://github.com/apps/github-actions)! - A tab that adopts its session from another tab now reports it as a token seed, so its secure queries and anything else waiting on a login no longer wait forever.

## 6.0.0-next.35

### Major Changes

- [#3055](https://github.com/ethlete-io/ethdk/pull/3055) [`695c2e9`](https://github.com/ethlete-io/ethdk/commit/695c2e9d08f2e283816488938b446009acd4ad99) Thanks [@github-actions](https://github.com/apps/github-actions)! - `withArgs`: return `null` to park a query. `CLEAR_QUERY_ARGS` is removed, and `null` no longer means "keep the previous args".

### Minor Changes

- [`8e175ba`](https://github.com/ethlete-io/ethdk/commit/8e175bae730ea171a4f9e5727c9a5a4b4739f230) Thanks [@TomTomB](https://github.com/TomTomB)! - Retries: the default policy now backs off exponentially with jitter and gives up after
  `maxAttempts` instead of retrying a connection failure every 5s forever, is configurable via
  `withDefaultRetry({ … })` / `createDefaultRetryFn()`, and stops once the last consumer is gone.

- [`bf291f9`](https://github.com/ethlete-io/ethdk/commit/bf291f95d69d1aa4c8e07952ad8b55432a921936) Thanks [@TomTomB](https://github.com/TomTomB)! - Add the `withLongPolling` query feature: each round starts once the previous one settled, with args derived from its response, and a failed round is repeated with a growing delay.

### Patch Changes

- [#3055](https://github.com/ethlete-io/ethdk/pull/3055) [`6776ec2`](https://github.com/ethlete-io/ethdk/commit/6776ec282ae9513d36fdfb199958728af083dc8f) Thanks [@github-actions](https://github.com/apps/github-actions)! - Auth multi-tab fixes: a follower no longer duplicates the leader's scheduled refresh, a joining tab
  adopts the live session instead of auto-logging in, and a tab coming back to the foreground rechecks
  a refresh its throttled timer missed.

- [#3055](https://github.com/ethlete-io/ethdk/pull/3055) [`cd8072e`](https://github.com/ethlete-io/ethdk/commit/cd8072e58977194422cf86e4b52c40b3f5d4f35b) Thanks [@github-actions](https://github.com/apps/github-actions)! - `withInactivityLogout` now times out on the session being idle rather than one tab being idle, so a forgotten tab no longer logs the user out of the one they are working in.

## 6.0.0-next.34

### Minor Changes

- [`d9dada4`](https://github.com/ethlete-io/ethdk/commit/d9dada4189ece040a7b5c6423ad802228ace0e88) Thanks [@TomTomB](https://github.com/TomTomB)! - Query devtools: override an auth provider's access-token lifetime from the Auth tab, so the proactive refresh, the expiration warning and the logout behind them happen in seconds instead of hours.

- [#3054](https://github.com/ethlete-io/ethdk/pull/3054) [`9bd94f6`](https://github.com/ethlete-io/ethdk/commit/9bd94f62d01ff000c5e3e84c4f010bd109422e4c) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: arm every designed mock in one click, and keep armed mocks or faults across a reload
  with two new Settings scopes.

- [#3054](https://github.com/ethlete-io/ethdk/pull/3054) [`3b0f1ea`](https://github.com/ethlete-io/ethdk/commit/3b0f1ea09f2539091a1f3da091f94cbd4e2cbec5) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: export designed mocks as OpenAPI 3.1 - one route to the clipboard, or the whole library as
  one YAML or JSON document.

### Patch Changes

- [`1d77cb9`](https://github.com/ethlete-io/ethdk/commit/1d77cb960587005bb97fde4825a21e09f6980caf) Thanks [@TomTomB](https://github.com/TomTomB)! - Auth: a 401 from a request sent with an already-replaced access token no longer triggers another token refresh - with rotating refresh tokens this looped refreshes indefinitely; the query now just retries with the current token.

## 6.0.0-next.33

### Minor Changes

- [#3053](https://github.com/ethlete-io/ethdk/pull/3053) [`4f6e1df`](https://github.com/ethlete-io/ethdk/commit/4f6e1df7b43d0a2805aed555acfff65634c2cbe8) Thanks [@github-actions](https://github.com/apps/github-actions)! - Auth: `withPersistentAuth`'s `autoLogin` takes a `shouldAutoLogin(url)` predicate alongside `excludeRoutes`, so route policy can be an exact match rather than a prefix.

- [#3053](https://github.com/ethlete-io/ethdk/pull/3053) [`d3f1b2b`](https://github.com/ethlete-io/ethdk/commit/d3f1b2b8d3c2a6a0e68013ba130bd833ac72d7fe) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: a "Keep across reloads" toggle stores armed response overrides in `sessionStorage` and replays them on the next load, announcing in a banner what came back and what matched no query.

- [#3053](https://github.com/ethlete-io/ethdk/pull/3053) [`f426563`](https://github.com/ethlete-io/ethdk/commit/f4265630749f162d097b147da55256e8bfa056ad) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: an About tab reporting the loaded `@ethlete/*` and Angular versions plus `provideQueryDevtools({ about })`, mirrored on `window.ethlete` and in the session export.

- [`908f35a`](https://github.com/ethlete-io/ethdk/commit/908f35a7a68445467cfe6fe60393f9dc9b140503) Thanks [@TomTomB](https://github.com/TomTomB)! - Query devtools: design a mock's body in the value explorer, and seed it from your API description via
  `provideQueryDevtools({ schema })`.

- [#3053](https://github.com/ethlete-io/ethdk/pull/3053) [`d14fcf0`](https://github.com/ethlete-io/ethdk/commit/d14fcf0cf4537bca49aee2671b178c1af0df5d39) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: a Mocks tab that answers a route with a designed response instead of sending the request, and copies that route back out as a typed query definition.

- [`5feb1dc`](https://github.com/ethlete-io/ethdk/commit/5feb1dcc9b5428357faba170acfce1101fa29150) Thanks [@TomTomB](https://github.com/TomTomB)! - Query devtools: copy a query's whole armed override set and paste it onto another, and edit response
  values with `Set to null`, `Empty this array`, `Paste as new item` and delete.

- [#3053](https://github.com/ethlete-io/ethdk/pull/3053) [`a51e919`](https://github.com/ethlete-io/ethdk/commit/a51e9192e7166ea22ff3cfcabdbd96ae4cb94e54) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: a Settings panel behind the header's gear - a storage scope per kind of panel state, runtime limits, a reset, and every panel-wide switch in one place.

### Patch Changes

- [#3053](https://github.com/ethlete-io/ethdk/pull/3053) [`b20c79c`](https://github.com/ethlete-io/ethdk/commit/b20c79cca0e3c2ebca96ca103d27fbe3628e9402) Thanks [@github-actions](https://github.com/apps/github-actions)! - Fix the proactive token refresh never firing, and re-arm a scheduled refresh that came
  due while it could not run.

- [#3053](https://github.com/ethlete-io/ethdk/pull/3053) [`bb32533`](https://github.com/ethlete-io/ethdk/commit/bb3253307d958abd70a103aa14a542df7a0cab51) Thanks [@github-actions](https://github.com/apps/github-actions)! - Carry the cause a logout ended the session with across multi-tab sync, so a receiving
  tab reports `'expired'` or `'inactivity'` instead of always `'otherTab'`.

- [#3053](https://github.com/ethlete-io/ethdk/pull/3053) [`2192f8d`](https://github.com/ethlete-io/ethdk/commit/2192f8d400df006525dba488248c45b5f09fc24d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Secure queries now send the current access token after a token refresh instead of the one they were first built with, which used to `401` and could loop refresh-and-retry forever.

## 6.0.0-next.32

### Patch Changes

- [`fcdf018`](https://github.com/ethlete-io/ethdk/commit/fcdf01864995a23bc850a748455357685ae90b6d) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix token refresh causing an infinite loop

## 6.0.0-next.31

### Minor Changes

- [`458f5b7`](https://github.com/ethlete-io/ethdk/commit/458f5b7ecfe9b4360fc220a8465d46833f831ffd) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `buildArgs` to `withRefreshQuery`, so an API that does not name the refresh field `token` can be
  refreshed at all.

## 6.0.0-next.30

### Minor Changes

- [`70a0602`](https://github.com/ethlete-io/ethdk/commit/70a06025c2f919bd1582b2d0adbf80b21a25696a) Thanks [@TomTomB](https://github.com/TomTomB)! - `withBearerAuthMultiTabSync` exposes `leadership` (`election` / `off` / `unsupported`), so a tab reading `isLeader: true` can tell a won election from one that never ran.

- [#3050](https://github.com/ethlete-io/ethdk/pull/3050) [`cab3d1a`](https://github.com/ethlete-io/ethdk/commit/cab3d1ae2f3ef37df63663b62edb842e8e4a8f9b) Thanks [@github-actions](https://github.com/apps/github-actions)! - Auth: add `createAuthGuard(providerRef, config)` - route guards that wait out a session restore, redirect to your login URL with the attempted URL attached, and navigate back afterwards.

- [`33e705b`](https://github.com/ethlete-io/ethdk/commit/33e705bfb989ec80e245b4bd9e2091c57cd337b8) Thanks [@TomTomB](https://github.com/TomTomB)! - Query devtools: **Forget** shows only while the **Gone** chip is lit, drops exactly the tombstones the list is showing, and is styled as the destructive action it is instead of as a filter clear. `clearQueryDevtoolsTombstones()` takes optional ids.

### Patch Changes

- [#3050](https://github.com/ethlete-io/ethdk/pull/3050) [`e7ffcfc`](https://github.com/ethlete-io/ethdk/commit/e7ffcfc5049e81f27732bda7d71ba4e467778fed) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query persistence: a logout purge or `clearPersistedQueries()` can no longer be undone by a write that was already on its way to disk, and `maxEntries` is applied at startup as well.

- [`4b8499d`](https://github.com/ethlete-io/ethdk/commit/4b8499dbd099b81a593ced27bd6df63b4047e173) Thanks [@TomTomB](https://github.com/TomTomB)! - `validateWithQuery` no longer throws `ET100` when the creator's route is a function - its args reach
  the query at execute time, which the created query now declares.

## 6.0.0-next.29

### Minor Changes

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`4c6c06f`](https://github.com/ethlete-io/ethdk/commit/4c6c06f072830999cf9f06730181833090db4537) Thanks [@github-actions](https://github.com/apps/github-actions)! - A refresh that fails for good now ends the session instead of leaving it looking valid - override with `onRefreshFailure`. A 401 in a follower tab asks the leader to refresh, and is no longer throttled by `minRefreshInterval`.

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`d17e79d`](https://github.com/ethlete-io/ethdk/commit/d17e79db20c93f3e04033feb8e88f0db9efce6b6) Thanks [@github-actions](https://github.com/apps/github-actions)! - The bearer auth provider now publishes `sessionStatus()` (`unknown | restoring | authenticated | anonymous`) and `sessionEndCause()`, and `logout()` takes a cause. Only the most recent token-issuing execution applies its tokens and writes `executionState()`, across registry keys.

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`86659a1`](https://github.com/ethlete-io/ethdk/commit/86659a1adc3f90c8d8ce4b76ceb955c55aa61b62) Thanks [@github-actions](https://github.com/apps/github-actions)! - Auth: a tab receiving synced tokens now retries its failed queries, a cross-tab logout is a real logout, and the remember-me cookie survives startup. Query devtools: a failed run keeps its status and body.

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`9fc5ec5`](https://github.com/ethlete-io/ethdk/commit/9fc5ec5ace959b50402c0688bebf721d69bd4945) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools overrides: type a custom value or paste a copied subtree as a replayed rule, and presets (including the new long-word one) now generate a varied sample per arm instead of one frozen value.

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`1d181d7`](https://github.com/ethlete-io/ethdk/commit/1d181d7ecec575a2cae17f42f6914b70b4dd95ac) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: a destroyed query stays readable as a tombstone - a muted row the **Gone** chip narrows to - and the repository emits `entry-destroyed` so the panel can say why a cache entry disappeared.

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`7081567`](https://github.com/ethlete-io/ethdk/commit/7081567496b2a6416b6c1a74223a278c6a2a2c1d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: pick both ends of a response diff instead of only comparing a run against its predecessor, and raise how many bodies are kept with `provideQueryDevtools({ responseHistory })`.

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`089d41b`](https://github.com/ethlete-io/ethdk/commit/089d41bc3180d09a0d8c0cc0da1be1ba0219cd1b) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query stack: a custom `transform` is now typed with the `null` responses it actually receives (a compile-time break for callbacks that assumed otherwise), and `lastQuery` no longer points at a query `maxQueries` just evicted.

### Patch Changes

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`b31de2f`](https://github.com/ethlete-io/ethdk/commit/b31de2ff3fa0ceaea22b3f314ee4ba5ef44a6cd8) Thanks [@github-actions](https://github.com/apps/github-actions)! - Bearer auth multi-tab sync: the broadcast channel and the leader lock are namespaced by the provider's `name`, so two providers on one origin no longer share a token channel and one leader.

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`b31de2f`](https://github.com/ethlete-io/ethdk/commit/b31de2ff3fa0ceaea22b3f314ee4ba5ef44a6cd8) Thanks [@github-actions](https://github.com/apps/github-actions)! - Bearer auth: each registry key now reuses one query across executions, so logins and token refreshes stop leaking an injector, an effect and cached credentials per attempt.

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`16e2f77`](https://github.com/ethlete-io/ethdk/commit/16e2f77e9ae9c89bda41f744195c4233e62bc06d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Bearer auth: a response the `extractTokens` step rejects now puts `executionState` into `error` instead of reporting a `success` that never authenticated the tab.

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`c984b8c`](https://github.com/ethlete-io/ethdk/commit/c984b8cc7e71596b0218763f90e1411d3afaf3e4) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: a `null`/`undefined` value can now be overridden instead of showing an empty menu, and **Reset** appears only where something is armed and clears the whole subtree.

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`089d41b`](https://github.com/ethlete-io/ethdk/commit/089d41bc3180d09a0d8c0cc0da1be1ba0219cd1b) Thanks [@github-actions](https://github.com/apps/github-actions)! - Paged query stack: `canFetchNextPage` / `canFetchPreviousPage` are now false while a page is loading, and `isFirstPageLoaded` reports whether page 1 is loaded instead of always being true.

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`69823ed`](https://github.com/ethlete-io/ethdk/commit/69823ed509254101c31df0ffd429171a40f7325b) Thanks [@github-actions](https://github.com/apps/github-actions)! - `defineQueryForm`: `isResetBy` resets now cascade transitively, so changing `country` clears `league` **and** the `team` that depends on it, in one committed change.

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`fd41d42`](https://github.com/ethlete-io/ethdk/commit/fd41d42d1f7c2858b7ea19e1936ec13ada4570bc) Thanks [@github-actions](https://github.com/apps/github-actions)! - `refreshQueriesInUse()` and `invalidateQueries()` now only re-fire reads, so a cached auth `POST` is never replayed. GraphQL queries over `POST` keep refreshing.

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`8847481`](https://github.com/ethlete-io/ethdk/commit/8847481e6ef505754c56b5c1ab9d3ca19ed4f784) Thanks [@github-actions](https://github.com/apps/github-actions)! - Web socket rooms: joins are counted, so one subscriber unmounting no longer leaves a room the others still hold - they used to silently stop receiving messages.

## 6.0.0-next.28

### Minor Changes

- [#3047](https://github.com/ethlete-io/ethdk/pull/3047) [`e266740`](https://github.com/ethlete-io/ethdk/commit/e266740c41f1eae06e2ddf16fae6cda29c6ed5a6) Thanks [@github-actions](https://github.com/apps/github-actions)! - The prerelease's `createQueryForm()` is now `defineQueryForm()` and returns a plain object rather than a class instance (`CreateQueryFormConfig` → `DefineQueryFormConfig`).

### Patch Changes

- [`53cd2a5`](https://github.com/ethlete-io/ethdk/commit/53cd2a5d0a618c298bd9f631ea4dea32f6f9f590) Thanks [@TomTomB](https://github.com/TomTomB)! - Secure queries that outlive a logout now run again once the user logs back in, instead of staying idle for the rest of the page load.

## 6.0.0-next.27

### Patch Changes

- [#3046](https://github.com/ethlete-io/ethdk/pull/3046) [`291e8a9`](https://github.com/ethlete-io/ethdk/commit/291e8a9c6ecb9c51c191b4ed6e40d41465ff4cfa) Thanks [@github-actions](https://github.com/apps/github-actions)! - Secure queries executed after `setTokens()` (SSO/OIDC callbacks, native shells) no longer wait forever - they now also proceed once `executionState` reports a successful token seed.

## 6.0.0-next.26

### Minor Changes

- [#3045](https://github.com/ethlete-io/ethdk/pull/3045) [`b2ac74b`](https://github.com/ethlete-io/ethdk/commit/b2ac74b0fad22ba656d7b2028d19dd25f06e57d8) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: add a persistent, path-addressed response-override registry that replays edits (value presets, array/pagination duplication, resets) against a query's response on every fetch.

### Patch Changes

- [#3045](https://github.com/ethlete-io/ethdk/pull/3045) [`5c676cf`](https://github.com/ethlete-io/ethdk/commit/5c676cf29dbe18d5ca81e8a5c45144a4ec93d712) Thanks [@github-actions](https://github.com/apps/github-actions)! - `BearerAuthProvider.setTokens()` now sets `executionState` to `{ type: 'tokenSeed', state: 'success' }`, so SSO/OIDC callback and native-shell logins work with the same `executionState`-driven redirect logic as a query-driven login.

- [#3045](https://github.com/ethlete-io/ethdk/pull/3045) [`321da6a`](https://github.com/ethlete-io/ethdk/commit/321da6a9d1b97dc34204011d1372fe1c7bfadb3d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Internal: route-building and legacy query-state errors now throw `RuntimeError` (from `@ethlete/core`) instead of the ad hoc `QueryError` class, which is removed.

## 6.0.0-next.25

### Major Changes

- [`e9fbdab`](https://github.com/ethlete-io/ethdk/commit/e9fbdab00dfe50a20c1b7fe284ab29fd91a25e77) Thanks [@TomTomB](https://github.com/TomTomB)! - `createWebSocketClient` now takes socket.io's `io` as a required option, so `@ethlete/query` no longer
  pulls `socket.io-client` (~13 kB gz) into apps that never open a socket. New:
  `createWebSocketTestDouble()` in `@ethlete/query/testing`.

### Minor Changes

- [`fb32936`](https://github.com/ethlete-io/ethdk/commit/fb32936caa749895fc77348a6213d0d3ab6bd056) Thanks [@TomTomB](https://github.com/TomTomB)! - Web socket devtools now record outgoing traffic and can emit test messages, and a request reports how long its last execution took via `subtle.lastDurationMs`.

### Patch Changes

- [`a50a6a0`](https://github.com/ethlete-io/ethdk/commit/a50a6a01e722746cf74fe6181d2da301912528ab) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix `HttpRequestLoadingProgressState.speed`, which reported 1000x the actual rate (and
  `Infinity` on a stalled or re-executed request), and show it in the query devtools.

## 6.0.0-next.24

### Minor Changes

- [`41354e7`](https://github.com/ethlete-io/ethdk/commit/41354e7c64ad713caa2393e6a3df592a410b53be) Thanks [@TomTomB](https://github.com/TomTomB)! - Legacy interop: containers accept `{ injector }` like `prepare()` does and default their cleanup by
  request method again, and `provideLegacyPrepareFallback()` lets `prepare()` use the root injector instead
  of throwing ET950 (browser only).

- [#3043](https://github.com/ethlete-io/ethdk/pull/3043) [`cf41b4e`](https://github.com/ethlete-io/ethdk/commit/cf41b4e64268eef05bbd69b501e9d08581d09697) Thanks [@github-actions](https://github.com/apps/github-actions)! - Mark every legacy (v2) query export as `@deprecated`, including the `createLegacyQueryCreator`
  interop, and add `nx g @ethlete/query:deprecate-legacy-queries` to tag wrappers already in source.
  Removal is v7.

- [#3043](https://github.com/ethlete-io/ethdk/pull/3043) [`156659d`](https://github.com/ethlete-io/ethdk/commit/156659de868ff8a66f9b0b6acbb59c637979500d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: count what every query cost - how often it refreshed, how many refreshes reached
  the network, and how much payload they moved - as activity tiles per query plus totals per client.

- [#3043](https://github.com/ethlete-io/ethdk/pull/3043) [`ebc94d4`](https://github.com/ethlete-io/ethdk/commit/ebc94d456176f350a02a29d8b23c1c6fbb573cd5) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: a new **Faults** tab arms real request failures per query client - latency before
  every attempt, fail-the-next-N, fail-N%, and the response status - resolved per attempt inside the
  pipeline, so the retry policy re-rolls it.

- [#3043](https://github.com/ethlete-io/ethdk/pull/3043) [`156659d`](https://github.com/ethlete-io/ethdk/commit/156659de868ff8a66f9b0b6acbb59c637979500d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: list every query, auth and client feature with the options it was configured with,
  not just its name.

- [`6c6213b`](https://github.com/ethlete-io/ethdk/commit/6c6213b48f8e5c5ccf0fcb526dd50884e768fb82) Thanks [@TomTomB](https://github.com/TomTomB)! - Query devtools: add a **Forms** tab covering `createQueryForm` - its fields, URL params and the query it drives - and log each invalidation with every query it refetched.

- [#3043](https://github.com/ethlete-io/ethdk/pull/3043) [`9f5f9ec`](https://github.com/ethlete-io/ethdk/commit/9f5f9ecc64a0290f753b9979e2667fbe3de238a0) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: the Insomnia export now includes the auth provider's token refresh, and secure
  requests read their bearer token out of its response instead of shipping one that goes stale.

- [#3043](https://github.com/ethlete-io/ethdk/pull/3043) [`156659d`](https://github.com/ethlete-io/ethdk/commit/156659de868ff8a66f9b0b6acbb59c637979500d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: list queries with their path params filled in from args (`/post/12` instead of
  `/post/:param`), and export requests as an Insomnia v4 collection.

- [#3043](https://github.com/ethlete-io/ethdk/pull/3043) [`8b665a3`](https://github.com/ethlete-io/ethdk/commit/8b665a39bccf09e51fac34c6d05b9b9d2793d4e5) Thanks [@github-actions](https://github.com/apps/github-actions)! - Surface retries and transfer progress in the query devtools: `request.subtle.attempts()` and
  `request.subtle.retryState()` report what a retry policy is doing, and the panel shows backoff
  countdowns, attempt counts and a progress bar for `reportProgress` requests.

- [#3043](https://github.com/ethlete-io/ethdk/pull/3043) [`37a74ae`](https://github.com/ethlete-io/ethdk/commit/37a74aec9c149a00f493894a75499c7e86d83cf7) Thanks [@github-actions](https://github.com/apps/github-actions)! - Record what a query did per run: its last 25 runs land on the devtools stats handle, feeding a new
  **Timeline** tab that draws every request on one axis and a **History** section that diffs responses.

### Patch Changes

- [`41354e7`](https://github.com/ethlete-io/ethdk/commit/41354e7c64ad713caa2393e6a3df592a410b53be) Thanks [@TomTomB](https://github.com/TomTomB)! - Legacy interop fixes: `destroyOnResponse` no longer strands its watcher on an aborted query, an `entity`
  config no longer syncs a `null` response on `prepare()`, and a falsy `body` is sent instead of dropped.

- [`41354e7`](https://github.com/ethlete-io/ethdk/commit/41354e7c64ad713caa2393e6a3df592a410b53be) Thanks [@TomTomB](https://github.com/TomTomB)! - `migrate-to-query-v3` now threads an injector into `prepare()` calls inside callbacks (`computed`,
  `effect`, RxJS operators) and adds `destroyOnResponse` when the prepared query is discarded.

## 6.0.0-next.23

### Major Changes

- [#3041](https://github.com/ethlete-io/ethdk/pull/3041) [`53fcc97`](https://github.com/ethlete-io/ethdk/commit/53fcc97ef5b982fa8a3c5912c0800de1416feca6) Thanks [@github-actions](https://github.com/apps/github-actions)! - Bearer auth multi-tab sync and leader election are opt-in: `createBearerAuthProvider`'s `multiTabSync`
  option is replaced by `withBearerAuthMultiTabSync()` in `features` (~1.4 kB gz off the secure entry
  without it), read back as `provider.features.multiTabSync.isLeader()`. Election runs on the Web Locks
  API now rather than a `localStorage` heartbeat, so a tab that closes or crashes hands over at once.
  `setupAuthTest()` lost its `multiTabSync` option. Migrate with
  `npx nx g @ethlete/query:migrate-query-opt-in-features`.

- [#3041](https://github.com/ethlete-io/ethdk/pull/3041) [`8b13854`](https://github.com/ethlete-io/ethdk/commit/8b13854aa079196c84fc08da0aee685f728a441d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query client: multi-tab sync and response persistence are opt-in `features` instead of defaults - the
  `multiTabSync` / `persistence` client options are gone and a client without the features ships neither
  engine. Migrate with `nx g @ethlete/query:migrate-query-client-features`.

  - `withMultiTabSync()` shares reads, polls a cache key in one tab for all of them and refreshes the
    others after a mutation; per-query `multiTabSync: false` keeps a query tab-local.
  - `withQueryPersistence()` keeps public reads in IndexedDB, so a reload renders the last known data
    while it revalidates. Secure responses need an explicit opt-in and are removed on logout.
  - `refreshQueriesInUse()` also refreshes GraphQL queries transported over POST; devtools gain Sync
    and Disk columns.

- [#3041](https://github.com/ethlete-io/ethdk/pull/3041) [`53fcc97`](https://github.com/ethlete-io/ethdk/commit/53fcc97ef5b982fa8a3c5912c0800de1416feca6) Thanks [@github-actions](https://github.com/apps/github-actions)! - Error-response parsing and the default retry policy are opt-in query client features - without them a
  client reads the plain `string` / `{ message }` / `{ detail }` / `string[]` ladder and retries
  nothing, which takes ~1.4 kB gz out of an app that needs neither. Pick from `withHtmlErrorParsing()`,
  `withSymfonyErrors()`, `withDefaultRetry()`, `withEthleteApiErrors()` (all three, the previous
  behavior) and `registerQueryErrorParser()` for a body shape the SDK does not know. Run
  `npx nx g @ethlete/query:migrate-query-opt-in-features` to keep the old behavior.

- [#3041](https://github.com/ethlete-io/ethdk/pull/3041) [`42ec970`](https://github.com/ethlete-io/ethdk/commit/42ec970d6963bb5a3aa3af4e207ef2cac801c915) Thanks [@github-actions](https://github.com/apps/github-actions)! - DI: `createProvider` / `createRootProvider` / `createStaticProvider` / `createStaticRootProvider` /
  `createLabels` are replaced by `defineProvider` & co., which return a definition you read with
  `toProvideFn` / `toInjectFn` / `toToken`; `createQueryClient`, `createBearerAuthProvider` and
  `createWebSocketClient` return that definition instead of a tuple. Every `provideX` / `injectX` /
  token export keeps its name - run `nx g @ethlete/core:migrate-provider-shape` for your own call sites.
  Cuts the `@ethlete/components` import floor from 89.9 to 2.4 kB gz.

### Minor Changes

- [#3041](https://github.com/ethlete-io/ethdk/pull/3041) [`e040432`](https://github.com/ethlete-io/ethdk/commit/e040432bdfdce6b46073589bc66fd3a8bdf66111) Thanks [@github-actions](https://github.com/apps/github-actions)! - New `client.invalidateQueries()` re-runs the queries this client has on screen whose data went stale -
  after a mutation, or a push message saying something changed server-side - and tells the user's other
  tabs to do the same. Narrow it with `url` (resolved against `baseUrl`, matched on path boundaries) and
  `filter`, or keep it local with `otherTabs: false`; reaching other tabs needs `withMultiTabSync()`.
  See [Invalidating after a change](https://ethlete-sdk-docs.web.app/query/caching#invalidating-after-a-change).

### Patch Changes

- [#3041](https://github.com/ethlete-io/ethdk/pull/3041) [`a935328`](https://github.com/ethlete-io/ethdk/commit/a9353288d4e4ee41607005e8a1ab81921c21cf83) Thanks [@github-actions](https://github.com/apps/github-actions)! - `logout()` now abandons every unsaved-changes guard (`injectUnsavedChangesCoordinator().abandonAll('logout')`). Pressing logout with a dirty form used to leave a "discard your changes?" dialog floating over the login page the app had already redirected to, plus a tab still locked against closing - over edits that can no longer be saved. Guards created after a re-login work normally again.

- [#3041](https://github.com/ethlete-io/ethdk/pull/3041) [`353777b`](https://github.com/ethlete-io/ethdk/commit/353777bb56e42ad1c02058a2ccf694f69c94b025) Thanks [@github-actions](https://github.com/apps/github-actions)! - Mark build-tooling peer dependencies (`vite`, `typescript`, `ts-morph`, `@nx/devkit`, `@analogjs/*`) and feature-scoped runtime peers (`date-fns` in components) as optional via `peerDependenciesMeta`. They are only needed when running the Nx generators or using the date/time components - consumers no longer have to install them just to use the libraries.

- [#3041](https://github.com/ethlete-io/ethdk/pull/3041) [`53fcc97`](https://github.com/ethlete-io/ethdk/commit/53fcc97ef5b982fa8a3c5912c0800de1416feca6) Thanks [@github-actions](https://github.com/apps/github-actions)! - Devtools instrumentation is now registered through a hook that `provideQueryDevtools()` installs, so
  an app without it drops the entry registry, the route stringifier and the client-name derivation
  entirely - ~0.5 kB gz off every entry. No API change; `queryDevtoolsEntries` and the
  `<et-query-devtools>` contract are unchanged.

- [#3041](https://github.com/ethlete-io/ethdk/pull/3041) [`42ec970`](https://github.com/ethlete-io/ethdk/commit/42ec970d6963bb5a3aa3af4e207ef2cac801c915) Thanks [@github-actions](https://github.com/apps/github-actions)! - Internal: the current generation no longer imports anything from the legacy V2 tree - `buildRoute`,
  `buildQueryString`, `buildTimestampFromSeconds`, `decryptBearer`, `QueryError` and the query-string
  types now live in `http/internal/request-route`, and `legacy` re-exports them. Every public name is
  unchanged. Also closes the `http ↔ gql` cycle.

- [#3041](https://github.com/ethlete-io/ethdk/pull/3041) [`53fcc97`](https://github.com/ethlete-io/ethdk/commit/53fcc97ef5b982fa8a3c5912c0800de1416feca6) Thanks [@github-actions](https://github.com/apps/github-actions)! - `socket.io-client` is an optional peer dependency. It is only imported by `createWebSocketClient`,
  and no non-`ws` public type surfaces it, so an app that does not use the realtime client no longer
  has to install it.

- [#3041](https://github.com/ethlete-io/ethdk/pull/3041) [`353777b`](https://github.com/ethlete-io/ethdk/commit/353777bb56e42ad1c02058a2ccf694f69c94b025) Thanks [@github-actions](https://github.com/apps/github-actions)! - Adopt the `@ethlete/eslint-plugin` styleguide flat configs in `core`, `query`, `contentful` and
  `types`, and apply the resulting auto-fixes. Runtime behavior is unchanged; three fixes are visible to
  TypeScript consumers: exported `types` shapes are `type` aliases rather than `interface` declarations
  (so they can no longer be extended by declaration merging), `core`'s `PropsDirective.destroyRef` and
  `SeoDirective.parent` are `private`, and `ConsentHandler` is a `type`. The theme name registries stay
  interfaces so consumers can keep augmenting them.

## 6.0.0-next.22

### Minor Changes

- [#3040](https://github.com/ethlete-io/ethdk/pull/3040) [`dcd8585`](https://github.com/ethlete-io/ethdk/commit/dcd8585423c4d0a66d968016a6e88b03c87b168a) Thanks [@github-actions](https://github.com/apps/github-actions)! - Error normalization: reduce an HTML error page (a proxy's `502`, a maintenance page) to its heading and message text instead of using the raw markup as the message. Exposes `isHtmlErrorPayload`, `htmlErrorPayload` and `extractHtmlErrorMessage`.

### Patch Changes

- [#3040](https://github.com/ethlete-io/ethdk/pull/3040) [`bc8aca7`](https://github.com/ethlete-io/ethdk/commit/bc8aca76900a47a3faed4ad2be2ce2ab7b70b27d) Thanks [@github-actions](https://github.com/apps/github-actions)! - Filter overlay: new `provideFilterOverlay` / `injectFilterOverlay` - a filter panel that drafts the page's query
  form, reports how many results the draft would return on its submit button, and applies on submit or discards on
  dismiss. Replaces cdk's `FilterOverlayService`, rebuilt on signal forms and the current query client.

## 6.0.0-next.21

### Patch Changes

- [#3038](https://github.com/ethlete-io/ethdk/pull/3038) [`0be9397`](https://github.com/ethlete-io/ethdk/commit/0be939765c6074a518c5c05a7110513f1e3e8ef0) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix `ET301` on every legacy interop mutation. `LegacyQuery.execute()` translates v2's single `skipCache` into
  `allowCache: options.skipCache !== true` for **every** method, so any `legacyPost*` / `legacyPut*` /
  `legacyPatch*` / `legacyDelete*` executed without an explicit `skipCache: true` reached the repository with
  `allowCache: true` and threw "This request is uncacheable, but allowCache is set to true".

  `allowCache` is never read on the uncacheable path - there is no cache entry to reuse - so the throw was purely a
  guard against a mistake in hand-written code. It stays for that, and gains a
  `silenceUncacheableAllowCacheError` opt-out on `QueryConfig`, which `createLegacyQueryCreator` sets alongside the
  `silenceMissingWithArgsFeatureError` it already passed. The cache-key guard is unaffected.

  Note that dropping `allowCache: true` in the interop instead would have silently made every legacy `GET` refetch,
  since an absent `allowCache` means "do not reuse the entry" rather than "use the default".

## 6.0.0-next.20

### Minor Changes

- [#3037](https://github.com/ethlete-io/ethdk/pull/3037) [`a83cfe4`](https://github.com/ethlete-io/ethdk/commit/a83cfe4b3e69c3e70ac20f81a5c287bdb6278a63) Thanks [@github-actions](https://github.com/apps/github-actions)! - Cache entries are now kept for `keepUnusedFor` (5 minutes by default) after their last consumer was destroyed, instead of being discarded immediately. A query that mounts again within that window - a list page reached via browser back navigation, for instance - binds to the existing entry and renders its previous response right away while revalidating in the background (`executionState()` reports `{ type: 'loading', hasCachedResponse: true }`).

  - Configurable per client (`createQueryClient({ keepUnusedFor })`) and per query creator; `0` restores the previous release-immediately behavior.
  - Independent of `cache-control`, so it also applies to private/authenticated responses.
  - Only entries holding a response are kept - in-flight and errored ones are still aborted immediately. At most 50 unused entries per client are retained, and retention is disabled on the server.

- [#3037](https://github.com/ethlete-io/ethdk/pull/3037) [`7ae9eaa`](https://github.com/ethlete-io/ethdk/commit/7ae9eaa878c6c3bfa80876c67ac1f9360a1c24ec) Thanks [@github-actions](https://github.com/apps/github-actions)! - Close the gaps found while migrating a real workspace from the legacy client to v3:

  - **Client-level headers.** `createQueryClient({ headers })` takes `HttpHeaders` or a function
    re-read on every request, so a signal can drive it. Per-query `args.headers` merge on top and win
    per name. `client.refreshQueriesInUse()` re-runs every bound `GET`/`HEAD`/`OPTIONS` (in-flight ones
    included) - the replacement for v2's `setDefaultHeaders({ refreshQueriesInUse: true })`.
  - **`provider.setTokens(access, refresh)`** on the public bearer auth provider, for tokens issued
    outside it (SSO callbacks, native shells). Previously reachable only from inside a custom feature.
  - **`logout()` now resets bound secure queries.** It already unbound their cache entries, but the
    query objects kept their `response()`, so a component mounted across a logout went on rendering the
    previous user until something called `reset()`.
  - **Legacy `prepare()` failures are diagnosable.** Calling it without an injection context throws
    `ET950` naming the creator instead of a bare `NG0203`; calling it with an already destroyed injector
    returns an inert query and warns in dev mode instead of throwing `NG0205` from a view's cleanup
    phase. `createLegacyQueryCreator` takes a `name` for those messages.
  - **Query-collection consumers accept real legacy queries.** `AnyQueryCollection` no longer pins the
    arguments type, so a `createQueryCollectionSignal` result is assignable to `*etQuery`,
    `queryStateErrorSignal` and `switchQueryCollectionState` without a cast.
  - **`queryErrorMessages(error)` / `queryErrorMessage(error)`** flatten a `QueryErrorResponse` into
    displayable strings, and `emptyQueryArgs<TArgs>()` covers argless queries in generic code (auth
    registry `execute()` now takes no argument either).
  - **`BearerAuthProviderOf<typeof ref>`** derives the exact provider type; `AnyBearerAuthProvider` no
    longer forces bracket access on `provider.queries` under `noPropertyAccessFromIndexSignature`.

  `migrate-to-query-v3` got a precision pass:

  - Renames are scoped to imports that actually resolve to the migrated symbol, so same-named type
    members, config properties and exports from unrelated packages are left alone; import aliases are
    preserved instead of dropped.
  - `--projects` / `--include` migrate one app or library at a time.
  - Unused imports (`def`, `AnyLegacyQuery*`, stale client symbols) are no longer left behind.
  - Auth providers are scaffolded from the v2 `V2BearerAuthProvider` config instead of `queries: []`.
  - Devtools are migrated rather than deleted: the per-client `provideQueryClientForDevtools` calls
    collapse into one `provideQueryDevtools()`, `QueryDevtoolsComponent` is re-imported from
    `@ethlete/components`, and `<et-query-devtools>` markup is left alone - both versions use that selector.
  - New report tasks for dropped v2 client options, missing `provideHttpClient()`, `setDefaultHeaders`
    call sites and the auth import-cycle layout.

- [#3037](https://github.com/ethlete-io/ethdk/pull/3037) [`0c30546`](https://github.com/ethlete-io/ethdk/commit/0c30546c220bc40f5a167c9d5cbad2757e9c7108) Thanks [@github-actions](https://github.com/apps/github-actions)! - Add a signals-first query form: `createQueryForm({ fields, queryParamPrefix? })` alongside field creators `queryField`, `searchQueryField`, `sortQueryField`, `stringArrayQueryField`, `numberArrayQueryField`, `booleanArrayQueryField`, `dateQueryField`, `dateArrayQueryField`.

  Built on Angular signal forms, so each field is bindable to the SDK's own controls with `[formField]` (e.g. `<input etInput [formField]="qf.fields.search" />`). Fields commit as a debounced signal `value`, sync to the URL query params (default elision, `ET_NULL__` sentinel, `active:direction` sort format, prefix namespacing), reset dependents via the `isResetBy` graph, expose `activeFilterCount` as a signal, and support a detached `branch()` for edit-then-apply filter flows.

  Also adds a `withPageResetOnError` query feature that resets the page (a signal or a query-form field) when the current page goes out of range (HTTP `416`, or a dev-mode `500` Pagerfanta out-of-range error), plus the exported `isPageOutOfRangeError` predicate.

  The existing reactive-forms `QueryForm` is unchanged and remains available.

## 6.0.0-next.19

### Minor Changes

- [#3036](https://github.com/ethlete-io/ethdk/pull/3036) [`aa4bdde`](https://github.com/ethlete-io/ethdk/commit/aa4bdde586615ed13735ed9c970831b91323ebad) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: add `provideQueryDevtools()` and a registry that instruments
  queries, query stacks, paged query stacks, `querySequence`, bearer auth providers
  and web socket clients so they can be inspected by `<et-query-devtools>` (from
  `@ethlete/components`). Instrumentation is a no-op unless the provider is added,
  so there is no overhead when it is omitted.

  Supporting devtools APIs added: `querySequence` exposes a `stepArgs` signal (the
  resolved input args of each step); the query repository gains
  `subtle.cacheEntries()` / `subtle.cacheVersion` / `subtle.evict()`; queries gain
  `subtle.setLoading()` / `subtle.setError()` (force UI states for testing);
  `HttpRequest` exposes `method`, `url` and `expiresAt`; `QueryClient` exposes its
  `baseUrl`; `QuerySequence` exposes its step `queries`; and web socket clients
  expose a devtools handle (connection state, rooms, recent messages).

## 6.0.0-next.18

### Minor Changes

- [`5685798`](https://github.com/ethlete-io/ethdk/commit/56857988a9fb579a791950cd85d015dfd36921a3) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `querySequence` for imperative waterfalls of dependent queries - chain mutations with `.then()`, thread each response into the next, and `run()` to a typed, discriminated result that aborts on the first error. Exposes `status`/`running`/`currentStep`/`error` progress signals for driving UI.

## 6.0.0-next.17

### Minor Changes

- [#3030](https://github.com/ethlete-io/ethdk/pull/3030) [`47e4109`](https://github.com/ethlete-io/ethdk/commit/47e41097adf96788120840bdd03cad25306628f2) Thanks [@github-actions](https://github.com/apps/github-actions)! - Add `validateWithQuery` (v3) and `validateWithV2Query` (v2) - query-backed async
  validators for Angular signal forms. They adapt an `@ethlete/query` query into
  `validateAsync`, so server-side validation runs through the query client (auth,
  base route, caching, error normalization) instead of a raw `httpResource`. A
  `422 FormViolationListView` maps each violation onto its child field by
  `propertyPath` (via `mapViolationsToFormErrors`); success reports no errors and
  network/other errors surface as a form-level error.

## 6.0.0-next.16

### Minor Changes

- [`a41491d`](https://github.com/ethlete-io/ethdk/commit/a41491db447152e69902020d19bfc30bccf3b01d) Thanks [@TomTomB](https://github.com/TomTomB)! - Server violations → signal-forms bridge:
  - `@ethlete/query`: `mapViolationsToFormErrors({ fieldTree, error, rewritePath?, onUnmappedViolation? })` maps an API error's violation list onto a signal form's fields (unmapped violations become form-level errors, violation-free failures degrade to a form-level `etServerError`), plus `extractFormViolations(error)`, `executeUntilSettled(query, executeArgs?)` for awaiting one execution as a settled snapshot, and the `isQueryErrorResponse` guard.
  - `@ethlete/components`: `provideFormErrorMessageResolver(resolver)` lets apps centralize/localize the text `et-form-error` renders by error `kind`; the error's own `message` stays the default.

## 6.0.0-next.15

### Patch Changes

- [#3022](https://github.com/ethlete-io/ethdk/pull/3022) [`9431073`](https://github.com/ethlete-io/ethdk/commit/9431073bb693aa10bbb84d5196597cb2c4b7463f) Thanks [@github-actions](https://github.com/apps/github-actions)! - Overlays and menus now open on insecure origins (plain-HTTP pages on a LAN IP, not just `localhost`/HTTPS). Id generation used `crypto.randomUUID()`, which is `undefined` outside a secure context, so opening any dialog, sheet, anchored overlay or menu threw and only the backdrop appeared. A new `randomId()` helper in `@ethlete/core` uses `crypto.randomUUID()` when available and falls back to `getRandomValues` otherwise.

## 6.0.0-next.14

### Patch Changes

- [#3019](https://github.com/ethlete-io/ethdk/pull/3019) [`b5655a9`](https://github.com/ethlete-io/ethdk/commit/b5655a9124b2ffc4d6982ca20be360b227a37107) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query cache: a cached request now correctly becomes stale once its freshness
  window (from `cache-control` / `expires`) elapses, so `execute({ allowCache: true })`
  refetches instead of serving the cached response forever.

## 6.0.0-next.13

### Patch Changes

- [`4e9f2b4`](https://github.com/ethlete-io/ethdk/commit/4e9f2b4d12335fafef192350aef8ffc584996a91) Thanks [@TomTomB](https://github.com/TomTomB)! - Remove the now-redundant `changeDetection: ChangeDetectionStrategy.OnPush` declaration (and its `ChangeDetectionStrategy` import) from all components. OnPush is the default change detection strategy since Angular 22, so this is a no-op cleanup with no behavioral change.

## 6.0.0-next.12

### Minor Changes

- [`edea44b`](https://github.com/ethlete-io/ethdk/commit/edea44bf1c494420f02b545202f4b24db9a6395c) Thanks [@TomTomB](https://github.com/TomTomB)! - Update to angular 22

## 6.0.0-next.11

### Patch Changes

- [#2995](https://github.com/ethlete-io/ethdk/pull/2995) [`9038da9`](https://github.com/ethlete-io/ethdk/commit/9038da9dba1af6597ce24056f45354b4073673aa) Thanks [@github-actions](https://github.com/apps/github-actions)! - Fix `withSuccessHandling`, `withErrorHandling` and `withLogging` callbacks sometimes being skipped when a query re-executes in quick succession (e.g. polling, auto-refresh, or fast repeated requests). Each execution's result now reliably triggers its handler.

- [#2995](https://github.com/ethlete-io/ethdk/pull/2995) [`24b4fd7`](https://github.com/ethlete-io/ethdk/commit/24b4fd7e1aebda8a4844d4a8ec9700aa1a89a0ee) Thanks [@github-actions](https://github.com/apps/github-actions)! - Fix secure queries intermittently throwing `tokensNotAvailableInsideAuthAndExec` when the auth query completes on a different reactive timeline than the access token is set on (e.g. a cross-client / secure login query whose token is populated by a separate effect). The secure execute factory now waits for the access token to be available before running the request instead of assuming it is set the moment the auth query has a response, and recovers automatically once the token arrives.

## 6.0.0-next.10

### Patch Changes

- [`256b1b0`](https://github.com/ethlete-io/ethdk/commit/256b1b02d7598a0a6540af55447799a8ced469c4) Thanks [@TomTomB](https://github.com/TomTomB)! - Bump only to implement fixes from 5.44.0

## 5.45.0

### Minor Changes

- [`4dfebf6`](https://github.com/ethlete-io/ethdk/commit/4dfebf65b4a21be3ae101580bc68a6ddf011dd5c) Thanks [@TomTomB](https://github.com/TomTomB)! - Update all dependencies to their latest versions. The peer dependencies now require Angular 22.2 and Angular CDK 22.2, and `@ethlete/core` requires TypeScript 6.0 and `@nx/devkit` 24.

### Patch Changes

- [`bc313e1`](https://github.com/ethlete-io/ethdk/commit/bc313e1fd84e421cb4344745cdf7a8f06c9f530c) Thanks [@TomTomB](https://github.com/TomTomB)! - Update dependencies and the pinned peer dependency versions (Angular 20.3.34, Angular CDK 20.2.14, @floating-ui/dom 1.8.0, @contentful/rich-text-types 17.2.7).

## 5.44.1

### Patch Changes

- [`2c02096`](https://github.com/ethlete-io/ethdk/commit/2c020964d1b57ebaa483035be59ee84a15d1794e) Thanks [@TomTomB](https://github.com/TomTomB)! - Give each object in an array its own index when `writeArrayIndexes` is enabled. Before, every object item was serialized at index `0`.

## 5.44.0

### Minor Changes

- [`8d2efef`](https://github.com/ethlete-io/ethdk/commit/8d2efef2a367db82d44977a3fdfe56396bb46515) Thanks [@TomTomB](https://github.com/TomTomB)! - Minor bump only

## 5.43.2

### Patch Changes

- [`830b987`](https://github.com/ethlete-io/ethdk/commit/830b987eba43a51252c3c55eee5590ceef8bf1cb) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix query v3 features not reacting to 204 responses due to null checks

## 5.44.0

### Minor Changes

- [`8d2efef`](https://github.com/ethlete-io/ethdk/commit/8d2efef2a367db82d44977a3fdfe56396bb46515) Thanks [@TomTomB](https://github.com/TomTomB)! - Minor bump only

## 5.43.2

### Patch Changes

- [`830b987`](https://github.com/ethlete-io/ethdk/commit/830b987eba43a51252c3c55eee5590ceef8bf1cb) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix query v3 features not reacting to 204 responses due to null checks

## 6.0.0-next.9

### Patch Changes

- [`b73a127`](https://github.com/ethlete-io/ethdk/commit/b73a127002a06e3aa0c4e7e977b1ad1f3e04e7e6) Thanks [@TomTomB](https://github.com/TomTomB)! - Bump yet again, final one for sure, pinky promise

## 6.0.0-beta.8

### Patch Changes

- [`ddb5d09`](https://github.com/ethlete-io/ethdk/commit/ddb5d09e4bc56e18cc8c228aa78a200441e7a766) Thanks [@TomTomB](https://github.com/TomTomB)! - Bump to beta

- Updated dependencies [[`ddb5d09`](https://github.com/ethlete-io/ethdk/commit/ddb5d09e4bc56e18cc8c228aa78a200441e7a766)]:
  - @ethlete/types@2.0.0-beta.4
  - @ethlete/core@5.0.0-beta.11

## 6.0.0-next.7

### Patch Changes

- [`a690217`](https://github.com/ethlete-io/ethdk/commit/a6902172efd9bd1956a16237e79acbfbd816d946) Thanks [@TomTomB](https://github.com/TomTomB)! - Version bump only

## 6.0.0-next.6

### Patch Changes

- [`8d31d0b`](https://github.com/ethlete-io/ethdk/commit/8d31d0b0ea523c6f79680e3a2cbf5ceba109f5d9) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix bearer token revocation not working

## 6.0.0-next.5

### Minor Changes

- [#2959](https://github.com/ethlete-io/ethdk/pull/2959) [`5423369`](https://github.com/ethlete-io/ethdk/commit/542336985297868592cdb6a9732c5d161160730f) Thanks [@github-actions](https://github.com/apps/github-actions)! - Add executionState signal to auth provider

## 6.0.0-next.4

### Patch Changes

- [#2958](https://github.com/ethlete-io/ethdk/pull/2958) [`8ecdfc0`](https://github.com/ethlete-io/ethdk/commit/8ecdfc00d785b0b535601b5d95ca7e2cd55455b6) Thanks [@github-actions](https://github.com/apps/github-actions)! - Update v3 migration to reflect latest api changes

## 6.0.0-next.3

### Patch Changes

- [#2926](https://github.com/ethlete-io/ethdk/pull/2926) [`801d112`](https://github.com/ethlete-io/ethdk/commit/801d1122b55d24762b9e656d3a8ed70c561ec06f) Thanks [@github-actions](https://github.com/apps/github-actions)! - Fix query form emitting twice if a sort field gets cleared

## 6.0.0-next.2

### Minor Changes

- [`252fb8f`](https://github.com/ethlete-io/ethdk/commit/252fb8fe498a129b2f2dbf8f196aec4e1f2327a3) Thanks [@TomTomB](https://github.com/TomTomB)! - Report `leaderStatusChange` and `leaderInstanceCountChange` events in bearer auth tracking feature

### Patch Changes

- [#2923](https://github.com/ethlete-io/ethdk/pull/2923) [`62bd4ae`](https://github.com/ethlete-io/ethdk/commit/62bd4ae092ad931fc8706ba7518cd26e17ef82a9) Thanks [@github-actions](https://github.com/apps/github-actions)! - Remove useless queryKey field from auth provider tracking events

## 6.0.0-next.1

### Patch Changes

- Updated dependencies [[`d99c3f0`](https://github.com/ethlete-io/ethdk/commit/d99c3f0fc3d6b3b0e7105d21d1f7119cde68b561)]:
  - @ethlete/types@2.0.0-next.0

## 6.0.0-next.0

### Major Changes

- [#2891](https://github.com/ethlete-io/ethdk/pull/2891) [`27aa7a8`](https://github.com/ethlete-io/ethdk/commit/27aa7a825573a12c3360530d1d32df7c4690e7e8) Thanks [@github-actions](https://github.com/apps/github-actions)! - You must run `yarn nx generate @ethlete/query:prep-for-query-v3` after updating to this version. Updating this package also requires updating `@ethlete/core` and `@ethlete/cdk` to their respective latest versions. **Please check the console output for warnings about any manual code changes that may be needed.**

- [#2891](https://github.com/ethlete-io/ethdk/pull/2891) [`6816054`](https://github.com/ethlete-io/ethdk/commit/68160548e8df8cd8fbaff61afa684442f7f7a7e5) Thanks [@github-actions](https://github.com/apps/github-actions)! - Remove ExperimentalQuery import. Query v3 is now considered stable

- [#2891](https://github.com/ethlete-io/ethdk/pull/2891) [`6816054`](https://github.com/ethlete-io/ethdk/commit/68160548e8df8cd8fbaff61afa684442f7f7a7e5) Thanks [@github-actions](https://github.com/apps/github-actions)! - Rename the following symbols to solve naming conflicts. Usages will be migrated.
  - `BearerAuthProvider` -> `V2BearerAuthProvider`
  - `AnyQueryCreator` -> `AnyV2QueryCreator`
  - `CacheAdapterFn` -> `V2CacheAdapterFn`
  - `Query` -> `V2Query`
  - `QueryArgsOf` -> `V2QueryArgsOf`
  - `QueryClient` -> `V2QueryClient`
  - `QueryClientConfig` -> `V2QueryClientConfig`
  - `QueryConfig` -> `V2QueryConfig`
  - `QueryCreator` -> `V2QueryCreator`
  - `QueryState` -> `V2QueryState`
  - `RouteType` -> `V2RouteType`
  - `RouteString` -> `V2RouteString`
  - `AnyQuery` -> `AnyV2Query`

  Rename the following functions to solve naming conflicts. Usages will be migrated.
  - `buildQueryCacheKey` -> `v2BuildQueryCacheKey`
  - `extractExpiresInSeconds` -> `v2ExtractExpiresInSeconds`
  - `shouldCacheQuery` -> `v2ShouldCacheQuery`
  - `shouldRetryRequest` -> `v2ShouldRetryRequest`

### Minor Changes

- [#2891](https://github.com/ethlete-io/ethdk/pull/2891) [`5d7ae57`](https://github.com/ethlete-io/ethdk/commit/5d7ae57859077357e2e8a1761286c4744e58d4b9) Thanks [@github-actions](https://github.com/apps/github-actions)! - Add responseTransformer option to query creator

- [#2891](https://github.com/ethlete-io/ethdk/pull/2891) [`ee5014f`](https://github.com/ethlete-io/ethdk/commit/ee5014f33dc7d79b43774aaafc2fd187073871be) Thanks [@github-actions](https://github.com/apps/github-actions)! - Add support for secure gql queries

- [#2891](https://github.com/ethlete-io/ethdk/pull/2891) [`7e0f4d9`](https://github.com/ethlete-io/ethdk/commit/7e0f4d943abe6ae61719fcb7003cc8c19496320e) Thanks [@github-actions](https://github.com/apps/github-actions)! - Add testing entrypoint

### Patch Changes

- Updated dependencies [[`ca6cdfb`](https://github.com/ethlete-io/ethdk/commit/ca6cdfbaa99430a89244024a8810249bb99e3d91), [`99b3f64`](https://github.com/ethlete-io/ethdk/commit/99b3f646701cb763512e7148592457dc509f55e5), [`e4a7c6f`](https://github.com/ethlete-io/ethdk/commit/e4a7c6ff868e6dd541d4533e509b30821f6c83b5), [`d080bb2`](https://github.com/ethlete-io/ethdk/commit/d080bb2cc246d4559ffcbf88c319b9437133d377), [`ca6cdfb`](https://github.com/ethlete-io/ethdk/commit/ca6cdfbaa99430a89244024a8810249bb99e3d91), [`ca6cdfb`](https://github.com/ethlete-io/ethdk/commit/ca6cdfbaa99430a89244024a8810249bb99e3d91), [`f5ad487`](https://github.com/ethlete-io/ethdk/commit/f5ad4879061917e91bebf144889774226202308b), [`3d7f302`](https://github.com/ethlete-io/ethdk/commit/3d7f30253502adada00825fda3653441c01071da), [`d8f381f`](https://github.com/ethlete-io/ethdk/commit/d8f381f39710db99c2f26af64dbf9e4df75c8a49), [`3d7f302`](https://github.com/ethlete-io/ethdk/commit/3d7f30253502adada00825fda3653441c01071da), [`ca6cdfb`](https://github.com/ethlete-io/ethdk/commit/ca6cdfbaa99430a89244024a8810249bb99e3d91), [`f4847d4`](https://github.com/ethlete-io/ethdk/commit/f4847d4eb25b70706a4ee8c81addcd58a7d99995), [`451e170`](https://github.com/ethlete-io/ethdk/commit/451e170f2df1c49fca07bde053efa75bd23ca22f), [`f5ad487`](https://github.com/ethlete-io/ethdk/commit/f5ad4879061917e91bebf144889774226202308b), [`55dc627`](https://github.com/ethlete-io/ethdk/commit/55dc627a6a49f3a8a5c8f80f63f163e443e07099), [`ca6cdfb`](https://github.com/ethlete-io/ethdk/commit/ca6cdfbaa99430a89244024a8810249bb99e3d91), [`d080bb2`](https://github.com/ethlete-io/ethdk/commit/d080bb2cc246d4559ffcbf88c319b9437133d377), [`3d7f302`](https://github.com/ethlete-io/ethdk/commit/3d7f30253502adada00825fda3653441c01071da), [`5e764b9`](https://github.com/ethlete-io/ethdk/commit/5e764b92cbcc6b6ec288a84b397d291f0b1138fb), [`d8f381f`](https://github.com/ethlete-io/ethdk/commit/d8f381f39710db99c2f26af64dbf9e4df75c8a49), [`e4a7c6f`](https://github.com/ethlete-io/ethdk/commit/e4a7c6ff868e6dd541d4533e509b30821f6c83b5), [`d8f381f`](https://github.com/ethlete-io/ethdk/commit/d8f381f39710db99c2f26af64dbf9e4df75c8a49), [`ca6cdfb`](https://github.com/ethlete-io/ethdk/commit/ca6cdfbaa99430a89244024a8810249bb99e3d91), [`6e41e09`](https://github.com/ethlete-io/ethdk/commit/6e41e09668d2077fba27de1e11bacc98480becfe), [`8a85984`](https://github.com/ethlete-io/ethdk/commit/8a859841acaf7c10c876c7eb921f4c7e25e41764), [`5e764b9`](https://github.com/ethlete-io/ethdk/commit/5e764b92cbcc6b6ec288a84b397d291f0b1138fb), [`d080bb2`](https://github.com/ethlete-io/ethdk/commit/d080bb2cc246d4559ffcbf88c319b9437133d377), [`e4a7c6f`](https://github.com/ethlete-io/ethdk/commit/e4a7c6ff868e6dd541d4533e509b30821f6c83b5), [`5e764b9`](https://github.com/ethlete-io/ethdk/commit/5e764b92cbcc6b6ec288a84b397d291f0b1138fb)]:
  - @ethlete/core@5.0.0-next.0

## 5.43.1

### Patch Changes

- [`f40e8a2`](https://github.com/ethlete-io/ethdk/commit/f40e8a224a6f0c527f4204e696966a1416da0f43) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix query state observable not getting properly memorized

- [`f40e8a2`](https://github.com/ethlete-io/ethdk/commit/f40e8a224a6f0c527f4204e696966a1416da0f43) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix bearer auth provider causing maximum callstack exceeded errors in certain edge cases

## 5.43.0

### Minor Changes

- [`ae9c022`](https://github.com/ethlete-io/ethdk/commit/ae9c0220f98fa3b06e2bedc61a0bba34aaf647ed) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `infinityQueryOverride` input to `InfinityQueryTriggerDirective`

- [`1c8ccb7`](https://github.com/ethlete-io/ethdk/commit/1c8ccb75a6f3c17f4b516522310fa170ccf8a47f) Thanks [@TomTomB](https://github.com/TomTomB)! - Add enabled option to `InfinityQueryConfig`

## 5.42.1

### Patch Changes

- [`11dff90`](https://github.com/ethlete-io/ethdk/commit/11dff90a8e7d6663356369e0715401e5643874da) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing support for legacy queries where queries are allowed

## 5.42.0

### Minor Changes

- [`fbb4931`](https://github.com/ethlete-io/ethdk/commit/fbb4931437e78ec7e989f3c3493064818b4f956f) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `forceRefresh` method to bearer auth provider

## 5.41.5

### Patch Changes

- [`82e5542`](https://github.com/ethlete-io/ethdk/commit/82e5542ebf7c829492ccfa22d0f8a3302a0cebaf) Thanks [@TomTomB](https://github.com/TomTomB)! - Switch to const objects instead of enums due to ng packagr building them in an incorrect way

## 5.41.4

### Patch Changes

- [`437b578`](https://github.com/ethlete-io/ethdk/commit/437b5789bd90e5f9159a0a596f803442cadf9c1e) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix serialized null values not always getting parsed to null inside query form

## 5.41.3

### Patch Changes

- [`b55b919`](https://github.com/ethlete-io/ethdk/commit/b55b919b019ba53bf801ba3d63721452f83c444d) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix handling of number query fields that have a default value other than null

## 5.41.2

### Patch Changes

- [`22c97df`](https://github.com/ethlete-io/ethdk/commit/22c97df87907136adf06686347d7161085e3b33a) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix handling of objects as query form values

## 5.41.1

### Patch Changes

- [`d014422`](https://github.com/ethlete-io/ethdk/commit/d014422a4df67a444c56d65d908cfa858323ff91) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix query directive typings resulting in any and unknown instead of the desired response type (only affects the Angular Language Service inside VSCode).

## 5.41.0

### Minor Changes

- [`10802c0`](https://github.com/ethlete-io/ethdk/commit/10802c0ecef8907b2ab27f42680aa5b47db76f7d) Thanks [@TomTomB](https://github.com/TomTomB)! - Update to Angular v20

## 5.40.1

### Patch Changes

- [`15913c7`](https://github.com/ethlete-io/ethdk/commit/15913c7cad03b3dd8be3c50b65e5dc8577b6f7da) Thanks [@TomTomB](https://github.com/TomTomB)! - Ignore initial read errors in `effectComputed` util to avoid Angular throwing required input read but no value available yet error.

## 5.40.0

### Minor Changes

- [`ae24863`](https://github.com/ethlete-io/ethdk/commit/ae24863bec3e33192235cc05706d804540b337ad) Thanks [@TomTomB](https://github.com/TomTomB)! - Add error handler to exp query

### Patch Changes

- [`ae24863`](https://github.com/ethlete-io/ethdk/commit/ae24863bec3e33192235cc05706d804540b337ad) Thanks [@TomTomB](https://github.com/TomTomB)! - Only send the http error response to angular's error handler

## 5.39.0

### Minor Changes

- [`feed5a5`](https://github.com/ethlete-io/ethdk/commit/feed5a55c89ba1444a2b072fb542aae9e682e4fd) Thanks [@TomTomB](https://github.com/TomTomB)! - Add experimental `createLegacyQueryCreator` interop function to support query v2 style syntax using query v3 in the background

## 5.38.0

### Minor Changes

- [`e724701`](https://github.com/ethlete-io/ethdk/commit/e724701d0b54fbd37ff30c8b3f9a4b09b02bd7cb) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `StringArrayQueryField`, `BooleanArrayQueryField`, `NumberArrayQueryField`, `DateQueryField` and `DateArrayQueryField` that can be used instead of the generic `QueryField` for better type safety and to avoid code repetition.

### Patch Changes

- [`d53b48c`](https://github.com/ethlete-io/ethdk/commit/d53b48c9284a5a5c10f19dbd742dca81de174e39) Thanks [@TomTomB](https://github.com/TomTomB)! - Make options optional for `SearchQueryField` and `SortQueryField`

## 5.37.0

### Minor Changes

- [`a09bf2e`](https://github.com/ethlete-io/ethdk/commit/a09bf2ef523ba936581a0ddaa1773f6b2d4300f7) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `httpErrorResponse` property to `RequestError` type in Query2 so it can be used with the Query3 `createQueryErrorResponse` util.

- [`1f41c4a`](https://github.com/ethlete-io/ethdk/commit/1f41c4af7408a164edd78aa5ae570f1296609479) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `SearchQueryField` and `SortQueryField` that can be used instead of `QueryField` for common behaviors

## 5.36.0

### Minor Changes

- [#2584](https://github.com/ethlete-io/ethdk/pull/2584) [`13ba854`](https://github.com/ethlete-io/ethdk/commit/13ba854d9795f332b86a04e3a8e5c4d049975cdd) Thanks [@Marc-BrauneDigital](https://github.com/Marc-BrauneDigital)! - Include missing executionState in createQuerySnapshot

- [`5b9bb16`](https://github.com/ethlete-io/ethdk/commit/5b9bb16f97315089b9a26b5f385b4a5aaf0ed25c) Thanks [@TomTomB](https://github.com/TomTomB)! - Add executionState to query 3 state to allow for easy usage with rxjs

## 5.35.1

### Patch Changes

- [`a4685d4`](https://github.com/ethlete-io/ethdk/commit/a4685d4aedf3cf0b6abb96a8061e2967a95d19a4) Thanks [@TomTomB](https://github.com/TomTomB)! - Do not cleanup query form if it is not observed

## 5.35.0

### Minor Changes

- [`4f65c4c`](https://github.com/ethlete-io/ethdk/commit/4f65c4ceeb2eec9fe1102c19638c21c42525870d) Thanks [@TomTomB](https://github.com/TomTomB)! - Add subtle namespace to query stack

- [`895ab11`](https://github.com/ethlete-io/ethdk/commit/895ab11f64425671558c18254694c12b7232fcbd) Thanks [@TomTomB](https://github.com/TomTomB)! - Add isLastPageLoaded and isFirstPageLoaded to paged query stack

## 5.34.0

### Minor Changes

- [`2cf5165`](https://github.com/ethlete-io/ethdk/commit/2cf5165074956da6ce918ac9a7b0585897744651) Thanks [@TomTomB](https://github.com/TomTomB)! - Add bearerDecryptFn to query 3 bearer auth provider config

## 5.33.3

### Patch Changes

- [`c4f21f5`](https://github.com/ethlete-io/ethdk/commit/c4f21f5e69a6379d19989bc15ddfd86ca7eacdbd) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix gql query param parsing

## 5.33.2

### Patch Changes

- [`4fa6338`](https://github.com/ethlete-io/ethdk/commit/4fa63386c3af60d7843efb59592f7416b04330ac) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix web socket throwing an injection error

## 5.33.1

### Patch Changes

- [`2991beb`](https://github.com/ethlete-io/ethdk/commit/2991beb64d12e3f2341c47ce1cdf954aa00000c0) Thanks [@TomTomB](https://github.com/TomTomB)! - Cleanup secure queries after logout

## 5.33.0

### Minor Changes

- [`45b59a6`](https://github.com/ethlete-io/ethdk/commit/45b59a6787c4ed6e16ec808059fd37923ea1d154) Thanks [@TomTomB](https://github.com/TomTomB)! - Add firstQuery to query stack

- [`45b59a6`](https://github.com/ethlete-io/ethdk/commit/45b59a6787c4ed6e16ec808059fd37923ea1d154) Thanks [@TomTomB](https://github.com/TomTomB)! - Add blockExecutionDuringLoading option to paged query stack

## 5.32.4

### Patch Changes

- [`7bac305`](https://github.com/ethlete-io/ethdk/commit/7bac305e9d5777607e8d867ce70660f9162b0a19) Thanks [@TomTomB](https://github.com/TomTomB)! - Remove logging

## 5.32.3

### Patch Changes

- [`dddec28`](https://github.com/ethlete-io/ethdk/commit/dddec287777b0eebaf894766548eafa622309e53) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix race condition during query execution where the args would not yet represent the current state since an effect was still pending

## 5.32.2

### Patch Changes

- [`9c72658`](https://github.com/ethlete-io/ethdk/commit/9c72658eb6a748d2ee7d04e6e06c38a70247ed7f) Thanks [@TomTomB](https://github.com/TomTomB)! - Always retry queries if they error due to being offline

## 5.32.1

### Patch Changes

- [`a59d9f4`](https://github.com/ethlete-io/ethdk/commit/a59d9f4ed95b5fa6471a69e0052399fddac57153) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix queries with route functions not getting auto executed

## 5.32.0

### Minor Changes

- [`7f93270`](https://github.com/ethlete-io/ethdk/commit/7f93270f411a45c1c788d373ea33917df65a7e99) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `silenceMissingWithArgsFeatureError` option to query for complex queries.

## 5.31.2

### Patch Changes

- [`a26a8c6`](https://github.com/ethlete-io/ethdk/commit/a26a8c6c374fd60152e7bd430500d2b1777f4be8) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix gql query variables not getting parsed as json when transported via query params

## 5.31.1

### Patch Changes

- [`79c10d7`](https://github.com/ethlete-io/ethdk/commit/79c10d71787dc46da4ede3a6dd13b0e49ab9433c) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix transport options not getting applied

## 5.31.0

### Minor Changes

- [`b71046d`](https://github.com/ethlete-io/ethdk/commit/b71046d9ef847ea577883e16c0f6c9c7087d2e2c) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose transports option in ws

## 5.30.2

### Patch Changes

- [`7726bcd`](https://github.com/ethlete-io/ethdk/commit/7726bcd4ed5719718a3b6bb3d56cba05522be91b) Thanks [@TomTomB](https://github.com/TomTomB)! - Secure query race condition

## 5.30.1

### Patch Changes

- [`ca5f51a`](https://github.com/ethlete-io/ethdk/commit/ca5f51a8a04583126bbc946d110137f28f9f2b36) Thanks [@TomTomB](https://github.com/TomTomB)! - Only set error list is list to true if there is more than 1 error inside

## 5.30.0

### Minor Changes

- [`c48032f`](https://github.com/ethlete-io/ethdk/commit/c48032f5d7b29708fa6668835a8cc85f97ebdb29) Thanks [@TomTomB](https://github.com/TomTomB)! - Add isCookiePresent to query 3 auth provider

### Patch Changes

- [`5713174`](https://github.com/ethlete-io/ethdk/commit/5713174285fa2846d2b908a7627741170802e45a) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix get queries inside bearer auth provider getting executed automatically

- [`7180e12`](https://github.com/ethlete-io/ethdk/commit/7180e12cb823910bb7d0fd7db2808402553f1402) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix isSymfonyListError check

## 5.29.1

### Patch Changes

- [`e30dff4`](https://github.com/ethlete-io/ethdk/commit/e30dff42ce2d5c5f2a976888b8aad112814c710e) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing export for query error response

## 5.29.0

### Minor Changes

- [`089ce09`](https://github.com/ethlete-io/ethdk/commit/089ce09cb72b4420a49d6f165776fe3f391dc2fe) Thanks [@TomTomB](https://github.com/TomTomB)! - Add query error response parsing to query 3

- [`089ce09`](https://github.com/ethlete-io/ethdk/commit/089ce09cb72b4420a49d6f165776fe3f391dc2fe) Thanks [@TomTomB](https://github.com/TomTomB)! - Add pipes for parsing http status codes

## 5.28.1

### Patch Changes

- [`89cf913`](https://github.com/ethlete-io/ethdk/commit/89cf913eafd1ec1215ad857f92b22d6a5b95092b) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix access of undefined error in query 3

## 5.28.0

### Minor Changes

- [`ef602b4`](https://github.com/ethlete-io/ethdk/commit/ef602b4265ab4d01c581772687172eb591abfa3e) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `asReadonly` method to query object

## 5.27.1

### Patch Changes

- [`a479d75`](https://github.com/ethlete-io/ethdk/commit/a479d759c57fdbbae1c4cb96893aa6780049153d) Thanks [@TomTomB](https://github.com/TomTomB)! - Make paged query args nullable

## 5.27.0

### Minor Changes

- [`64d10f2`](https://github.com/ethlete-io/ethdk/commit/64d10f2633675302a09192adfc96c4158628013c) Thanks [@TomTomB](https://github.com/TomTomB)! - Add all responses param to paged query functions

## 5.26.0

### Minor Changes

- [`ee8928e`](https://github.com/ethlete-io/ethdk/commit/ee8928ecf262690698de4a19211d6a601f66fa27) Thanks [@TomTomB](https://github.com/TomTomB)! - Make route and query primary params instead of object properties

## 5.25.1

### Patch Changes

- [`587fc9d`](https://github.com/ethlete-io/ethdk/commit/587fc9dc0cbc04de9d07878305d0eea832ddfb29) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix inferred typings in paged query stack

## 5.25.0

### Minor Changes

- [`c2bd4e3`](https://github.com/ethlete-io/ethdk/commit/c2bd4e3e3b9189a8d0181708700a37a14b755f41) Thanks [@TomTomB](https://github.com/TomTomB)! - Integrate web socket support into queries

- [`a918307`](https://github.com/ethlete-io/ethdk/commit/a91830763a32bc5bd0393853696af8be029a0111) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `autoLoginExcludeRoutes` option to experimental bearer auth provider cookie configuration

### Patch Changes

- [`91b6a3b`](https://github.com/ethlete-io/ethdk/commit/91b6a3ba51f6a60abe71b27d1eb88099e29b2418) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix class defines

## 5.24.0

### Minor Changes

- [`40fd002`](https://github.com/ethlete-io/ethdk/commit/40fd0023407ff7c9aa652a74317861ffd0d1abbf) Thanks [@TomTomB](https://github.com/TomTomB)! - Add experimental web socket support using socket io. These functions are exported under the `E.` import.

## 5.23.0

### Minor Changes

- [`64e4c54`](https://github.com/ethlete-io/ethdk/commit/64e4c54bf46a038be71e070d1e8d52601b4b2909) Thanks [@TomTomB](https://github.com/TomTomB)! - Add reset method to queryStateResponseSignal to reset its value if cacheResponse is true

### Patch Changes

- [`2d9463b`](https://github.com/ethlete-io/ethdk/commit/2d9463b4ac2d2cbdc58a9badb72786913693b358) Thanks [@TomTomB](https://github.com/TomTomB)! - use allowCache instead of skipCache and default to skipping the cache in exp query

## 5.22.0

### Minor Changes

- [`1dd18fb`](https://github.com/ethlete-io/ethdk/commit/1dd18fb077b9b377384daac8eacae5732d7e7a3a) Thanks [@TomTomB](https://github.com/TomTomB)! - Update angular 19

## 5.21.1

### Patch Changes

- [`291a756`](https://github.com/ethlete-io/ethdk/commit/291a75639034f12829d6577eee0616bb34e998f6) Thanks [@TomTomB](https://github.com/TomTomB)! - Query stack exp

## 5.21.0

### Minor Changes

- [`3c4e7ee`](https://github.com/ethlete-io/ethdk/commit/3c4e7ee3a9d66ebd031913f1be7860d25f12b5ca) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow query form default value to be a function

## 5.20.1

### Patch Changes

- [`0f53f8f`](https://github.com/ethlete-io/ethdk/commit/0f53f8f73b50ee4a22c9ff64ff39557c3f5b313c) Thanks [@TomTomB](https://github.com/TomTomB)! - Cache query response if the new query gets cancelled

## 5.20.0

### Minor Changes

- [`cf2150f`](https://github.com/ethlete-io/ethdk/commit/cf2150f59a20ae65c41bbabafa446a5d7c1ceaea) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `skipAutoTransform` option to query fields. This should be set to true on e.g. search fields. Otherwise, the search value might get transformed from a string to a number, which leads to loss of user input. E.g. "0031" would become "31" and "30.00" would become "30". Also whitespace would no longer work. The query form can detect these cases on its own but it's better to prevent them from happening in the first place.

## 5.19.0

### Minor Changes

- [`c28c233`](https://github.com/ethlete-io/ethdk/commit/c28c233d04b2e3e0772d56fb0c8490d26084a239) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `QueryCollectionWithNullableQuery` utility type

## 5.18.0

### Minor Changes

- [`211bd8d`](https://github.com/ethlete-io/ethdk/commit/211bd8db1ea19f222743155b9185e2910c9662ac) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose the reworked query api via `ExperimentalQuery` import. The new api makes rxjs optional.

## 5.17.0

### Minor Changes

- [`3c4cafe`](https://github.com/ethlete-io/ethdk/commit/3c4cafeaabd66378b5f8a7df0a4297609da43022) Thanks [@TomTomB](https://github.com/TomTomB)! - Add response headers to success query states

### Patch Changes

- [`3c4cafe`](https://github.com/ethlete-io/ethdk/commit/3c4cafeaabd66378b5f8a7df0a4297609da43022) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix a race condition causing the angular router to cancel navigations resulting in invalid state

## 5.16.2

### Patch Changes

- [`5ce9f36`](https://github.com/ethlete-io/ethdk/commit/5ce9f36a62797e734ad624346139c7a3884caa4f) Thanks [@TomTomB](https://github.com/TomTomB)! - Update to angular 18.1

## 5.16.1

### Patch Changes

- [`04b10fd`](https://github.com/ethlete-io/ethdk/commit/04b10fdd2dae55b32b863cf9f576b5818478811a) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix source code getting pushed to npm instead of compiled dist code

## 5.16.0

### Minor Changes

- [`3c0cb69`](https://github.com/ethlete-io/ethdk/commit/3c0cb69d3942c1e562905b940b2d75fcb81e77f9) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to `QueryForm` `resetAllFieldsToDefault` method to skip specific fields by their key

- [`3c0cb69`](https://github.com/ethlete-io/ethdk/commit/3c0cb69d3942c1e562905b940b2d75fcb81e77f9) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `appendDefaultValueToUrl` option to `QueryField`

## 5.15.1

### Patch Changes

- [`69ee325`](https://github.com/ethlete-io/ethdk/commit/69ee32561bf0df78569a1649053a37edf9741b9c) Thanks [@TomTomB](https://github.com/TomTomB)! - Bump only for updating peer deps

## 5.15.0

### Minor Changes

- [`42a4415`](https://github.com/ethlete-io/ethdk/commit/42a44152807316c57a739ae9ccc6e607ec934141) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `resetAllFieldsToDefault` method to `QueryForm`.

## 5.14.1

### Patch Changes

- [`88730d5`](https://github.com/ethlete-io/ethdk/commit/88730d5b4110c4fd29185caad403feabf7695bf5) Thanks [@TomTomB](https://github.com/TomTomB)! - Auto transform strings of numbers and booleans to their correct type inside query forms

## 5.14.0

### Minor Changes

- [`4e28738`](https://github.com/ethlete-io/ethdk/commit/4e287388a02fabe8073f1af3ee26803880739658) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `resetFieldToDefault` and `resetFieldsToDefault` methods to query form

- [`4e28738`](https://github.com/ethlete-io/ethdk/commit/4e287388a02fabe8073f1af3ee26803880739658) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to specify a default value for query fields

- [`fc8dd2a`](https://github.com/ethlete-io/ethdk/commit/fc8dd2af5792733446dcf720add6b8a9c6047f7c) Thanks [@TomTomB](https://github.com/TomTomB)! - Add AnyQueryForm type

## 5.13.2

### Patch Changes

- [`63f8f20`](https://github.com/ethlete-io/ethdk/commit/63f8f2062da109b263996b24eb0e64daeb869cca) Thanks [@TomTomB](https://github.com/TomTomB)! - Only bind click listener to infinity query trigger if the element is of type button

## 5.13.1

### Patch Changes

- [`2fe84fa`](https://github.com/ethlete-io/ethdk/commit/2fe84fa12b02248d0a7838ac89d07b172a4c977f) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix an issue inside the infinity query where using skip-based pagination could result in a runtime error.

## 5.13.0

### Minor Changes

- [`56dd26e`](https://github.com/ethlete-io/ethdk/commit/56dd26ec34310da6d344c4851a7e34518c88b678) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow null to be passed into `InfinityQueryOf` type

## 5.12.2

### Patch Changes

- [`2c27678`](https://github.com/ethlete-io/ethdk/commit/2c27678f9e48f241df37073d43f736c9d08f3511) Thanks [@TomTomB](https://github.com/TomTomB)! - Minir query devtools styling fixes

## 5.12.1

### Patch Changes

- [`7adf0de`](https://github.com/ethlete-io/ethdk/commit/7adf0de1c1c13dfbeef6ab43e5666197ac305242) Thanks [@TomTomB](https://github.com/TomTomB)! - Kepp loading state on false inside infinity query if the query was triggered by polling

- [`7adf0de`](https://github.com/ethlete-io/ethdk/commit/7adf0de1c1c13dfbeef6ab43e5666197ac305242) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix flickering inside infinity query due to polling

## 5.12.0

### Minor Changes

- [`aeb1134`](https://github.com/ethlete-io/ethdk/commit/aeb1134f80f0bcf53e11131d64b8b2d8c1434295) Thanks [@TomTomB](https://github.com/TomTomB)! - Add queryComputedTillTruthy util

## 5.11.0

### Minor Changes

- [`6899b23`](https://github.com/ethlete-io/ethdk/commit/6899b23c6bcf0cf17248cdb891ee8cd4725de684) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `pollingInterval` option to infinity query config

- [`6899b23`](https://github.com/ethlete-io/ethdk/commit/6899b23c6bcf0cf17248cdb891ee8cd4725de684) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose the infinity query data array as signal

## 5.10.0

### Minor Changes

- [`3de03d0`](https://github.com/ethlete-io/ethdk/commit/3de03d05292ef222ce66e2bec0af7616612a8a1d) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow QueryForm `queryParamPrefix` to be of type `function` to allow passing signal input values into it

## 5.9.1

### Patch Changes

- [`500e4c8`](https://github.com/ethlete-io/ethdk/commit/500e4c8ee5bde56713837d07515c10c4ea034ff4) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix infinity query not triggering initially in certain cases

## 5.9.0

### Minor Changes

- [`aadd492`](https://github.com/ethlete-io/ethdk/commit/aadd492ccfc524bd3bbee14c6fa9773099f52aac) Thanks [@TomTomB](https://github.com/TomTomB)! - Add auth provider section to query devtools

- [`477f8e3`](https://github.com/ethlete-io/ethdk/commit/477f8e3dbadda2063fd89e12d9cb0f629c09b852) Thanks [@TomTomB](https://github.com/TomTomB)! - Wait for the jwt auth provider to be ready before executing queries with `secure` flag set to `true`.

## 5.8.1

### Patch Changes

- [#1614](https://github.com/ethlete-io/ethdk/pull/1614) [`5f414b9`](https://github.com/ethlete-io/ethdk/commit/5f414b96362366f650945835b87d3cf8ce292bc1) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix various circular dependencies

## 5.8.0

### Minor Changes

- [`d1c07b5`](https://github.com/ethlete-io/ethdk/commit/d1c07b556bd41a48b4571165a38fa302a92c29a0) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `mock` property to `prepare` method to allow for mocking responses and errors.
  Mocked queries will ignore the `secure` property and will not be sent over the network.

  ```ts
  // The query results in a successful response after 300ms using the mock response
  getBooks
    .prepare({
      queryParams: { page: 1 },
      mock: { response: MOCK_RESPONSE, delay: 300 },
    })
    .execute();

  // The query results in a failed response after 300ms using the mock error
  getBooks
    .prepare({
      queryParams: { page: 1 },
      mock: { error: MOCK_ERROR, delay: 300 },
    })
    .execute();

  // The query results in a successful response using the mock response after being retried 3 times
  getBooks
    .prepare({
      queryParams: { page: 1 },
      mock: { retryIntoResponse: true },
    })
    .execute();

  // The query results in a successful response after 6 progress events using the mock response
  uploadSomeFile
    .prepare({
      queryParams: { page: 1 },
      mock: {
        response: MOCK_RESPONSE,
        progress: {
          eventCount: 6,
        },
      },
    })
    .execute();
  ```

## 5.7.0

### Minor Changes

- [#1603](https://github.com/ethlete-io/ethdk/pull/1603) [`368e4a5`](https://github.com/ethlete-io/ethdk/commit/368e4a5110476a287c27e09ab65c8953d9991c7e) Thanks [@TomTomB](https://github.com/TomTomB)! - Add util to detect a symfony form list error

## 5.6.2

### Patch Changes

- [`02e8dc5`](https://github.com/ethlete-io/ethdk/commit/02e8dc533004e626066eeee5fa4ff23474bae358) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow usage of nested interfaces inside query params object

## 5.6.1

### Patch Changes

- [#1571](https://github.com/ethlete-io/ethdk/pull/1571) [`6f4f845`](https://github.com/ethlete-io/ethdk/commit/6f4f845705689b2dc3e88fcc793180ee24d42851) Thanks [@Gw3i](https://github.com/Gw3i)! - Emmit change events for query form controls that are getting reset

## 5.6.0

### Minor Changes

- [`3725433`](https://github.com/ethlete-io/ethdk/commit/372543339c8d04e8ed0b53237467fc509a0327b4) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `QueryFormOf` type to create a query form type using a `FormGroup`.

### Patch Changes

- [`7f932c9`](https://github.com/ethlete-io/ethdk/commit/7f932c95850d3e0936e554109189aafaa990f1ea) Thanks [@TomTomB](https://github.com/TomTomB)! - Patch the internal `FormGroup` methods `patchValue` and `setValue` with the ones from `QueryForm` to make whole form patching/setting less error-prone.

- [`7f932c9`](https://github.com/ethlete-io/ethdk/commit/7f932c95850d3e0936e554109189aafaa990f1ea) Thanks [@TomTomB](https://github.com/TomTomB)! - Return the current query form instance from `QueryForm.observe` method. This allows for the form to be initialized and enabled without the need for a constructor.

  ```ts
  class MyComponent {
    form = new QueryForm({
      name: new QueryField({ control: new FormControl('John') }),
    }).observe();
  }
  ```

## 5.5.0

### Minor Changes

- [`8d78b59`](https://github.com/ethlete-io/ethdk/commit/8d78b59151ad9fc073dec0eab9e10eba63b8dceb) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to support multiple query forms at the same time

## 5.4.1

### Patch Changes

- [`202a54f`](https://github.com/ethlete-io/ethdk/commit/202a54f209636fa5d89a0289f22aedefa16fef5c) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix query container handling skipping the provided initial value

## 5.4.0

### Minor Changes

- [`3c96588`](https://github.com/ethlete-io/ethdk/commit/3c96588f6b481e076fb66f36de578a52da99032f) Thanks [@TomTomB](https://github.com/TomTomB)! - Add queryArrayComputed util

## 5.3.0

### Minor Changes

- [`537ffb2`](https://github.com/ethlete-io/ethdk/commit/537ffb2f480fba99915a0ac06b64f303bbfb2d08) Thanks [@TomTomB](https://github.com/TomTomB)! - Add onSuccess and onFailure helpers to query class

## 5.2.0

### Minor Changes

- [`110a601`](https://github.com/ethlete-io/ethdk/commit/110a601356dcea887c99800a4b34670490ec09db) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to set same site option for the cookie in bearer auth provider

## 5.1.2

### Patch Changes

- [`4339cd1`](https://github.com/ethlete-io/ethdk/commit/4339cd18bbb16acfdc96ec909777506923ad0cad) Thanks [@TomTomB](https://github.com/TomTomB)! - Don't complete query state subscription via takeUntilResponse if the query state is prepared

## 5.1.1

### Patch Changes

- [`2a75a9d8`](https://github.com/ethlete-io/ethdk/commit/2a75a9d856b6f5190570ac2bebcc02afdd409745) Thanks [@TomTomB](https://github.com/TomTomB)! - Migrate to new control flow

## 5.1.0

### Minor Changes

- [`8a714a01`](https://github.com/ethlete-io/ethdk/commit/8a714a0147a58fa84c9258fd4b14ffdc835b3442) Thanks [@TomTomB](https://github.com/TomTomB)! - Update to Angular 17

## 5.0.5

### Patch Changes

- [`14a60556`](https://github.com/ethlete-io/ethdk/commit/14a60556265c5e5541a60a5f8f70329c54df3e9a) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix createInfinityQueryConfig typings

## 5.0.4

### Patch Changes

- [`b84012f3`](https://github.com/ethlete-io/ethdk/commit/b84012f3d48d6ea1ff8f9181e4b6c834741851ec) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix infinity query typings when the provider query creator uses an entity store

## 5.0.3

### Patch Changes

- Updated dependencies [[`ce7e1055`](https://github.com/ethlete-io/ethdk/commit/ce7e1055cc24018d8e0ac3550a7ceb8ad96253f0)]:
  - @ethlete/types@1.6.2
  - @ethlete/core@4.0.3

## 5.0.2

### Patch Changes

- Updated dependencies [[`3216a9aa`](https://github.com/ethlete-io/ethdk/commit/3216a9aaa6baa0c846d1702562b3959bec5fbac7)]:
  - @ethlete/types@1.6.1
  - @ethlete/core@4.0.2

## 5.0.1

### Patch Changes

- Updated dependencies [[`3f77e8d5`](https://github.com/ethlete-io/ethdk/commit/3f77e8d52a5ba45c4f3da4e34dcc08e0561ae04d)]:
  - @ethlete/core@4.0.1

## 5.0.0

### Patch Changes

- Updated dependencies [[`82f62921`](https://github.com/ethlete-io/ethdk/commit/82f629215c085a4f6d78f36a8981e34f4e626bbd)]:
  - @ethlete/types@1.6.0
  - @ethlete/core@4.0.0

## 4.20.6

### Patch Changes

- [`80cde87e`](https://github.com/ethlete-io/ethdk/commit/80cde87ebf4f7ee2e31e74213f7c934596db1a16) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix allowSignalWrites errors happening when executing queries inside Angular computed and effect signal functions

## 4.20.5

### Patch Changes

- [`0328fb76`](https://github.com/ethlete-io/ethdk/commit/0328fb769ca53042835826c1967b8d2f25072d63) Thanks [@TomTomB](https://github.com/TomTomB)! - Dependency sync only

- Updated dependencies [[`0328fb76`](https://github.com/ethlete-io/ethdk/commit/0328fb769ca53042835826c1967b8d2f25072d63)]:
  - @ethlete/core@3.13.2
  - @ethlete/types@1.5.1

## 4.20.4

### Patch Changes

- [`38b06fc1`](https://github.com/ethlete-io/ethdk/commit/38b06fc1e6394fd3f6d71160cdb878658ca014a5) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to cache query response in queryStateResponseSignal util

## 4.20.3

### Patch Changes

- [`5936d5b8`](https://github.com/ethlete-io/ethdk/commit/5936d5b89351c06f020a0fe74638c84d8a8a479b) Thanks [@TomTomB](https://github.com/TomTomB)! - Auto stop polling of previous queries in query container handling

## 4.20.2

### Patch Changes

- [`977d82c9`](https://github.com/ethlete-io/ethdk/commit/977d82c9a4e14159db410b4267b23826c1fd1656) Thanks [@TomTomB](https://github.com/TomTomB)! - Add signal props to query form

## 4.20.1

### Patch Changes

- [`ea086dee`](https://github.com/ethlete-io/ethdk/commit/ea086deeb48283199a034611481dfdec59cb366c) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix signal writes in effect error sometimes happening inside query devtools

## 4.20.0

### Minor Changes

- [`48a2300d`](https://github.com/ethlete-io/ethdk/commit/48a2300d08c8474bccc6ef2e1dba729053690eaf) Thanks [@TomTomB](https://github.com/TomTomB)! - Add query state signal utils

## 4.19.0

### Minor Changes

- [`d2b07489`](https://github.com/ethlete-io/ethdk/commit/d2b074897bf92160140d58e46f6fbf8dcb598ddc) Thanks [@TomTomB](https://github.com/TomTomB)! - Add toQueryComputed util

## 4.18.0

### Minor Changes

- [`997a38a0`](https://github.com/ethlete-io/ethdk/commit/997a38a0bb4965a4ea1750af5d2daf4f4bdd11b2) Thanks [@TomTomB](https://github.com/TomTomB)! - Add updateBaseRoute function to query client class

## 4.17.0

### Minor Changes

- [`6da5a20a`](https://github.com/ethlete-io/ethdk/commit/6da5a20a720e5c86c6ed0bb4f9da1720b2ea7bd0) Thanks [@TomTomB](https://github.com/TomTomB)! - Add createQueryCollectionSubject and createQueryCollectionSignal. Deprecate createQueryCollection

## 4.16.3

### Patch Changes

- [`0955fdba`](https://github.com/ethlete-io/ethdk/commit/0955fdba6b551eadc826648de1fc3173cf88ba2e) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix error NG0600 sometimes happening due to query devtools being used

- [`7b4940c7`](https://github.com/ethlete-io/ethdk/commit/7b4940c7d02677fb5fa595a9cfd712316e4cf2b5) Thanks [@TomTomB](https://github.com/TomTomB)! - Auto exec cancelled queries inside query directive

## 4.16.2

### Patch Changes

- [`6b2a146a`](https://github.com/ethlete-io/ethdk/commit/6b2a146ad37f3d5668c55f49d15d8993142dea64) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix different queries colliding due to the same cache key being used

## 4.16.1

### Patch Changes

- [`1c49075d`](https://github.com/ethlete-io/ethdk/commit/1c49075df8726ba42dbb4e87ddbcb8d2c97853eb) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose query store key in query devtools

## 4.16.0

### Minor Changes

- [`d37996f8`](https://github.com/ethlete-io/ethdk/commit/d37996f894cbb2ea4733f29a42459ab513a7ec61) Thanks [@TomTomB](https://github.com/TomTomB)! - Add skipQueryStore option to query prepare function

- [`099dc414`](https://github.com/ethlete-io/ethdk/commit/099dc4147b0f20b85a7df33b10545c7ac4c07daf) Thanks [@TomTomB](https://github.com/TomTomB)! - Add queryStoreCacheKey option to query.prepare function

## 4.15.0

### Minor Changes

- [`6d173535`](https://github.com/ethlete-io/ethdk/commit/6d173535eddbaf78a0526c8a35eefcb9f69f457f) Thanks [@TomTomB](https://github.com/TomTomB)! - Dependant tracking for queries

- [`a12e3a96`](https://github.com/ethlete-io/ethdk/commit/a12e3a965ab0a96cef3a9a82743907b8081edce7) Thanks [@TomTomB](https://github.com/TomTomB)! - Add toQuerySignal and toQueryObservable utils

## 4.14.0

### Minor Changes

- [`cd58186c`](https://github.com/ethlete-io/ethdk/commit/cd58186c99d285a6f467d05adc602757c8e0377b) Thanks [@TomTomB](https://github.com/TomTomB)! - Add activeFilterCount observable to query form and config options

- [`23a1a042`](https://github.com/ethlete-io/ethdk/commit/23a1a042066b4e6665f77fef6c6bb07003c72fa8) Thanks [@TomTomB](https://github.com/TomTomB)! - Add defaultFormValue property to query form

### Patch Changes

- [`55bc394e`](https://github.com/ethlete-io/ethdk/commit/55bc394ebd74fc032f8a51bfbdd31f93131ad72c) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix cancelled queries not being flagged as expired

- [`e1f5e6f3`](https://github.com/ethlete-io/ethdk/commit/e1f5e6f3d8ab2d22b9daeeeaac38d0df33a12bf8) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix query state not being updated to cancelled if query.abort gets called

## 4.13.1

### Patch Changes

- [`8a0ff346`](https://github.com/ethlete-io/ethdk/commit/8a0ff346ac30e721055f4631a0bb20a90154f2cf) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix this context getting lost inside query signal

## 4.13.0

### Minor Changes

- [#939](https://github.com/ethlete-io/ethdk/pull/939) [`d28b22cc`](https://github.com/ethlete-io/ethdk/commit/d28b22ccf468971978f03ee10feea1dc20c84c5b) Thanks [@nziermann](https://github.com/nziermann)! - Add query form patchValue and setValue functions

- [`351a29ae`](https://github.com/ethlete-io/ethdk/commit/351a29aebaaee67dbe9733773f5a082dcc8c6fcb) Thanks [@TomTomB](https://github.com/TomTomB)! - Auto execute prepared queries in query directive

### Patch Changes

- [`351a29ae`](https://github.com/ethlete-io/ethdk/commit/351a29aebaaee67dbe9733773f5a082dcc8c6fcb) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix queryCreator.querySignal returning void

## 4.12.0

### Minor Changes

- [`c9636e7c`](https://github.com/ethlete-io/ethdk/commit/c9636e7c49d3fa66e9cca2bfa1b0d7ced1036dbd) Thanks [@TomTomB](https://github.com/TomTomB)! - Add query creator helpers to create signals and subjects with the correct type

## 4.11.0

### Minor Changes

- [`7f4c8e57`](https://github.com/ethlete-io/ethdk/commit/7f4c8e57964bfbce7f4c87d3635fa40dda9dff6a) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix race condition issues within query forms using reset options

- [`4c6bd7fc`](https://github.com/ethlete-io/ethdk/commit/4c6bd7fc34f6d283ddd7b329e39337e0126ed5e2) Thanks [@TomTomB](https://github.com/TomTomB)! - Add additional cookie config options to bearer auth provider

### Patch Changes

- [`afaa63fe`](https://github.com/ethlete-io/ethdk/commit/afaa63febf31d106735ef8d63bf9a7075e01c54d) Thanks [@TomTomB](https://github.com/TomTomB)! - Dont sync query form with query params if syncOnNavigation is false

## 4.10.0

### Minor Changes

- [`5ce7a99d`](https://github.com/ethlete-io/ethdk/commit/5ce7a99d1f2af7db36a603a2d86a846451773f1e) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to disable query field debounce if the current value is falsy

### Patch Changes

- [`5ce7a99d`](https://github.com/ethlete-io/ethdk/commit/5ce7a99d1f2af7db36a603a2d86a846451773f1e) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix query field debounce option being ignored

- [`fbb6e036`](https://github.com/ethlete-io/ethdk/commit/fbb6e036ec8f7c48fc78dfb0c9562f004a13c5e8) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix query devtools host styles not being applied

## 4.9.2

### Patch Changes

- [`3e867c24`](https://github.com/ethlete-io/ethdk/commit/3e867c24d1c1e1ab15d6e89195f1e1c915963b98) Thanks [@TomTomB](https://github.com/TomTomB)! - Ensuce devtools color is not inherited

## 4.9.1

### Patch Changes

- [`97c4ca98`](https://github.com/ethlete-io/ethdk/commit/97c4ca98c130ead8b2f028b9f5741dfb3fe81eae) Thanks [@TomTomB](https://github.com/TomTomB)! - Retry failed requests if the status code is 0. This usually means the internet connection is down.

## 4.9.0

### Minor Changes

- [`13d92926`](https://github.com/ethlete-io/ethdk/commit/13d92926b3b9e5069c558db29dd43efa4d18a28e) Thanks [@TomTomB](https://github.com/TomTomB)! - Try parsing a blob error response to text or json

## 4.8.0

### Minor Changes

- [`0b492a8a`](https://github.com/ethlete-io/ethdk/commit/0b492a8afca14666ca2b0eb0bd2e987385caf2ef) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose the query as template context in query directive

## 4.7.7

### Patch Changes

- [`b9d12840`](https://github.com/ethlete-io/ethdk/commit/b9d128404afd4e81e3c1a9c48694e92f1e56ad4a) Thanks [@TomTomB](https://github.com/TomTomB)! - Correctly display query entity store values

## 4.7.6

### Patch Changes

- [`d44c3f73`](https://github.com/ethlete-io/ethdk/commit/d44c3f736fe985801e8a5113e70a99fc43004c20) Thanks [@TomTomB](https://github.com/TomTomB)! - Display more infos inside query devtools

## 4.7.5

### Patch Changes

- [`3a91ef69`](https://github.com/ethlete-io/ethdk/commit/3a91ef697372516acf008cff13bb1beb5c213e3b) Thanks [@TomTomB](https://github.com/TomTomB)! - Query devtools styling

## 4.7.4

### Patch Changes

- [`c313b2a9`](https://github.com/ethlete-io/ethdk/commit/c313b2a90d7c79ef1fafaf055fd29bf97b1b87a6) Thanks [@TomTomB](https://github.com/TomTomB)! - Add history tab to query dev tools

## 4.7.3

### Patch Changes

- [`3e32aace`](https://github.com/ethlete-io/ethdk/commit/3e32aace4383d5737da31167054cf13f60491d9b) Thanks [@TomTomB](https://github.com/TomTomB)! - Dont complete the query state if there are no mo subs

## 4.7.2

### Patch Changes

- [`b35ad3ed`](https://github.com/ethlete-io/ethdk/commit/b35ad3ed99ae77f6de5616e342016579c48713eb) Thanks [@TomTomB](https://github.com/TomTomB)! - Correctly count subs to queries

## 4.7.1

### Patch Changes

- [`75060b55`](https://github.com/ethlete-io/ethdk/commit/75060b556ceee3dcedac597606f3402f5d6fdaf1) Thanks [@TomTomB](https://github.com/TomTomB)! - Add query devtools window controls

## 4.7.0

### Minor Changes

- [`0a41838`](https://github.com/ethlete-io/ethdk/commit/0a41838f9606a83969ccfbaa16fc244602dc242e) Thanks [@TomTomB](https://github.com/TomTomB)! - Add first query dev tools prototype

### Patch Changes

- [`4cbaaa1`](https://github.com/ethlete-io/ethdk/commit/4cbaaa13e2b75f458ee6e0a29a888281c0a35b29) Thanks [@TomTomB](https://github.com/TomTomB)! - Add logging option to warn if a prepared query gets subscribed to

## 4.6.1

### Patch Changes

- [`fbb4ddd`](https://github.com/ethlete-io/ethdk/commit/fbb4ddd369b6cfac6f5ad0bd97075977a6680dab) Thanks [@TomTomB](https://github.com/TomTomB)! - Dont use stringified arrays for form values inside query form

## 4.6.0

### Minor Changes

- [`4cfa473`](https://github.com/ethlete-io/ethdk/commit/4cfa473379d5cde9e0c2523a39d2d18b1dfe739b) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose current scope from query collections inside query directive

- [`f178ff2`](https://github.com/ethlete-io/ethdk/commit/f178ff20e08ac83b3fdbe19f28851c74d93163d6) Thanks [@TomTomB](https://github.com/TomTomB)! - Add error utils

## 4.5.0

### Minor Changes

- [`50f245b`](https://github.com/ethlete-io/ethdk/commit/50f245bac97c8221b3ce5a93001e7bf79a1f144e) Thanks [@TomTomB](https://github.com/TomTomB)! - Add options to ignore query string values

## 4.4.2

### Patch Changes

- [`6d80535`](https://github.com/ethlete-io/ethdk/commit/6d80535c71a25b3cf89d8ff3063c891f4d7a1d21) Thanks [@TomTomB](https://github.com/TomTomB)! - Check infinity query state map before accessing its last item

- [`74ac516`](https://github.com/ethlete-io/ethdk/commit/74ac516908fe4b7a3b98a08facdb4601f09b34ea) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix type issues inside infinity query

## 4.4.1

### Patch Changes

- [`c3c73d2`](https://github.com/ethlete-io/ethdk/commit/c3c73d2096ac09eb27dd683361dde0fa73d47374) Thanks [@TomTomB](https://github.com/TomTomB)! - Forward query param config from client to query creation

## 4.4.0

### Minor Changes

- [`a8ec09f`](https://github.com/ethlete-io/ethdk/commit/a8ec09fd5e0244cc61b0717e0521a96cab53c99e) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose current arguments inside infinityy query total pages extractor fn

- [`5225442`](https://github.com/ethlete-io/ethdk/commit/52254425d1de386e303c9132637ddcd3bb87ec96) Thanks [@TomTomB](https://github.com/TomTomB)! - Add config options on how to parse query params

## 4.3.4

### Patch Changes

- [`4ee8a13`](https://github.com/ethlete-io/ethdk/commit/4ee8a13e262f0dabcd16330f446469a5bae5a44c) Thanks [@TomTomB](https://github.com/TomTomB)! - Set query directive loading only to true if it's not refreshing

## 4.3.3

### Patch Changes

- [`73f9648`](https://github.com/ethlete-io/ethdk/commit/73f964844dd0c807187a6a829e522f637ef89516) Thanks [@TomTomB](https://github.com/TomTomB)! - (internal changes only)

## 4.3.2

### Patch Changes

- [`880e695`](https://github.com/ethlete-io/ethdk/commit/880e695fc047df4bb04d85e76a42abfcc3d064fc) Thanks [@TomTomB](https://github.com/TomTomB)! - Return the current query inside bearer auth provider if its currently loading

## 4.3.1

### Patch Changes

- [`9953965`](https://github.com/ethlete-io/ethdk/commit/99539656b74e5b1448b823d481c50f3c2166b4c0) Thanks [@TomTomB](https://github.com/TomTomB)! - Do not reset unset values to initial ones during query form init

## 4.3.0

### Minor Changes

- [`334b2f7`](https://github.com/ethlete-io/ethdk/commit/334b2f712d5cc31eb474cc6c54742cd99eecc62c) Thanks [@TomTomB](https://github.com/TomTomB)! - Multiple QueryForm enhancements

## 4.2.2

### Patch Changes

- [`febe8b1`](https://github.com/ethlete-io/ethdk/commit/febe8b1fe74e17162cdab261d4ab942fd4b05ac0) Thanks [@TomTomB](https://github.com/TomTomB)! - Ensure version bump because of breaking changes in core

## 4.2.1

### Patch Changes

- [`04e0db6`](https://github.com/ethlete-io/ethdk/commit/04e0db6c0007d58705f88605f3f8ed2d0ad05ce3) Thanks [@TomTomB](https://github.com/TomTomB)! - Update to Angular 16

- [`04e0db6`](https://github.com/ethlete-io/ethdk/commit/04e0db6c0007d58705f88605f3f8ed2d0ad05ce3) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix minor issues within query from

## 4.2.0

### Minor Changes

- [`8f50a5a`](https://github.com/ethlete-io/ethdk/commit/8f50a5af96773f23a1eb53dc01f14498c31a4f98) Thanks [@TomTomB](https://github.com/TomTomB)! - Add EntityStore.selectWhere method

## 4.1.0

### Minor Changes

- [`6dbb74e`](https://github.com/ethlete-io/ethdk/commit/6dbb74ef7eb472bed5f306c01807ecdb3a033089) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `refreshing` property to etQuery directive. This boolean property will only be true, if the query is triggered via polling or auto-refresh.

### Patch Changes

- [`6dbb74e`](https://github.com/ethlete-io/ethdk/commit/6dbb74ef7eb472bed5f306c01807ecdb3a033089) Thanks [@TomTomB](https://github.com/TomTomB)! - Reset etQuery state if query is set to null

## 4.0.1

### Patch Changes

- [`99face5`](https://github.com/ethlete-io/ethdk/commit/99face506b982c2c44a10ecaf47d20a500ef7c7d) Thanks [@TomTomB](https://github.com/TomTomB)! - Don't retry code 500 if it's a requested page out of range error

## 4.0.0

### Major Changes

- [`a82d73f`](https://github.com/ethlete-io/ethdk/commit/a82d73f0bca728c8a58dd3a6b76833bff110b188) Thanks [@TomTomB](https://github.com/TomTomB)! - Return both previous and current value inside query form observe method.

### Minor Changes

- [`49cacbb`](https://github.com/ethlete-io/ethdk/commit/49cacbbedbf5c5c40ebb6cf60400c5ee1766f93f) Thanks [@TomTomB](https://github.com/TomTomB)! - Add resetPageOnError operator for resetting the page control to 1 if the query fails due to the requested page not existing

- [`a82d73f`](https://github.com/ethlete-io/ethdk/commit/a82d73f0bca728c8a58dd3a6b76833bff110b188) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option for resetting a query form field's value if one or more of it's dependencies change (via `isResetBy` prop).

## 3.0.4

### Patch Changes

- [`b5cd43c`](https://github.com/ethlete-io/ethdk/commit/b5cd43cf9b9156a980dd2e5f08fad39ecd0102aa) Thanks [@TomTomB](https://github.com/TomTomB)! - Update querie's entity store before dispatching a success state

## 3.0.3

### Patch Changes

- [`bcdcbda`](https://github.com/ethlete-io/ethdk/commit/bcdcbda5ed5a3a72be8607ced8af8342ad509df8) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix typings for response in query directive

## 3.0.2

### Patch Changes

- [`ee1ca9c`](https://github.com/ethlete-io/ethdk/commit/ee1ca9c406d7ef3095d8e93af1e40f0d160036e6) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix typings for query pipe operators

## 3.0.1

### Patch Changes

- [`ce19688`](https://github.com/ethlete-io/ethdk/commit/ce19688fc4003a69968afb6aeb737fb7186f24ff) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix infinityQuery property names

## 3.0.0

### Major Changes

- [#590](https://github.com/ethlete-io/ethdk/pull/590) [`bfd8658`](https://github.com/ethlete-io/ethdk/commit/bfd8658b344a5a410d89d701eb69ae8aa7a8a0b9) Thanks [@TomTomB](https://github.com/TomTomB)! - This release includes the following **breaking** changes:
  - `QueryDirective` selector was renamed from `query` to `etQuery`.
  - `InfinityQueryDirective` selector was renamed from `infinityQuery` to `etInfinityQuery`.
  - `InfinityQueryTriggerDirective` selector was renamed from `infinityQueryTrigger` & `infinity-query-trigger` to `etInfinityQueryTrigger` or `et-infinity-query-trigger`
  - `InfinityQueryDirective` `_loadNextPage()` was removed. Use `loadNextPage()` instead.
  - `QueryState` `Success` interface - raw response property was removed.
  - `QueryCreator` `responseTransformer` option was removed. Supply a store instead and modify the response to your liking using the get function.
  - `QueryCreator.prepare` `useResultIn` option was removed. Use a store instead.
  - `QueryType` type was renamed to `ConstructQuery`
  - `AnyQueryCreatorCollection` type was renamed to `QueryCollectionOf`. For accepting query collections, use the `AnyQueryCollection` type.
  - `EntityStore` `idKey` option was removed.
  - `QueryCreator` `entity` config has changed. Instead of supplying a `successAction` and a `valueUpdater` function, you now need at least a `id` function + either a `get` or `set` function.
  - `Query.state` property has been removed. Use `state# @ethlete/query or `rawState` instead.

  Before

  ```ts
  import { EntityStore, def, paginatedEntityValueUpdater } from '@ethlete/query';

  const mediaWithDetailsStore = new EntityStore<MediaViewWithDetails>({
    name: 'media',
    idKey: 'uuid',
  });

  export const getMediaListWithDetails = myClient.get({
    route: '/media/list/with-details',
    secure: true,
    types: {
      args: def<GetMediaListArgs>(),
      response: def<Paginated<MediaViewWithDetails>>(),
    },
    entity: {
      store: mediaWithDetailsStore,
      successAction: ({ response, store }) => store.setMany(response.items),
      valueUpdater: paginatedEntityValueUpdater((v, e) => v.uuid === e.uuid),
    },
  });
  ```

  After

  ```ts
  import { EntityStore, def, mapToPaginated } from '@ethlete/query';

  const mediaWithDetailsStore = new EntityStore<MediaViewWithDetails>({
    name: 'media',
  });

  export const getMediaListWithDetails = myClient.get({
    route: '/media/list/with-details',
    secure: true,
    types: {
      args: def<GetMediaListArgs>(),
      response: def<Paginated<MediaViewWithDetails>>(),
    },
    entity: {
      store: mediaWithDetailsStore,
      id: ({ response }) => response.items.map((item) => item.uuid),
      get: ({ store, id, response }) => store.select(id).pipe(mapToPaginated(response)),
      set: ({ store, id, response }) => store.set(id, response.items),
    },
  });
  ```

## 2.9.2

### Patch Changes

- [`75276a3`](https://github.com/ethlete-io/ethdk/commit/75276a3e35c75ea05ab5600a25c0ca2f8f5350ef) Thanks [@TomTomB](https://github.com/TomTomB)! - Keep infinity queries inside the loading state until the first data has arrived

## 2.9.1

### Patch Changes

- [`37d8c02`](https://github.com/ethlete-io/ethdk/commit/37d8c02dee279c1d7a6f872818d46c030cda7254) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing failure case for queries

## 2.9.0

### Minor Changes

- [`081e1ef`](https://github.com/ethlete-io/ethdk/commit/081e1efc6b1f0a26dc71f3a579ee77583dc3b3fa) Thanks [@TomTomB](https://github.com/TomTomB)! - Add logic for auto refreshing a jwt if a query's response is 401

## 2.8.0

### Minor Changes

- [`c2fab58`](https://github.com/ethlete-io/ethdk/commit/c2fab5800bac9162efd9920590830e3bd6194714) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose DelayableDirective inside infinity query

## 2.7.3

### Patch Changes

- [`da1c1d1`](https://github.com/ethlete-io/ethdk/commit/da1c1d1e80b2543f27b67c3b18ddd37acaea97dc) Thanks [@TomTomB](https://github.com/TomTomB)! - Make infinity query trigger less depended on a full intersection threshold

## 2.7.2

### Patch Changes

- [`c7fb88e`](https://github.com/ethlete-io/ethdk/commit/c7fb88ed6a1539b147386fef6a9b4777b2467858) Thanks [@TomTomB](https://github.com/TomTomB)! - Dont cache xhr partial state to prevent it from becomming stale during file uploads

- [`113aca5`](https://github.com/ethlete-io/ethdk/commit/113aca5244e4cb61602a3e86950c538d82fe85d3) Thanks [@TomTomB](https://github.com/TomTomB)! - Do not update a query by entity if keys dont match

## 2.7.1

### Patch Changes

- [`9e9c073`](https://github.com/ethlete-io/ethdk/commit/9e9c073e7c32d408530657f32e11ed1a26b16425) Thanks [@TomTomB](https://github.com/TomTomB)! - Remove auto refresh logic from infinity query

## 2.7.0

### Minor Changes

- [`2e8a912`](https://github.com/ethlete-io/ethdk/commit/2e8a9122e82fdb812f11570fc112b0c6c774c013) Thanks [@TomTomB](https://github.com/TomTomB)! - Add support for nested objects inside query params

### Patch Changes

- [`07493d0`](https://github.com/ethlete-io/ethdk/commit/07493d03827c3f004c9e4446bf4ef0fd43540ac9) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix logic for updating query entities

## 2.6.0

### Minor Changes

- [`924a187`](https://github.com/ethlete-io/ethdk/commit/924a1876be04ac1112d0557a9d5f4753908c9e9e) Thanks [@TomTomB](https://github.com/TomTomB)! - Add support for query entity stores inside infinity queries

- [`d3765b7`](https://github.com/ethlete-io/ethdk/commit/d3765b75d59fc218f9aa03feb2398adb1fc4a7dd) Thanks [@TomTomB](https://github.com/TomTomB)! - Add query entity store to share responses between queries

## 2.5.4

### Patch Changes

- [`274a884`](https://github.com/ethlete-io/ethdk/commit/274a8842e30f9f94074187295602bc9a9376dc43) Thanks [@TomTomB](https://github.com/TomTomB)! - Only set auth cookie if option is enabled in BearerAuthProvider

## 2.5.3

### Patch Changes

- [`50e5ebb`](https://github.com/ethlete-io/ethdk/commit/50e5ebb287beb9c3287b4a56cc27d3b679ef2fc5) Thanks [@TomTomB](https://github.com/TomTomB)! - Dont debounce query form value updates triggered by methods from within QueryForm class

- [`34151d1`](https://github.com/ethlete-io/ethdk/commit/34151d177053484786d509c401cb102e27867360) Thanks [@TomTomB](https://github.com/TomTomB)! - Dont run the next polling request if the current one is still in a loading state

## 2.5.2

### Patch Changes

- [`9713ae1`](https://github.com/ethlete-io/ethdk/commit/9713ae1df223a735db2aaa87300738e4680614d6) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix gql method header not getting set correctly if only a default option is provided inside the query client

## 2.5.1

### Patch Changes

- [`39f82fb`](https://github.com/ethlete-io/ethdk/commit/39f82fb2bb6d24889509fc54984c3ba59b2d14be) Thanks [@TomTomB](https://github.com/TomTomB)! - Dont auto exec a query inside prepare if its expired

## 2.5.0

### Minor Changes

- [`088e0ea`](https://github.com/ethlete-io/ethdk/commit/088e0eaf63ab03547b50b1a981aa770564b07a47) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to query client to set a default value for gql `transferVia` option

## 2.4.0

### Minor Changes

- [`7085907`](https://github.com/ethlete-io/ethdk/commit/7085907686f2f334343e9a0c64c7f44e49ad0459) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow gql calls to be send via GET

### Patch Changes

- [`7085907`](https://github.com/ethlete-io/ethdk/commit/7085907686f2f334343e9a0c64c7f44e49ad0459) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix polling breaking if the observable gets completed via take until operator

## 2.3.0

### Minor Changes

- [`ae9513d`](https://github.com/ethlete-io/ethdk/commit/ae9513df590ba576e37d1d084ddd8c794a2d46f3) Thanks [@TomTomB](https://github.com/TomTomB)! - Add utils to detect query state auto refresh events

- [`166f0cb`](https://github.com/ethlete-io/ethdk/commit/166f0cb368738282520dbe5df1804bb1263ff0ac) Thanks [@TomTomB](https://github.com/TomTomB)! - Add util to cast query creator types

### Patch Changes

- [`f090bfa`](https://github.com/ethlete-io/ethdk/commit/f090bfab99481d1bdbcc07cb06943386fb6cb074) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix infinity query instance typings

- [`d607a9c`](https://github.com/ethlete-io/ethdk/commit/d607a9c778839df28871c79219a66fdc20605c7b) Thanks [@TomTomB](https://github.com/TomTomB)! - Debounce smart polling and auto refresh on window focus

## 2.2.0

### Minor Changes

- [`233899b`](https://github.com/ethlete-io/ethdk/commit/233899be8d4798cdc0f1bc117fd4ebc2f3bc61d3) Thanks [@TomTomB](https://github.com/TomTomB)! - Retry failed queries if possible and provide api to customize the retry fn

## 2.1.1

### Patch Changes

- [`de7545f`](https://github.com/ethlete-io/ethdk/commit/de7545f5b2935e8d1721810291ac22ed0dc78928) Thanks [@TomTomB](https://github.com/TomTomB)! - Dont ignore max age if age is not send

## 2.1.0

### Minor Changes

- [`0be7785`](https://github.com/ethlete-io/ethdk/commit/0be77857c9628704a6a89eebfa7046c0093411c2) Thanks [@TomTomB](https://github.com/TomTomB)! - Smart polling and auto refresh on window focus

- [`804b664`](https://github.com/ethlete-io/ethdk/commit/804b6648dc6a2c005c1a67d63dd1d86c9737a487) Thanks [@TomTomB](https://github.com/TomTomB)! - Auto reset infinity query if query gets auto refreshed

### Patch Changes

- [`804b664`](https://github.com/ethlete-io/ethdk/commit/804b6648dc6a2c005c1a67d63dd1d86c9737a487) Thanks [@TomTomB](https://github.com/TomTomB)! - Auto load the first page after an infinity query gets reset

## 2.0.0

### Major Changes

- [`2c224de`](https://github.com/ethlete-io/ethdk/commit/2c224de02972e80b53c02cc6e68e9db450c6ef7f) Thanks [@TomTomB](https://github.com/TomTomB)! - Add functionality to auto refresh queries that can be cached, if their query client's default headers get updated.

  `QueryClient.setDefaultHeaders()` now accepts a configuration object instead of a headers map.

  Before:

  ```ts
  QueryClient.setDefaultHeaders({ 'X-My-Header': 'Some Value' });
  ```

  After:

  ```ts
  QueryClient.setDefaultHeaders({ headers: { 'X-My-Header': 'Some Value' } });
  ```

## 1.0.1

### Patch Changes

- [#482](https://github.com/ethlete-io/ethdk/pull/482) [`9ee061c`](https://github.com/ethlete-io/ethdk/commit/9ee061cf527fc27aecf5769388d794b3d849c671) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix content type for gql queries

## 1.0.0

### Major Changes

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`44ac6e6`](https://github.com/ethlete-io/ethdk/commit/44ac6e621c9b2c2e02b45f7abc2c1b3111604d56) Thanks [@TomTomB](https://github.com/TomTomB)! - Initial stable release

### Minor Changes

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`07f1299`](https://github.com/ethlete-io/ethdk/commit/07f12998d921e69ff51fed4b0dfd5514842e8e12) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to set default headers in query client

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`b8199f0`](https://github.com/ethlete-io/ethdk/commit/b8199f0534c466d2f022a6ba754c55818aa7b863) Thanks [@TomTomB](https://github.com/TomTomB)! - Support sending refresh token via query param

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`79c6748`](https://github.com/ethlete-io/ethdk/commit/79c6748695d669ac095e1411f76da2d03a12c3ec) Thanks [@nziermann](https://github.com/nziermann)! - Use query creator inside bearer auth provider

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`7dbbde9`](https://github.com/ethlete-io/ethdk/commit/7dbbde9617936ae95993cb9197430be73a5b6f2e) Thanks [@nziermann](https://github.com/nziermann)! - Add switchQueryCollectionState util

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`e27ab4a`](https://github.com/ethlete-io/ethdk/commit/e27ab4ae937be25f6e11d736cd6e3e82dab0aac1) Thanks [@nziermann](https://github.com/nziermann)! - Add option to toggle auth cookie saving

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`642273d`](https://github.com/ethlete-io/ethdk/commit/642273d483e5bc49bd2cbca33ebf51aefe757c8f) Thanks [@nziermann](https://github.com/nziermann)! - Add QueryCollections

- [#135](https://github.com/ethlete-io/ethdk/pull/135) [`8f303dd`](https://github.com/ethlete-io/ethdk/commit/8f303dd8764358cb21525f198bf1bb2aee5eb504) Thanks [@TomTomB](https://github.com/TomTomB)! - Initial release of query package

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`1cef898`](https://github.com/ethlete-io/ethdk/commit/1cef898de339aeea3f748b5e4daa289a89021b2e) Thanks [@nziermann](https://github.com/nziermann)! - Allow setting a cookie for bearer auth provider

- [#433](https://github.com/ethlete-io/ethdk/pull/433) [`6f44f18`](https://github.com/ethlete-io/ethdk/commit/6f44f18105223c60736baa0dc025cab4f64b90ff) Thanks [@nziermann](https://github.com/nziermann)! - Use XHR instead of fetch to support progress events

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`0189154`](https://github.com/ethlete-io/ethdk/commit/0189154fd09edf99ee50425e5e2abc821f474f63) Thanks [@TomTomB](https://github.com/TomTomB)! - Add additional rxjs query utils

- [#469](https://github.com/ethlete-io/ethdk/pull/469) [`8997ebc`](https://github.com/ethlete-io/ethdk/commit/8997ebc2ebf17fa1dbc1736ed03abbb31f11e284) Thanks [@nziermann](https://github.com/nziermann)! - Allow setting a parent query client to share state

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`24bd842`](https://github.com/ethlete-io/ethdk/commit/24bd8423017f22c9ef77e23aa520ca50a3ebfaa9) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to parse query form value to query param string and add utils for handling this case with sort controls

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`f3ae592`](https://github.com/ethlete-io/ethdk/commit/f3ae592715d82aab5ba73d5e531c92ecd63a654f) Thanks [@TomTomB](https://github.com/TomTomB)! - Add useResultIn property to query prepare function

### Patch Changes

- [#446](https://github.com/ethlete-io/ethdk/pull/446) [`55e5ce0`](https://github.com/ethlete-io/ethdk/commit/55e5ce0ab57e6af238b48145e8e0d0c088b51583) Thanks [@nziermann](https://github.com/nziermann)! - Fix request error typings

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`97cca42`](https://github.com/ethlete-io/ethdk/commit/97cca42651cff2e724fd8bf44f1f8fe59b5e1775) Thanks [@TomTomB](https://github.com/TomTomB)! - Check content type before using resp.json

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`2ebeec4`](https://github.com/ethlete-io/ethdk/commit/2ebeec4f6af02aa12db97e12156b396d20904584) Thanks [@nziermann](https://github.com/nziermann)! - Minor enhancements inside bearer auth provider

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`96ac0f7`](https://github.com/ethlete-io/ethdk/commit/96ac0f732ef98a14c271fd74881199008259c9f4) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose infinity query data inside directive as observable

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`bb84d96`](https://github.com/ethlete-io/ethdk/commit/bb84d96f1e895bc68a3bfb484daa4aea6dc8b2d0) Thanks [@TomTomB](https://github.com/TomTomB)! - Cleanup infinity query diective context on config change

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`e72926b`](https://github.com/ethlete-io/ethdk/commit/e72926bb0f72bc2fa52f58d73fddc6897dbdb8c5) Thanks [@nziermann](https://github.com/nziermann)! - Do not set the form data header automatically

- [#446](https://github.com/ethlete-io/ethdk/pull/446) [`44a3a4d`](https://github.com/ethlete-io/ethdk/commit/44a3a4d40f1aac95bd6599574a2b94d2dc64ab84) Thanks [@nziermann](https://github.com/nziermann)! - Dont trie to load pages greater than total pages in infinity query and raise an error instead

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`464addd`](https://github.com/ethlete-io/ethdk/commit/464adddc40be75e60b9102a76822c9aeecf4e7f8) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option for refresh attemmpts

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`8a65dfd`](https://github.com/ethlete-io/ethdk/commit/8a65dfd3a4d9a8e1eb8fa723c540c2070dd4813a) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix bearer auto refresh only working 1 time

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`93b349d`](https://github.com/ethlete-io/ethdk/commit/93b349dc0329ab8829e5566866f07a2c8b967928) Thanks [@TomTomB](https://github.com/TomTomB)! - Only freeze actual response objects

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`799bd27`](https://github.com/ethlete-io/ethdk/commit/799bd2702a36536ac2a8306be93ee91e32934679) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow null to be passed into fulterSuccess and filterFailure

- [#446](https://github.com/ethlete-io/ethdk/pull/446) [`46db6e3`](https://github.com/ethlete-io/ethdk/commit/46db6e3694b2eeda837b77d836cbeeed72f9768d) Thanks [@nziermann](https://github.com/nziermann)! - Fix the content type header getting set to text/plain even if it is json

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`24bd842`](https://github.com/ethlete-io/ethdk/commit/24bd8423017f22c9ef77e23aa520ca50a3ebfaa9) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix query form change event getting triggered twice for each change

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`a951b6e`](https://github.com/ethlete-io/ethdk/commit/a951b6e9ffd80fd2ad2a546d39fbcef7fcee96cf) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing exportAs to infinityQuery directive

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`8407fb2`](https://github.com/ethlete-io/ethdk/commit/8407fb25560e7c835deda0371fc68187760b19c4) Thanks [@TomTomB](https://github.com/TomTomB)! - Try to parse error fetch response as json before defaulting to plain text

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`1327af1`](https://github.com/ethlete-io/ethdk/commit/1327af13c721f8fe26d53bd12abd17e93d62bee5) Thanks [@TomTomB](https://github.com/TomTomB)! - Dependency updates

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`0ce1f51`](https://github.com/ethlete-io/ethdk/commit/0ce1f51b0ffe8b69f2774d283bab8fa3b3d10c91) Thanks [@nziermann](https://github.com/nziermann)! - Use faster versions of cloning and comparing objects

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`11c1d1a`](https://github.com/ethlete-io/ethdk/commit/11c1d1a972d8d2b12dc9709b593952d27485502f) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix content type guessing using the wrong body var

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`5dcfe0e`](https://github.com/ethlete-io/ethdk/commit/5dcfe0eef2d0dc6a1d5404787d3f87dff3d6072e) Thanks [@TomTomB](https://github.com/TomTomB)! - Append request init and route to request error object

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`ef05e84`](https://github.com/ethlete-io/ethdk/commit/ef05e84e96c97f7c2c8462246ca33b822f61381d) Thanks [@nziermann](https://github.com/nziermann)! - Fix FormData query body getting parsed as json

## 0.1.0-next.26

### Minor Changes

- [#469](https://github.com/ethlete-io/ethdk/pull/469) [`8997ebc`](https://github.com/ethlete-io/ethdk/commit/8997ebc2ebf17fa1dbc1736ed03abbb31f11e284) Thanks [@nziermann](https://github.com/nziermann)! - Allow setting a parent query client to share state

## 0.1.0-next.25

### Patch Changes

- [`55e5ce0`](https://github.com/ethlete-io/ethdk/commit/55e5ce0ab57e6af238b48145e8e0d0c088b51583) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix request error typings

## 0.1.0-next.24

### Patch Changes

- [`44a3a4d`](https://github.com/ethlete-io/ethdk/commit/44a3a4d40f1aac95bd6599574a2b94d2dc64ab84) Thanks [@TomTomB](https://github.com/TomTomB)! - Dont trie to load pages greater than total pages in infinity query and raise an error instead

## 0.1.0-next.23

### Patch Changes

- [`46db6e3`](https://github.com/ethlete-io/ethdk/commit/46db6e3694b2eeda837b77d836cbeeed72f9768d) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix the content type header getting set to text/plain even if it is json

## 0.1.0-next.22

### Minor Changes

- [`6f44f18`](https://github.com/ethlete-io/ethdk/commit/6f44f18105223c60736baa0dc025cab4f64b90ff) Thanks [@TomTomB](https://github.com/TomTomB)! - Use XHR instead of fetch to support progress events

## 0.1.0-next.21

### Patch Changes

- [`0ce1f51`](https://github.com/ethlete-io/ethdk/commit/0ce1f51b0ffe8b69f2774d283bab8fa3b3d10c91) Thanks [@TomTomB](https://github.com/TomTomB)! - Use faster versions of cloning and comparing objects

## 0.1.0-next.20

### Minor Changes

- [`7dbbde9`](https://github.com/ethlete-io/ethdk/commit/7dbbde9617936ae95993cb9197430be73a5b6f2e) Thanks [@TomTomB](https://github.com/TomTomB)! - Add switchQueryCollectionState util

## 0.1.0-next.19

### Minor Changes

- [`e27ab4a`](https://github.com/ethlete-io/ethdk/commit/e27ab4ae937be25f6e11d736cd6e3e82dab0aac1) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to toggle auth cookie saving

## 0.1.0-next.18

### Patch Changes

- [`2ebeec4`](https://github.com/ethlete-io/ethdk/commit/2ebeec4f6af02aa12db97e12156b396d20904584) Thanks [@TomTomB](https://github.com/TomTomB)! - Minor enhancements inside bearer auth provider

## 0.1.0-next.17

### Minor Changes

- [`79c6748`](https://github.com/ethlete-io/ethdk/commit/79c6748695d669ac095e1411f76da2d03a12c3ec) Thanks [@TomTomB](https://github.com/TomTomB)! - Use query creator inside bearer auth provider

## 0.1.0-next.16

### Minor Changes

- [`1cef898`](https://github.com/ethlete-io/ethdk/commit/1cef898de339aeea3f748b5e4daa289a89021b2e) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow setting a cookie for bearer auth provider

## 0.1.0-next.15

### Patch Changes

- [`e72926b`](https://github.com/ethlete-io/ethdk/commit/e72926bb0f72bc2fa52f58d73fddc6897dbdb8c5) Thanks [@TomTomB](https://github.com/TomTomB)! - Do not set the form data header automatically

## 0.1.0-next.14

### Patch Changes

- [`ef05e84`](https://github.com/ethlete-io/ethdk/commit/ef05e84e96c97f7c2c8462246ca33b822f61381d) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix FormData query body getting parsed as json

## 0.1.0-next.13

### Minor Changes

- [#303](https://github.com/ethlete-io/ethdk/pull/303) [`642273d`](https://github.com/ethlete-io/ethdk/commit/642273d483e5bc49bd2cbca33ebf51aefe757c8f) Thanks [@renovate](https://github.com/apps/renovate)! - Add QueryCollections

## 0.1.0-next.12

### Patch Changes

- [`464addd`](https://github.com/ethlete-io/ethdk/commit/464adddc40be75e60b9102a76822c9aeecf4e7f8) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option for refresh attemmpts

- [`8a65dfd`](https://github.com/ethlete-io/ethdk/commit/8a65dfd3a4d9a8e1eb8fa723c540c2070dd4813a) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix bearer auto refresh only working 1 time

## 0.1.0-next.11

### Minor Changes

- [#193](https://github.com/ethlete-io/ethdk/pull/193) [`b8199f0`](https://github.com/ethlete-io/ethdk/commit/b8199f0534c466d2f022a6ba754c55818aa7b863) Thanks [@renovate](https://github.com/apps/renovate)! - Support sending refresh token via query param

- [#193](https://github.com/ethlete-io/ethdk/pull/193) [`f3ae592`](https://github.com/ethlete-io/ethdk/commit/f3ae592715d82aab5ba73d5e531c92ecd63a654f) Thanks [@renovate](https://github.com/apps/renovate)! - Add useResultIn property to query prepare function

### Patch Changes

- [`1327af1`](https://github.com/ethlete-io/ethdk/commit/1327af13c721f8fe26d53bd12abd17e93d62bee5) Thanks [@TomTomB](https://github.com/TomTomB)! - Dependency updates

## 0.1.0-next.10

### Minor Changes

- [`0189154`](https://github.com/ethlete-io/ethdk/commit/0189154fd09edf99ee50425e5e2abc821f474f63) Thanks [@TomTomB](https://github.com/TomTomB)! - Add additional rxjs query utils

## 0.1.0-next.9

### Patch Changes

- [`799bd27`](https://github.com/ethlete-io/ethdk/commit/799bd2702a36536ac2a8306be93ee91e32934679) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow null to be passed into fulterSuccess and filterFailure

## 0.1.0-next.8

### Patch Changes

- [#193](https://github.com/ethlete-io/ethdk/pull/193) [`8407fb2`](https://github.com/ethlete-io/ethdk/commit/8407fb25560e7c835deda0371fc68187760b19c4) Thanks [@renovate](https://github.com/apps/renovate)! - Try to parse error fetch response as json before defaulting to plain text

## 0.1.0-next.7

### Patch Changes

- [`97cca42`](https://github.com/ethlete-io/ethdk/commit/97cca42651cff2e724fd8bf44f1f8fe59b5e1775) Thanks [@TomTomB](https://github.com/TomTomB)! - Check content type before using resp.json

## 0.1.0-next.6

### Patch Changes

- [`93b349d`](https://github.com/ethlete-io/ethdk/commit/93b349dc0329ab8829e5566866f07a2c8b967928) Thanks [@TomTomB](https://github.com/TomTomB)! - Only freeze actual response objects

## 0.1.0-next.5

### Patch Changes

- [#185](https://github.com/ethlete-io/ethdk/pull/185) [`bb84d96`](https://github.com/ethlete-io/ethdk/commit/bb84d96f1e895bc68a3bfb484daa4aea6dc8b2d0) Thanks [@github-actions](https://github.com/apps/github-actions)! - Cleanup infinity query diective context on config change

- [`a951b6e`](https://github.com/ethlete-io/ethdk/commit/a951b6e9ffd80fd2ad2a546d39fbcef7fcee96cf) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing exportAs to infinityQuery directive

## 0.1.0-next.4

### Patch Changes

- [`96ac0f7`](https://github.com/ethlete-io/ethdk/commit/96ac0f732ef98a14c271fd74881199008259c9f4) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose infinity query data inside directive as observable

## 0.1.0-next.3

### Minor Changes

- [`24bd842`](https://github.com/ethlete-io/ethdk/commit/24bd8423017f22c9ef77e23aa520ca50a3ebfaa9) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to parse query form value to query param string and add utils for handling this case with sort controls

### Patch Changes

- [`24bd842`](https://github.com/ethlete-io/ethdk/commit/24bd8423017f22c9ef77e23aa520ca50a3ebfaa9) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix query form change event getting triggered twice for each change

## 0.1.0-next.2

### Patch Changes

- [`5dcfe0e`](https://github.com/ethlete-io/ethdk/commit/5dcfe0eef2d0dc6a1d5404787d3f87dff3d6072e) Thanks [@TomTomB](https://github.com/TomTomB)! - Append request init and route to request error object

## 0.1.0-next.1

### Patch Changes

- [`11c1d1a`](https://github.com/ethlete-io/ethdk/commit/11c1d1a972d8d2b12dc9709b593952d27485502f) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix content type guessing using the wrong body var

## 0.1.0-next.0

### Minor Changes

- [#135](https://github.com/ethlete-io/ethdk/pull/135) [`8f303dd`](https://github.com/ethlete-io/ethdk/commit/8f303dd8764358cb21525f198bf1bb2aee5eb504) Thanks [@TomTomB](https://github.com/TomTomB)! - Initial release of query package
