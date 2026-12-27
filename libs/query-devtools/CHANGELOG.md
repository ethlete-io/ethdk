# Changelog

## 1.0.0-next.23

### Patch Changes

- - Date range inputs: half-typed masked text survives a form write of the same range.
  - Scheduler edit surface: a refetched `appointment` no longer discards the draft.
  - Query devtools: unfolded older runs stay open.

## 1.0.0-next.22

### Patch Changes

- Accent-coloured text in the panel, such as route params and the Execute button, is readable on a light surface with a bright brand colour.
- The client picker of the Queries and Timeline tabs keeps showing the picked client after a tab switch or a reload, so the filter can be cleared again.
- On a phone, the query list of the docked panel shows its rows again. The filter bar covered all of them, so no query could be opened by touch.
- The card of a paged stack in the Stacks tab shows an error chip when a page failed, as the card of a plain stack does.

## 1.0.0-next.21

### Patch Changes

- Raise the `@ethlete/core` peer range to `^5.0.0-next.80`. The old `^5.0.0-beta.11` let a fresh install pair the package with a core from before the surface API it imports.

## 1.0.0-next.20

### Patch Changes

- Component styles read `--et-surface-tint` and `--et-surface-control-text*` instead of `--et-surface-interaction*`; inactive tabs take their hover, focus, pressed and disabled colour from the control-text ladder.
- The interactive colour and surface styles, the favicon dot and the deprecated `provideColorThemes` read and write the new theme token names (`--et-tone-*`, `--et-surface-*` colours).

## 1.0.0-next.19

### Minor Changes

- SDK component styles now sit in `@layer components.sdk`, so an app rule in `@layer components` overrides them; `et update` leaves a task to check those rules.

## 1.0.0-next.18

### Minor Changes

- `provideQueryDevtools({ ui: () => import('@ethlete/query-devtools/lazy') })` mounts the devtools once the app has rendered, with no template tag. `@ethlete/query-devtools/lazy` exports `mountQueryDevtools`.

## 1.0.0-next.17

### Patch Changes

- The devtools panel, toggle and pills hide under `navigator.webdriver`. Set `provideQueryDevtools({ showInAutomation: true })` to keep them.
- The toggle entry point no longer imports the `@ethlete/components` barrel, so the lazy shell adds no components code to the initial bundle of an application.

## 1.0.0-next.16

### Minor Changes

- A parked `withArgs` query now shows as parked, closing the panel turns Inspect off, open and close move focus, and a failed lazy panel load offers a page reload.

## 1.0.0-next.15

### Major Changes

- `@ethlete/query-devtools` exports only `QueryDevtoolsComponent`, `QUERY_DEVTOOLS_IMPORTS` and `QUERY_DEVTOOLS_VERSION`, no longer peer-depends on `@ethlete/types`, and warns once in dev mode when `provideQueryDevtools()` is missing.

### Patch Changes

- Peer dependencies are ranges (`^22.1.0` for Angular, `^7.8.0` for RxJS, ...) instead of the workspace's exact versions.
- The panel reads the query system through `@ethlete/query/devtools-contract`.
- Holding `Ctrl/Cmd + Alt + Q` now toggles the devtools once instead of flickering the panel open and closed on every key repeat.
- The override menus' error text takes its color from the surface of the menu panel.
- The published typings no longer contain `@internal` members; the toggle entry point's view-state helpers are exported with a `ɵ` prefix.
- Add `invalidates` to mutation creators and `tags` to read creators, plus `invalidateQueries({ tag })`, so a mutation declares what it makes stale.
- Breaking: `ResizeMoveEvent` `dx`/`dy` are now `totalDx`/`totalDy`, and `resizeEnded` emits the final `ResizeMoveEvent` instead of `void`.

## 1.0.0-next.14

### Patch Changes

