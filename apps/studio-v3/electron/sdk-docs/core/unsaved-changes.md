# core/unsaved-changes

## Functions

Called in the class, imported from `@ethlete/core`.

- `createUnsavedChangesGuard<T>(config: CreateUnsavedChangesGuardConfig<T>): UnsavedChangesGuardRef<T>` The router / manual flavor of the unsaved-changes family: a `createUnsavedChangesTracker` plus a `canDeactivate` bridge for Angular route guards. It touches no overlay APIs, so it also serves as a standalone "does this form have unsaved changes, and may I discard them?" helper. Call from an injection context. Only in a field or the constructor.
- `createUnsavedChangesTabLock(config: CreateUnsavedChangesTabLockConfig): UnsavedChangesTabLockRef` The browser-tab flavor of the unsaved-changes family: while `hasChanges` reads `true`, the tab cannot be closed or reloaded without the browser's confirm prompt, and - opt in - the tab title carries a marker (optionally blinking), the favicon carries a dot, and the installed app carries a badge. Every `createUnsavedChangesTracker` sets this up automatically (lock only); reach for it directly when you track "unsaved" state that isn't a form, or want to lock the tab from a signal you already have. Call from an injection context. `ts createUnsavedChangesTabLock({ hasChanges: computed(() => this.uploads().some((u) => u.pending)), titleMarker: true, flash: true, }); `. Only in a field or the constructor.
- `createUnsavedChangesTracker<T>(config: CreateUnsavedChangesTrackerConfig<T>): UnsavedChangesTrackerRef<T>` The framework-agnostic core of the unsaved-changes family: snapshots a default value, tracks whether the watched form/value differs from it, and runs an async confirm before a discard. Call from an injection context (a field initializer or constructor). While there are changes the browser tab is locked too (`beforeunload`), so closing or reloading the tab needs a confirmation - see the `tab` config for the title-marker / app-badge extras and for opting out. Every tracker registers with the app-wide `injectUnsavedChangesCoordinator`, which keeps a single confirm on screen at a time and switches all guards off when the session ends (logout). Overlay and router flavors (`createOverlayUnsavedChangesGuard`, `createUnsavedChangesGuard`) build on this - use them when you want the guard wired to a close/navigation event automatically. Only in a field or the constructor.
- `injectUnsavedChangesCoordinator(): { isCheckPending: Signal<boolean>; hasUnsavedChanges: Signal<boolean>; abandonAll: (reason?: UnsavedChangesAbandonReason) => void; runCheck: (runner: (context: UnsavedChangesConfirmContext) => Promise<boolean>) => Promise<boolean>; register: (registration: UnsavedChangesRegistration) => () => void; }` Only in a field or the constructor.
- `normalizeUnsavedChangesSource<T>(source: UnsavedChangesSource<T>): NormalizedUnsavedChangesSource<T>` Reduces any `UnsavedChangesSource` to a uniform read-signal + writer pair. Only in a field or the constructor.

## Types

- `CreateUnsavedChangesGuardConfig`:
  - `source`: `UnsavedChangesSource<T>`. The form / value to watch.
  - `defaultValue?`: `T | (() => T)`. The baseline the current value is compared against.
  - `confirm?`: `UnsavedChangesConfirmFn<T>`. Runs only when there are changes to discard.
  - `compareFn?`: `(current: T, defaultValue: T) => boolean`. Custom equality between the current value and the default.
  - `tab?`: `UnsavedChangesTabConfig | false`; default `{ lock: true }`. How the tracker guards the browser tab itself.
- `CreateUnsavedChangesTabLockConfig`: All of `UnsavedChangesTabConfig` and:
  - `hasChanges`: `Signal<boolean>`. Whether there are unsaved changes right now - typically a tracker's `hasChanges`.
