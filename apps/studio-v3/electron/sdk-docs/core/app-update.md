# core/app-update

## Functions

Called in the class, imported from `@ethlete/core`.

- `fetchDeployedBuildFingerprint$(url: string): Observable<string | null>` Reads the currently deployed build's fingerprint from the app's entry document. Cold: nothing is fetched until it is subscribed. `null` for anything that is not a usable answer - a network failure, a non-2xx response, or a body with no entry scripts in it. Callers must treat that as "no information" rather than as a change: an error page parses perfectly well as HTML, and acting on its empty fingerprint would reload the app in a loop.
- `injectAppUpdates(): AppUpdates` Only in a field or the constructor.
- `isStaleBuildError(error: unknown): boolean` Whether an error means the running build is stale - a module it was going to import lazily is no longer on the server, so this tab cannot reach that part of the app until it reloads. Accepts anything an error path hands over: an `Error`, a rejection reason, a message string.
- `readBuildFingerprint(document: Document): string` Identifies the build a document boots from, by its entry script filenames. Those carry a content hash in any production build, so two documents share a fingerprint exactly when reloading one would run the same code - which is the only thing an update check needs to know, and it needs no version file to be generated at build time. Cross-origin scripts are left out: an analytics tag with a cache-busting query would otherwise read as a new deploy on every check.

## Types

- `AppUpdates`: Made by `injectAppUpdates`.
  - `isAvailable`: `Signal<boolean>`. A different build is deployed.
  - `isRequired`: `Signal<boolean>`. This build is broken: a lazy chunk could not be loaded, so part of the app is unreachable until the tab reloads.
  - `wouldDiscardChanges`: `Signal<boolean>`. Whether reloading right now would throw away unsaved changes - the reason an update can't just reload.
  - `check$`: `() => Observable<void>`. Checks for a new deploy now, regardless of the poll schedule.
  - `reload`: `() => void`. Reloads the page, releasing the unsaved-changes tab locks first so the browser does not ask its own "Leave site?" question on top of whatever the app already asked.