- Stop the `Ctrl/Cmd + Alt + Q` shortcut from firing on AltGr + Q, which types `@` on a German Windows layout.
- Drop `@analogjs/vitest-angular` and `@angular/compiler` from the peer dependencies; only the package's own tests used them.
- The devtools serialize a response body once for the stats and the event log, and an event row finds its query only when it renders.
- Escape keys, routes and control characters correctly in the JSONPath, diff, TypeScript, OpenAPI, YAML and Insomnia exports, and type repeated query keys as arrays.
- Unfold only the value explorer nodes that hold a search match, so searching a self-referential value no longer hangs the tab.
- Text on the panel's accent fills now follows the theme's `on-primary` colour instead of a fixed near-black.
- The About section and the Mocks tab copy through the panel's own clipboard helper, so they work on plain `http://` origins and in a pop-out too.
- Write `anyOf` for mixed array members in the OpenAPI export, and keep named schemas that are referenced deep inside another schema.
- Copy and paste through the pop-up's clipboard while the panel is popped out, instead of the unfocused host page's.
- The toggle shortcut works inside a pop-out, a hidden pop-out pauses its clock, pop-out listeners and blobs are released on dock-back, inspect mode keeps its clicks and Escape from the app, and a resize writes the view state once.
- Redact credential query and fragment parameters (`token`, `api_key`, `code`, signatures) from the URLs in the session export.
- Fix stale session ages, inputs that kept rejected values, folded runs staying open across queries, duplicate dropped-entry keys, socket errors shown as invalid JSON, lost focus after a fallback copy, and unvalidated custom API URLs.

## 1.0.0-next.13

### Patch Changes

- The pop-out window is styled without inline `style` attributes and keeps the nonce of every stylesheet it copies, so it works under a strict `style-src`.

## 1.0.0-next.12

### Patch Changes

- Outside a development build the devtools session vault now defaults to `none`, so a plain login no longer leaves tokens in `sessionStorage`, and a vault left in either store is removed on load.
- Client `headers` and per-request `args.headers` accept a plain record as well as `HttpHeaders`, for secure queries too, so a client needs no `@angular/*` import to set a header.

## 1.0.0-next.11

### Minor Changes

- The Angular peer dependency moves from 22.0.7 to 22.1.6. Angular 22.0.x is affected by
  GHSA-hh8m-fm6v-7cvg, a sanitization bypass through directive host bindings, fixed in 22.1.0.

### Patch Changes

- The response diff now reports a changed `Blob`, `Date`, `Map` or `Set` instead of reading two
  of them as identical, and searching a folded slice no longer overflows on a cyclic value.
- The panel drops a client's Cache, Faults and Events entries once that client's injector is destroyed,
  instead of keeping them alive for as long as one of its queries has a tombstone.
- Query devtools exports stop carrying live credentials: a copied report slims its args, a session export omits auth-provider bodies and redacts credential-named keys, and an unchainable secure request drops its `Authorization`.
- `<et-query-devtools-lazy>` renders nothing without `provideQueryDevtools()` - no floating button, no
  shortcut, no panel download - and the now-public `isQueryDevtoolsEnabled()` is what it gates on.
- Devtools panel: the Settings client picker now narrows the Events tab, exports survive cyclic and non-JSON bodies, the `no auth` chip covers mocks with a query string, and copy confirmations reset again.
- The devtools session vault no longer uses `localStorage` outside a development build, so a deployed
  app can mount the panel without leaving tokens and credentials behind.

## 1.0.0-next.10

### Minor Changes