- `CreateUnsavedChangesTrackerConfig`:
  - `source`: `UnsavedChangesSource<T>`. The form / value to watch.
  - `defaultValue?`: `T | (() => T)`. The baseline the current value is compared against.
  - `confirm?`: `UnsavedChangesConfirmFn<T>`. Runs only when there are changes to discard.
  - `compareFn?`: `(current: T, defaultValue: T) => boolean`. Custom equality between the current value and the default.
  - `tab?`: `UnsavedChangesTabConfig | false`; default `{ lock: true }`. How the tracker guards the browser tab itself.
- `NormalizedUnsavedChangesSource`: A value source reduced to a read signal plus a writer, regardless of its original kind. Made by `normalizeUnsavedChangesSource`.
  - `value`: `Signal<T | null>`. The current value.
  - `setValue`: `(value: T) => void`. Writes a value back to the source (used by `restoreDefaultValue`).
- `UnsavedChangesConfirmContext`: The second argument every `UnsavedChangesConfirmFn` receives.
  - `signal`: `AbortSignal`. Aborts when the session this confirm belongs to ends underneath it - a logout, or an explicit `abandonAll()`.
- `UnsavedChangesConfirmFn`: `( value: T, context: UnsavedChangesConfirmContext, ) => boolean | Promise<boolean> | Observable<boolean> | unknown`. Decides whether a value with unsaved changes may be discarded.
- `UnsavedChangesGuardRef`: All of `UnsavedChangesTrackerRef` and: Made by `createUnsavedChangesGuard`.
  - `canDeactivate`: `() => Promise<boolean>`. A `CanDeactivateFn`-compatible check: resolves `true` when the route may be left (no changes, or the user confirmed the discard), `false` to stay.
- `UnsavedChangesSource`: `FieldTree<T> | Signal<FieldTree<T> | null> | AbstractControl | WritableSignal<T>`. The value source an unsaved-changes tracker watches.
- `UnsavedChangesTabConfig`: How an unsaved-changes tracker surfaces itself on the browser tab.
  - `lock?`: `boolean`; default `true`. Make the browser ask for confirmation before the tab is closed, reloaded, or navigated away from while there are unsaved changes (`beforeunload`).
  - `titleMarker?`: `boolean | string`; default `false`. Prefix the tab title with a marker while there are unsaved changes.
  - `flash?`: `boolean | { interval?: number; whenHidden?: boolean }`; default `false`. Blink the tab while there are unsaved changes: the title marker (and the favicon dot, if enabled) is toggled on and off - the closest thing the web has to an "attention needed" tab flash, since no browser exposes one.
  - `favicon?`: `boolean | { color?: string }`; default `false`. Draw a dot on the site's favicon while there are unsaved changes, via the [favicon store](/core/seo#favicon).
  - `badge?`: `boolean | number`; default `false`. Show an app badge while there are unsaved changes (Badging API).
- `UnsavedChangesTabLockRef`: Made by `createUnsavedChangesTabLock`.
  - `destroy`: `() => void`. Release the lock and remove the title marker / app badge.
- `UnsavedChangesTrackerRef`: Made by `createUnsavedChangesTracker`.
  - `hasChanges`: `Signal<boolean>`. Whether the current value differs from the default.
  - `isAbandoned`: `Signal<boolean>`. Whether this guard was switched off because the session ended underneath it (a logout, or an explicit `injectUnsavedChangesCoordinator().abandonAll()`).
  - `defaultValue`: `Signal<T | null>`. The current baseline.
  - `runCheck`: `() => Promise<boolean>`. Resolves `true` if there are no changes or the user confirmed the discard, `false` otherwise.
  - `refreshDefaultValue`: `() => void`. Re-baseline to the current value - e.g. after a save that keeps the form open.
  - `restoreDefaultValue`: `() => void`. Write the default back onto the source (revert edits).
  - `tab`: `UnsavedChangesTabLockRef | null`. The tab guard (`beforeunload` lock, title marker, app badge) driven by `hasChanges` - `null` when the tracker was created with `tab: false`.
