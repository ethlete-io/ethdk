# @ethlete/cdk

## 5.0.0-next.77

### Patch Changes

- Stop the `migrate-from-cdk` report from listing classes that `@ethlete/core` styles as unknown.

## 5.0.0-next.76

### Patch Changes

- The `migrate-from-cdk` generator now knows the `et-line-chart-point-halo` and `et-overlay-runtime-root` classes of `@ethlete/components`.
- `et-scrollable`: Tab reaches an overflowing track without focusable children in Safari too, with a focus ring. What a dialog focuses on open is unchanged.

## 5.0.0-next.75

### Patch Changes

- The `migrate-from-cdk` generator now knows the `et-paged-query-trigger` class of `@ethlete/components`.

## 5.0.0-next.74

### Patch Changes

- Raise the `@ethlete/core` peer range to `^5.0.0-next.80`. The old `^5.0.0-beta.11` let a fresh install pair the package with a core from before the surface API it imports.

## 5.0.0-next.73

### Patch Changes

- Priority pictures avoid an extra image request before the browser applies the configured sizes.

## 5.0.0-next.72

### Patch Changes

- `migrate-from-cdk` knows the new `et-stream-consent-actions` class of `@ethlete/components`.

## 5.0.0-next.71

### Patch Changes

- The overlay scroll blocker no longer restores the old scroll position on close when the page navigated to another path while it was locked.

## 5.0.0-next.70

### Patch Changes

- migrate-from-cdk: The class list knows the bracket busy bar class

## 5.0.0-next.69

### Patch Changes

- The line into a bracket match fed by two matches is drawn once, so it no longer looks brighter or flickers on journey highlight.
- The `migrate-from-cdk` generator knows the `et-bracket-host--motion` class of `@ethlete/components`.

## 5.0.0-next.68

### Patch Changes

- migrate-from-cdk: The class list knows the bracket skeleton classes and drops the removed overlay router transition--none class
- Prevent overlay page and header flicker on iOS browser back and forward swipes.

## 5.0.0-next.67

### Patch Changes

- `migrate-from-cdk` knows the `et-scrollable--placeholder` class of `@ethlete/components`.
- The migrate-from-cdk generator knows the components class `et-overlay-runtime-entry`.
- Add `et-scrollable-placeholder` for static skeleton tracks and document its use in the CDK migration map.

## 5.0.0-next.66

### Patch Changes

- An overlay router shows the destination route at once when the browser already animated a Back or Forward gesture between two of its routes, so Safari no longer flashes a frame of the old route.
- An open accordion or collapse inside a parent with `visibility: hidden` stays hidden instead of showing through.

## 5.0.0-next.65

### Patch Changes

- The overlay scroll lock reserves the scrollbar gutter only when the page shows a classic scrollbar, so a modal overlay no longer narrows the viewport on pages without one.
- Masked horizontal scrollables no longer go blank on iOS Safari when a modal overlay closes.

## 5.0.0-next.64

### Patch Changes

- Hide history-backed overlays immediately when a browser-animated Back or Forward gesture dismisses them, preventing a flash after an iOS swipe-back.

## 5.0.0-next.63

### Patch Changes

- Keep the scrollable’s edge fade and arrow off during elastic overscroll on Safari.
- A drag-to-dismiss swipe that can scroll a container under the pointer (a tab bar) scrolls it and no longer closes the sheet.
- Overlay routers skip their slide and close animations when the browser has already animated a history navigation.
- Scrollable masks show on every edge that can still scroll, also when no item is cut off. `--et-scrollable-mask-start-size` and `--et-scrollable-mask-end-size` size one side; `0px` turns it off.
- Overlays opened during a user gesture focus an available initial text field immediately so iOS Safari can open the keyboard.
- The migrate-from-cdk class list knows the new `et-overlay-focus-before-enter` class of the components overlay.

## 5.0.0-next.62

### Patch Changes

- The migrate-from-cdk generator lists `et-scrollable--sticky-corner-buttons` and `et-scrollable-buttons--corner` among the components classes.

## 5.0.0-next.61

### Patch Changes

- Fix footerless overlays: the last row of a scrolled body now keeps the block padding at the end instead of sitting on the pane edge.

## 5.0.0-next.60

### Patch Changes

- The migrate-from-cdk generator lists `et-pagination-arrow` among the components classes.

## 5.0.0-next.59

### Major Changes

- The carousel dots read the new tone tokens (`--et-tone-fill-*`) instead of `--et-color-primary*`.

### Patch Changes

- The cdk migration's list of components classes no longer includes `et-color-interactive-container`.

## 5.0.0-next.58

### Patch Changes

- The cdk migration class list knows `et-floating-panel` and `et-overlay--date-picker`.

## 5.0.0-next.57

### Patch Changes

- The cdk migration's list of components classes includes `et-color-interactive-container`.

## 5.0.0-next.56

### Patch Changes

- The migrate-from-cdk class list includes the match scoreline and match time classes added to `@ethlete/components`.

## 5.0.0-next.55

### Patch Changes

- The cdk migration lists the `et-scrollable--inline-buttons` class of the components scrollable.

## 5.0.0-next.54

### Patch Changes

- The cdk migration knows the et-segmented-button-group-scrollable class from components.

## 5.0.0-next.53

### Patch Changes

- Stop the single combobox from emitting an empty `filterChange` before the label of a set value when its options load after the filter debounce.

## 5.0.0-next.52

### Patch Changes

- List `et-nav-tabs__scrollable` among the components classes the cdk migration knows, and cover the progress steps `align` input in a scenario.

## 5.0.0-next.51

### Patch Changes

- List `et-alert-dialog-slot` among the components classes the cdk migration knows.
- List `et-dropzone-crop-step` among the components classes the cdk migration knows.
- The legacy `et-label` now generates ids with an `et-cdk-label-` prefix, so a page that renders it next to the `@ethlete/components` label no longer gets two elements with the same id.

## 5.0.0-next.50

### Minor Changes

- New bracket: support a third place match in single elimination (from 4.74.0), and keep its own column after the continue element.

### Patch Changes

- The migrate-from-cdk codemod now reports cdk table column directives, which render nothing inside `et-table`.
- Skeleton: add `--et-skeleton-color`, `--et-skeleton-highlight-color`, `--et-skeleton-display` and `--et-skeleton-direction`, keep a nested skeleton silent, and let a `shape="rect"` item keep its `aspect-ratio`.

## 5.0.0-next.49

### Patch Changes

- The cdk migration knows the new et-scrollable--masked class of the components scrollable.
- `migrate-from-cdk`: the components class list knows `et-standings-pick-ghost` and `et-tab-group__trigger--active`, and drops `et-standings-pick-handle`.

## 5.0.0-next.48

### Patch Changes

- Apply a carousel `goTo()` called during the navigation lock once the lock ends instead of dropping it.
- Closing a query-param overlay no longer cancels a pending navigation that already drops its query param, such as a `routerLink` inside the overlay.

## 5.0.0-next.47

### Patch Changes

- The combobox no longer clears the text you typed when its first options arrive, so that text is still used as the filter.
- The `migrate-from-cdk` generator now knows the tab group classes of `@ethlete/components`.

## 5.0.0-next.46

### Patch Changes

- Overlay: while the overlay enters, a backdrop click closes it; the second click of a double-click does not, so a double-click on the trigger no longer opens and closes it at once.

## 5.0.0-next.45

### Patch Changes

- The combobox now closes on Escape pressed during its enter animation instead of ignoring it.
- The `@nx/devkit` peer range is now `>=23.0.0`, matching the Nx floor of the migration guide.
- Dialogs and selects now close on an Escape pressed during the enter animation instead of dropping it; the click that opens them still cannot close them.
- An auto-resized overlay, such as a menu, opened near the viewport bottom now flips to the top instead of staying squeezed below its trigger.
- The `to-v5` migration now renames `theme` and `altTheme` to `color` and `altColor` only on `et-button`, `et-fab`, `et-icon-button` and `et-text-button` hosts, not on app components with their own `theme` input.

## 5.0.0-next.44

### Patch Changes

- `etInput` now follows a `[formControl]` that switches to a new FormControl, so errors and the invalid state reflect the current control.
- Fix `etSort` ignoring a replaced `sortControl`, `sortByControl` or `sortDirectionControl`: it now watches the new control instead of the old one.

## 5.0.0-next.43

### Patch Changes

- Add the new `et-overlay--stacked` class to the list of components classes the cdk migration knows.
- Update all dependencies to their latest versions (Nx 24, Vitest 5, jsdom 30, ts-morph 28, @types/node 26 and others). The optional `@nx/devkit` peer dependency now requires `^24.0.0`, and the optional `ts-morph` peer of `@ethlete/core` requires `^28.0.0`.

## 5.0.0-next.42

### Patch Changes

- CDK migration: recognize the current component stylesheet classes, including custom notification content and spinner transitions.

## 5.0.0-next.41

### Patch Changes

- `BUTTON_IMPORTS` no longer pulls the whole menu into a bundle, and the migrate-from-cdk class list knows the new badge, spinner and PiP stage classes.

## 5.0.0-next.40

### Patch Changes

- `migrate-from-cdk` knows the `et-label-content` and `et-label-required-marker` classes of `@ethlete/components`.

## 5.0.0-next.39

### Patch Changes

- Keep a form control's value in `et-combobox` while async options load and when the loaded options do not contain it, instead of overwriting it with `null`.

## 5.0.0-next.38

### Minor Changes

- Peer dependencies are ranges (`^22.1.0` for Angular, `^7.8.0` for RxJS, ...) instead of the workspace's exact versions. The test-only `vite` and `@analogjs/vite-plugin-angular` peers are gone. `migrate-from-cdk` lists app stylesheet `.et-*` selectors that no `@ethlete/components` class matches.

### Patch Changes

- `et-accordion` no longer closes an accordion opened through `[isOpen]` when `isOpenByDefault` is false.
- Fix `et-breadcrumb` collapsing endlessly with few items, masonry `0` keys and narrow layouts, `et-picture` srcset base URLs, and tooltips staying open when `etTooltip` turns null.
- `createFormChangesTracker` and `createNavigationDismissChecker` report a form cleared to `null` as a change.
- `createFormChangesTracker().hasChanges` no longer reports the inverse, and both it and `createNavigationDismissChecker` now see a change to `''`, `0` or `false`.
- The `migrate-from-cdk` task file lists cdk form controls still bound through `formControl`, `formControlName` or `[formGroup]`, grouped by control, as needing signal forms first.
- Correct the migration map rows for `DATE_TIME_INPUT_FORMAT_TOKEN`, `provideDateTimeFormat`, the `DEFAULT_DATE_*` formats and `QueryButtonDirective`, and the documented defaults of `delayFocusTrap` and the toggletip `offset`.
- `paginate` handles a `NaN` or fractional `currentPage` and disables "previous" on a non-1 `firstPage`, and `TableDataSource` no longer sets the paginator to page `-1` when a filter matches nothing.
- `et-picture` keeps a srcset URL that contains a comma (such as a Cloudinary transform) intact when it applies the base URL or picks the fallback image.
- Name the hostDirective wrapper case and the injection context of `queryButtonSourceFromV2Query` in the `QueryButton*` migration notes.
- `et-query-error` shows the default message instead of throwing when an error response carries an empty violation or message list.
- The `et-query-error` retry button no longer submits a surrounding form.
- Page Up and Page Down in a cdk select or combobox move to the nearest enabled option when the first or last option is disabled.
- Keep a falsy option such as `0` or `''` selectable in the combobox, and stop `SelectionModel.getOptionByOffset` from overflowing the stack when it loops, gets no options, or meets only disabled options.
- A sort header without its own `disableClear` now falls back to `etSortDisableClear` and the `SORT_DEFAULT_OPTIONS` token instead of always allowing the cleared state.
- A destroyed sort header removes its screen-reader sort description from the document.
- Add `etQueryButton`, which shows a query's loading state and progress on any button, and `queryButtonSourceFromV2Query` for legacy queries; the cdk migration map now points the cdk query button at it.
- `AnimatedLifecycleDirective` gains a read-only `state` signal, and `state$` is now a read-only observable; read `state()` instead of `state$.value`.
- Breaking: spinner and progress bar are determinate while `value` is bound, replacing `determinate` and `indeterminate` (`et update` migrates templates); the progress bar takes `color`, and `LOADER_IMPORTS` is exported.
- Mark every migration with a `level`, so `et update` runs only the required ones.

## 5.0.0-next.37

### Patch Changes

- Combobox: pressing the clear button no longer blurs the input first, so a single click clears the value.

## 5.0.0-next.36

### Patch Changes

- `etIcon` reports an icon named after an `Object.prototype` member (e.g. `constructor`) as not found instead of throwing a `TypeError`, and the not-found error prints the icon name.
- `<et-pagination>` reads the current url from `DOCUMENT` instead of `window`, so it no longer throws under SSR; `paginate()` accepts a `currentUrl` option for use outside a browser.
- Query button: the success/failure reset timer is cleared on destroy and no longer calls `window` directly.
- The swiss `new-bracket` escapes `swissColors` values before writing them into the SVG, so a color string can no longer inject markup.

## 5.0.0-next.35

### Patch Changes

- The v5 migration moves `ProvideColorDirective` and `COLOR_PROVIDER` imports from `@ethlete/cdk` to `@ethlete/core`, so a `ProvideThemeDirective` import that the core migration renamed first no longer stays behind on `@ethlete/cdk`.

## 5.0.0-next.34

### Patch Changes

- The icon directive and masonry items set their host styles through style bindings instead of a static `style` attribute, which a strict `style-src` blocked.

## 5.0.0-next.33

### Patch Changes

- Place `takeUntilDestroyed()` last in every pipe, so operators after it no longer run or stay subscribed after destroy.

## 5.0.0-next.32

### Minor Changes

- The Angular peer dependency moves from 22.0.7 to 22.1.6. Angular 22.0.x is affected by
  GHSA-hh8m-fm6v-7cvg, a sanitization bypass through directive host bindings, fixed in 22.1.0.

## 5.0.0-next.31

### Patch Changes