- [#3074](https://github.com/ethlete-io/ethdk/pull/3074) [`ee8e7d1`](https://github.com/ethlete-io/ethdk/commit/ee8e7d12b6ef06245f18df017c217d2bbe66e616) Thanks [@github-actions](https://github.com/apps/github-actions)! - The devtools session vault keeps one session per user on a backend that issues no `sub` claim, and
  the panel logs in as an account with the body keys that login needs.

### Patch Changes

- [#3074](https://github.com/ethlete-io/ethdk/pull/3074) [`bdaee24`](https://github.com/ethlete-io/ethdk/commit/bdaee24b127c7345f138bbad6dbc98bf2a8002dd) Thanks [@github-actions](https://github.com/apps/github-actions)! - The add-account row in the devtools auth tab stays on one line instead of breaking every part
  onto its own.

- [#3074](https://github.com/ethlete-io/ethdk/pull/3074) [`63201a5`](https://github.com/ethlete-io/ethdk/commit/63201a566d5577c7430293c839818b83784c2f5a) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: every action in the panel now reads as a button rather than plain text, text fields
  and buttons no longer look alike, and one focus ring covers the whole panel.

- [#3074](https://github.com/ethlete-io/ethdk/pull/3074) [`33b92cf`](https://github.com/ethlete-io/ethdk/commit/33b92cf1677b8b95619cc5bf4b021a3b6146c85c) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: the Auth tab no longer leaves a paragraph of empty space above the stored sessions.

## 1.0.0-next.9

### Minor Changes

- [`acc396a`](https://github.com/ethlete-io/ethdk/commit/acc396aa73313204fc09d54b083562cea5afb5b1) Thanks [@TomTomB](https://github.com/TomTomB)! - `provideQueryDevtools({ apiEnvs })` puts an API environment picker beside the floating toggle and on the Settings tab; a pick writes the app's own `localStorage` key and reloads. An env marked `production` makes the picker shout.

- [`d8fea59`](https://github.com/ethlete-io/ethdk/commit/d8fea594beb1094b0715ce24e308862d2ddd4f21) Thanks [@TomTomB](https://github.com/TomTomB)! - The devtools Auth tab now keeps every session you log in as and switches between them, logs in as an
  account declared through `provideQueryDevtools({ authAccounts })`, and can hold one tab's session
  apart from the rest.

## 1.0.0-next.8

### Patch Changes

- [#3069](https://github.com/ethlete-io/ethdk/pull/3069) [`0c324b0`](https://github.com/ethlete-io/ethdk/commit/0c324b0d765fb6a07ec9a5766638bd5b52006651) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: list a query's request headers in their own section, so a secure query's `Authorization` is readable however its args reached it.

- [#3069](https://github.com/ethlete-io/ethdk/pull/3069) [`55736ec`](https://github.com/ethlete-io/ethdk/commit/55736ec21189efa86fd107043579fc4c65e4452e) Thanks [@github-actions](https://github.com/apps/github-actions)! - Correct reactive state mutability declarations across Query, Contentful and Query Devtools.

## 1.0.0-next.7

### Patch Changes

- [`a9bf390`](https://github.com/ethlete-io/ethdk/commit/a9bf390952d78d436bd23d33c86b57369a990fce) Thanks [@TomTomB](https://github.com/TomTomB)! - Auth multi-tab sync: a tab the browser froze now gives the leadership up instead of holding it while it refreshes nothing, and a follower whose token goes stale takes the refresh over when the leader does not answer.

- [`1e66670`](https://github.com/ethlete-io/ethdk/commit/1e66670e66307402d5849545146d6ca4e445693f) Thanks [@TomTomB](https://github.com/TomTomB)! - A menu row that opens a submenu now renders its own chevron icon, so remove any manual arrow you put in its `<et-menu-item-shortcut>`. Size it with `--et-menu-item-submenu-icon-size` (`12px`).

## 1.0.0-next.6

### Patch Changes

- [#3067](https://github.com/ethlete-io/ethdk/pull/3067) [`e271c58`](https://github.com/ethlete-io/ethdk/commit/e271c58ffc395075a5c4496abf34b34568855276) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: the value explorer shows the headers a `headers` provider hands the request, instead of an `fn(headerProvider)` row.

## 1.0.0-next.5

### Patch Changes

- [`4044a00`](https://github.com/ethlete-io/ethdk/commit/4044a0007de55d25b5a697c6e4190e21d68d022f) Thanks [@TomTomB](https://github.com/TomTomB)! - - Notifications: a toast keeps one elevation, paints above overlays, and keeps out of every reserved viewport edge.
  - Query devtools: a side dock reserves the edge it covers.
  - `SurfaceContextTracker` drops `topType` / `topElevation`.

- [`3122607`](https://github.com/ethlete-io/ethdk/commit/3122607d1727844a2d987032f45ad631f678c2ca) Thanks [@TomTomB](https://github.com/TomTomB)! - Overlays and floating chrome now keep out of space a surface above the page reserved with `reserveOverlayViewportSpace()` - so a dialog, menu or toast is no longer stacked under the docked query devtools panel.

## 1.0.0-next.4

### Patch Changes

- [`5c1190a`](https://github.com/ethlete-io/ethdk/commit/5c1190ac76c244ff1c293b390dd599ed016d26de) Thanks [@TomTomB](https://github.com/TomTomB)! - Overlays: a press on a surface stacked above them no longer counts as an outside press, so working in the query devtools leaves an open dialog, sheet, menu, select or tooltip alone.

## 1.0.0-next.3

### Minor Changes

- [`398f7a2`](https://github.com/ethlete-io/ethdk/commit/398f7a22f2694cc5627a95cbd2e8d05cd084a03c) Thanks [@TomTomB](https://github.com/TomTomB)! - A Batches tab inspects a `createQueryBatch` run - progress, throughput, time remaining and every
  item's args and outcome - and the Queries list folds a run's items under one row.

- [`398f7a2`](https://github.com/ethlete-io/ethdk/commit/398f7a22f2694cc5627a95cbd2e8d05cd084a03c) Thanks [@TomTomB](https://github.com/TomTomB)! - Clicking an Events row opens its query in a drawer on the Events tab instead of jumping to Queries.
  Each drawer's selection now survives a reload.

### Patch Changes

- [`398f7a2`](https://github.com/ethlete-io/ethdk/commit/398f7a22f2694cc5627a95cbd2e8d05cd084a03c) Thanks [@TomTomB](https://github.com/TomTomB)! - Fixes the layout of a narrow panel: the Cache table scrolls in its own box, the Events base URL no
  longer wraps one character per line, and every drawer tab's divider resizes its panes.

- [#3061](https://github.com/ethlete-io/ethdk/pull/3061) [`7cd3da8`](https://github.com/ethlete-io/ethdk/commit/7cd3da8342d0d619f06154d4155cfafedbed28f4) Thanks [@github-actions](https://github.com/apps/github-actions)! - Overlays: `data-et-overlay-layer` (or a per-open `zIndex`) puts an overlay above the default stacking level, which is how the query devtools panel and its toggle now stay visible over an app's own modals and tooltips.

## 1.0.0-next.2

### Minor Changes

- [`890baea`](https://github.com/ethlete-io/ethdk/commit/890baea0b301288f2a9a41a68a795e47181a7cdb) Thanks [@TomTomB](https://github.com/TomTomB)! - Query devtools: a docked panel now takes its room out of the page instead of covering it, so a long page still scrolls to its last row. Toggle it in the layout menu.

- [#3058](https://github.com/ethlete-io/ethdk/pull/3058) [`b6c106e`](https://github.com/ethlete-io/ethdk/commit/b6c106e17d8925fd881eb94974782e94ae03686d) Thanks [@github-actions](https://github.com/apps/github-actions)! - The Mocks tab seeds a body in a placeholder, realistic or stress value style, and `provideQueryDevtools({ schema })` takes one API description per query client.

### Patch Changes

- [#3058](https://github.com/ethlete-io/ethdk/pull/3058) [`d3e7a0b`](https://github.com/ethlete-io/ethdk/commit/d3e7a0bae48081d5eefc2f76ccd77ccae9c2e284) Thanks [@github-actions](https://github.com/apps/github-actions)! - The Mocks tab's mock form now keeps a bounded width instead of stretching to the panel, and each seed picker sits next to the button that acts on it.

## 1.0.0-next.1

### Minor Changes

- [#3057](https://github.com/ethlete-io/ethdk/pull/3057) [`bb78b37`](https://github.com/ethlete-io/ethdk/commit/bb78b3725ec66ff98bcbd9e2e8d90e190173ecca) Thanks [@github-actions](https://github.com/apps/github-actions)! - Query devtools: a **Locks** tab listing every Web Lock held across the origin - the auth and polling elections decoded, how many tabs are in each, and where this tab stands.

## 1.0.0-next.0

### Major Changes

- [#3055](https://github.com/ethlete-io/ethdk/pull/3055) [`7245dc7`](https://github.com/ethlete-io/ethdk/commit/7245dc788ddab057e39b8ac8aeb1e7c019baa2dc) Thanks [@github-actions](https://github.com/apps/github-actions)! - The devtools panel moved out of `@ethlete/components` into its own package, `@ethlete/query-devtools`, where `<et-query-devtools-lazy>` loads it on first open instead of shipping it - 125 kB gz an application no longer pays.

### Patch Changes

- [#3055](https://github.com/ethlete-io/ethdk/pull/3055) [`bbb294f`](https://github.com/ethlete-io/ethdk/commit/bbb294fd9d99d8f7d0ab0036af819fb734d0e136) Thanks [@github-actions](https://github.com/apps/github-actions)! - Mark `@analogjs/vitest-angular` an optional peer dependency, so installing the devtools no longer
  asks consumers for a test runner the package only needs to run its own specs.