- [#3075](https://github.com/ethlete-io/ethdk/pull/3075) [`1d38e7e`](https://github.com/ethlete-io/ethdk/commit/1d38e7e0a025769f065d8ca7d506cb75ad89139a) Thanks [@github-actions](https://github.com/apps/github-actions)! - `et update` moves the `@ethlete/*` packages to a newer version, runs the codemods those versions
  declare in their own `migrations.json`, and reports what needs a decision or an agent.

## 5.0.0-next.30

### Patch Changes

- [#3069](https://github.com/ethlete-io/ethdk/pull/3069) [`a9113cb`](https://github.com/ethlete-io/ethdk/commit/a9113cb6ce63942ffce0e26ca7df7f0556a14838) Thanks [@github-actions](https://github.com/apps/github-actions)! - Core: correct framework primitive behavior; breakpoint transforms now require explicit fallbacks, unresolved surface types return `null`, and the validator aggregate is renamed to `EthleteValidators`.

## 5.0.0-next.29

### Patch Changes

- [`5c1190a`](https://github.com/ethlete-io/ethdk/commit/5c1190ac76c244ff1c293b390dd599ed016d26de) Thanks [@TomTomB](https://github.com/TomTomB)! - Overlays: a press on a surface stacked above them no longer counts as an outside press, so working in the query devtools leaves an open dialog, sheet, menu, select or tooltip alone.

## 5.0.0-next.28

### Patch Changes

- [#3048](https://github.com/ethlete-io/ethdk/pull/3048) [`ee3bd8c`](https://github.com/ethlete-io/ethdk/commit/ee3bd8cae84be832da2ead4543b5440dd69d4e82) Thanks [@github-actions](https://github.com/apps/github-actions)! - Overlay: the full-screen open and close animation now clones the origin at the size it renders at, so a percentage-sized or ancestor-squeezed element no longer jumps to its intrinsic size.

## 5.0.0-next.27

### Patch Changes

- [#3045](https://github.com/ethlete-io/ethdk/pull/3045) [`f5c1fcc`](https://github.com/ethlete-io/ethdk/commit/f5c1fccf51fbeda86a3bb6d23d2bf4348ebb3c93) Thanks [@github-actions](https://github.com/apps/github-actions)! - Internal cleanup only - replaces index-access non-null assertions and drops dead bindings; no behavior
  or API change.

- [#3045](https://github.com/ethlete-io/ethdk/pull/3045) [`23fd039`](https://github.com/ethlete-io/ethdk/commit/23fd0394d265e3c006cc96ff9143eca1d21e8a53) Thanks [@github-actions](https://github.com/apps/github-actions)! - Fix `migrate-from-cdk`: stop duplicating import specifiers, rewriting `<et-picture>` attributes on templates still bound to cdk's component, and mechanically renaming `TableImports`/`TabImports` onto an unrelated API.

## 5.0.0-next.26

### Minor Changes

- [#3043](https://github.com/ethlete-io/ethdk/pull/3043) [`cf41b4e`](https://github.com/ethlete-io/ethdk/commit/cf41b4e64268eef05bbd69b501e9d08581d09697) Thanks [@github-actions](https://github.com/apps/github-actions)! - Mark every public `@ethlete/cdk` export as `@deprecated`, pointing at its `@ethlete/components`
  successor and the `migrate-from-cdk` generator. Nothing changes at runtime; removal is v6.

## 5.0.0-next.25

### Minor Changes

- [`d49bfa1`](https://github.com/ethlete-io/ethdk/commit/d49bfa143e802f46a09c907e17df9d0f403aa25b) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `nx g @ethlete/cdk:migrate-from-cdk`. Driven by `migration-map.json`, it rewrites the mechanical part of a
  cdk → components migration (import moves and renames, skeleton `shape="rect"`, the spinner and picture template
  inputs) and reports the rest in `migrate-from-cdk-tasks.md`: missing picture `alt`, class inputs grouped by
  sizing mode, themed spinners, reshaped symbols, and successors that need a newer `@ethlete/components`.

- [#3042](https://github.com/ethlete-io/ethdk/pull/3042) [`29621bd`](https://github.com/ethlete-io/ethdk/commit/29621bd091fcb262e4dd0eb52f0f5b75ceb1ba1b) Thanks [@github-actions](https://github.com/apps/github-actions)! - Ship a machine-readable migration map at `@ethlete/cdk/migration-map.json`: every public export of the
  barrel with its `@ethlete/components` or `@ethlete/core` successor, the kind of change (`move`, `rename`,
  `reshape`, `rename+reshape`, `replaced-by`, `removed`) and a docs link.

## 5.0.0-next.24

### Patch Changes

- [#3041](https://github.com/ethlete-io/ethdk/pull/3041) [`6c9d38d`](https://github.com/ethlete-io/ethdk/commit/6c9d38d7e6b41586d7c9abb3296e5f45ccc3767c) Thanks [@github-actions](https://github.com/apps/github-actions)! - `@ethlete/core` no longer depends on `@angular/cdk`: `injectBreakpointObserver()` is a plain
  `matchMedia` implementation (same API), and `AnimatedOverlayDirective` moved to `@ethlete/cdk` -
  import it from there.

- [#3041](https://github.com/ethlete-io/ethdk/pull/3041) [`353777b`](https://github.com/ethlete-io/ethdk/commit/353777bb56e42ad1c02058a2ccf694f69c94b025) Thanks [@github-actions](https://github.com/apps/github-actions)! - Mark build-tooling peer dependencies (`vite`, `typescript`, `ts-morph`, `@nx/devkit`, `@analogjs/*`) and feature-scoped runtime peers (`date-fns` in components) as optional via `peerDependenciesMeta`. They are only needed when running the Nx generators or using the date/time components - consumers no longer have to install them just to use the libraries.

- [#3041](https://github.com/ethlete-io/ethdk/pull/3041) [`42ec970`](https://github.com/ethlete-io/ethdk/commit/42ec970d6963bb5a3aa3af4e207ef2cac801c915) Thanks [@github-actions](https://github.com/apps/github-actions)! - DI: `createProvider` / `createRootProvider` / `createStaticProvider` / `createStaticRootProvider` /
  `createLabels` are replaced by `defineProvider` & co., which return a definition you read with
  `toProvideFn` / `toInjectFn` / `toToken`; `createQueryClient`, `createBearerAuthProvider` and
  `createWebSocketClient` return that definition instead of a tuple. Every `provideX` / `injectX` /
  token export keeps its name - run `nx g @ethlete/core:migrate-provider-shape` for your own call sites.
  Cuts the `@ethlete/components` import floor from 89.9 to 2.4 kB gz.

## 5.0.0-next.23

### Patch Changes

- [#3037](https://github.com/ethlete-io/ethdk/pull/3037) [`8122287`](https://github.com/ethlete-io/ethdk/commit/8122287535a4661816ab7f930891aac8efd68ef1) Thanks [@github-actions](https://github.com/apps/github-actions)! - Bracket: fix the missing losers-bracket → grand-final connector in a double-elimination bracket that has no bracket-reset (reverse) final. The `two-to-nothing` final relation resolved and stored its lower input from the winners round instead of the losers round, so the line was never drawn. Brackets that include a reverse final were unaffected.

- [#3037](https://github.com/ethlete-io/ethdk/pull/3037) [`3151b7a`](https://github.com/ethlete-io/ethdk/commit/3151b7a253d14e38e22e20d67bf0191f141c144e) Thanks [@github-actions](https://github.com/apps/github-actions)! - Add `ethlete/no-template-literal-before-inline-template`, and restructure the files it flagged.

  The Angular VS Code extension decides **client-side** whether the cursor sits inside an inline `template:` before it forwards completion, hover, go-to-definition or signature-help to the language server. That check (`isNotTypescriptOrSupportedDecoratorField`) walks the file with a bare `ts.createScanner()` loop, which cannot re-scan `}` as `TemplateMiddle`/`TemplateTail` - that needs the parser's `reScanTemplateToken()`. So the first template literal containing a `${…}` substitution desynchronises both the token stream and the brace counter, the scanner never recognises `template` `:` again, and every template request below it is dropped. The language server answers those requests correctly; the editor just never asks, so the template silently has no IntelliSense at all.

  The new rule reproduces that scanner verbatim, so it reports exactly the templates the extension would abandon - no heuristic. Twenty inline templates across `components`, `cdk` and the playground were affected, all of them behind a fixture or helper that happened to use an interpolated template literal. Story fixtures moved into sibling `*-storybook.data.ts` files; spec fixtures and in-class helpers that must stay above their component (because a later `@Component` references the class in `imports`) were rewritten without the interpolation.

  No public API changed - the `components` and `cdk` bumps are story/spec restructuring plus moving `signalVisibilityChangeClasses` below `RichFilterHostComponent` in the same module.

## 5.0.0-next.22

### Patch Changes

- [`e39862d`](https://github.com/ethlete-io/ethdk/commit/e39862d0385321e8d39b0c8f33e47a9664195679) Thanks [@TomTomB](https://github.com/TomTomB)! - Overlay: pass the container element to `surfaceContextTracker.register` to match the updated `@ethlete/core` signature.

## 5.0.0-next.21

### Minor Changes

- [#3030](https://github.com/ethlete-io/ethdk/pull/3030) [`6a0959a`](https://github.com/ethlete-io/ethdk/commit/6a0959ac61d5641ae3f0da7552310d58b4029580) Thanks [@github-actions](https://github.com/apps/github-actions)! - Add an `et-legacy` marker class to every cdk component host. Because cdk and
  `@ethlete/components` reuse many of the same global class names (`et-overlay`,
  `et-menu`, `et-radio`, `et-select`, `et-checkbox`, `et-tooltip`, …), apps that
  consume both libraries at once can no longer target one without hitting the
  other. Every cdk element now carries `et-legacy` alongside its usual classes, so
  consumer overrides can be scoped to the cdk implementation only - e.g. rewrite
  `.et-overlay { … }` as `.et-overlay.et-legacy { … }`. The marker is inert (no cdk
  CSS references it), so cdk rendering is unchanged.

## 5.0.0-next.20

### Patch Changes

- [#3022](https://github.com/ethlete-io/ethdk/pull/3022) [`9431073`](https://github.com/ethlete-io/ethdk/commit/9431073bb693aa10bbb84d5196597cb2c4b7463f) Thanks [@github-actions](https://github.com/apps/github-actions)! - Overlays and menus now open on insecure origins (plain-HTTP pages on a LAN IP, not just `localhost`/HTTPS). Id generation used `crypto.randomUUID()`, which is `undefined` outside a secure context, so opening any dialog, sheet, anchored overlay or menu threw and only the backdrop appeared. A new `randomId()` helper in `@ethlete/core` uses `crypto.randomUUID()` when available and falls back to `getRandomValues` otherwise.

## 5.0.0-next.19

### Patch Changes

- [`4e9f2b4`](https://github.com/ethlete-io/ethdk/commit/4e9f2b4d12335fafef192350aef8ffc584996a91) Thanks [@TomTomB](https://github.com/TomTomB)! - Remove the now-redundant `changeDetection: ChangeDetectionStrategy.OnPush` declaration (and its `ChangeDetectionStrategy` import) from all components. OnPush is the default change detection strategy since Angular 22, so this is a no-op cleanup with no behavioral change.

## 5.0.0-next.18

### Major Changes

- [#3008](https://github.com/ethlete-io/ethdk/pull/3008) [`6b9c784`](https://github.com/ethlete-io/ethdk/commit/6b9c784d4d7fa19fd4c2c1ee48998d8256d3b748) Thanks [@TomTomB](https://github.com/TomTomB)! - Remove all `@angular/animations` `trigger()` usage from the CDK. The accordion and inline tab body were the last two components relying on the legacy animations engine; the accordion now uses a pure CSS `grid-template-rows` transition and the inline tab body drives its portal lifecycle directly. Consumer apps can now drop `provideAnimations()`/`provideNoopAnimations()` entirely, which restores synchronous route-view removal under zoneless change detection and removes the brief old/new view overlap flash on navigation ([#3005](https://github.com/ethlete-io/ethdk/issues/3005)).

  Breaking changes:
  - Removed the `accordionAnimations` export (`@angular/animations` trigger metadata).
  - Removed the `tabAnimations` export (`@angular/animations` trigger metadata).
  - Removed the unused `animationDuration` input from `et-inline-tab-body` (was already a no-op).

## 5.0.0-next.17

### Minor Changes

- [`edea44b`](https://github.com/ethlete-io/ethdk/commit/edea44bf1c494420f02b545202f4b24db9a6395c) Thanks [@TomTomB](https://github.com/TomTomB)! - Update to angular 22

## 5.0.0-next.16

### Minor Changes

- [#2997](https://github.com/ethlete-io/ethdk/pull/2997) [`f382d14`](https://github.com/ethlete-io/ethdk/commit/f382d14fd8a32923c865bf59db74d092ace3a7a5) Thanks [@github-actions](https://github.com/apps/github-actions)! - Add option to render a continue element at the end of a bracket if theres a follow up competition stage

### Patch Changes

- [#2997](https://github.com/ethlete-io/ethdk/pull/2997) [`f382d14`](https://github.com/ethlete-io/ethdk/commit/f382d14fd8a32923c865bf59db74d092ace3a7a5) Thanks [@github-actions](https://github.com/apps/github-actions)! - Fix bracket highlighting getting laggy on larger brackets

## 5.0.0-next.15

### Minor Changes

- [#2995](https://github.com/ethlete-io/ethdk/pull/2995) [`5ca2461`](https://github.com/ethlete-io/ethdk/commit/5ca246117f43bac39ef73204c0e37871bad9781f) Thanks [@github-actions](https://github.com/apps/github-actions)! - Support swiss mode in bracket new as per design spec

### Patch Changes

- [#2996](https://github.com/ethlete-io/ethdk/pull/2996) [`b64e055`](https://github.com/ethlete-io/ethdk/commit/b64e0553c6480d5efde342675fd09899f0d45c0f) Thanks [@baltruschat](https://github.com/baltruschat)! - Position winner rounds correctly when the winner bracket starts after round 1

  Some double elimination brackets omit the early winner rounds - e.g. a small bracket where the first lower round is seeded directly from a group phase and has no winner round feeding it. The grid previously placed the first present winner round in the leftmost column, so every winner round was one column too far left relative to its drop-in lower round. The grid now detects the missing leading winner rounds (a complete winner bracket has lowerRounds / 2 + 1 rounds) and leaves those leading slots empty, so each present winner round lines up above the lower round its losers actually drop into.

- [#2996](https://github.com/ethlete-io/ethdk/pull/2996) [`b64e055`](https://github.com/ethlete-io/ethdk/commit/b64e0553c6480d5efde342675fd09899f0d45c0f) Thanks [@baltruschat](https://github.com/baltruschat)! - Align winner bracket rounds above their drop-in loser round

  In the double elimination grid, winner bracket rounds that span two lower bracket columns were centered over that span, leaving them half a column off from the loser round they relate to. They are now left-aligned within the span so winner round n sits directly above the loser round its losers drop into (round 2n − 2) - the round whose matches merge into the next one - making the drop target unambiguous. The first winner round and the winner final are single-column and stay in place; lower rounds and other brackets are unaffected.

- [#2996](https://github.com/ethlete-io/ethdk/pull/2996) [`b64e055`](https://github.com/ethlete-io/ethdk/commit/b64e0553c6480d5efde342675fd09899f0d45c0f) Thanks [@baltruschat](https://github.com/baltruschat)! - Fix rendering of truncated double elimination brackets

  Brackets whose data ends before the grand final (e.g. only the currently available rounds are loaded) no longer crash and now draw their lower bracket connector lines correctly:
  - The last lower bracket round is no longer left without a relation when there is no final round to feed into (it now terminates with a `one-to-nothing` relation), which previously caused a `Cannot destructure property 'nextRoundMatchPosition'` error.
  - `generateMatchRelationsNew` skips matches whose round has no resolved relation instead of throwing, so incomplete brackets degrade gracefully.
  - Lower bracket rounds are now separated by a gap column even when no finals section exists, so their connector lines are no longer collapsed to zero width and become invisible.

  Brackets that are truncated at the front (missing the first winner bracket round) are covered by the same changes.

## 5.0.0-next.14

### Patch Changes

- [`6ee86dc`](https://github.com/ethlete-io/ethdk/commit/6ee86dc6e2dde7ec6661d12e92fe1ceb87bc5800) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix color theme migration to include html and css files

## 5.0.0-next.13

### Patch Changes

- [`b73a127`](https://github.com/ethlete-io/ethdk/commit/b73a127002a06e3aa0c4e7e977b1ad1f3e04e7e6) Thanks [@TomTomB](https://github.com/TomTomB)! - Bump yet again, final one for sure, pinky promise

## 5.0.0-beta.12

### Patch Changes

- [`ddb5d09`](https://github.com/ethlete-io/ethdk/commit/ddb5d09e4bc56e18cc8c228aa78a200441e7a766) Thanks [@TomTomB](https://github.com/TomTomB)! - Bump to beta

- Updated dependencies [[`ddb5d09`](https://github.com/ethlete-io/ethdk/commit/ddb5d09e4bc56e18cc8c228aa78a200441e7a766)]:
  - @ethlete/query@6.0.0-beta.8
  - @ethlete/types@2.0.0-beta.4
  - @ethlete/core@5.0.0-beta.11

## 5.0.0-next.11

### Patch Changes

- [`a690217`](https://github.com/ethlete-io/ethdk/commit/a6902172efd9bd1956a16237e79acbfbd816d946) Thanks [@TomTomB](https://github.com/TomTomB)! - Version bump only

## 4.74.0

### Minor Changes

- [`770e26b`](https://github.com/ethlete-io/ethdk/commit/770e26ba1cb2042a573e48cc529d8edf3e0e9dc0) Thanks [@TomTomB](https://github.com/TomTomB)! - New bracket: support a third place match in single elimination. The final stays the last match of the bracket, so the continue element is drawn again. A mirrored layout folds the third place match below the final, and the new `thirdPlaceTopOffset` input (also in `provideNewBracketConfig`) folds it below the final in a left to right layout. Semi final losers are no longer marked `isEliminated` when a third place match follows.

### Patch Changes

- [`88a6896`](https://github.com/ethlete-io/ethdk/commit/88a6896692e166a9f4b0222346e29e33e2d76636) Thanks [@TomTomB](https://github.com/TomTomB)! - Place a third place match that keeps its own column after the continue element, so the line from the final to the continue element no longer crosses it.

## 4.73.0

### Minor Changes

- [`4dfebf6`](https://github.com/ethlete-io/ethdk/commit/4dfebf65b4a21be3ae101580bc68a6ddf011dd5c) Thanks [@TomTomB](https://github.com/TomTomB)! - Update all dependencies to their latest versions. The peer dependencies now require Angular 22.2 and Angular CDK 22.2, and `@ethlete/core` requires TypeScript 6.0 and `@nx/devkit` 24.

### Patch Changes

- [`bc313e1`](https://github.com/ethlete-io/ethdk/commit/bc313e1fd84e421cb4344745cdf7a8f06c9f530c) Thanks [@TomTomB](https://github.com/TomTomB)! - Update dependencies and the pinned peer dependency versions (Angular 20.3.34, Angular CDK 20.2.14, @floating-ui/dom 1.8.0, @contentful/rich-text-types 17.2.7).

## 4.72.1

### Patch Changes

- [`ba5501f`](https://github.com/ethlete-io/ethdk/commit/ba5501f9d86878d1d02a2dea68ccaf591ff48611) Thanks [@TomTomB](https://github.com/TomTomB)! - Keep a combobox control's value while its async options load, instead of overwriting it with `null`.

## 4.72.0

### Minor Changes

- [`29dfbf8`](https://github.com/ethlete-io/ethdk/commit/29dfbf8dd03511af30e6411be93f5836fcc43e20) Thanks [@TomTomB](https://github.com/TomTomB)! - Support swiss mode in bracket new as per design spec

- [`86e0817`](https://github.com/ethlete-io/ethdk/commit/86e0817d7dd68b36d65dbf8b45a35026f2568e96) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to render a continue element at the end of a bracket if theres a follow up competition stage

### Patch Changes

- [`214679e`](https://github.com/ethlete-io/ethdk/commit/214679e82ecd8de2dd37416911cb5a4bcf0dbdb4) Thanks [@baltruschat](https://github.com/baltruschat)! - Position winner rounds correctly when the winner bracket starts after round 1

  Some double elimination brackets omit the early winner rounds — e.g. a small bracket where the first lower round is seeded directly from a group phase and has no winner round feeding it. The grid previously placed the first present winner round in the leftmost column, so every winner round was one column too far left relative to its drop-in lower round. The grid now detects the missing leading winner rounds (a complete winner bracket has lowerRounds / 2 + 1 rounds) and leaves those leading slots empty, so each present winner round lines up above the lower round its losers actually drop into.

- [`214679e`](https://github.com/ethlete-io/ethdk/commit/214679e82ecd8de2dd37416911cb5a4bcf0dbdb4) Thanks [@baltruschat](https://github.com/baltruschat)! - Align winner bracket rounds above their drop-in loser round

  In the double elimination grid, winner bracket rounds that span two lower bracket columns were centered over that span, leaving them half a column off from the loser round they relate to. They are now left-aligned within the span so winner round n sits directly above the loser round its losers drop into (round 2n − 2) — the round whose matches merge into the next one — making the drop target unambiguous. The first winner round and the winner final are single-column and stay in place; lower rounds and other brackets are unaffected.

- [`86e0817`](https://github.com/ethlete-io/ethdk/commit/86e0817d7dd68b36d65dbf8b45a35026f2568e96) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix bracket highlighting getting laggy on larger brackets

- [`214679e`](https://github.com/ethlete-io/ethdk/commit/214679e82ecd8de2dd37416911cb5a4bcf0dbdb4) Thanks [@baltruschat](https://github.com/baltruschat)! - Fix rendering of truncated double elimination brackets

  Brackets whose data ends before the grand final (e.g. only the currently available rounds are loaded) no longer crash and now draw their lower bracket connector lines correctly:
  - The last lower bracket round is no longer left without a relation when there is no final round to feed into (it now terminates with a `one-to-nothing` relation), which previously caused a `Cannot destructure property 'nextRoundMatchPosition'` error.
  - `generateMatchRelationsNew` skips matches whose round has no resolved relation instead of throwing, so incomplete brackets degrade gracefully.
  - Lower bracket rounds are now separated by a gap column even when no finals section exists, so their connector lines are no longer collapsed to zero width and become invisible.

  Brackets that are truncated at the front (missing the first winner bracket round) are covered by the same changes.

## 4.71.1

### Patch Changes

- [`80c3e17`](https://github.com/ethlete-io/ethdk/commit/80c3e17a93adbf62a4261a9540b2c53060f1ac25) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix match highlighting in unsorted bracket sources

## 4.71.0

### Minor Changes

- [`d01f6a8`](https://github.com/ethlete-io/ethdk/commit/d01f6a894757666efa186dab46f3e60a3e6110de) Thanks [@TomTomB](https://github.com/TomTomB)! - Support unordered bracket sources in new bracket component

## 4.70.1

### Patch Changes

- [`11dff90`](https://github.com/ethlete-io/ethdk/commit/11dff90a8e7d6663356369e0715401e5643874da) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing support for legacy queries where queries are allowed

## 4.70.0

### Minor Changes

- [`6582807`](https://github.com/ethlete-io/ethdk/commit/6582807723310479c3b926e011bdfd6ded913564) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `extraInjectionToken` option to `createProvider` util to allow providing the created provider under an additional existing `InjectionToken`.

## 4.69.1

### Patch Changes

- [`8170913`](https://github.com/ethlete-io/ethdk/commit/8170913b47bc843fb3f79833606c358601217698) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix cdk table errors after updating to latest angular cdk

## 4.69.0

### Minor Changes

- [#2818](https://github.com/ethlete-io/ethdk/pull/2818) [`9d82b5f`](https://github.com/ethlete-io/ethdk/commit/9d82b5f369096341999f60dfe4abbd170919f503) Thanks [@Marc-BrauneDigital](https://github.com/Marc-BrauneDigital)! - add export for brackets/linked

## 4.68.0

### Minor Changes

- [`fa7afff`](https://github.com/ethlete-io/ethdk/commit/fa7afff235f2394ddd6d6af6c4e53445bf1576fb) Thanks [@TomTomB](https://github.com/TomTomB)! - Add auto fallback src to picture component

## 4.67.0

### Minor Changes

- [#2791](https://github.com/ethlete-io/ethdk/pull/2791) [`6751442`](https://github.com/ethlete-io/ethdk/commit/67514421accd23d9abffdf6ef1974c04f9a0e862) Thanks [@nicks-passiert](https://github.com/nicks-passiert)! - Add loading state for breadcrumb items and adjust structure of breadcrumb

## 4.66.0

### Minor Changes

- [`798686e`](https://github.com/ethlete-io/ethdk/commit/798686e8e36209438be073f0a7b7116e7394f263) Thanks [@TomTomB](https://github.com/TomTomB)! - Add userInteraction output to select and combobox

## 4.65.0

### Minor Changes

- [`8aba0ae`](https://github.com/ethlete-io/ethdk/commit/8aba0ae1c8be959508a7494a23fd7fba222b7596) Thanks [@TomTomB](https://github.com/TomTomB)! - Add optionClick output to select and combobox

- [#2235](https://github.com/ethlete-io/ethdk/pull/2235) [`5ee0509`](https://github.com/ethlete-io/ethdk/commit/5ee0509dadd1d80255e41b848874b9ed32474f04) Thanks [@nicks-passiert](https://github.com/nicks-passiert)! - Add breadcrumb component

## 4.64.0

### Minor Changes

- [`bb1996b`](https://github.com/ethlete-io/ethdk/commit/bb1996bde58611b70b219abe64611b15004382b5) Thanks [@TomTomB](https://github.com/TomTomB)! - Support double elimination format in bracket new component including support for reverse final and third place matchup.

  **NOTE:** This update includes a total rewrite of the bracket renderer including HTML markup changes. This should **not** affect existing brackets though they should still be checked after updating.

## 4.63.2

### Patch Changes

- [`cd00798`](https://github.com/ethlete-io/ethdk/commit/cd00798ef4988dbf4a40a00ccd4b713abe80d54b) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix overflow issues with nested overlay main dialogs

## 4.63.1

### Patch Changes

- [`51d19c7`](https://github.com/ethlete-io/ethdk/commit/51d19c7dc61eab8f7905610a9c8fab7f1f7e614b) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix collapsing margin support in overlays

## 4.63.0

### Minor Changes

- [`df0f93b`](https://github.com/ethlete-io/ethdk/commit/df0f93b61b1e6004160eaed8250f646dff5848ae) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow any value to be used for radio components

## 4.62.0

### Minor Changes

- [`657525c`](https://github.com/ethlete-io/ethdk/commit/657525cb209a4953a78acf100c294e518ef481ba) Thanks [@TomTomB](https://github.com/TomTomB)! - Add input to pagination component to switch rendering from a tags to buttons

## 4.61.2

### Patch Changes

- [#2734](https://github.com/ethlete-io/ethdk/pull/2734) [`6599669`](https://github.com/ethlete-io/ethdk/commit/659966922b0d265510c99f74df86d9a652630c03) Thanks [@baltruschat](https://github.com/baltruschat)! - Fix: Execute templateHint signal to ensure that the hint class is set correctly in the accordion header

## 4.61.1

### Patch Changes

- [`a66334f`](https://github.com/ethlete-io/ethdk/commit/a66334fdd12b969d321dcaf63aba6c97391db7da) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix createNavigationDismissChecker typings

## 4.61.0

### Minor Changes

- [`c8b5405`](https://github.com/ethlete-io/ethdk/commit/c8b54053b56431ad080a46fd2b44de319ae3aeda) Thanks [@TomTomB](https://github.com/TomTomB)! - Add createNavigationDismissChecker util

## 4.60.0

### Minor Changes

- [`4fef981`](https://github.com/ethlete-io/ethdk/commit/4fef98125966f68b4067ea3cb45bc0167803f0a0) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `injectRouterNavigationState` util

## 4.59.0

### Minor Changes

- [`51a29f2`](https://github.com/ethlete-io/ethdk/commit/51a29f20c08fbf0ac61644832ab5f177ae9a4c48) Thanks [@TomTomB](https://github.com/TomTomB)! - Add createProvider util

## 4.58.1

### Patch Changes

- [`6382752`](https://github.com/ethlete-io/ethdk/commit/638275222f6b14932a5a2fdd02bd01c0dfcc28fe) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix scrollable styling in vertical mode

## 4.58.0

### Minor Changes

- [`0ca31d9`](https://github.com/ethlete-io/ethdk/commit/0ca31d92cd7948f5e802f40078ec5daf7e89b7d1) Thanks [@TomTomB](https://github.com/TomTomB)! - Move theming logic into cdk package. The `@ethlete/theming` package is now deprecated and will no longer receive updates. Same applies to the `@ethlete/components` and `@ethlete/dsp` packages.
  Please make sure to remove these packages from your project and update your imports accordingly.

## 4.57.0

### Minor Changes

- [`10802c0`](https://github.com/ethlete-io/ethdk/commit/10802c0ecef8907b2ab27f42680aa5b47db76f7d) Thanks [@TomTomB](https://github.com/TomTomB)! - Update to Angular v20

## 4.56.2

### Patch Changes

- [`120317d`](https://github.com/ethlete-io/ethdk/commit/120317d1d6d263e98dda1f7c1307cb5f64454d9d) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix transform getting applied to inactive inline tabs

## 4.56.1

### Patch Changes

- [`bdd0841`](https://github.com/ethlete-io/ethdk/commit/bdd084162e9a0fd3f60b5b839770b1127389ff18) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix signal writing in menu item disabled input

## 4.56.0

### Minor Changes

- [`553f0a8`](https://github.com/ethlete-io/ethdk/commit/553f0a8f067c3e38cc337c75c3e34477234b96eb) Thanks [@TomTomB](https://github.com/TomTomB)! - Add anchored dialog to overlay position builder defaults

## 4.55.1

### Patch Changes

- [#2624](https://github.com/ethlete-io/ethdk/pull/2624) [`c5be6a0`](https://github.com/ethlete-io/ethdk/commit/c5be6a0f06a86eae66c9312a9d440c3a24450e4c) Thanks [@nicks-passiert](https://github.com/nicks-passiert)! - Complete min and max attribute implementation on time input

## 4.55.0

### Minor Changes

- [#2622](https://github.com/ethlete-io/ethdk/pull/2622) [`82038af`](https://github.com/ethlete-io/ethdk/commit/82038af2314cc19fd425fb8f14a07ec495ea1633) Thanks [@nicks-passiert](https://github.com/nicks-passiert)! - Add min and max attributes to time input

## 4.54.1

### Patch Changes

- [`1f41c4a`](https://github.com/ethlete-io/ethdk/commit/1f41c4af7408a164edd78aa5ae570f1296609479) Thanks [@TomTomB](https://github.com/TomTomB)! - Move `Sort` and `SortDirection` types into query package

## 4.54.0

### Minor Changes

- [#2587](https://github.com/ethlete-io/ethdk/pull/2587) [`fe51b05`](https://github.com/ethlete-io/ethdk/commit/fe51b05889db5822679b0892434e37a1933d86a8) Thanks [@nicks-passiert](https://github.com/nicks-passiert)! - Change accordion to signal structure

## 4.53.5

### Patch Changes

- [`50e3c09`](https://github.com/ethlete-io/ethdk/commit/50e3c09b7f2ca897206a9226fcb67456452daa29) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix canonical tag generation in pagination component

## 4.53.4

### Patch Changes

- [`5198d20`](https://github.com/ethlete-io/ethdk/commit/5198d207656180972dd95b5cff7025cb21244b2f) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix id binding on et menu

## 4.53.3

### Patch Changes

- [`519cfa2`](https://github.com/ethlete-io/ethdk/commit/519cfa2b0ffda9b1332e861441026209960ae315) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix inactive inline tabs changing their sizing in comparison to when they are active

## 4.53.2

### Patch Changes

- [`32fcdb7`](https://github.com/ethlete-io/ethdk/commit/32fcdb7d2017de1c11f1eede5068b04eb0d71474) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix cleanup race condition between overlay handler and query forms

## 4.53.1

### Patch Changes

- [`6670b69`](https://github.com/ethlete-io/ethdk/commit/6670b693070a4755bdfbc8ca3ec6a7bf984a5adf) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix `etAutosize` directive throwing an error during init phase

## 4.53.0

### Minor Changes

- [`6c97199`](https://github.com/ethlete-io/ethdk/commit/6c971991d1e66ffb8d56d7d0b22106113bbfd3bd) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `IconDirective` and `provideIcons` utility for handling svg icons

## 4.52.1

### Patch Changes

- [#2524](https://github.com/ethlete-io/ethdk/pull/2524) [`6e73123`](https://github.com/ethlete-io/ethdk/commit/6e73123f4dd39e68648ceb89564048a255fed3e0) Thanks [@Gw3i](https://github.com/Gw3i)! - Export `etSliderThumbContentTemplate` directive correctly

## 4.52.0

### Minor Changes

- [#2522](https://github.com/ethlete-io/ethdk/pull/2522) [`7beeedc`](https://github.com/ethlete-io/ethdk/commit/7beeedc25def9cae7f36a51c43da4a5151b75701) Thanks [@Gw3i](https://github.com/Gw3i)! - Add slider thumb content template outlet to display additional content in the slider-thumb-container

## 4.51.3

### Patch Changes

- [`7bac305`](https://github.com/ethlete-io/ethdk/commit/7bac305e9d5777607e8d867ce70660f9162b0a19) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix flickering when opening a toggletip

## 4.51.2

### Patch Changes

- [`0a67169`](https://github.com/ethlete-io/ethdk/commit/0a67169df39e99fc795113d3baf94e17aea637b2) Thanks [@TomTomB](https://github.com/TomTomB)! - Do not open tooltip if the target element gets clicked on within 300ms

## 4.51.1

### Patch Changes

- [`089ce09`](https://github.com/ethlete-io/ethdk/commit/089ce09cb72b4420a49d6f165776fe3f391dc2fe) Thanks [@TomTomB](https://github.com/TomTomB)! - Use utils provided by query package

## 4.51.0

### Minor Changes

- [`84815e1`](https://github.com/ethlete-io/ethdk/commit/84815e11636c39e9b3bd8853a72930e1ac43556c) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow passing a view container ref to `createOverlayHandler`

### Patch Changes

- [`84815e1`](https://github.com/ethlete-io/ethdk/commit/84815e11636c39e9b3bd8853a72930e1ac43556c) Thanks [@TomTomB](https://github.com/TomTomB)! - Make view container injection optional in `createOverlayHandler`

## 4.50.3

### Patch Changes

- [#2437](https://github.com/ethlete-io/ethdk/pull/2437) [`216cd26`](https://github.com/ethlete-io/ethdk/commit/216cd26c8253e7b8c1537a90ae9e49ca495c5547) Thanks [@EliasPapavlassopoulos](https://github.com/EliasPapavlassopoulos)! - fix progress-bar background position

## 4.50.2

### Patch Changes

- [`9abe229`](https://github.com/ethlete-io/ethdk/commit/9abe22998348caeedccaa223b472f7d8fd1f39f1) Thanks [@TomTomB](https://github.com/TomTomB)! - Bot testing

## 4.50.1

### Patch Changes

- [`91b6a3b`](https://github.com/ethlete-io/ethdk/commit/91b6a3ba51f6a60abe71b27d1eb88099e29b2418) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix class defines

## 4.50.0

### Minor Changes

- [`d5cb19c`](https://github.com/ethlete-io/ethdk/commit/d5cb19c16752afe8185cf60ed8cd13f48f4fc20d) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to render a progress spinner background circle

## 4.49.3

### Patch Changes

- [`2567dc0`](https://github.com/ethlete-io/ethdk/commit/2567dc0c7e2eb038ca22e474bcd0066009ba5dc3) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix the cdk overlay pane being displayed as a flex instead of the needed grid container after updating to angular 19

## 4.49.2

### Patch Changes

- [`ea0d0ad`](https://github.com/ethlete-io/ethdk/commit/ea0d0ad4bf1c73e64f7714df90b34d143005cff1) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix overlay sizing when the overlay contains routing

## 4.49.1

### Patch Changes

- [`4e688a1`](https://github.com/ethlete-io/ethdk/commit/4e688a1bfb8ff20af33852f5beef4d0b766027d9) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix sidebar dialogs not showing up

## 4.49.0

### Minor Changes

- [`1dd18fb`](https://github.com/ethlete-io/ethdk/commit/1dd18fb077b9b377384daac8eacae5732d7e7a3a) Thanks [@TomTomB](https://github.com/TomTomB)! - Update angular 19

## 4.48.1

### Patch Changes

- [`f923dd1`](https://github.com/ethlete-io/ethdk/commit/f923dd144bea5ea60ad85dfbaed5a46370e744eb) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix mime type inferring for srcsets with modifiers like x1 and 320w

## 4.48.0

### Minor Changes

- [`0a94e45`](https://github.com/ethlete-io/ethdk/commit/0a94e4587c62cf75dbe225398340ad696b21683c) Thanks [@TomTomB](https://github.com/TomTomB)! - bracket journey mode

## 4.47.0

### Minor Changes

- [`2ae6413`](https://github.com/ethlete-io/ethdk/commit/2ae64135090cada529567567028d502493f0e44d) Thanks [@TomTomB](https://github.com/TomTomB)! - Bracket lines

## 4.46.1

### Patch Changes

- [`a289d31`](https://github.com/ethlete-io/ethdk/commit/a289d31fe5a44094a0773553ee4c9fd2a9c16ba3) Thanks [@baltruschat](https://github.com/baltruschat)! - Export NewBracketComponent, NewBracketDefaultRoundHeaderComponent and NewBracketDefaultMatchComponent

## 4.46.0

### Minor Changes

- [`5f7b946`](https://github.com/ethlete-io/ethdk/commit/5f7b94664f13410f3aa43dad68f6d56d9dcb30ba) Thanks [@TomTomB](https://github.com/TomTomB)! - Add expermiental new bracket component

## 4.45.0

### Minor Changes

- [`9bbd3d2`](https://github.com/ethlete-io/ethdk/commit/9bbd3d28ad9be49cbb49bf45cb4ead4f6415bb6a) Thanks [@TomTomB](https://github.com/TomTomB)! - Support nav tabs without tab outlet component

### Patch Changes

- [`246f2f2`](https://github.com/ethlete-io/ethdk/commit/246f2f289e428b8042cb849106025dc5fff63a42) Thanks [@TomTomB](https://github.com/TomTomB)! - Evaluate table busy after render correctly

## 4.44.0

### Minor Changes

- [#2254](https://github.com/ethlete-io/ethdk/pull/2254) [`77b2bc2`](https://github.com/ethlete-io/ethdk/commit/77b2bc2fc3e3bbd1148f81a38361e0dc276c1b25) Thanks [@mmurakaru](https://github.com/mmurakaru)! - expose min max attributes on number input

- [#2251](https://github.com/ethlete-io/ethdk/pull/2251) [`63bce2e`](https://github.com/ethlete-io/ethdk/commit/63bce2e6027096422ee9a54e5d19c555a93138bc) Thanks [@mmurakaru](https://github.com/mmurakaru)! - expose min max attributes on date input

## 4.43.0

### Minor Changes

- [`291a756`](https://github.com/ethlete-io/ethdk/commit/291a75639034f12829d6577eee0616bb34e998f6) Thanks [@TomTomB](https://github.com/TomTomB)! - Support plain text error messages in query error

### Patch Changes

- [`291a756`](https://github.com/ethlete-io/ethdk/commit/291a75639034f12829d6577eee0616bb34e998f6) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix translation of query error titles

- [`291a756`](https://github.com/ethlete-io/ethdk/commit/291a75639034f12829d6577eee0616bb34e998f6) Thanks [@TomTomB](https://github.com/TomTomB)! - Use page 1 as default in pagination components

## 4.42.0

### Minor Changes

- [`0a4fc50`](https://github.com/ethlete-io/ethdk/commit/0a4fc50eec9f510f907f00c0c8bc45021fa96c54) Thanks [@TomTomB](https://github.com/TomTomB)! - Add clear button to single and multiple select as well as multiple combobox. The button will now render alongside the chevron icon.

## 4.41.2

### Patch Changes

- [`8d21ffa`](https://github.com/ethlete-io/ethdk/commit/8d21ffa22b341a2cbe1ff3ac9fafdccab9c02580) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix combobox clear button being of type submit

- [`6d4bc5c`](https://github.com/ethlete-io/ethdk/commit/6d4bc5c468263814a95ceb116829758e079bb793) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix signals getting read before being initialized

## 4.41.1

### Patch Changes

- [`1c250cd`](https://github.com/ethlete-io/ethdk/commit/1c250cd0ca1c34dc0404dd3254b6a3f6434b1f49) Thanks [@TomTomB](https://github.com/TomTomB)! - Clear select value visually even if the selected option does not exist

## 4.41.0

### Minor Changes

- [`0ff7785`](https://github.com/ethlete-io/ethdk/commit/0ff7785431e71abcd45cf72d21e4ef200c7dac81) Thanks [@TomTomB](https://github.com/TomTomB)! - Display a clear icon if a combobox in single selection mode contains a value. For backwards compatibility, set `.et-combobox-clear` to `display: none`.

### Patch Changes

- [`0ff7785`](https://github.com/ethlete-io/ethdk/commit/0ff7785431e71abcd45cf72d21e4ef200c7dac81) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix combobox track by function warnings getting spammed in the console.

## 4.40.1

### Patch Changes

- [`bf2aa1b`](https://github.com/ethlete-io/ethdk/commit/bf2aa1bdef86edb4b633105b4377117b78245699) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix scroll blocking and focus traps when overlays are open

## 4.40.0

### Minor Changes

- [#2201](https://github.com/ethlete-io/ethdk/pull/2201) [`0026705`](https://github.com/ethlete-io/ethdk/commit/00267058ae260015b4424a8791acffedb3c11b55) Thanks [@mmurakaru](https://github.com/mmurakaru)! - Expose min and max attributes of datetime-local input

## 4.39.0

### Minor Changes

- [`79a4e60`](https://github.com/ethlete-io/ethdk/commit/79a4e60c0869f417c3f9b36fe289db7be44a9a89) Thanks [@TomTomB](https://github.com/TomTomB)! - Add scrollToTop method to overlay body

- [`eb602fa`](https://github.com/ethlete-io/ethdk/commit/eb602fac1248cf01c2576713f2733073e6d4c697) Thanks [@TomTomB](https://github.com/TomTomB)! - Add beforeClosed and afterOpened hooks to overlay handler configs

## 4.38.2

### Patch Changes

- [#2168](https://github.com/ethlete-io/ethdk/pull/2168) [`3af9d56`](https://github.com/ethlete-io/ethdk/commit/3af9d560c7ab87cdb3ae6f7f4e18c75da35440ec) Thanks [@baltruschat](https://github.com/baltruschat)! - Fix: add missing color input export

## 4.38.1

### Patch Changes

- [#2166](https://github.com/ethlete-io/ethdk/pull/2166) [`e48eb0f`](https://github.com/ethlete-io/ethdk/commit/e48eb0fc82aecbd1360e9da451bde1c6dd89535f) Thanks [@baltruschat](https://github.com/baltruschat)! - Add color input

## 4.38.0

### Minor Changes

- [#2152](https://github.com/ethlete-io/ethdk/pull/2152) [`bd090e6`](https://github.com/ethlete-io/ethdk/commit/bd090e65ecd95def25be60562238443abd1ffa06) Thanks [@Gw3i](https://github.com/Gw3i)! - Add `formChangesTracker` util to check for changes, restore, refresh or get the default value of a form or form control

## 4.37.2

### Patch Changes

- [`2df2e5a`](https://github.com/ethlete-io/ethdk/commit/2df2e5a3d6ed600ddc6bfb8533675bfa14d314d4) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix sortable state not updating if the bound form control value changes

## 4.37.1

### Patch Changes

- [`e205f3b`](https://github.com/ethlete-io/ethdk/commit/e205f3be79a793b34a7e584485f3cb1ce36165b7) Thanks [@TomTomB](https://github.com/TomTomB)! - Replace linear transition timings with normal easings until chrome bug is solved

## 4.37.0

### Minor Changes

- [`b7256d2`](https://github.com/ethlete-io/ethdk/commit/b7256d2c48a665a63163ac6e17e1256e9c37e482) Thanks [@TomTomB](https://github.com/TomTomB)! - Add a sizes property to the PictureSource type for providing source based size options. The sizes input still exists & will be used as a fallback if the source does not provide a sizes property.

- [`b7256d2`](https://github.com/ethlete-io/ethdk/commit/b7256d2c48a665a63163ac6e17e1256e9c37e482) Thanks [@TomTomB](https://github.com/TomTomB)! - Add support for the media attribute in picture sources for selecting the picture source to use based on media queries

### Patch Changes

- [`b7256d2`](https://github.com/ethlete-io/ethdk/commit/b7256d2c48a665a63163ac6e17e1256e9c37e482) Thanks [@TomTomB](https://github.com/TomTomB)! - Log an error to the console if the mime type of an image could not get inferred

## 4.36.0

### Minor Changes

- [`51621d2`](https://github.com/ethlete-io/ethdk/commit/51621d2e35f20eb6cf08de42d2a28fb699a5e144) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `updateQueryParam` method to the function returned by `createOverlayHandlerWithQueryParamLifecycle`

## 4.35.0

### Minor Changes

- [`642182c`](https://github.com/ethlete-io/ethdk/commit/642182c9896b6173a2f1c82c970b15add5aad6e6) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `injectOverlayRef` to the method returned by `createOverlayHandlerWithQueryParamLifecycle`

- [`642182c`](https://github.com/ethlete-io/ethdk/commit/642182c9896b6173a2f1c82c970b15add5aad6e6) Thanks [@TomTomB](https://github.com/TomTomB)! - Rename overlay handler `getOverlayRef` method to `injectOverlayRef`

- [`642182c`](https://github.com/ethlete-io/ethdk/commit/642182c9896b6173a2f1c82c970b15add5aad6e6) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `injectOverlayData` method to overlay handler

## 4.34.1

### Patch Changes

- [`553652b`](https://github.com/ethlete-io/ethdk/commit/553652bb5d0b5e7f1f3c3755df610b0f0c204cb7) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix typings for overlay handler open method

- [`553652b`](https://github.com/ethlete-io/ethdk/commit/553652bb5d0b5e7f1f3c3755df610b0f0c204cb7) Thanks [@TomTomB](https://github.com/TomTomB)! - Change overlay overshooting safe space from changing the width or height of the whole overlay to a pseudo element attached to the et-overlay div. This means your overlay will be 50px bigger than before. This only affects overlay sheets (bottom-sheet, left-sheet, right-sheet, top-sheet).

## 4.34.0

### Minor Changes

- [`2bd7e9a`](https://github.com/ethlete-io/ethdk/commit/2bd7e9a518eb5382d2c071be197ca0a4262b721b) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `createOverlayHandlerWithQueryParamLifecycle` util and `OverlayHandlerLinkDirective` for opening and closing overlays based on existence of query params.

## 4.33.0

### Minor Changes

- [`1ccef5d`](https://github.com/ethlete-io/ethdk/commit/1ccef5d1b1ee5ace3cb047f5e1eb29fd0c871855) Thanks [@TomTomB](https://github.com/TomTomB)! - Add label input to select option

## 4.32.0

### Minor Changes

- [`1242a77`](https://github.com/ethlete-io/ethdk/commit/1242a77d3d76b21a76b747d1478cd715fa30f943) Thanks [@TomTomB](https://github.com/TomTomB)! - Add direction input to inline tab and nav tab components

## 4.31.0

### Minor Changes

- [`c28c233`](https://github.com/ethlete-io/ethdk/commit/c28c233d04b2e3e0772d56fb0c8490d26084a239) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `OverlayConsumerConfig` utility type

- [`4fa9c9c`](https://github.com/ethlete-io/ethdk/commit/4fa9c9c21e66e25b5834ff61860883b6cc7e00d3) Thanks [@TomTomB](https://github.com/TomTomB)! - Add createOverlayHandler util

## 4.30.0

### Minor Changes

- [`46088bc`](https://github.com/ethlete-io/ethdk/commit/46088bcf49e595098438e2e73a02ab9f93568840) Thanks [@TomTomB](https://github.com/TomTomB)! - Add tel input component

## 4.29.1

### Patch Changes

- [`e63cfe8`](https://github.com/ethlete-io/ethdk/commit/e63cfe810bcba6cf2d7ac44b21607719395e0b3e) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix all masonry items getting placed on the same position (x:0, y:0)

## 4.29.0

### Minor Changes

- [`2032030`](https://github.com/ethlete-io/ethdk/commit/203203080dcd1e1b800135667a84232074f9250f) Thanks [@TomTomB](https://github.com/TomTomB)! - Add shift, mirrorWidth and referenceElement inputs to menu trigger directive

## 4.28.4

### Patch Changes

- [`df7b967`](https://github.com/ethlete-io/ethdk/commit/df7b9670a1f53d5ea7f331ea4c47be253f36ddc0) Thanks [@TomTomB](https://github.com/TomTomB)! - Prevent inputs from being able to receive focus while in a disabled state

## 4.28.3

### Patch Changes

- [`5ce9f36`](https://github.com/ethlete-io/ethdk/commit/5ce9f36a62797e734ad624346139c7a3884caa4f) Thanks [@TomTomB](https://github.com/TomTomB)! - Update to angular 18.1

## 4.28.2

### Patch Changes

- [`f5cffb2`](https://github.com/ethlete-io/ethdk/commit/f5cffb224229df8836ec35b97a329127427d559f) Thanks [@TomTomB](https://github.com/TomTomB)! - Do not error if an overlay is nested inside an other overlay and both are using the `OverlayMainDirective`. The error will still occur if the `OverlayMainDirective` gets used multiple times inside the same overlay.

- [`f5cffb2`](https://github.com/ethlete-io/ethdk/commit/f5cffb224229df8836ec35b97a329127427d559f) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix CSS class arrays inside overlay configs not getting merged properly and resulting in undefined. This applies to all `class` properties inside the overlay config. E.g. `containerClass`, `paneClass`, `overlayClass`, etc.

## 4.28.1

### Patch Changes

- [`04b10fd`](https://github.com/ethlete-io/ethdk/commit/04b10fdd2dae55b32b863cf9f576b5818478811a) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix source code getting pushed to npm instead of compiled dist code

## 4.28.0

### Minor Changes

- [`99e618a`](https://github.com/ethlete-io/ethdk/commit/99e618aa85c146946d11bbd5418979d22c1203e7) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `closeOnInteraction` input to menu checkbox and radio item

## 4.27.3

### Patch Changes

- [#1968](https://github.com/ethlete-io/ethdk/pull/1968) [`d926ec6`](https://github.com/ethlete-io/ethdk/commit/d926ec6ea19b15b56766a4a7667c6405e448756b) Thanks [@mmurakaru](https://github.com/mmurakaru)! - Refactor carousel component story

## 4.27.2

### Patch Changes

- [`69ee325`](https://github.com/ethlete-io/ethdk/commit/69ee32561bf0df78569a1649053a37edf9741b9c) Thanks [@TomTomB](https://github.com/TomTomB)! - Bump only for updating peer deps

## 4.27.1

### Patch Changes

- [`a99179d`](https://github.com/ethlete-io/ethdk/commit/a99179d73e2a5de624a7fee7c2394f8a34fbcd26) - Add missing default class to menu item

## 4.27.0

### Minor Changes

- [`f0149aa`](https://github.com/ethlete-io/ethdk/commit/f0149aa52178ece3a72f824a7156c990a6b53594) Thanks [@TomTomB](https://github.com/TomTomB)! - Add support for adding a search input into menus using the `etMenuSearchTemplate` directive.

## 4.26.0

### Minor Changes

- [`98b1995`](https://github.com/ethlete-io/ethdk/commit/98b1995d73518c710c6201da07e67f5f7bf19e74) Thanks [@TomTomB](https://github.com/TomTomB)! - Add time input component

### Patch Changes

- [`050f9a2`](https://github.com/ethlete-io/ethdk/commit/050f9a205832bfa1181706ad7b874f8866eab003) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix merging of classes inside overlay configs

## 4.25.2

### Patch Changes

- [`bd052eb`](https://github.com/ethlete-io/ethdk/commit/bd052eb14bf156d7e595bbed3b6f5fef86bf401a) Thanks [@TomTomB](https://github.com/TomTomB)! - Update due to typing changes from core package

## 4.25.1

### Patch Changes

- [`8bc0c1d`](https://github.com/ethlete-io/ethdk/commit/8bc0c1dfa133c2de51980f3ff75e1465201289f2) Thanks [@TomTomB](https://github.com/TomTomB)! - Do not throw errors in filter overlays during init phase

## 4.25.0

### Minor Changes

- [`c8e7940`](https://github.com/ethlete-io/ethdk/commit/c8e7940c4361635866d7893763b3870be34b6712) Thanks [@TomTomB](https://github.com/TomTomB)! - Add renderAs input to segmented button group to change it's base styling from buttons to tabs

## 4.24.3

### Patch Changes

- [`d86e8d8`](https://github.com/ethlete-io/ethdk/commit/d86e8d8b4ffa4a7432edb2aa1036e7849035a705) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix scrollable child styling if set to vertical

## 4.24.2

### Patch Changes

- [`f5b8412`](https://github.com/ethlete-io/ethdk/commit/f5b841212714b8a2e5823a2d1dd07d6c654dc9d5) Thanks [@TomTomB](https://github.com/TomTomB)! - Lower css specificity on component host element styles so they can be overridden using tailwind classes without the need for `!important`.
  This applies to the following components:
  - skeleton
  - scrollable
  - scrollable-placeholder

## 4.24.1

### Patch Changes

- [`ba2e546`](https://github.com/ethlete-io/ethdk/commit/ba2e54669666038da926808fcfdeacac93483eb3) Thanks [@TomTomB](https://github.com/TomTomB)! - Enhance performance by caching `getBoundingClientRect()` calls

## 4.24.0

### Minor Changes

- [`585d406`](https://github.com/ethlete-io/ethdk/commit/585d406c992c9afd537eeaace3e28ddeb518cdf6) Thanks [@TomTomB](https://github.com/TomTomB)! - Add a scrollable loading template directive (`ng-template[etScrollableLoadingTemplate]`) that can be used to show loading uis inside an already rendered scrollable component. Visibility is controlled via the `showLoadingTemplate` input. Positioning can be controlled via the `loadingTemplatePosition` input.

- [`585d406`](https://github.com/ethlete-io/ethdk/commit/585d406c992c9afd537eeaace3e28ddeb518cdf6) Thanks [@TomTomB](https://github.com/TomTomB)! - Add scrollable placeholder component for displaying initial loading states or using it inside deferred views. The component that should be rendered inside the placeholder can be configured using the scrollable placeholder item template directive (`ng-template[etScrollablePlaceholderItemTemplate]`). Additionally you can also supply a scrollable placeholder overlay template directive (`ng-template[etScrollablePlaceholderOverlayTemplate]`) that will be positioned on top of the placeholder.

## 4.23.6

### Patch Changes

- [`8a08672`](https://github.com/ethlete-io/ethdk/commit/8a086726225de55877358780bfbc5a624d8f56d5) Thanks [@TomTomB](https://github.com/TomTomB)! - Make sure the carousel progressing does not trigger change detection every 100ms

## 4.23.5

### Patch Changes

- [`241b099`](https://github.com/ethlete-io/ethdk/commit/241b09936c7e49b0adafb53b6124542a904e324c) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix scrollable navigation not updating in certain cases

## 4.23.4

### Patch Changes

- [`142b855`](https://github.com/ethlete-io/ethdk/commit/142b855bd19a219eb90d56999724001a8ce5e50b) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix transitions between navigation dots inside carousel component. Before, the exiting dot would not animate out properly resulting in a layout shift. Now, the exiting dot will animate out properly at the same time as the entering dot animates in.

## 4.23.3

### Patch Changes

- [`d7ac715`](https://github.com/ethlete-io/ethdk/commit/d7ac715d94d622ccb239b6e59237f85a5adee0cb) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix table busy not rendering the supplied template

## 4.23.2

### Patch Changes

- [`2c27678`](https://github.com/ethlete-io/ethdk/commit/2c27678f9e48f241df37073d43f736c9d08f3511) Thanks [@TomTomB](https://github.com/TomTomB)! - Update cursor drag styles

## 4.23.1

### Patch Changes

- [`d7ea5c7`](https://github.com/ethlete-io/ethdk/commit/d7ea5c74b2a76354b74956ce01ec95a37b04c42e) Thanks [@TomTomB](https://github.com/TomTomB)! - Render the scrollable footer only if scrolling is possible

## 4.23.0

### Minor Changes

- [`248297e`](https://github.com/ethlete-io/ethdk/commit/248297e93c364b51b339cec5337a2b2aa92211d6) Thanks [@TomTomB](https://github.com/TomTomB)! - Add imgLoaded and imgError events to et-picture

## 4.22.3

### Patch Changes

- [`c6530e0`](https://github.com/ethlete-io/ethdk/commit/c6530e02d0c3f6e8303f87967891dc307017dc0a) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix overlay menu styling

## 4.22.2

### Patch Changes

- [`150d025`](https://github.com/ethlete-io/ethdk/commit/150d02572fd8833a8ee8e4d155be0dc9d0806bcf) Thanks [@TomTomB](https://github.com/TomTomB)! - Change default css to darken non intersecting scrollable items from using filter to opacity

- [`150d025`](https://github.com/ethlete-io/ethdk/commit/150d02572fd8833a8ee8e4d155be0dc9d0806bcf) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix scrollable erroring if an intersection chance event gets emitted after the component was destroyed

- [`6a46084`](https://github.com/ethlete-io/ethdk/commit/6a460843b241a14ba550d8c82ec5df74f1945229) Thanks [@TomTomB](https://github.com/TomTomB)! - Correctly scroll the initial active element into view inside scrollable components based on supplied inputs

## 4.22.1

### Patch Changes

- [`180f754`](https://github.com/ethlete-io/ethdk/commit/180f75432d45efd91418dfd376a2421618e276ae) Thanks [@baltruschat](https://github.com/baltruschat)! - Fix: select nth-child only from .et-scrollable-container children

## 4.22.0

### Minor Changes

- [`abb8d8c`](https://github.com/ethlete-io/ethdk/commit/abb8d8c1ceac7f2d482b153991ed7a4222d409c9) Thanks [@TomTomB](https://github.com/TomTomB)! - Add support for darkening non fully visible elements inside scrollable component via the `darkenNonIntersectingItems` property. The amount of darkening can be controlled via the `--darken-non-intersecting-items-amount` CSS property.

## 4.21.0

### Minor Changes

- [`bc0339f`](https://github.com/ethlete-io/ethdk/commit/bc0339f854fa6f69543187206df0025c4be9c551) Thanks [@TomTomB](https://github.com/TomTomB)! - Remove the `et-scrollable-container-outer` div from the scrollable component. This should not affect any existing functionality, but please ensure that your styles are not dependent on this element.

- [`52840d2`](https://github.com/ethlete-io/ethdk/commit/52840d26ea4390a92a497f5940dc5d3921b69c8f) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `et-scrollable-item--not-intersecting` class to non intersection items inside scrollable component

## 4.20.0

### Minor Changes

- [#1792](https://github.com/ethlete-io/ethdk/pull/1792) [`69f4c3a`](https://github.com/ethlete-io/ethdk/commit/69f4c3ab1227f915edac10f1d335beabae69bc47) Thanks [@Marc-BrauneDigital](https://github.com/Marc-BrauneDigital)! - Add `buttonPosition` input to scrollable component. Using this option, you can position the scrollable forward/backward buttons either on top of the scrollable content (default) or outside of it at the bottom of the container.

- [#1796](https://github.com/ethlete-io/ethdk/pull/1796) [`e2df666`](https://github.com/ethlete-io/ethdk/commit/e2df66662982141511dc4c952e0c8bb3877f049d) Thanks [@Marc-BrauneDigital](https://github.com/Marc-BrauneDigital)! - Refactor scrollable navigation so that all options get rendered and the active item is centered through translateX

- [#1792](https://github.com/ethlete-io/ethdk/pull/1792) [`69f4c3a`](https://github.com/ethlete-io/ethdk/commit/69f4c3ab1227f915edac10f1d335beabae69bc47) Thanks [@Marc-BrauneDigital](https://github.com/Marc-BrauneDigital)! - Add `scrollOrigin` input to scrollable component. Using this option, you can override the default scroll origin of the scrollable component if e.g the forward/backward button is clicked.

## 4.19.6

### Patch Changes

- [`53fba08`](https://github.com/ethlete-io/ethdk/commit/53fba08f5810e50fc9db56a1389339685683da5b) Thanks [@TomTomB](https://github.com/TomTomB)! - Revert backdrop z-index changes

## 4.19.5

### Patch Changes

- [`b3ddafc`](https://github.com/ethlete-io/ethdk/commit/b3ddafcde04b5a84a38c583bf8bc13a764744b30) Thanks [@TomTomB](https://github.com/TomTomB)! - Don't flash the success or error state directly after query button render if the query is already in a success or failure state.

- [`68986a5`](https://github.com/ethlete-io/ethdk/commit/68986a561d7943a59e515d743e7b06b0340d337d) Thanks [@TomTomB](https://github.com/TomTomB)! - Ensue overlays are always on top of backdrops - even in Safari where z-index seems to be bugged sometimes

## 4.19.4

### Patch Changes

- [`3968359`](https://github.com/ethlete-io/ethdk/commit/39683598d2de8fda2906e63b883a261decd9aeb2) Thanks [@TomTomB](https://github.com/TomTomB)! - Make sure the overlay body container is always at least 100% in height

## 4.19.3

### Patch Changes

- [`cbb6e88`](https://github.com/ethlete-io/ethdk/commit/cbb6e88ad689bf088647c1925ab2ddf5b1ac9c02) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing boolean transformer to overlay main enabled input

## 4.19.2

### Patch Changes

- [`38d89b3`](https://github.com/ethlete-io/ethdk/commit/38d89b3f8d01c1b3da6ba41211f160629f67d6de) Thanks [@TomTomB](https://github.com/TomTomB)! - Add layouting support for overlay router disabled template

## 4.19.1

### Patch Changes

- [`a9fa205`](https://github.com/ethlete-io/ethdk/commit/a9fa20593545a39a40608b75a3e3ed2387fb347b) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing export

## 4.19.0

### Minor Changes

- [`4fc95a8`](https://github.com/ethlete-io/ethdk/commit/4fc95a85c6c6181585e205b6cd1db2ee83964bd4) Thanks [@TomTomB](https://github.com/TomTomB)! - Add disabled property to overlay router outlet

- [`4fc95a8`](https://github.com/ethlete-io/ethdk/commit/4fc95a85c6c6181585e205b6cd1db2ee83964bd4) Thanks [@TomTomB](https://github.com/TomTomB)! - Add overlay router outlet disabled template directive to make the disabled state of overlay router outlets customizable

## 4.18.2

### Patch Changes

- [`3719fe8`](https://github.com/ethlete-io/ethdk/commit/3719fe858535fb2ece5c130da6b8f78771809147) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix even more overflow issues

## 4.18.1

### Patch Changes

- [`5c9035d`](https://github.com/ethlete-io/ethdk/commit/5c9035d49ed5114cdc9b03eb65ec4f19b4bac180) Thanks [@TomTomB](https://github.com/TomTomB)! - Overflow issue style fix

## 4.18.0

### Minor Changes

- [`04718f6`](https://github.com/ethlete-io/ethdk/commit/04718f6607268c14168316b164d2541166d4c1c8) Thanks [@TomTomB](https://github.com/TomTomB)! - Add compare fn option to the overlay dismiss checker util

### Patch Changes

- [`6beb34e`](https://github.com/ethlete-io/ethdk/commit/6beb34ea2c00259b1e224cd4548625c709ae6af3) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix overflow issues when the overlay main is not applied via host directive but instead is a sibling of the host element.

## 4.17.2

### Patch Changes

- [`ece485f`](https://github.com/ethlete-io/ethdk/commit/ece485f51b3bcd132c4ea19a9a9fda2ed4dc5021) Thanks [@TomTomB](https://github.com/TomTomB)! - Set the inline tabs body wrapper to display grid to prevent layout issues when preserve content is set to true.

## 4.17.1

### Patch Changes

- [`765df8d`](https://github.com/ethlete-io/ethdk/commit/765df8ddd6a1a36a3f438e595eceb075ba286e52) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose the current page wapper element inside the overlay router outlet

- [`765df8d`](https://github.com/ethlete-io/ethdk/commit/765df8ddd6a1a36a3f438e595eceb075ba286e52) Thanks [@TomTomB](https://github.com/TomTomB)! - Correctly apply language inside query errors

## 4.17.0

### Minor Changes

- [`ba56760`](https://github.com/ethlete-io/ethdk/commit/ba56760d0dc207f8382afa23bae172673507c08d) Thanks [@TomTomB](https://github.com/TomTomB)! - Add `OverlaySharedRouteTemplateDirective` and `OverlaySharedRouteTemplateOutletComponent` to be able to share overlay ui parts between pages. For more information visit the [docs](https://ethlete-sdk.web.app/?path=/docs/cdk-overlay-overlay--docs#sharing-template-parts-between-overlay-pages).

### Patch Changes

- [`f7f3219`](https://github.com/ethlete-io/ethdk/commit/f7f32191f297a560f7386e849306f06536193491) Thanks [@TomTomB](https://github.com/TomTomB)! - Make every page inside a overlay router outlet a scrollable container on its own. This prevents issues during page transitions. This also removes the need for the `containsOverflowRegion` property being set on a `OverlayRouterOutletComponent` if the page itself is should not be scrollable but some of its children are. Thus, the `containsOverflowRegion` property has been removed. This is not a breaking change, since the property now simply does nothing.

## 4.16.3

### Patch Changes

- [`689ecc1`](https://github.com/ethlete-io/ethdk/commit/689ecc1d7480e56a871ba46cd75a0c26c200d198) Thanks [@TomTomB](https://github.com/TomTomB)! - Add additional checks to scrollable can scroll state to prevent rounding errors when display scaling is active

## 4.16.2

### Patch Changes

- [`35f5ca2`](https://github.com/ethlete-io/ethdk/commit/35f5ca2720b2f0ed9122540634986e4411e3fd0c) Thanks [@TomTomB](https://github.com/TomTomB)! - Put the nav tab outlet into a grid layout to prevent overflow issues

- [`26c0733`](https://github.com/ethlete-io/ethdk/commit/26c0733f4d0a942835161af11f022ee382098142) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix signal bindings in picture component

## 4.16.1

### Patch Changes

- [`de8fe79`](https://github.com/ethlete-io/ethdk/commit/de8fe79e35010fd9eac502a8f3187dab3a5d83d7) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing input transforms for booleans and numbers

## 4.16.0

### Minor Changes

- [`ef63100`](https://github.com/ethlete-io/ethdk/commit/ef6310039b70c0321021a532b5818822518f47c6) Thanks [@TomTomB](https://github.com/TomTomB)! - Removed the `normalizeSource` pipe. Use the `normalizePictureSource` function instead inside something like a `computed`.

- [`ef63100`](https://github.com/ethlete-io/ethdk/commit/ef6310039b70c0321021a532b5818822518f47c6) Thanks [@TomTomB](https://github.com/TomTomB)! - The `normalizeSource` function was renamed to `normalizePictureSource` to better reflect its purpose.

## 4.15.0

### Minor Changes

- [`b2828c8`](https://github.com/ethlete-io/ethdk/commit/b2828c8807a3fdba53bf07ef3291872a19a8d8ba) Thanks [@TomTomB](https://github.com/TomTomB)! - Add carousel component and util directives

## 4.14.5

### Patch Changes

- [`ceb3b6f`](https://github.com/ethlete-io/ethdk/commit/ceb3b6f737df95e105fab73c80316d37d2897e1a) Thanks [@TomTomB](https://github.com/TomTomB)! - Set animation to vertical if an overlay with sidebar is rendered.

## 4.14.4

### Patch Changes

- [`523dcb5`](https://github.com/ethlete-io/ethdk/commit/523dcb529fc6604ea9a9bedb6157c87442a0c51a) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix overlay body container styling issues if the router does not contain an overflow region

## 4.14.3

### Patch Changes

- [`524323d`](https://github.com/ethlete-io/ethdk/commit/524323d426a4c2fe1d41c1a33003464a1acd49af) Thanks [@TomTomB](https://github.com/TomTomB)! - Make the component generic optional inside the `FilterOverlayService`

- [`8bbd07c`](https://github.com/ethlete-io/ethdk/commit/8bbd07c7cc85372ceb8c38ecdd2917b899ebd39f) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to define a custom scrollable area inside an overlay body

## 4.14.2

### Patch Changes

- [`6c2833d`](https://github.com/ethlete-io/ethdk/commit/6c2833d41a0759bb019e7d4b95547abf804cba84) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing type inference to `provideFilterOverlayConfig` method.

## 4.14.1

### Patch Changes

- [`f822734`](https://github.com/ethlete-io/ethdk/commit/f822734755d9c163210b41af0a60aa673432443b) Thanks [@TomTomB](https://github.com/TomTomB)! - Do not auto provide `FilterOverlayService`, `OverlayRouterService` nor `SidebarOverlayService` in their respective `provideConfig` methods.

- [`cd1119f`](https://github.com/ethlete-io/ethdk/commit/cd1119f7753610f49ddc5b8c25bc0ef49f2a08d4) Thanks [@TomTomB](https://github.com/TomTomB)! - Minor overlay router style fixes

## 4.14.0

### Minor Changes

- [`e0ae553`](https://github.com/ethlete-io/ethdk/commit/e0ae55370f6ea83dca8fead0499db9e7b08c7c99) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to configure the transition type for overlay router outlets

- [`e415ca1`](https://github.com/ethlete-io/ethdk/commit/e415ca10245c42fa681762b0929ddd2758985e5f) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to configure dividers inside overlay sidebar page

## 4.13.1

### Patch Changes

- [`cba56b3`](https://github.com/ethlete-io/ethdk/commit/cba56b3be3ebdf92d268a447926f888323a95add) Thanks [@TomTomB](https://github.com/TomTomB)! - Don't navigate to the root page as soon as an overlay with routing get's opened

## 4.13.0

### Minor Changes

- [`81c273f`](https://github.com/ethlete-io/ethdk/commit/81c273fdf7c3c8bacb8e0dbcccfd45a23378dcfa) Thanks [@TomTomB](https://github.com/TomTomB)! - Overlays with routing now keep their navigation history inside the url via query param. This allows for back/forward navigation using the browser ui.

## 4.12.0

### Minor Changes

- [`2740de4`](https://github.com/ethlete-io/ethdk/commit/2740de456d947911d98d89386a880a4abc6f19a1) Thanks [@TomTomB](https://github.com/TomTomB)! - Add options to overlay position builder presets to configure the used breakpoint

- [`2740de4`](https://github.com/ethlete-io/ethdk/commit/2740de456d947911d98d89386a880a4abc6f19a1) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to overlay router link directive to explicitly set the navigation direction to control the played animation

## 4.11.1

### Patch Changes

- [`1be4c2a`](https://github.com/ethlete-io/ethdk/commit/1be4c2ae05f98da78e03919dea714b6b0c690bf8) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing overlay exports

## 4.11.0

### Minor Changes

- [`969c3ef`](https://github.com/ethlete-io/ethdk/commit/969c3ef83bfc0840e5fa658484a27a50bebf72f7) Thanks [@TomTomB](https://github.com/TomTomB)! - Breaking: Filter overlay has been removed. Use the standard `OverlayService` instead and put the `provideFilterOverlayConfig` into the providers array when creating the overlay. Please refer to the documentation for more information on routing etc.

- [`969c3ef`](https://github.com/ethlete-io/ethdk/commit/969c3ef83bfc0840e5fa658484a27a50bebf72f7) Thanks [@TomTomB](https://github.com/TomTomB)! - Add helpers for creating overlays with routing as well as overlays with a sidebar. Please refer to the documentation for more information.

## 4.10.1

### Patch Changes

- [`6086268`](https://github.com/ethlete-io/ethdk/commit/60862685820a08524ea9a641c9144ad1f821a19b) Thanks [@TomTomB](https://github.com/TomTomB)! - Dont render scrollable navigation until we have more than one item inside

## 4.10.0

### Minor Changes

- [#1614](https://github.com/ethlete-io/ethdk/pull/1614) [`5f414b9`](https://github.com/ethlete-io/ethdk/commit/5f414b96362366f650945835b87d3cf8ce292bc1) Thanks [@TomTomB](https://github.com/TomTomB)! - Add back exports for menu checkbox + radio items and groups

### Patch Changes

- [`22380cf`](https://github.com/ethlete-io/ethdk/commit/22380cf9d4534a005b5ceeab954389053c99a258) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix scrollable breaking when the item size is set to full due to a css bug

## 4.9.2

### Patch Changes

- [#1603](https://github.com/ethlete-io/ethdk/pull/1603) [`368e4a5`](https://github.com/ethlete-io/ethdk/commit/368e4a5110476a287c27e09ab65c8953d9991c7e) Thanks [@TomTomB](https://github.com/TomTomB)! - Correctly parse symfony form list errors inside query error directive

## 4.9.1

### Patch Changes

- [`580870c`](https://github.com/ethlete-io/ethdk/commit/580870c38ff08174e27dd3cf75bb85ae9fbe5104) Thanks [@TomTomB](https://github.com/TomTomB)! - Add a wrapper div to the query error template to make it usable with container queries

## 4.9.0

### Minor Changes

- [#1547](https://github.com/ethlete-io/ethdk/pull/1547) [`0584219`](https://github.com/ethlete-io/ethdk/commit/0584219651a107dc486d5499b8b708cd2cebf145) Thanks [@Marc-BrauneDigital](https://github.com/Marc-BrauneDigital)! - Include ifSupportsShowPickerDirective in input imports

## 4.8.0

### Minor Changes

- [#1545](https://github.com/ethlete-io/ethdk/pull/1545) [`31cdd58`](https://github.com/ethlete-io/ethdk/commit/31cdd582e04ed0ba582d211564e3b5b8908ff925) Thanks [@Marc-BrauneDigital](https://github.com/Marc-BrauneDigital)! - Add if-supports-show-picker directive

## 4.7.2

### Patch Changes

- [`d1c6fa6`](https://github.com/ethlete-io/ethdk/commit/d1c6fa6be7e131559623b52f2fe85840dc241c57) Thanks [@TomTomB](https://github.com/TomTomB)! - Do not override user defined inputs with default values in menu trigger directive

## 4.7.1

### Patch Changes

- [`a3803dc`](https://github.com/ethlete-io/ethdk/commit/a3803dc8c5fd911856318ea3aa51d787688c7aa5) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose animated overlay inputs in menu trigger

## 4.7.0

### Minor Changes

- [`47f6e7b`](https://github.com/ethlete-io/ethdk/commit/47f6e7bb0b9902a8b2a75d155b751c68a05c26a9) Thanks [@TomTomB](https://github.com/TomTomB)! - Add german translations for query error directive

### Patch Changes

- [`aae34e8`](https://github.com/ethlete-io/ethdk/commit/aae34e8736c62487f783c6bb8e2478439db57a4c) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix table from throwing erros during creation

## 4.6.0

### Minor Changes

- [`10f942c`](https://github.com/ethlete-io/ethdk/commit/10f942c05aa88278cd8995947e6d06dfae9dc10a) Thanks [@TomTomB](https://github.com/TomTomB)! - Convert the default ok response title to something more meaningful inside query error directive

## 4.5.0

### Minor Changes

- [`098b3fc`](https://github.com/ethlete-io/ethdk/commit/098b3fcac43894f2be7b1eaea4b1432f6258a058) Thanks [@TomTomB](https://github.com/TomTomB)! - Add date time input component

- [`8a23b81`](https://github.com/ethlete-io/ethdk/commit/8a23b811e1ce9b46579238cc446d0dbd933309ae) Thanks [@TomTomB](https://github.com/TomTomB)! - Add support for checkbox and radio items inside menu and promote menu components to stable

- [`02c1715`](https://github.com/ethlete-io/ethdk/commit/02c17152717638f3d917b629afa81009ec0d4fdd) Thanks [@TomTomB](https://github.com/TomTomB)! - Add show picker trigger directive

## 4.4.0

### Minor Changes

- [`6de32d276550ae09c1d70b0afe39148ba65a1919`](https://github.com/ethlete-io/ethdk/commit/6de32d276550ae09c1d70b0afe39148ba65a1919) Thanks [@TomTomB](https://github.com/TomTomB)! - Add layout components & directives for overlays.

  You can now use the `et-overlay-body` component directive and the `et-overlay-header` and `et-overlay-footer` directives inside your overlay templates.
  The body component directive allows for scrolling content inside the overlay. The header and footer directives are used to position content at the top and bottom of the overlay respectively. The body component directive also allows for displaying dividers between the header, body and footer content via the `dividers` input. The input can be set to `"static"` to always display the dividers or `"dynamic"` to automatically hide the dividers when the the user scrolls to the top or bottom of the overlay respectively.

  Example usage inside your overlay template. Note that the directives must be **direct children** of the overlay template.

  ```html
  <et-overlay-header>
    <h1>Overlay Header</h1>
  </et-overlay-header>
  <et-overlay-body dividers="dynamic">
    <p>Overlay Body</p>
  </et-overlay-body>
  <et-overlay-footer>
    <p>Overlay Footer</p>
  </et-overlay-footer>
  ```

  Or if you want to use the directives on existing elements. Note that **the body is a component** itself so it can't be placed on an other Angular component.

  ```html
  <div etOverlayHeader>
    <h1>Overlay Header</h1>
  </div>
  <div et-overlay-body dividers="dynamic">
    <p>Overlay Body</p>
  </div>
  <div etOverlayFooter>
    <p>Overlay Footer</p>
  </div>
  ```

- [`6de32d276550ae09c1d70b0afe39148ba65a1919`](https://github.com/ethlete-io/ethdk/commit/6de32d276550ae09c1d70b0afe39148ba65a1919) Thanks [@TomTomB](https://github.com/TomTomB)! - Add a drag handle element to the overlay template. This element will automatically be visible when the overlay is a bottom sheet.

  **This might break your existing overlay templates** if you already have a drag handle element in your template. In that case you can simply hide it using CSS.

  ```css
  .et-overlay-container-drag-handle {
    display: none !important;
  }
  ```

## 4.3.5

### Patch Changes

- [`2c9eb9a5`](https://github.com/ethlete-io/ethdk/commit/2c9eb9a587055ec537c4802e7a0ad86cb6944418) Thanks [@TomTomB](https://github.com/TomTomB)! - Auto focus active option inside cdk menu containing checked elements

## 4.3.4

### Patch Changes

- [#1261](https://github.com/ethlete-io/ethdk/pull/1261) [`59dff1be`](https://github.com/ethlete-io/ethdk/commit/59dff1befc28e14b7d43afc70dec923b3d244466) Thanks [@Gw3i](https://github.com/Gw3i)! - Add missing `NgFor` import inside combobox body

## 4.3.3

### Patch Changes

- [`836768bc`](https://github.com/ethlete-io/ethdk/commit/836768bc16098ba80f80af0d62391cc4b0ae7617) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix template of combobox body after new control flow migration

## 4.3.2

### Patch Changes

- [`2d37da99`](https://github.com/ethlete-io/ethdk/commit/2d37da99d930b0e8da1bf5aaf2656a9db80fb33f) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix overlay position breaking if the overlay gets closed and opened rapidly

- [`57cecd4c`](https://github.com/ethlete-io/ethdk/commit/57cecd4c6e529c97af730c9280aee1bdaebd7e59) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix ignored scrollable children not being ignored

- [`523d7665`](https://github.com/ethlete-io/ethdk/commit/523d7665eb14242647d1bf3f6cb1dc82f68f1eba) Thanks [@TomTomB](https://github.com/TomTomB)! - Disable tab index for scrollable navigation

## 4.3.1

### Patch Changes

- [`3827b45f`](https://github.com/ethlete-io/ethdk/commit/3827b45ff923d82bc257896662aee6d1fe150697) Thanks [@TomTomB](https://github.com/TomTomB)! - Replace `etIsActiveElement` usage with `etScrollableIsActiveChild` inside scrollable components

## 4.3.0

### Minor Changes

- [`d929926c`](https://github.com/ethlete-io/ethdk/commit/d929926cbb0a50bd299509aeb0424de4c39cfa26) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to display navigation dots below scrollable component

### Patch Changes

- [`7806a21d`](https://github.com/ethlete-io/ethdk/commit/7806a21db827e68002c512ffe6ad86bae072755b) Thanks [@TomTomB](https://github.com/TomTomB)! - Don't require the usage of `etIsElement` on scrollable component children

- [`89fea95d`](https://github.com/ethlete-io/ethdk/commit/89fea95d371e43a52eb5bfa9c049d6f3b6068554) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix scroll snapping inside scrollable component

## 4.2.2

### Patch Changes

- [`748a7815`](https://github.com/ethlete-io/ethdk/commit/748a781501ec9a3ab01edf05895f47a3e31da27a) Thanks [@TomTomB](https://github.com/TomTomB)! - Remove old grid styling from scrollable

- [`7c9ac832`](https://github.com/ethlete-io/ethdk/commit/7c9ac8320faf63447c69928160c9eda0354e39d0) Thanks [@TomTomB](https://github.com/TomTomB)! - Use scrollable element as root for internal intersection observer

## 4.2.1

### Patch Changes

- [`bc4d3079`](https://github.com/ethlete-io/ethdk/commit/bc4d3079c355be1841c9b9a0075bf49ab941e217) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix scrollable masks not hiding sometimes

- [`2a75a9d8`](https://github.com/ethlete-io/ethdk/commit/2a75a9d856b6f5190570ac2bebcc02afdd409745) Thanks [@TomTomB](https://github.com/TomTomB)! - Migrate to new control flow

## 4.2.0

### Minor Changes

- [`8a714a01`](https://github.com/ethlete-io/ethdk/commit/8a714a0147a58fa84c9258fd4b14ffdc835b3442) Thanks [@TomTomB](https://github.com/TomTomB)! - Update to Angular 17

## 4.1.0

### Minor Changes

- [#1093](https://github.com/ethlete-io/ethdk/pull/1093) [`2ae10f5e`](https://github.com/ethlete-io/ethdk/commit/2ae10f5e81feb89ba0a49ff3510df8a2a15e910d) Thanks [@Gw3i](https://github.com/Gw3i)! - Check native inputs if they are never empty and set `et-native-input-is-never-empty` class on it's form field component if true

## 4.0.4

### Patch Changes

- [`a81ffe7d`](https://github.com/ethlete-io/ethdk/commit/a81ffe7d6b554fb3f44109237bbee47ceeea8fe1) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing deprecations

## 4.0.3

### Patch Changes

- Updated dependencies [[`ce7e1055`](https://github.com/ethlete-io/ethdk/commit/ce7e1055cc24018d8e0ac3550a7ceb8ad96253f0)]:
  - @ethlete/types@1.6.2
  - @ethlete/core@4.0.3
  - @ethlete/query@5.0.3

## 4.0.2

### Patch Changes

- Updated dependencies [[`3216a9aa`](https://github.com/ethlete-io/ethdk/commit/3216a9aaa6baa0c846d1702562b3959bec5fbac7)]:
  - @ethlete/types@1.6.1
  - @ethlete/core@4.0.2
  - @ethlete/query@5.0.2

## 4.0.1

### Patch Changes

- Updated dependencies [[`3f77e8d5`](https://github.com/ethlete-io/ethdk/commit/3f77e8d52a5ba45c4f3da4e34dcc08e0561ae04d)]:
  - @ethlete/core@4.0.1
  - @ethlete/query@5.0.1

## 4.0.0

### Minor Changes

- [`2ded18ef`](https://github.com/ethlete-io/ethdk/commit/2ded18ef14115c9c9e2fb4f86c688d436c807766) Thanks [@TomTomB](https://github.com/TomTomB)! - Add method to update the overlay dismiss checker default form value after initialization

### Patch Changes

- Updated dependencies [[`82f62921`](https://github.com/ethlete-io/ethdk/commit/82f629215c085a4f6d78f36a8981e34f4e626bbd)]:
  - @ethlete/types@1.6.0
  - @ethlete/core@4.0.0
  - @ethlete/query@5.0.0

## 3.22.9

### Patch Changes

- [`1058285f`](https://github.com/ethlete-io/ethdk/commit/1058285f0686d4e8cb53e2d6ee7146ccaecaa9a1) Thanks [@TomTomB](https://github.com/TomTomB)! - fix radio check class binding

## 3.22.8

### Patch Changes

- [`abf73b9f`](https://github.com/ethlete-io/ethdk/commit/abf73b9f7dad8b856b673d231c3476bf2448d464) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix checked class not being applied to radio field

## 3.22.7

### Patch Changes

- [`0328fb76`](https://github.com/ethlete-io/ethdk/commit/0328fb769ca53042835826c1967b8d2f25072d63) Thanks [@TomTomB](https://github.com/TomTomB)! - Dependency sync only

- Updated dependencies [[`0328fb76`](https://github.com/ethlete-io/ethdk/commit/0328fb769ca53042835826c1967b8d2f25072d63)]:
  - @ethlete/core@3.13.2
  - @ethlete/query@4.20.5
  - @ethlete/theming@2.3.1
  - @ethlete/types@1.5.1

## 3.22.6

### Patch Changes

- [`bec198dc`](https://github.com/ethlete-io/ethdk/commit/bec198dc5dce062007b78637df51e5c16a29de5f) Thanks [@TomTomB](https://github.com/TomTomB)! - Add et-pressed class to button directive

## 3.22.5

### Patch Changes

- [`3224ab6b`](https://github.com/ethlete-io/ethdk/commit/3224ab6bccdab164435ba698c708f302ad3b8a84) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix selectedIndexChange event not being emitted in inline tabs

## 3.22.4

### Patch Changes

- [`040bda2e`](https://github.com/ethlete-io/ethdk/commit/040bda2efaf07d0b1d58ccb0b4e3f5eaa6c4103a) Thanks [@TomTomB](https://github.com/TomTomB)! - Shorten the time the query button takes to transition between states

## 3.22.3

### Patch Changes

- [`ff3d0425`](https://github.com/ethlete-io/ethdk/commit/ff3d04259b3ccfed6c7aff548a4a9afd4f7f3fd2) Thanks [@TomTomB](https://github.com/TomTomB)! - Ignore forced close events in overlay dismiss checker and cleanup after the checker was unsubscribed

## 3.22.2

### Patch Changes

- [`822e7bf5`](https://github.com/ethlete-io/ethdk/commit/822e7bf5193889345040b2fdc6de8d0868bdce72) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix overlays being unable to close if a overlay dismiss checker was active and its provided form was in the initial state

## 3.22.1

### Patch Changes

- [`acfb8522`](https://github.com/ethlete-io/ethdk/commit/acfb852234a177ba9d4b4fab78905a586656a9fa) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix selection model options always being disabled

## 3.22.0

### Minor Changes

- [`bd94df6f`](https://github.com/ethlete-io/ethdk/commit/bd94df6f5508c32ea4e170f38fc2490dddea0f77) Thanks [@TomTomB](https://github.com/TomTomB)! - Add bindDisabled input to combobox

- [`f2465c10`](https://github.com/ethlete-io/ethdk/commit/f2465c105d96c203d3e313f5e116f42025928453) Thanks [@TomTomB](https://github.com/TomTomB)! - Add createOverlayDismissChecker util for preventing accidentally closing overlays containing changed form data.

### Patch Changes

- [`3b59594a`](https://github.com/ethlete-io/ethdk/commit/3b59594a993b3ccf06e64d872d2c17dfa96412a4) Thanks [@TomTomB](https://github.com/TomTomB)! - Overlay no longer closes by pressing esc if an inner overlay (like a tooltip) is open

- [`376248cf`](https://github.com/ethlete-io/ethdk/commit/376248cf8ed47d7d8330862ea531f0350effc873) Thanks [@TomTomB](https://github.com/TomTomB)! - Dont render combobox options if error is present

- [`03a8c31b`](https://github.com/ethlete-io/ethdk/commit/03a8c31b369167a185f681a53bf621ab371d7b08) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix conflicting angular selectors

## 3.21.0

### Minor Changes

- [#1034](https://github.com/ethlete-io/ethdk/pull/1034) [`1d69f6c1`](https://github.com/ethlete-io/ethdk/commit/1d69f6c129eb4457a5089083813fc3ff6e65bd41) Thanks [@Marc-BrauneDigital](https://github.com/Marc-BrauneDigital)! - Sources and default source now accept string as well as PictureSource
  Add normalizeSourcePipe

## 3.20.1

### Patch Changes

- [`b3af1e49`](https://github.com/ethlete-io/ethdk/commit/b3af1e49d0b8436b8bd7ab26f46e70975fc043b3) Thanks [@TomTomB](https://github.com/TomTomB)! - Set active option also via hover in select and combobox

## 3.20.0

### Minor Changes

- [`41e6e320`](https://github.com/ethlete-io/ethdk/commit/41e6e32047598c9e49f0a6808402df3e7293ed31) Thanks [@TomTomB](https://github.com/TomTomB)! - Add inputs to pass to combobox custom component parts

## 3.19.2

### Patch Changes

- [`df887bf2`](https://github.com/ethlete-io/ethdk/commit/df887bf295417edf634d0a2b7be3d94739548fa1) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing support for theming inside overlays

- [`6a484e3f`](https://github.com/ethlete-io/ethdk/commit/6a484e3f63cd33b2d5a46d325379fad8772c7467) Thanks [@TomTomB](https://github.com/TomTomB)! - Bind picture default source to srcset instead of src

## 3.19.1

### Patch Changes

- [`f1b8cd9f`](https://github.com/ethlete-io/ethdk/commit/f1b8cd9f401b0c75a4d4621fe585baaa82b2f111) Thanks [@TomTomB](https://github.com/TomTomB)! - Switch from createReactiveBindings to signal versions

## 3.19.0

### Minor Changes

- [`45a0abb2`](https://github.com/ethlete-io/ethdk/commit/45a0abb20ab16cace253d08477ec9ee4e5a9ce49) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow pagination anchor binding to be of type element ref

### Patch Changes

- [`954dfe82`](https://github.com/ethlete-io/ethdk/commit/954dfe825dcea3ef1e8bc78cfdc3e37247827265) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix rich filter visibility classes sometimes not being applied correctly

## 3.18.3

### Patch Changes

- [`9957ee89`](https://github.com/ethlete-io/ethdk/commit/9957ee8958e489f7cf1bf33f6b307301f6118683) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix minor issues

## 3.18.2

### Patch Changes

- [`cb20e88f`](https://github.com/ethlete-io/ethdk/commit/cb20e88feab4c71cbaa6813853ea42d2bc8ecde5) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing reset option to selection list

## 3.18.1

### Patch Changes

- [`8e413111`](https://github.com/ethlete-io/ethdk/commit/8e4131116df87095ab5ce83266a842ff47a653b4) Thanks [@TomTomB](https://github.com/TomTomB)! - Do not close an onverlay if esc gets pressed inside a non empty seach input

- [`5de622fc`](https://github.com/ethlete-io/ethdk/commit/5de622fc257cc90134ae3ba9ab4774986ee78236) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix current active route getting lost inside filter overlay sometimes

- [`4c32357c`](https://github.com/ethlete-io/ethdk/commit/4c32357c4a20597d32ce75cc17b1924db04cbb8a) Thanks [@TomTomB](https://github.com/TomTomB)! - Dont close overlays if esc gets pressed inside an open select or combobox

- [`e8c76d30`](https://github.com/ethlete-io/ethdk/commit/e8c76d30e1cd09f600710e24fed0bbeae8215954) Thanks [@TomTomB](https://github.com/TomTomB)! - Add backwards animation to filter overlay

## 3.18.0

### Minor Changes

- [`fe654949`](https://github.com/ethlete-io/ethdk/commit/fe654949e47909e82a00de34aed1894c5d4afeb7) Thanks [@TomTomB](https://github.com/TomTomB)! - Add rich filter component and directives

## 3.17.0

### Minor Changes

- [`63067a60`](https://github.com/ethlete-io/ethdk/commit/63067a609227694a897c8cfcd425250f1eaff7d2) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose a didUpdate dialog result from filter overlays after close

## 3.16.1

### Patch Changes

- [`77117b41`](https://github.com/ethlete-io/ethdk/commit/77117b41fb7d64efaac3b10fa938f820c3713356) Thanks [@TomTomB](https://github.com/TomTomB)! - Stop propagation of esc keyboard events inside search input

## 3.16.0

### Minor Changes

- [`b6029d14`](https://github.com/ethlete-io/ethdk/commit/b6029d14e182e7b4948e98a35062fba2b3b89bb7) Thanks [@TomTomB](https://github.com/TomTomB)! - Add radio and checkbox dummy markup to selection list option

### Patch Changes

- [`afed908d`](https://github.com/ethlete-io/ethdk/commit/afed908d4be1f529d12c1c6d73cfc119e783f5ca) Thanks [@TomTomB](https://github.com/TomTomB)! - Transition adjustments

## 3.15.2

### Patch Changes

- [`060bf1e4`](https://github.com/ethlete-io/ethdk/commit/060bf1e4eb13ef5d0af3f3c0003601e4c92963fe) Thanks [@TomTomB](https://github.com/TomTomB)! - Minor css issues

## 3.15.1

### Patch Changes

- [`5b9d1b45`](https://github.com/ethlete-io/ethdk/commit/5b9d1b459b7496664f9ccbb682974122c77ee12a) Thanks [@TomTomB](https://github.com/TomTomB)! - Minor css adjustments

## 3.15.0

### Minor Changes

- [`a0f57eef`](https://github.com/ethlete-io/ethdk/commit/a0f57eef974a363df34d88bd18c4d7692d0a0446) Thanks [@TomTomB](https://github.com/TomTomB)! - Add alternate selectors for radio card field and checkbox card field to display them as cards

## 3.14.0

### Minor Changes

- [`be0f2915`](https://github.com/ethlete-io/ethdk/commit/be0f2915c99f833e740b0b11148067214ccff55e) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing provide and other utils to filter overlay

## 3.13.0

### Minor Changes

- [`3b3fae1a`](https://github.com/ethlete-io/ethdk/commit/3b3fae1a8f8c8e4745be1846174dec7ca06de461) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to overlay breakpoint config to controll if a transform origin should be set

### Patch Changes

- [`b2584b7b`](https://github.com/ethlete-io/ethdk/commit/b2584b7bbc73e71eb516e08024203ba1b04d2701) Thanks [@TomTomB](https://github.com/TomTomB)! - Remove transform from root element due to issues with fixed components

- [`f0a3148b`](https://github.com/ethlete-io/ethdk/commit/f0a3148b22cb68433763dd65822652869131f704) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing exports

## 3.12.0

### Minor Changes

- [`cf264dbb`](https://github.com/ethlete-io/ethdk/commit/cf264dbbcdc513c7b2d55a0a910c9119300b619c) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow setting an origin inside overlay creation

## 3.11.0

### Minor Changes

- [`4a705a0b`](https://github.com/ethlete-io/ethdk/commit/4a705a0bfb048c586682482f62379d15cdaecbf2) Thanks [@TomTomB](https://github.com/TomTomB)! - Add filter overlay components

### Patch Changes

- [`3e2b4a0e`](https://github.com/ethlete-io/ethdk/commit/3e2b4a0e6c2b8b494e0fe5b1f60afd872e403fb2) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose missing inputs in combobox

## 3.10.0

### Minor Changes

- [`0b6eee00`](https://github.com/ethlete-io/ethdk/commit/0b6eee005dc54223957be4385cb87e5dfbae461b) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to display a hint at the end of a combobox option list

### Patch Changes

- [`c7b649f5`](https://github.com/ethlete-io/ethdk/commit/c7b649f5ac117b2c73d04d295be23a0fddb4ef1a) Thanks [@TomTomB](https://github.com/TomTomB)! - Dont re render the whole pagination on page chage

## 3.9.1

### Patch Changes

- [#924](https://github.com/ethlete-io/ethdk/pull/924) [`163dca45`](https://github.com/ethlete-io/ethdk/commit/163dca4538ca4cf741fbfd3f07de88adeddc2bd5) Thanks [@manuelschulte](https://github.com/manuelschulte)! - Set canonical url as link and not as meta tag

- [`4a20b6bf`](https://github.com/ethlete-io/ethdk/commit/4a20b6bff93fb0188ed0ef43424ed3331f36ba1b) Thanks [@TomTomB](https://github.com/TomTomB)! - Enhance query error directive so that it wont display the same text for the title and message

## 3.9.0

### Minor Changes

- [`567e0dbb`](https://github.com/ethlete-io/ethdk/commit/567e0dbb6fec1828c1c741ed901796389c9460a1) Thanks [@TomTomB](https://github.com/TomTomB)! - Add util to set default config for all picture components

## 3.8.2

### Patch Changes

- [`be7ad922`](https://github.com/ethlete-io/ethdk/commit/be7ad922829f0dc5180b9603cdebc048e853eaa9) Thanks [@TomTomB](https://github.com/TomTomB)! - Revert default transition change on select bodies

## 3.8.1

### Patch Changes

- [`ab5ee515`](https://github.com/ethlete-io/ethdk/commit/ab5ee515e38280d10ec50910042706902ccc099e) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing a11y logic for combobox component

## 3.8.0

### Minor Changes

- [`de88070c`](https://github.com/ethlete-io/ethdk/commit/de88070c24194969224a53a3b37d0fc8a1f6ad63) Thanks [@TomTomB](https://github.com/TomTomB)! - Add provider function to provide default config for combobox components

- [`fb8f81bf`](https://github.com/ethlete-io/ethdk/commit/fb8f81bfe0668de3e81d3ebceb9a79420c4fc8e7) Thanks [@TomTomB](https://github.com/TomTomB)! - Add exposeInputVars directive

### Patch Changes

- [`5c962f03`](https://github.com/ethlete-io/ethdk/commit/5c962f039f2e72051982bf5df06c831f3ee1f0af) Thanks [@TomTomB](https://github.com/TomTomB)! - Always render combobox placeholder inside input

## 3.7.0

### Minor Changes

- [`0a211c1f`](https://github.com/ethlete-io/ethdk/commit/0a211c1f9195f082ddf3f003cfd1cdeb9e8582f3) Thanks [@TomTomB](https://github.com/TomTomB)! - Add template and component bindings for loading, error and empty states inside combobox

## 3.6.0

### Minor Changes

- [`cc06b43c`](https://github.com/ethlete-io/ethdk/commit/cc06b43c6f2ad6973004397fd41efd1f423fc5ef) Thanks [@TomTomB](https://github.com/TomTomB)! - Render combobox placeholder if provided

### Patch Changes

- [`ce371de0`](https://github.com/ethlete-io/ethdk/commit/ce371de0efc9e5932bb11f04a9da7ac1384d1283) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix combobox not updating if its form control value gets set via program

- [`9e3bb366`](https://github.com/ethlete-io/ethdk/commit/9e3bb3668ad335132a54c50ce316bfa3bd915720) Thanks [@TomTomB](https://github.com/TomTomB)! - Scroll active combobox option into view if not already visible

## 3.5.3

### Patch Changes

- [`e60b16aa`](https://github.com/ethlete-io/ethdk/commit/e60b16aa859bc454ccaf6aac0cc17071ffb6f2fb) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing classes to select field in combobox mode

## 3.5.2

### Patch Changes

- [`95c63e05`](https://github.com/ethlete-io/ethdk/commit/95c63e05681a9b747eff749c32e147ce049c7d10) Thanks [@TomTomB](https://github.com/TomTomB)! - Skip a keypress event in combobox before deleting the selection if a search value is present

## 3.5.1

### Patch Changes

- [`985609f3`](https://github.com/ethlete-io/ethdk/commit/985609f37be2e560679995951ea8a1e309002785) Thanks [@TomTomB](https://github.com/TomTomB)! - Dont clear combobox search on blur if a option gets clicked

## 3.5.0

### Minor Changes

- [`d95bc450`](https://github.com/ethlete-io/ethdk/commit/d95bc450f6544b4296f4a6ba9c1d892f7e3d889d) Thanks [@TomTomB](https://github.com/TomTomB)! - Add component inputs for option and selected option inside combobox that can be used instead of bindLabel or ng-template

- [`d95bc450`](https://github.com/ethlete-io/ethdk/commit/d95bc450f6544b4296f4a6ba9c1d892f7e3d889d) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow using functions instead of property paths for combobox bindings

### Patch Changes

- [`a5f3f7b6`](https://github.com/ethlete-io/ethdk/commit/a5f3f7b64ab5d2689c4673f443ddcfd362937148) Thanks [@TomTomB](https://github.com/TomTomB)! - Move some combobox logic into core

## 3.4.0

### Minor Changes

- [`f38090b3`](https://github.com/ethlete-io/ethdk/commit/f38090b3da0254fedf2bc5cefd3a04d9c040bbe6) Thanks [@TomTomB](https://github.com/TomTomB)! - Add options for skipping query button states

### Patch Changes

- [`ce285644`](https://github.com/ethlete-io/ethdk/commit/ce285644202e92b4389a3d0d9166c5f822e7bcbb) Thanks [@TomTomB](https://github.com/TomTomB)! - Cleanup only release

## 3.3.1

### Patch Changes

- [`625b4173`](https://github.com/ethlete-io/ethdk/commit/625b4173e20b66f74d4a02aee1795a4b765af2f9) Thanks [@TomTomB](https://github.com/TomTomB)! - Supress default events on bottom sheet drag handle

## 3.3.0

### Minor Changes

- [`92bce542`](https://github.com/ethlete-io/ethdk/commit/92bce5427904b6eab4d22670513b9200a709f751) Thanks [@TomTomB](https://github.com/TomTomB)! - Add selection list component

## 3.2.0

### Minor Changes

- [`4d9bc49f`](https://github.com/ethlete-io/ethdk/commit/4d9bc49f66ea5fc668d83b02577c6b231faa5551) Thanks [@TomTomB](https://github.com/TomTomB)! - Enhance default messages inside query error directive

## 3.1.3

### Patch Changes

- [`eec149e7`](https://github.com/ethlete-io/ethdk/commit/eec149e7614a4ddb552d2b8030928cf3d8fc3bf8) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing height of 100% to bottom sheet for easier styling

## 3.1.2

### Patch Changes

- [`7e1e5f8f`](https://github.com/ethlete-io/ethdk/commit/7e1e5f8fa366c7bd4092e147dfd37e08c3635c7e) - keep the tooltip container in 3d space to prevent flicker

## 3.1.1

### Patch Changes

- [`59bfae1c`](https://github.com/ethlete-io/ethdk/commit/59bfae1c52fee4be1c6c85d74729853b467fae55) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix slider creashing on specific step values

## 3.1.0

### Minor Changes

- [`56d2acc0`](https://github.com/ethlete-io/ethdk/commit/56d2acc08480caa98b4e3c0a010c100ddb648bcc) Thanks [@TomTomB](https://github.com/TomTomB)! - Move select input in multiple mode into selected options list

- [`e1eaf25c`](https://github.com/ethlete-io/ethdk/commit/e1eaf25c376e09c983b96bdb4d3dedd752711bfa) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to display a tooltip in slider components

## 3.0.0

### Major Changes

- [`93405c62`](https://github.com/ethlete-io/ethdk/commit/93405c623ca06bd395776624d5e9f9c03fcbba4b) Thanks [@TomTomB](https://github.com/TomTomB)! - Switch from popperjs to floating ui

  ```
  npm uninstall @popperjs/core
  npm install @floating-ui/dom
  ```

  Update attribute names in css styles

  ```css
  /* before */
  [data-popper-placement^='top'] {
  }

  /* after */
  [et-floating-placement^='top'] {
  }
  ```

## 2.15.1

### Patch Changes

- [`c5ec111`](https://github.com/ethlete-io/ethdk/commit/c5ec11110ab2f71c4e4c0460f96554120d931874) Thanks [@TomTomB](https://github.com/TomTomB)! - Update combobox filter after input has been rendered

## 2.15.0

### Minor Changes

- [`80e9b2a`](https://github.com/ethlete-io/ethdk/commit/80e9b2a6a1094089754753922f8a51bd773d6f74) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow customizing combobox selected option label templates

## 2.14.0

### Minor Changes

- [`d02f69d`](https://github.com/ethlete-io/ethdk/commit/d02f69dbdba17e0c1baa71873fab60b913854684) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow cusomization of combobox option template

## 2.13.0

### Minor Changes

- [#765](https://github.com/ethlete-io/ethdk/pull/765) [`3dbb907`](https://github.com/ethlete-io/ethdk/commit/3dbb907086945aa306b028290c085866f97b12ad) Thanks [@Gw3i](https://github.com/Gw3i)! - Add date-input component

## 2.12.0

### Minor Changes

- [`0ab6636`](https://github.com/ethlete-io/ethdk/commit/0ab66361f0ed5044153925978b83843f3c41dc4e) Thanks [@TomTomB](https://github.com/TomTomB)! - Add query error component and directive

## 2.11.0

### Minor Changes

- [`089543e`](https://github.com/ethlete-io/ethdk/commit/089543e046c486ef62e22c51a0e0498d7a348723) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow for setting the first page inside pagination util

## 2.10.0

### Minor Changes

- [`a53aa52`](https://github.com/ethlete-io/ethdk/commit/a53aa524a2657c657b2e00d0379bf2cc45a92a88) Thanks [@TomTomB](https://github.com/TomTomB)! - Add additional config options to paginate util

## 2.9.2

### Patch Changes

- [`ff73a98`](https://github.com/ethlete-io/ethdk/commit/ff73a98d7b212870345fc7719ba648daa03e56f2) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix auto sizing in scrollable

## 2.9.1

### Patch Changes

- [`729054e`](https://github.com/ethlete-io/ethdk/commit/729054e40a9ad8b6a8623e3cf90c9c07e8be59d8) Thanks [@TomTomB](https://github.com/TomTomB)! - Minor scrollable fixes

- [`8bd655e`](https://github.com/ethlete-io/ethdk/commit/8bd655e7a31af7238bea5b8794e83a4822f57c70) Thanks [@TomTomB](https://github.com/TomTomB)! - Relax rules on what elements can be placed inside input components

## 2.9.0

### Minor Changes

- [`e7fa66f`](https://github.com/ethlete-io/ethdk/commit/e7fa66f861a95a837daec1f566d02f328d0d5752) Thanks [@TomTomB](https://github.com/TomTomB)! - Add experimental menu component

### Patch Changes

- [`bd59856`](https://github.com/ethlete-io/ethdk/commit/bd5985620bcb4b0de63d8bc982907a45983a9e67) Thanks [@TomTomB](https://github.com/TomTomB)! - Update scrollable intersection states if children change

## 2.8.1

### Patch Changes

- [`85e7f1b`](https://github.com/ethlete-io/ethdk/commit/85e7f1b8c94f3bac6d2b2ab535b8c5a54a84bdc9) Thanks [@TomTomB](https://github.com/TomTomB)! - Ensure scrollable intersection always emits an initial value

## 2.8.0

### Minor Changes

- [`5dc1fec`](https://github.com/ethlete-io/ethdk/commit/5dc1fec1b5563c145e254e73acc9f7ede671aeeb) Thanks [@TomTomB](https://github.com/TomTomB)! - Add support for full sizing inside scrollable

### Patch Changes

- [`f972a3d`](https://github.com/ethlete-io/ethdk/commit/f972a3dcd3dc202ca572c655fa9536ea8ed6f77c) Thanks [@TomTomB](https://github.com/TomTomB)! - Minor scrolling and scrollable fixups

## 2.7.1

### Patch Changes

- [`25dfeca`](https://github.com/ethlete-io/ethdk/commit/25dfeca3cd2681b3750cb90ec50cf31a595eb0f2) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix scrollable throwing reduce errors when it has no elements

## 2.7.0

### Minor Changes

- [`27dbaed`](https://github.com/ethlete-io/ethdk/commit/27dbaedb51ecc7956ae2fe0dc4d7f7a1a2495bc3) Thanks [@TomTomB](https://github.com/TomTomB)! - Add support for scroll snapping inside scrollable component

- [`80c4ff2`](https://github.com/ethlete-io/ethdk/commit/80c4ff2b0f8283f3d8f7b7abfcfcce20fd4a0ce9) Thanks [@TomTomB](https://github.com/TomTomB)! - Add scrollTo methods to scrollable

## 2.6.2

### Patch Changes

- [`9e3ff87`](https://github.com/ethlete-io/ethdk/commit/9e3ff872fa42362dd66f60968152ec1caadd3069) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix overflow issues inside scrollable

## 2.6.1

### Patch Changes

- [`3fe675d`](https://github.com/ethlete-io/ethdk/commit/3fe675dd77c7793f9ab32aa964c36ec389eb09c8) Thanks [@TomTomB](https://github.com/TomTomB)! - Add scroll state change event to scrollable

## 2.6.0

### Minor Changes

- [`160a4fe`](https://github.com/ethlete-io/ethdk/commit/160a4feb932a68ac147e0acd7a2eb415f4bcfa14) Thanks [@TomTomB](https://github.com/TomTomB)! - Add option to change scrolling mode for scrollable

## 2.5.4

### Patch Changes

- [`5baa3b3`](https://github.com/ethlete-io/ethdk/commit/5baa3b338df889250dec120881d65dbd0ef2cae3) Thanks [@TomTomB](https://github.com/TomTomB)! - Stop enter event on combobox to prevent forms from being submitted

- [`ca91f7a`](https://github.com/ethlete-io/ethdk/commit/ca91f7a40ec233cdd9a8ebda45105bf68deb133d) Thanks [@TomTomB](https://github.com/TomTomB)! - Add keyboard navigation to combobox

## 2.5.3

### Patch Changes

- [`d2c2ae2`](https://github.com/ethlete-io/ethdk/commit/d2c2ae291f7d2f2b4aecf4fb36a1c44cc51d3409) Thanks [@TomTomB](https://github.com/TomTomB)! - Clear combobox search on blur

## 2.5.2

### Patch Changes

- [`8095488`](https://github.com/ethlete-io/ethdk/commit/8095488b57597b4fa0475bb602c9672003b758e0) Thanks [@TomTomB](https://github.com/TomTomB)! - Lots of minor fixes for select and combobox components

## 2.5.1

### Patch Changes

- [`076b71a`](https://github.com/ethlete-io/ethdk/commit/076b71aa5e0a4297985db1b15aef35cc96063d26) Thanks [@TomTomB](https://github.com/TomTomB)! - Add open class to select field component

## 2.5.0

### Minor Changes

- [`fd229cb`](https://github.com/ethlete-io/ethdk/commit/fd229cb9941b95d2ab0099453db9a7533fa8da12) Thanks [@TomTomB](https://github.com/TomTomB)! - Experimental combobox component

## 2.4.0

### Minor Changes

- [`924f31c`](https://github.com/ethlete-io/ethdk/commit/924f31c520f94d96cc079041bd9b16b411e8adcd) Thanks [@TomTomB](https://github.com/TomTomB)! - Add active element auto scrolling to scrollable component

## 2.3.3

### Patch Changes

- [`febe8b1`](https://github.com/ethlete-io/ethdk/commit/febe8b1fe74e17162cdab261d4ab942fd4b05ac0) Thanks [@TomTomB](https://github.com/TomTomB)! - Ensure version bump because of breaking changes in core

## 2.3.2

### Patch Changes

- [`04e0db6`](https://github.com/ethlete-io/ethdk/commit/04e0db6c0007d58705f88605f3f8ed2d0ad05ce3) Thanks [@TomTomB](https://github.com/TomTomB)! - Update to Angular 16

## 2.3.1

### Patch Changes

- [`3fe7e30`](https://github.com/ethlete-io/ethdk/commit/3fe7e30756f24543c96ac62aec86a0efba7fddac) Thanks [@TomTomB](https://github.com/TomTomB)! - Rename lib from components to cdk

## 2.3.0

### Minor Changes

- [`dc9cf7e`](https://github.com/ethlete-io/ethdk/commit/dc9cf7ec6dc18f862c4149f54cba782996dcb053) Thanks [@TomTomB](https://github.com/TomTomB)! - Add email input component

### Patch Changes

- [`5c47498`](https://github.com/ethlete-io/ethdk/commit/5c474986dd10e743f47e2a8a83185a596c1c8616) Thanks [@TomTomB](https://github.com/TomTomB)! - Remove exports of host directive arrays since its not supported by the angular compiler

## 2.2.0

### Minor Changes

- [#609](https://github.com/ethlete-io/ethdk/pull/609) [`78fd5be`](https://github.com/ethlete-io/ethdk/commit/78fd5becca7b0da093fcb5689ac9c458dcbb37c4) Thanks [@nziermann](https://github.com/nziermann)! - Add spinner and progress spinner components

### Patch Changes

- [`a69bb1d`](https://github.com/ethlete-io/ethdk/commit/a69bb1d9a40891968c12b45031b4a73dc77ab205) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix type defs for host directive arrays and add missing exports

## 2.1.1

### Patch Changes

- [`61fa126`](https://github.com/ethlete-io/ethdk/commit/61fa126b7c2ef605b5018cb7abe6d5f05abc4e42) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing exports

## 2.1.0

### Minor Changes

- [`c96c8e8`](https://github.com/ethlete-io/ethdk/commit/c96c8e83a863bc19f07d4209ad9272f3c3d3bf1f) Thanks [@TomTomB](https://github.com/TomTomB)! - Add segmented button component

## 2.0.0

### Major Changes

- [#590](https://github.com/ethlete-io/ethdk/pull/590) [`bfd8658`](https://github.com/ethlete-io/ethdk/commit/bfd8658b344a5a410d89d701eb69ae8aa7a8a0b9) Thanks [@TomTomB](https://github.com/TomTomB)! - This release includes the following **breaking** changes:
  - `QueryButtonComponent` input `etQuery` was renamed to `query`
  - `QueryButtonDirective` input `etQuery` was renamed to `query`

## 1.7.1

### Patch Changes

- [`65c825f`](https://github.com/ethlete-io/ethdk/commit/65c825f6757e4df68f4d4471fb177ff01c5aad22) Thanks [@TomTomB](https://github.com/TomTomB)! - Wait for the next animation frame before positioning a masonry item

## 1.7.0

### Minor Changes

- [`516741b`](https://github.com/ethlete-io/ethdk/commit/516741b52a1762e8a9aa28ad5ee2edbd5382be53) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow for ng-container to be placed inside masonry

### Patch Changes

- [`58d3b9e`](https://github.com/ethlete-io/ethdk/commit/58d3b9e1923921a5a243b5a2c6a7171a3f2e9dc2) Thanks [@TomTomB](https://github.com/TomTomB)! - Update delayable inside masonry component if existing based on positioned state of items

## 1.6.0

### Minor Changes

- [`3b9f939`](https://github.com/ethlete-io/ethdk/commit/3b9f93908287900cc1f05a81d2ab30bb78d68b65) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose initializing and initialized events on masonry component

## 1.5.2

### Patch Changes

- [`f042857`](https://github.com/ethlete-io/ethdk/commit/f0428574d67d10ad34213f84464f82252f71446c) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix partial element positioning in masonry component

## 1.5.1

### Patch Changes

- [`edd331d`](https://github.com/ethlete-io/ethdk/commit/edd331dab30faf8fc061b1ed7ff4f31de03f151e) Thanks [@TomTomB](https://github.com/TomTomB)! - Make passwort input toggle button not tabable by default

## 1.5.0

### Minor Changes

- [`6118ef7`](https://github.com/ethlete-io/ethdk/commit/6118ef73ab5f2c7fd9bfa429eab6ac86878b73c9) Thanks [@TomTomB](https://github.com/TomTomB)! - Add textare autosize directive

## 1.4.0

### Minor Changes

- [#543](https://github.com/ethlete-io/ethdk/pull/543) [`d60a0b4`](https://github.com/ethlete-io/ethdk/commit/d60a0b440c15b895ecb8005255dfd52e85cf2396) Thanks [@Gw3i](https://github.com/Gw3i)! - Add cols and rows inputs for et-textarea-input

## 1.3.0

### Minor Changes

- [#536](https://github.com/ethlete-io/ethdk/pull/536) [`913349e`](https://github.com/ethlete-io/ethdk/commit/913349e028d844a2843d00749cd4c86458c360da) Thanks [@Gw3i](https://github.com/Gw3i)! - Add textarea input

## 1.2.0

### Minor Changes

- [`73dc2da`](https://github.com/ethlete-io/ethdk/commit/73dc2da9b828aaa54720b7314691521b3cb10ba3) Thanks [@TomTomB](https://github.com/TomTomB)! - Use smart block scroll strategy by default for dialogs and bottom sheets

## 1.1.3

### Patch Changes

- [`a37d5b8`](https://github.com/ethlete-io/ethdk/commit/a37d5b8f713d57c23ba857d31b2c59601efeebb6) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix endless loop when scrollable content changes a lot

## 1.1.2

### Patch Changes

- [`efacbc6`](https://github.com/ethlete-io/ethdk/commit/efacbc6a0fe9d0945dde1cb976d864c0291ee8ca) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing export for icons in public api

## 1.1.1

### Patch Changes

- [`b8277fb`](https://github.com/ethlete-io/ethdk/commit/b8277fb7c5e6130e178f4ed519cf09122cc089ed) Thanks [@TomTomB](https://github.com/TomTomB)! - Remove no longer used active tab underline elements

## 1.1.0

### Minor Changes

- [#484](https://github.com/ethlete-io/ethdk/pull/484) [`08962f2`](https://github.com/ethlete-io/ethdk/commit/08962f2aed7205f29e12ab3e34e5dfa8587d07f7) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose overlay ref in dialog and bottom sheet container components

### Patch Changes

- [#485](https://github.com/ethlete-io/ethdk/pull/485) [`21f0f63`](https://github.com/ethlete-io/ethdk/commit/21f0f63c7243287b8298c1bddff28c81e673a1b8) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing generics to element refs in dialog and bottom sheet container components

## 1.0.2

### Patch Changes

- [`a11a3f7`](https://github.com/ethlete-io/ethdk/commit/a11a3f7de3abefd17cbdbe1955b67cebe3f69f3e) Thanks [@TomTomB](https://github.com/TomTomB)! - Only accept close events for dialog and bottom sheet after init

- [`b2f75c2`](https://github.com/ethlete-io/ethdk/commit/b2f75c27422b6eec2956a1780a34b21253bb4561) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix dialog and bottom sheet getting stuck in an open position

## 1.0.1

### Patch Changes

- [#477](https://github.com/ethlete-io/ethdk/pull/477) [`ee2708f`](https://github.com/ethlete-io/ethdk/commit/ee2708f0961c03a95dc400e8ef666e8387f2f7d6) Thanks [@TomTomB](https://github.com/TomTomB)! - Remove no longer used animation config props from objects and docs

- [#481](https://github.com/ethlete-io/ethdk/pull/481) [`cf00391`](https://github.com/ethlete-io/ethdk/commit/cf0039177f4dc353bea5027e8209b21f87f3443e) Thanks [@TomTomB](https://github.com/TomTomB)! - Update slider dimensions on every interaction

## 1.0.0

### Major Changes

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`44ac6e6`](https://github.com/ethlete-io/ethdk/commit/44ac6e621c9b2c2e02b45f7abc2c1b3111604d56) Thanks [@TomTomB](https://github.com/TomTomB)! - Initial stable release

### Minor Changes

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`e8b3ae3`](https://github.com/ethlete-io/ethdk/commit/e8b3ae3079f351422ac6bb3dcd746776017e51e9) Thanks [@TomTomB](https://github.com/TomTomB)! - Add picture component

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`f165327`](https://github.com/ethlete-io/ethdk/commit/f1653275fe2e55c0f424d1650e174dc8900cb7d4) Thanks [@TomTomB](https://github.com/TomTomB)! - Add accordion component

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`89bf895`](https://github.com/ethlete-io/ethdk/commit/89bf89552bfaaf697edc81b558ef5e23e6508632) Thanks [@TomTomB](https://github.com/TomTomB)! - Add bracket component

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`26a2ea6`](https://github.com/ethlete-io/ethdk/commit/26a2ea63b741d219649e273e6606616aa33ec361) Thanks [@nziermann](https://github.com/nziermann)! - Error messages for inputs

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`d2ac541`](https://github.com/ethlete-io/ethdk/commit/d2ac5415b4ff6376bdc35e5359249b59929a17b0) Thanks [@TomTomB](https://github.com/TomTomB)! - Add tab components

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`c0e4b22`](https://github.com/ethlete-io/ethdk/commit/c0e4b226888890b30d0e1db9ea7611e61c7e93c9) Thanks [@nziermann](https://github.com/nziermann)! - Add prefix and suffix classes to form fields

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`f7652e2`](https://github.com/ethlete-io/ethdk/commit/f7652e287175dac82bd42e79ee870d09b0e8a695) Thanks [@nziermann](https://github.com/nziermann)! - Refactor impl of all input related components

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`be280b1`](https://github.com/ethlete-io/ethdk/commit/be280b1f269e01ebcd93d16446a2cfeee9712167) Thanks [@nziermann](https://github.com/nziermann)! - Add pre and suffix classes to input component if present

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`834dab4`](https://github.com/ethlete-io/ethdk/commit/834dab4317f6bafd7919263c56bd6638a0a9ad09) Thanks [@TomTomB](https://github.com/TomTomB)! - Remove destroy directive in favor of destroy service

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`2941647`](https://github.com/ethlete-io/ethdk/commit/2941647c8e59eb1aac4e3b7aeb3b7ef7dcecb2c7) Thanks [@nziermann](https://github.com/nziermann)! - Add button and query button components and directives

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`da86b2c`](https://github.com/ethlete-io/ethdk/commit/da86b2c0c833ee4ad468f6f1ec3d9abae1568e00) Thanks [@nziermann](https://github.com/nziermann)! - Rename button query input to etQuery

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`6723c82`](https://github.com/ethlete-io/ethdk/commit/6723c828fb765e43778e4f10ce66876f44ff56d4) Thanks [@nziermann](https://github.com/nziermann)! - Text and password input components

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`daec5bc`](https://github.com/ethlete-io/ethdk/commit/daec5bc4384d593d85149ed2fde12a4773ca6f72) Thanks [@nziermann](https://github.com/nziermann)! - Add masonry component

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`b784e79`](https://github.com/ethlete-io/ethdk/commit/b784e79614bcbbd87bcc7b7a2398a9986913fb5f) Thanks [@nziermann](https://github.com/nziermann)! - Radio and radio group components

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`381eaed`](https://github.com/ethlete-io/ethdk/commit/381eaed6b99c54cc84e4a3b36e70fcf5bcccf545) Thanks [@nziermann](https://github.com/nziermann)! - Add slide toggle component and directive

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`52e6a2a`](https://github.com/ethlete-io/ethdk/commit/52e6a2a197563d0536749c1b333bd5c0761bcdf7) Thanks [@nziermann](https://github.com/nziermann)! - Add checkbox and group components and directives

- [#469](https://github.com/ethlete-io/ethdk/pull/469) [`d2b2dfb`](https://github.com/ethlete-io/ethdk/commit/d2b2dfbd5e6da0b4f16cc6806a7618be5bcb2d14) Thanks [@nziermann](https://github.com/nziermann)! - Add pressed input for buttons

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`abb3419`](https://github.com/ethlete-io/ethdk/commit/abb3419a865ebffd8b8de5010c4dc5895530dd3e) Thanks [@nziermann](https://github.com/nziermann)! - Add form field component

- [#49](https://github.com/ethlete-io/ethdk/pull/49) [`5c95058`](https://github.com/ethlete-io/ethdk/commit/5c9505837ee3e5f2457169591acd01c79eade565) Thanks [@TomTomB](https://github.com/TomTomB)! - - Add table component
  - Add pagination component
  - Add skeleton component
  - Add sort component
  - Add tooltip component

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`b7a5a7c`](https://github.com/ethlete-io/ethdk/commit/b7a5a7c82ce07b9c02a9d6526a2f51d24314cbf4) Thanks [@nziermann](https://github.com/nziermann)! - Add should display error class to form field

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`9e49f9c`](https://github.com/ethlete-io/ethdk/commit/9e49f9c23399f6a36ae3cfdadf0b0597f076bd5c) Thanks [@nziermann](https://github.com/nziermann)! - Add search input component

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`a783ef9`](https://github.com/ethlete-io/ethdk/commit/a783ef964be4056a34dd0a166d8a0212647c0b3f) Thanks [@nziermann](https://github.com/nziermann)! - Use transforms for positioning active tab underline

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`a204a78`](https://github.com/ethlete-io/ethdk/commit/a204a783487fc10b5313bb7f4bdafb8dd2db692b) Thanks [@nziermann](https://github.com/nziermann)! - Add placeholder input for inputs

- [#455](https://github.com/ethlete-io/ethdk/pull/455) [`66d37c1`](https://github.com/ethlete-io/ethdk/commit/66d37c166a5b834e2ff9e5e8f7a6a348595c9238) Thanks [@nziermann](https://github.com/nziermann)! - Redo slider implementation

- [#446](https://github.com/ethlete-io/ethdk/pull/446) [`03bbbad`](https://github.com/ethlete-io/ethdk/commit/03bbbad0c5b97ea671aa8f301a03b184a804d8cf) Thanks [@nziermann](https://github.com/nziermann)! - Redo masonry logic for better compatibility with images and overall performance

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`6822546`](https://github.com/ethlete-io/ethdk/commit/6822546645a55748cfc30d82b52b825283a5c72e) Thanks [@nziermann](https://github.com/nziermann)! - Add focus classes to form fields and inputs

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`7078548`](https://github.com/ethlete-io/ethdk/commit/70785488673431f6d66a686612267f61516aa197) Thanks [@nziermann](https://github.com/nziermann)! - add indeterminate class to checkbox field

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`ed1be49`](https://github.com/ethlete-io/ethdk/commit/ed1be496d985c4d3c1741d20389cfcc8ba9185bc) Thanks [@nziermann](https://github.com/nziermann)! - Add native select component

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`96f1152`](https://github.com/ethlete-io/ethdk/commit/96f1152ecc2a022a781146446b1a558620e7b238) Thanks [@nziermann](https://github.com/nziermann)! - Add additional helper classes to form fields

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`07e8687`](https://github.com/ethlete-io/ethdk/commit/07e8687f3771b6286ab6bb621fe05816fc09066f) Thanks [@nziermann](https://github.com/nziermann)! - Switch from modules to pure array exports

- [#469](https://github.com/ethlete-io/ethdk/pull/469) [`33bec45`](https://github.com/ethlete-io/ethdk/commit/33bec45637946013c6a647701a58e678734fd6fd) Thanks [@nziermann](https://github.com/nziermann)! - Add common form validators

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`0f83618`](https://github.com/ethlete-io/ethdk/commit/0f83618c5cecb990196b271c9788b7147eb4d1b3) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose overlay class option for dialog and bottom sheet

- [#446](https://github.com/ethlete-io/ethdk/pull/446) [`7b4480a`](https://github.com/ethlete-io/ethdk/commit/7b4480aba91be0f9cf0a561dc8d6d4427e03cab0) Thanks [@nziermann](https://github.com/nziermann)! - Slider and range slider components

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`b4abebd`](https://github.com/ethlete-io/ethdk/commit/b4abebdb68b08aa0e900d0a59a544ac10637d21f) Thanks [@nziermann](https://github.com/nziermann)! - Add option to disable individual radios

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`d9dfc63`](https://github.com/ethlete-io/ethdk/commit/d9dfc63f6ae50cde389ec89b30f64d696732687f) Thanks [@nziermann](https://github.com/nziermann)! - Add number input component

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`0fff3b0`](https://github.com/ethlete-io/ethdk/commit/0fff3b041daceab70be2b6e61549d5ca22adef9f) Thanks [@nziermann](https://github.com/nziermann)! - Add input prefix and suffix directives

- [#35](https://github.com/ethlete-io/ethdk/pull/35) [`c94046b`](https://github.com/ethlete-io/ethdk/commit/c94046b64ff2986f8518bed7cc9a4f5104bd7972) Thanks [@TomTomB](https://github.com/TomTomB)! - Add dynamic overlay service

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`be08b6a`](https://github.com/ethlete-io/ethdk/commit/be08b6ad9923aebc7da02f41afa8c06d1577de5a) Thanks [@nziermann](https://github.com/nziermann)! - Replace default providers with provider fns

### Patch Changes

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`b385c76`](https://github.com/ethlete-io/ethdk/commit/b385c76295bebac34c916e75e75c53be22865ad1) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix bracket method memorization when changing the input data

- [#446](https://github.com/ethlete-io/ethdk/pull/446) [`312dcda`](https://github.com/ethlete-io/ethdk/commit/312dcdae90fb523d62d042742827dec09cf75106) Thanks [@nziermann](https://github.com/nziermann)! - Expose resize method inside masonry component

- [#446](https://github.com/ethlete-io/ethdk/pull/446) [`fcfe6bf`](https://github.com/ethlete-io/ethdk/commit/fcfe6bf03d61ca10750276a1c5231c95f6c2f4ea) Thanks [@nziermann](https://github.com/nziermann)! - Remove console log spam

- [#433](https://github.com/ethlete-io/ethdk/pull/433) [`35ad089`](https://github.com/ethlete-io/ethdk/commit/35ad089aac00ab4e1c5432d46d1cae07600e7a1b) Thanks [@nziermann](https://github.com/nziermann)! - Fix toggletip close directive not being able to access the toggletip host

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`de48fe1`](https://github.com/ethlete-io/ethdk/commit/de48fe162f41365068b347e26f40a84b8a575b7f) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix bracket loser round calc

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`175d388`](https://github.com/ethlete-io/ethdk/commit/175d388834eb0eb98f9e3b16a552df92cc753a95) Thanks [@TomTomB](https://github.com/TomTomB)! - Apply animated lifecycle to tool and toggletip

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`a471206`](https://github.com/ethlete-io/ethdk/commit/a471206be55f68eec9d730db553198b0ac409243) Thanks [@TomTomB](https://github.com/TomTomB)! - Inject animatable into slider to detect resizes

- [#460](https://github.com/ethlete-io/ethdk/pull/460) [`0d2cd4d`](https://github.com/ethlete-io/ethdk/commit/0d2cd4dc9a0f871b1caf4d826f631016cd26e534) Thanks [@nziermann](https://github.com/nziermann)! - Set the slider cursor to grabbing on slide

- [#455](https://github.com/ethlete-io/ethdk/pull/455) [`9227599`](https://github.com/ethlete-io/ethdk/commit/9227599b11dde68000885103877a57d57144464d) Thanks [@nziermann](https://github.com/nziermann)! - Enhance masonry perf

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`38042f4`](https://github.com/ethlete-io/ethdk/commit/38042f40b4db21ac617aaa841a5869b285baf4a4) Thanks [@TomTomB](https://github.com/TomTomB)! - Replace destroy service with destroy directive since providedIn any is deprecated

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`19eed77`](https://github.com/ethlete-io/ethdk/commit/19eed779fee863b4566b20f3f9ca6c36d66aef8f) Thanks [@TomTomB](https://github.com/TomTomB)! - Add scrollable and toggletip components

- [#448](https://github.com/ethlete-io/ethdk/pull/448) [`29a571b`](https://github.com/ethlete-io/ethdk/commit/29a571b989da26a054cab60987af25da399b9d9a) Thanks [@nziermann](https://github.com/nziermann)! - Fix minor perf issues in masonry

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`d214794`](https://github.com/ethlete-io/ethdk/commit/d2147946607ae6af2783d79ad8e3b0f9253c9002) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing exports for bracket utils

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`f5f1d9a`](https://github.com/ethlete-io/ethdk/commit/f5f1d9aa440616194e41ff7ecd8449dd8108b8cb) Thanks [@nziermann](https://github.com/nziermann)! - Always render et error in inputs

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`24ded48`](https://github.com/ethlete-io/ethdk/commit/24ded48c0bf6ce2239f2a831dda2d3c3b9a74a37) Thanks [@TomTomB](https://github.com/TomTomB)! - Use animated lifecycles for dialg and bottom sheet

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`81e2aec`](https://github.com/ethlete-io/ethdk/commit/81e2aec3e0f3cb05e4701f402bf41237b1759c16) Thanks [@nziermann](https://github.com/nziermann)! - Fix typing for provide validator errors service fn

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`a6e361e`](https://github.com/ethlete-io/ethdk/commit/a6e361e9d988a208751a4877a629fe738f902fad) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix scrollable observer breaking once it switches from scrollable to not scrollable and back again

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`e9e1675`](https://github.com/ethlete-io/ethdk/commit/e9e167575f8bee4a6f360d529ac0ac5844e93aa8) Thanks [@TomTomB](https://github.com/TomTomB)! - - Fix change detection issues while displaying the table busy row
  - Fix enter animations getting skipped randomly

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`3db5263`](https://github.com/ethlete-io/ethdk/commit/3db52634880cf73ada8739469833d6d331cbcdaa) Thanks [@nziermann](https://github.com/nziermann)! - Double aliased input for query button

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`79f2674`](https://github.com/ethlete-io/ethdk/commit/79f267474ea00e5ba6bd1c18afe10be7c063c091) Thanks [@nziermann](https://github.com/nziermann)! - Dont make fit to content the default for tab underline

- [#433](https://github.com/ethlete-io/ethdk/pull/433) [`6bad6c4`](https://github.com/ethlete-io/ethdk/commit/6bad6c4cf1686b4c5fe3d8b0c4bb49c1b1e99834) Thanks [@nziermann](https://github.com/nziermann)! - bottom sheet should not close on swipe upwards

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`3a62df9`](https://github.com/ethlete-io/ethdk/commit/3a62df97ee3057b42f3d5c884a130d6a7b89be3d) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix bracket default config getting applied as last option

- [#65](https://github.com/ethlete-io/ethdk/pull/65) [`1cf9a35`](https://github.com/ethlete-io/ethdk/commit/1cf9a35a39885c1054721db20ce23424c81bad74) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing exports

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`4f623a6`](https://github.com/ethlete-io/ethdk/commit/4f623a6d403ee6b898fdb7034149b56f5193f667) Thanks [@nziermann](https://github.com/nziermann)! - Add missing type export

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`870c33d`](https://github.com/ethlete-io/ethdk/commit/870c33dd79f1c19f017011ecbe03f2e07c96c8e9) Thanks [@nziermann](https://github.com/nziermann)! - Fix et error always having et error has errors class applied

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`3b29325`](https://github.com/ethlete-io/ethdk/commit/3b293250a7817af0797b8e0c636982e1dce3ed21) Thanks [@TomTomB](https://github.com/TomTomB)! - Update slider dimension on every slide start since it might be moved by transforms

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`037b622`](https://github.com/ethlete-io/ethdk/commit/037b622524d7f70d029cd5acd7518380f3c0cf15) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix third place match positioning in double elimination bracket

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`02f9dac`](https://github.com/ethlete-io/ethdk/commit/02f9dac0d73a6f33f5cb878063152462475ae73a) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing attr to lower bracket round headers

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`d762026`](https://github.com/ethlete-io/ethdk/commit/d76202610f44fcfed1eaaa602ba7266ffde99b7f) Thanks [@TomTomB](https://github.com/TomTomB)! - Make bracket compatible with scrollable

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`0cddda5`](https://github.com/ethlete-io/ethdk/commit/0cddda5d24d2d027bf78d38be26e607db4229c56) Thanks [@TomTomB](https://github.com/TomTomB)! - Redo bracket to bracket item data mapping to ensure the ui gets updated on change

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`73eb466`](https://github.com/ethlete-io/ethdk/commit/73eb46669516a8bb513fdbe5e144854809c9d1b3) Thanks [@TomTomB](https://github.com/TomTomB)! - Inject tool and toggletip config via di

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`fb13de0`](https://github.com/ethlete-io/ethdk/commit/fb13de0a4ee7bb0954f907813d8ac30c2f0c9329) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix scrollable selecting the wrong element as last child

- [#469](https://github.com/ethlete-io/ethdk/pull/469) [`78160c6`](https://github.com/ethlete-io/ethdk/commit/78160c67c7534ad8bb60de7112a46cfddae52a24) Thanks [@nziermann](https://github.com/nziermann)! - Fix masonry items being inserted in reversed order and only hide overflow duing animation

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`b12c2cf`](https://github.com/ethlete-io/ethdk/commit/b12c2cf2d9953e30da963a3a80f5922a13aa4dbd) Thanks [@TomTomB](https://github.com/TomTomB)! - Support third place matches in bracket

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`295f3fb`](https://github.com/ethlete-io/ethdk/commit/295f3fb2708f7cedc9b4d66ca8b39a9e042f74ab) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix custom dialog animations

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`0b5c4c5`](https://github.com/ethlete-io/ethdk/commit/0b5c4c579951d7397f71ba93db9f6bf5dfbedaad) Thanks [@TomTomB](https://github.com/TomTomB)! - Cleanup bracket portals

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`87b2720`](https://github.com/ethlete-io/ethdk/commit/87b2720ce2731b4838e25b0bb811d8ecedf6f48e) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix double elimination display with partial/filtered rounds

- [#433](https://github.com/ethlete-io/ethdk/pull/433) [`0de85dd`](https://github.com/ethlete-io/ethdk/commit/0de85dd4c85c3e1b96e726273202b118a9666571) Thanks [@nziermann](https://github.com/nziermann)! - Add missing disabled bindings to inputs

- [#446](https://github.com/ethlete-io/ethdk/pull/446) [`96eb3e8`](https://github.com/ethlete-io/ethdk/commit/96eb3e89103ecc035aaf02ed6a16a1c855cd1bbf) Thanks [@nziermann](https://github.com/nziermann)! - Check masonry sizing even if col count does not change

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`06ece01`](https://github.com/ethlete-io/ethdk/commit/06ece012648b9198ac450a2dc52d5067935da8b7) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing exports

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`58239ad`](https://github.com/ethlete-io/ethdk/commit/58239adfc414e0093c5b3e70e6d884108d640626) Thanks [@nziermann](https://github.com/nziermann)! - Fix circular dependency in static form field

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`e0d718e`](https://github.com/ethlete-io/ethdk/commit/e0d718e33e4ab92b11b65d56b2d31ebe468f450c) Thanks [@nziermann](https://github.com/nziermann)! - Fix checkbox control value accessor fn not getting called by checkbox group ctrl

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`1327af1`](https://github.com/ethlete-io/ethdk/commit/1327af13c721f8fe26d53bd12abd17e93d62bee5) Thanks [@TomTomB](https://github.com/TomTomB)! - Dependency updates

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`0ce1f51`](https://github.com/ethlete-io/ethdk/commit/0ce1f51b0ffe8b69f2774d283bab8fa3b3d10c91) Thanks [@nziermann](https://github.com/nziermann)! - Use faster versions of cloning and comparing objects

- [#418](https://github.com/ethlete-io/ethdk/pull/418) [`55e0b8b`](https://github.com/ethlete-io/ethdk/commit/55e0b8bf5d96e8295dfdafd9dfa751ea3039f578) Thanks [@nziermann](https://github.com/nziermann)! - Fix cyclic dependency issue between checkbox group and checkbox group control

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`22bd56e`](https://github.com/ethlete-io/ethdk/commit/22bd56ef42d5ce6f03caaba0e8e570b4d8bcff9d) Thanks [@TomTomB](https://github.com/TomTomB)! - Move easing css vars into components lib

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`2acd7fc`](https://github.com/ethlete-io/ethdk/commit/2acd7fca457c4fecf0024d76b31206c9c1388d30) Thanks [@TomTomB](https://github.com/TomTomB)! - Update sort header to be easier to style

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`295f3fb`](https://github.com/ethlete-io/ethdk/commit/295f3fb2708f7cedc9b4d66ca8b39a9e042f74ab) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow setting a custom position strategy for dialogs

- [#475](https://github.com/ethlete-io/ethdk/pull/475) [`08dedb4`](https://github.com/ethlete-io/ethdk/commit/08dedb4644d0a77f975bd01f500d51d345b39a18) Thanks [@TomTomB](https://github.com/TomTomB)! - Switch from config classes to objects

## 0.2.0-next.56

### Patch Changes

- [`24ded48`](https://github.com/ethlete-io/ethdk/commit/24ded48c0bf6ce2239f2a831dda2d3c3b9a74a37) Thanks [@TomTomB](https://github.com/TomTomB)! - Use animated lifecycles for dialg and bottom sheet

## 0.2.0-next.55

### Patch Changes

- [`3b29325`](https://github.com/ethlete-io/ethdk/commit/3b293250a7817af0797b8e0c636982e1dce3ed21) Thanks [@TomTomB](https://github.com/TomTomB)! - Update slider dimension on every slide start since it might be moved by transforms

## 0.2.0-next.54

### Minor Changes

- [`d2b2dfb`](https://github.com/ethlete-io/ethdk/commit/d2b2dfbd5e6da0b4f16cc6806a7618be5bcb2d14) Thanks [@TomTomB](https://github.com/TomTomB)! - Add pressed input for buttons

- [`33bec45`](https://github.com/ethlete-io/ethdk/commit/33bec45637946013c6a647701a58e678734fd6fd) Thanks [@TomTomB](https://github.com/TomTomB)! - Add common form validators

### Patch Changes

- [`78160c6`](https://github.com/ethlete-io/ethdk/commit/78160c67c7534ad8bb60de7112a46cfddae52a24) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix masonry items being inserted in reversed order and only hide overflow duing animation

## 0.2.0-next.53

### Patch Changes

- [`0d2cd4d`](https://github.com/ethlete-io/ethdk/commit/0d2cd4dc9a0f871b1caf4d826f631016cd26e534) Thanks [@TomTomB](https://github.com/TomTomB)! - Set the slider cursor to grabbing on slide

## 0.2.0-next.52

### Minor Changes

- [#455](https://github.com/ethlete-io/ethdk/pull/455) [`66d37c1`](https://github.com/ethlete-io/ethdk/commit/66d37c166a5b834e2ff9e5e8f7a6a348595c9238) Thanks [@nziermann](https://github.com/nziermann)! - Redo slider implementation

## 0.2.0-next.51

### Patch Changes

- [`9227599`](https://github.com/ethlete-io/ethdk/commit/9227599b11dde68000885103877a57d57144464d) Thanks [@TomTomB](https://github.com/TomTomB)! - Enhance masonry perf

## 0.2.0-next.50

### Patch Changes

- [`29a571b`](https://github.com/ethlete-io/ethdk/commit/29a571b989da26a054cab60987af25da399b9d9a) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix minor perf issues in masonry

## 0.2.0-next.49

### Minor Changes

- [`03bbbad`](https://github.com/ethlete-io/ethdk/commit/03bbbad0c5b97ea671aa8f301a03b184a804d8cf) Thanks [@TomTomB](https://github.com/TomTomB)! - Redo masonry logic for better compatibility with images and overall performance

## 0.2.0-next.48

### Minor Changes

- [`7b4480a`](https://github.com/ethlete-io/ethdk/commit/7b4480aba91be0f9cf0a561dc8d6d4427e03cab0) Thanks [@TomTomB](https://github.com/TomTomB)! - Slider and range slider components

## 0.2.0-next.47

### Patch Changes

- [`312dcda`](https://github.com/ethlete-io/ethdk/commit/312dcdae90fb523d62d042742827dec09cf75106) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose resize method inside masonry component

## 0.2.0-next.46

### Patch Changes

- [`96eb3e8`](https://github.com/ethlete-io/ethdk/commit/96eb3e89103ecc035aaf02ed6a16a1c855cd1bbf) Thanks [@TomTomB](https://github.com/TomTomB)! - Check masonry sizing even if col count does not change

## 0.2.0-next.45

### Patch Changes

- [`fcfe6bf`](https://github.com/ethlete-io/ethdk/commit/fcfe6bf03d61ca10750276a1c5231c95f6c2f4ea) Thanks [@TomTomB](https://github.com/TomTomB)! - Remove console log spam

## 0.2.0-next.44

### Patch Changes

- [`35ad089`](https://github.com/ethlete-io/ethdk/commit/35ad089aac00ab4e1c5432d46d1cae07600e7a1b) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix toggletip close directive not being able to access the toggletip host

- [`6bad6c4`](https://github.com/ethlete-io/ethdk/commit/6bad6c4cf1686b4c5fe3d8b0c4bb49c1b1e99834) Thanks [@TomTomB](https://github.com/TomTomB)! - bottom sheet should not close on swipe upwards

## 0.2.0-next.43

### Patch Changes

- [`0de85dd`](https://github.com/ethlete-io/ethdk/commit/0de85dd4c85c3e1b96e726273202b118a9666571) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing disabled bindings to inputs

## 0.2.0-next.42

### Patch Changes

- [`0ce1f51`](https://github.com/ethlete-io/ethdk/commit/0ce1f51b0ffe8b69f2774d283bab8fa3b3d10c91) Thanks [@TomTomB](https://github.com/TomTomB)! - Use faster versions of cloning and comparing objects

## 0.2.0-next.41

### Minor Changes

- [`c0e4b22`](https://github.com/ethlete-io/ethdk/commit/c0e4b226888890b30d0e1db9ea7611e61c7e93c9) Thanks [@TomTomB](https://github.com/TomTomB)! - Add prefix and suffix classes to form fields

### Patch Changes

- [`79f2674`](https://github.com/ethlete-io/ethdk/commit/79f267474ea00e5ba6bd1c18afe10be7c063c091) Thanks [@TomTomB](https://github.com/TomTomB)! - Dont make fit to content the default for tab underline

## 0.2.0-next.40

### Minor Changes

- [`a783ef9`](https://github.com/ethlete-io/ethdk/commit/a783ef964be4056a34dd0a166d8a0212647c0b3f) Thanks [@TomTomB](https://github.com/TomTomB)! - Use transforms for positioning active tab underline

## 0.2.0-next.39

### Minor Changes

- [`be280b1`](https://github.com/ethlete-io/ethdk/commit/be280b1f269e01ebcd93d16446a2cfeee9712167) Thanks [@TomTomB](https://github.com/TomTomB)! - Add pre and suffix classes to input component if present

- [`9e49f9c`](https://github.com/ethlete-io/ethdk/commit/9e49f9c23399f6a36ae3cfdadf0b0597f076bd5c) Thanks [@TomTomB](https://github.com/TomTomB)! - Add search input component

## 0.2.0-next.38

### Minor Changes

- [#309](https://github.com/ethlete-io/ethdk/pull/309) [`0fff3b0`](https://github.com/ethlete-io/ethdk/commit/0fff3b041daceab70be2b6e61549d5ca22adef9f) Thanks [@renovate](https://github.com/apps/renovate)! - Add input prefix and suffix directives

## 0.2.0-next.37

### Minor Changes

- [`ed1be49`](https://github.com/ethlete-io/ethdk/commit/ed1be496d985c4d3c1741d20389cfcc8ba9185bc) Thanks [@TomTomB](https://github.com/TomTomB)! - Add native select component

## 0.2.0-next.36

### Minor Changes

- [`6822546`](https://github.com/ethlete-io/ethdk/commit/6822546645a55748cfc30d82b52b825283a5c72e) Thanks [@TomTomB](https://github.com/TomTomB)! - Add focus classes to form fields and inputs

## 0.2.0-next.35

### Patch Changes

- [`3db5263`](https://github.com/ethlete-io/ethdk/commit/3db52634880cf73ada8739469833d6d331cbcdaa) Thanks [@TomTomB](https://github.com/TomTomB)! - Double aliased input for query button

## 0.2.0-next.34

### Minor Changes

- [#398](https://github.com/ethlete-io/ethdk/pull/398) [`da86b2c`](https://github.com/ethlete-io/ethdk/commit/da86b2c0c833ee4ad468f6f1ec3d9abae1568e00) Thanks [@github-actions](https://github.com/apps/github-actions)! - Rename button query input to etQuery

- [`daec5bc`](https://github.com/ethlete-io/ethdk/commit/daec5bc4384d593d85149ed2fde12a4773ca6f72) Thanks [@TomTomB](https://github.com/TomTomB)! - Add masonry component

## 0.2.0-next.33

### Minor Changes

- [`b7a5a7c`](https://github.com/ethlete-io/ethdk/commit/b7a5a7c82ce07b9c02a9d6526a2f51d24314cbf4) Thanks [@TomTomB](https://github.com/TomTomB)! - Add should display error class to form field

## 0.2.0-next.32

### Patch Changes

- [`f5f1d9a`](https://github.com/ethlete-io/ethdk/commit/f5f1d9aa440616194e41ff7ecd8449dd8108b8cb) Thanks [@TomTomB](https://github.com/TomTomB)! - Always render et error in inputs

## 0.2.0-next.31

### Patch Changes

- [#394](https://github.com/ethlete-io/ethdk/pull/394) [`81e2aec`](https://github.com/ethlete-io/ethdk/commit/81e2aec3e0f3cb05e4701f402bf41237b1759c16) Thanks [@github-actions](https://github.com/apps/github-actions)! - Fix typing for provide validator errors service fn

- [#394](https://github.com/ethlete-io/ethdk/pull/394) [`4f623a6`](https://github.com/ethlete-io/ethdk/commit/4f623a6d403ee6b898fdb7034149b56f5193f667) Thanks [@github-actions](https://github.com/apps/github-actions)! - Add missing type export

- [`870c33d`](https://github.com/ethlete-io/ethdk/commit/870c33dd79f1c19f017011ecbe03f2e07c96c8e9) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix et error always having et error has errors class applied

## 0.2.0-next.30

### Minor Changes

- [`7078548`](https://github.com/ethlete-io/ethdk/commit/70785488673431f6d66a686612267f61516aa197) Thanks [@TomTomB](https://github.com/TomTomB)! - add indeterminate class to checkbox field

## 0.2.0-next.29

### Minor Changes

- [`a204a78`](https://github.com/ethlete-io/ethdk/commit/a204a783487fc10b5313bb7f4bdafb8dd2db692b) Thanks [@TomTomB](https://github.com/TomTomB)! - Add placeholder input for inputs

## 0.2.0-next.28

### Patch Changes

- [#383](https://github.com/ethlete-io/ethdk/pull/383) [`58239ad`](https://github.com/ethlete-io/ethdk/commit/58239adfc414e0093c5b3e70e6d884108d640626) Thanks [@github-actions](https://github.com/apps/github-actions)! - Fix circular dependency in static form field

## 0.2.0-next.27

### Minor Changes

- [`be08b6a`](https://github.com/ethlete-io/ethdk/commit/be08b6ad9923aebc7da02f41afa8c06d1577de5a) Thanks [@TomTomB](https://github.com/TomTomB)! - Replace default providers with provider fns

## 0.2.0-next.26

### Minor Changes

- [#381](https://github.com/ethlete-io/ethdk/pull/381) [`26a2ea6`](https://github.com/ethlete-io/ethdk/commit/26a2ea63b741d219649e273e6606616aa33ec361) Thanks [@github-actions](https://github.com/apps/github-actions)! - Error messages for inputs

- [#309](https://github.com/ethlete-io/ethdk/pull/309) [`f7652e2`](https://github.com/ethlete-io/ethdk/commit/f7652e287175dac82bd42e79ee870d09b0e8a695) Thanks [@renovate](https://github.com/apps/renovate)! - Refactor impl of all input related components

- [#309](https://github.com/ethlete-io/ethdk/pull/309) [`07e8687`](https://github.com/ethlete-io/ethdk/commit/07e8687f3771b6286ab6bb621fe05816fc09066f) Thanks [@renovate](https://github.com/apps/renovate)! - Switch from modules to pure array exports

- [#309](https://github.com/ethlete-io/ethdk/pull/309) [`b4abebd`](https://github.com/ethlete-io/ethdk/commit/b4abebdb68b08aa0e900d0a59a544ac10637d21f) Thanks [@renovate](https://github.com/apps/renovate)! - Add option to disable individual radios

## 0.2.0-next.25

### Minor Changes

- [`96f1152`](https://github.com/ethlete-io/ethdk/commit/96f1152ecc2a022a781146446b1a558620e7b238) Thanks [@TomTomB](https://github.com/TomTomB)! - Add additional helper classes to form fields

- [#309](https://github.com/ethlete-io/ethdk/pull/309) [`d9dfc63`](https://github.com/ethlete-io/ethdk/commit/d9dfc63f6ae50cde389ec89b30f64d696732687f) Thanks [@renovate](https://github.com/apps/renovate)! - Add number input component

## 0.2.0-next.24

### Patch Changes

- [`55e0b8b`](https://github.com/ethlete-io/ethdk/commit/55e0b8bf5d96e8295dfdafd9dfa751ea3039f578) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix cyclic dependency issue between checkbox group and checkbox group control

## 0.2.0-next.23

### Minor Changes

- [#303](https://github.com/ethlete-io/ethdk/pull/303) [`6723c82`](https://github.com/ethlete-io/ethdk/commit/6723c828fb765e43778e4f10ce66876f44ff56d4) Thanks [@renovate](https://github.com/apps/renovate)! - Text and password input components

- [#303](https://github.com/ethlete-io/ethdk/pull/303) [`b784e79`](https://github.com/ethlete-io/ethdk/commit/b784e79614bcbbd87bcc7b7a2398a9986913fb5f) Thanks [@renovate](https://github.com/apps/renovate)! - Radio and radio group components

- [#303](https://github.com/ethlete-io/ethdk/pull/303) [`381eaed`](https://github.com/ethlete-io/ethdk/commit/381eaed6b99c54cc84e4a3b36e70fcf5bcccf545) Thanks [@renovate](https://github.com/apps/renovate)! - Add slide toggle component and directive

- [#303](https://github.com/ethlete-io/ethdk/pull/303) [`abb3419`](https://github.com/ethlete-io/ethdk/commit/abb3419a865ebffd8b8de5010c4dc5895530dd3e) Thanks [@renovate](https://github.com/apps/renovate)! - Add form field component

### Patch Changes

- [#303](https://github.com/ethlete-io/ethdk/pull/303) [`e0d718e`](https://github.com/ethlete-io/ethdk/commit/e0d718e33e4ab92b11b65d56b2d31ebe468f450c) Thanks [@renovate](https://github.com/apps/renovate)! - Fix checkbox control value accessor fn not getting called by checkbox group ctrl

## 0.2.0-next.22

### Minor Changes

- [#303](https://github.com/ethlete-io/ethdk/pull/303) [`2941647`](https://github.com/ethlete-io/ethdk/commit/2941647c8e59eb1aac4e3b7aeb3b7ef7dcecb2c7) Thanks [@renovate](https://github.com/apps/renovate)! - Add button and query button components and directives

- [`52e6a2a`](https://github.com/ethlete-io/ethdk/commit/52e6a2a197563d0536749c1b333bd5c0761bcdf7) - Add checkbox and group components and directives

## 0.2.0-next.21

### Minor Changes

- [#193](https://github.com/ethlete-io/ethdk/pull/193) [`834dab4`](https://github.com/ethlete-io/ethdk/commit/834dab4317f6bafd7919263c56bd6638a0a9ad09) Thanks [@renovate](https://github.com/apps/renovate)! - Remove destroy directive in favor of destroy service

### Patch Changes

- [`1327af1`](https://github.com/ethlete-io/ethdk/commit/1327af13c721f8fe26d53bd12abd17e93d62bee5) Thanks [@TomTomB](https://github.com/TomTomB)! - Dependency updates

## 0.2.0-next.20

### Minor Changes

- [`e8b3ae3`](https://github.com/ethlete-io/ethdk/commit/e8b3ae3079f351422ac6bb3dcd746776017e51e9) Thanks [@TomTomB](https://github.com/TomTomB)! - Add picture component

## 0.2.0-next.19

### Minor Changes

- [`0f83618`](https://github.com/ethlete-io/ethdk/commit/0f83618c5cecb990196b271c9788b7147eb4d1b3) Thanks [@TomTomB](https://github.com/TomTomB)! - Expose overlay class option for dialog and bottom sheet

## 0.2.0-next.18

### Patch Changes

- [`3a62df9`](https://github.com/ethlete-io/ethdk/commit/3a62df97ee3057b42f3d5c884a130d6a7b89be3d) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix bracket default config getting applied as last option

## 0.2.0-next.17

### Patch Changes

- [`06ece01`](https://github.com/ethlete-io/ethdk/commit/06ece012648b9198ac450a2dc52d5067935da8b7) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing exports

## 0.2.0-next.16

### Patch Changes

- [#215](https://github.com/ethlete-io/ethdk/pull/215) [`b385c76`](https://github.com/ethlete-io/ethdk/commit/b385c76295bebac34c916e75e75c53be22865ad1) Thanks [@github-actions](https://github.com/apps/github-actions)! - Fix bracket method memorization when changing the input data

- [#193](https://github.com/ethlete-io/ethdk/pull/193) [`38042f4`](https://github.com/ethlete-io/ethdk/commit/38042f40b4db21ac617aaa841a5869b285baf4a4) Thanks [@renovate](https://github.com/apps/renovate)! - Replace destroy service with destroy directive since providedIn any is deprecated

- [#193](https://github.com/ethlete-io/ethdk/pull/193) [`d762026`](https://github.com/ethlete-io/ethdk/commit/d76202610f44fcfed1eaaa602ba7266ffde99b7f) Thanks [@renovate](https://github.com/apps/renovate)! - Make bracket compatible with scrollable

- [#193](https://github.com/ethlete-io/ethdk/pull/193) [`0cddda5`](https://github.com/ethlete-io/ethdk/commit/0cddda5d24d2d027bf78d38be26e607db4229c56) Thanks [@renovate](https://github.com/apps/renovate)! - Redo bracket to bracket item data mapping to ensure the ui gets updated on change

- [#193](https://github.com/ethlete-io/ethdk/pull/193) [`73eb466`](https://github.com/ethlete-io/ethdk/commit/73eb46669516a8bb513fdbe5e144854809c9d1b3) Thanks [@renovate](https://github.com/apps/renovate)! - Inject tool and toggletip config via di

- [#193](https://github.com/ethlete-io/ethdk/pull/193) [`22bd56e`](https://github.com/ethlete-io/ethdk/commit/22bd56ef42d5ce6f03caaba0e8e570b4d8bcff9d) Thanks [@renovate](https://github.com/apps/renovate)! - Move easing css vars into components lib

- [#193](https://github.com/ethlete-io/ethdk/pull/193) [`08dedb4`](https://github.com/ethlete-io/ethdk/commit/08dedb4644d0a77f975bd01f500d51d345b39a18) Thanks [@renovate](https://github.com/apps/renovate)! - Switch from config classes to objects

## 0.2.0-next.15

### Patch Changes

- [`fb13de0`](https://github.com/ethlete-io/ethdk/commit/fb13de0a4ee7bb0954f907813d8ac30c2f0c9329) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix scrollable selecting the wrong element as last child

## 0.2.0-next.14

### Patch Changes

- [`295f3fb`](https://github.com/ethlete-io/ethdk/commit/295f3fb2708f7cedc9b4d66ca8b39a9e042f74ab) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix custom dialog animations

- [`295f3fb`](https://github.com/ethlete-io/ethdk/commit/295f3fb2708f7cedc9b4d66ca8b39a9e042f74ab) Thanks [@TomTomB](https://github.com/TomTomB)! - Allow setting a custom position strategy for dialogs

## 0.2.0-next.13

### Patch Changes

- [`e9e1675`](https://github.com/ethlete-io/ethdk/commit/e9e167575f8bee4a6f360d529ac0ac5844e93aa8) Thanks [@TomTomB](https://github.com/TomTomB)! - - Fix change detection issues while displaying the table busy row
  - Fix enter animations getting skipped randomly

## 0.2.0-next.12

### Patch Changes

- [#159](https://github.com/ethlete-io/ethdk/pull/159) [`02f9dac`](https://github.com/ethlete-io/ethdk/commit/02f9dac0d73a6f33f5cb878063152462475ae73a) Thanks [@github-actions](https://github.com/apps/github-actions)! - Add missing attr to lower bracket round headers

## 0.2.0-next.11

### Patch Changes

- [`b12c2cf`](https://github.com/ethlete-io/ethdk/commit/b12c2cf2d9953e30da963a3a80f5922a13aa4dbd) Thanks [@TomTomB](https://github.com/TomTomB)! - Support third place matches in bracket

## 0.2.0-next.10

### Patch Changes

- [`037b622`](https://github.com/ethlete-io/ethdk/commit/037b622524d7f70d029cd5acd7518380f3c0cf15) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix third place match positioning in double elimination bracket

- [#156](https://github.com/ethlete-io/ethdk/pull/156) [`87b2720`](https://github.com/ethlete-io/ethdk/commit/87b2720ce2731b4838e25b0bb811d8ecedf6f48e) Thanks [@github-actions](https://github.com/apps/github-actions)! - Fix double elimination display with partial/filtered rounds

## 0.2.0-next.9

### Patch Changes

- [`de48fe1`](https://github.com/ethlete-io/ethdk/commit/de48fe162f41365068b347e26f40a84b8a575b7f) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix bracket loser round calc

## 0.2.0-next.8

### Patch Changes

- [`d214794`](https://github.com/ethlete-io/ethdk/commit/d2147946607ae6af2783d79ad8e3b0f9253c9002) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing exports for bracket utils

## 0.2.0-next.7

### Patch Changes

- [`0b5c4c5`](https://github.com/ethlete-io/ethdk/commit/0b5c4c579951d7397f71ba93db9f6bf5dfbedaad) Thanks [@TomTomB](https://github.com/TomTomB)! - Cleanup bracket portals

## 0.2.0-next.6

### Minor Changes

- [`89bf895`](https://github.com/ethlete-io/ethdk/commit/89bf89552bfaaf697edc81b558ef5e23e6508632) Thanks [@TomTomB](https://github.com/TomTomB)! - Add bracket component

## 0.2.0-next.5

### Patch Changes

- [`a6e361e`](https://github.com/ethlete-io/ethdk/commit/a6e361e9d988a208751a4877a629fe738f902fad) Thanks [@TomTomB](https://github.com/TomTomB)! - Fix scrollable observer breaking once it switches from scrollable to not scrollable and back again

## 0.2.0-next.4

### Minor Changes

- [`f165327`](https://github.com/ethlete-io/ethdk/commit/f1653275fe2e55c0f424d1650e174dc8900cb7d4) Thanks [@TomTomB](https://github.com/TomTomB)! - Add accordion component

## 0.2.0-next.3

### Minor Changes

- [`d2ac541`](https://github.com/ethlete-io/ethdk/commit/d2ac5415b4ff6376bdc35e5359249b59929a17b0) Thanks [@TomTomB](https://github.com/TomTomB)! - Add tab components

## 0.2.0-next.2

### Patch Changes

- [`19eed77`](https://github.com/ethlete-io/ethdk/commit/19eed779fee863b4566b20f3f9ca6c36d66aef8f) Thanks [@TomTomB](https://github.com/TomTomB)! - Add scrollable and toggletip components

## 0.2.0-next.1

### Patch Changes

- [#65](https://github.com/ethlete-io/ethdk/pull/65) [`1cf9a35`](https://github.com/ethlete-io/ethdk/commit/1cf9a35a39885c1054721db20ce23424c81bad74) Thanks [@TomTomB](https://github.com/TomTomB)! - Add missing exports

## 0.2.0-next.0

### Minor Changes

- [#49](https://github.com/ethlete-io/ethdk/pull/49) [`5c95058`](https://github.com/ethlete-io/ethdk/commit/5c9505837ee3e5f2457169591acd01c79eade565) Thanks [@TomTomB](https://github.com/TomTomB)! - - Add table component
  - Add pagination component
  - Add skeleton component
  - Add sort component
  - Add tooltip component

- [#35](https://github.com/ethlete-io/ethdk/pull/35) [`c94046b`](https://github.com/ethlete-io/ethdk/commit/c94046b64ff2986f8518bed7cc9a4f5104bd7972) Thanks [@TomTomB](https://github.com/TomTomB)! - Add dynamic overlay service

## 0.1.0

### Minor Changes

- [#28](https://github.com/ethlete-io/ethdk/pull/28) [`ab8f092`](https://github.com/ethlete-io/ethdk/commit/ab8f092f0e51bfc84790f4a2bc112183e06b445e) Thanks [@TomTomB](https://github.com/TomTomB)! - Create components lib
  - Add dialog component based on CDK Dialog

- [#31](https://github.com/ethlete-io/ethdk/pull/31) [`cd9e412`](https://github.com/ethlete-io/ethdk/commit/cd9e4125a94e1e27c447fb1b95f7ee6f1b0ec44f) Thanks [@TomTomB](https://github.com/TomTomB)! - Add bottom sheet component based on CDK Dialog
