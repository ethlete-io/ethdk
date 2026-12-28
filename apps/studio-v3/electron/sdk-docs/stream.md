# stream

## StreamPlayerSlotDirective

Headless slot that hosts a stream player: priority, picture-in-picture hand-off and loading view.

- `streamSlotPriority`: `boolean`; default `false`.
- `streamSlotOnPipBack`: `() => void`; not set by default.
- `streamSlotPipControlsColor`: `string`; not set by default. Color theme of the PiP back and close controls while this slot's player floats.
- `streamSlotLoadingComponent`: `Type<unknown>`; not set by default. Loading component for this slot.
- `streamSlotAutoPip`: `boolean`; default `false`. Moves the playing video into picture-in-picture when the slot is scrolled out of view, and back when it is in view again.
- `surface`: `string`; not set by default.

## Functions

Called in the class, imported from `@ethlete/components`.

- `createStreamConfig(valueOverride?: Partial<StreamConfig>): { consentComponent: Type<unknown>; pipSlotPlaceholderComponent: Type<unknown>; loadingComponent: Type<unknown>; errorComponent: Type<unknown>; facebookSdkVersion: string; }`
- `createStreamPlayerSlot(options: StreamPlayerSlotOptions): StreamPlayerSlotHandle` Only in a field or the constructor.
- `injectPipChromeManager(): void` Only in a field or the constructor.
- `injectPipManager(): PipManager` Only in a field or the constructor.
- `injectStreamConfig(): StreamConfig` or `injectStreamConfig(options: InjectOptions & { optional?: false }): StreamConfig` or `injectStreamConfig(options: InjectOptions): StreamConfig`
- `injectStreamManager(): StreamManager` Only in a field or the constructor.
- `injectStreamPlayerSlot(): StreamPlayerSlotHandle` The handle of the stream player slot in scope: its state, capabilities, playback controls and PiP. Only in a field or the constructor.
- `injectStreamScriptLoader(): { load: (src: string) => Observable<void>; }` Only in a field or the constructor.
- `missingStreamSourceError(player: string, inputs: string): RuntimeError<1611>`

## Types

- `EthleteColorThemeNameRegistry`: `object`.
- `EthleteColorThemeNames`: `object`. Augmentable registry for the literal set of color theme names an app defines.
- `LegacyColorThemeName`: `EthleteColorThemeNameRegistry extends { name: infer N extends string } ? N : never`.
- `PipManager`: Made by `injectPipManager`.
  - `pips`: `Signal<StreamPipEntry[]>`. Currently active PIP entries (one per player in PIP mode).
  - `pipChromeComponent`: `Signal<Type<unknown> | null>`. The chrome component to use for the currently active PIP chrome.
  - `pipChromeConfig`: `Signal<StreamPipChromeConfig>`. Appearance config for the currently active PIP chrome.
  - `featuredPipId`: `Signal<StreamPlayerId | null>`. The player id of the currently featured (visible) pip in single mode.
  - `setFeaturedPip`: `(playerId: string) => void`. Called by the chrome to keep `featuredPipId` in sync.
  - `backPulseCounter`: `Signal<number>`. Increments each time `notifyBackPressed` is called.
  - `notifyBackPressed`: `(playerId: string) => void`. Records that the user pressed the "back" button in the PIP chrome for this player.
  - `consumeBackPulse`: `(playerId: string) => boolean`. Returns true (and clears the flag) if `notifyBackPressed` was called for this player since the last consume.
  - `pipActivate`: `(element: HTMLElement, options?: { onBack?: () => void; aspectRatio?: number; pipChromeComponent?: Type<unknown>; pipChromeConfig?: StreamPipChromeConfig; isAutoPip?: boolean; }) => boolean`. Moves the player currently in the slot identified by `element` into the body PIP container, activating PIP mode.
  - `transferPip`: `(oldId: string, newId: string) => void`. Re-keys the PIP entry of a player that `StreamManager.transferPlayer` moved from `oldId` to `newId`, so the player keeps floating.
  - `pipDeactivate`: `(playerId: string, options?: { skipAnimation?: boolean; animation?: "flip" | "scaleFadeIn"; }) => boolean`. Deactivates PIP for `playerId` and moves the player back to the best available slot (highest priority / last registered).
  - `getInitialRect`: `(playerId: string) => DOMRect`. Consumes and returns the rect captured just before `pipActivate` moved the player to the body container.
  - `parkPlayerElement`: `(playerId: string) => void`. Moves the player element back to the manager's body container without changing PIP state.
- `RegisteredColorThemeName`: `[keyof EthleteColorThemeNames | LegacyColorThemeName] extends [never] ? string : Extract<keyof EthleteColorThemeNames, string> | LegacyColorThemeName`.
- `StreamConfig`: Made by `injectStreamConfig`.
  - `consentComponent`: `Type<unknown> | null`. An optional consent component to automatically render around stream player components.
  - `pipSlotPlaceholderComponent`: `Type<unknown> | null | undefined`; default `undefined - provideStreamPip() supplies PipSlotPlaceholderComponent; without it, nothing renders`. The component rendered inside a player slot while its player floats in picture-in-picture.
  - `loadingComponent`: `Type<unknown> | null`; default `null - spread STREAM_DEFAULT_COMPONENTS for the shipped one`. A component shown while the player is initializing (before `isReady`).
  - `errorComponent`: `Type<unknown> | null`; default `null - spread STREAM_DEFAULT_COMPONENTS for the shipped one`. An optional component shown when the player fails to load (e.g. SDK blocked by an ad-blocker).
  - `facebookSdkVersion`: `string`; default `'v26.0'`. The Facebook JS SDK version the Facebook player loads, e.g. `v26.0`.
- `StreamManager`: Made by `injectStreamManager`.
  - `revision`: `Signal<number>`. Increments whenever a player or slot registers, unregisters or is re-keyed.
  - `hasSlotFor`: `(playerId: string) => boolean`. Returns true if at least one registered slot exists for the given player id.
  - `registerPlayer`: `(entry: StreamPlayerEntry) => void`. Registers a stream player element with the manager.
  - `unregisterPlayer`: `(playerId: string) => void`. Unregisters a player and removes its element from the DOM.
  - `registerSlot`: `(entry: StreamSlotEntry) => void`. Registers a slot.
  - `unregisterSlot`: `(element: HTMLElement) => void`. Unregisters the slot identified by `element`.
  - `transferPlayer`: `(oldId: string, newId: string) => boolean`. Re-keys a player entry from `oldId` to `newId` without touching the DOM, and returns whether it did.
  - `getPlayerElement`: `(playerId: string) => HTMLElement`. Returns the live DOM element for `playerId`, or `null` if the player is not registered.
  - `getPlayerEntry`: `(playerId: string) => StreamPlayerEntry`. Returns the full `StreamPlayerEntry` for `playerId`, or `null` if not registered.
  - `getSlot`: `(element: HTMLElement) => StreamSlotEntry`. Returns the `StreamSlotEntry` associated with `element`, or `null` if not registered.
  - `resolveBestSlot`: `(playerId: string) => StreamSlotEntry`. Returns the highest-priority slot registered for `playerId`, or `null` if none exists.
  - `movePlayerToContainer`: `(playerId: string) => void`. Moves the player element into the manager's body container.
  - `setPlayerInPip`: `(playerId: string, inPip: boolean) => void`. Marks the player as being in (or leaving) PIP mode.
  - `isPlayerInPip`: `(playerId: string) => boolean`. Returns `true` if the player is currently in PIP mode.
  - `setPlayerAnimatingOut`: `(playerId: string, animating: boolean) => void`. Marks the player as currently running a PIP-exit animation so that `reassignPlayer` does not interfere while the animation is in flight.
- `StreamPipChromeConfig`:
  - `controlsColor?`: `RegisteredColorThemeName`. Optional color key applied to built-in PiP titlebar controls.
- `StreamPipEntry`:
  - `playerId`: `StreamPlayerId`. The player that is currently in PIP mode.
  - `onBack?`: `() => void`. Optional callback invoked when the user presses the "back" action inside the PIP chrome for this PIP entry.
  - `thumbnail?`: `Signal<string | null>`. Reactive thumbnail URL for the player, used to render preview tiles.
  - `pipChromeComponent?`: `Type<unknown>`. The chrome component to use while this entry is active in PIP.
  - `pipChromeConfig?`: `StreamPipChromeConfig`. Appearance config for the active PIP chrome.
  - `aspectRatio`: `number`. The player's natural aspect ratio (width / height).
  - `autoPipSlot?`: `HTMLElement`. The slot whose `streamSlotAutoPip` opened this entry.
- `StreamPlayer`:
  - `CAPABILITIES`: `StreamPlayerCapabilities`. Capabilities of the player, e.g. whether it supports seeking.
  - `state`: `Signal<StreamPlayerState>`. Current state of the player, e.g. whether it's playing or paused.
  - `thumbnail`: `Signal<string | null>`. A reactive thumbnail URL for this player, or `null` if unavailable.
  - `play`: `() => void`. Start playback.
  - `pause`: `() => void`. Pause playback.
  - `mute`: `() => void`. Mute playback.
  - `unmute`: `() => void`. Unmute playback.
  - `seek`: `(seconds: number) => void`. Seek to time in seconds.
  - `retry`: `() => void`. Reload the player resource, e.g. after a script load failure.
- `StreamPlayerCapabilities`:
  - `canPlay`: `boolean`.
  - `canPause`: `boolean`.
  - `canMute`: `boolean`.
  - `canSeek`: `boolean`.
  - `canGetDuration`: `boolean`.
  - `isLiveCapable`: `boolean`.
  - `hasThumbnail`: `boolean`.
- `StreamPlayerEntry`:
  - `id`: `StreamPlayerId`. The stream player id (e.g. `'youtube-dQw4w9WgXcQ'`).
  - `element`: `HTMLElement`. The live DOM element of the player (lives in the body container by default).
  - `onDestroy?`: `() => void`. Called by the manager when the player is no longer needed (no slot claims it and it is not in PIP mode).
  - `thumbnail?`: `Signal<string | null>`. Reactive thumbnail URL from the player, forwarded to PIP entries.
  - `player?`: `StreamPlayer`. The player instance, so every slot bound to this id can read its state and control it.
- `StreamPlayerId`: `string`. Unique id for a stream player entry.
- `StreamPlayerSlotHandle`: Made by `createStreamPlayerSlot`, `injectStreamPlayerSlot`.
  - `currentPlayerId`: `Signal<StreamPlayerId | null>`. The id of the player the slot is bound to, or `null` before the slot first syncs.
  - `currentState`: `Signal<StreamPlayerState>`.
  - `capabilities`: `Signal<StreamPlayerCapabilities>`. What the slot's player supports.
  - `play`: `() => boolean`. Playback controls for the slot's player.
  - `pause`: `() => boolean`.
  - `mute`: `() => boolean`.
  - `unmute`: `() => boolean`.
  - `seek`: `(seconds: number) => boolean`.
  - `pipActivate`: `(onBack?: () => void) => boolean`. Moves the slot's player into picture-in-picture.
  - `pipDeactivate`: `() => boolean`. Brings the slot's player back from picture-in-picture.
- `StreamPlayerSlotOptions`:
  - `playerId`: `Signal<StreamPlayerId>`. Reactive player id derived from platform-specific params (e.g. `computed(() => \`youtube-\${params.videoId()}\`)`).
  - `aspectRatio`: `number`. Natural aspect ratio (width / height) of the player.
  - `streamSlotPriority`: `Signal<boolean>`. Forwarded from the host directive's `streamSlotPriority` input.
  - `streamSlotOnPipBack`: `Signal<(() => void) | undefined>`. Forwarded from the host directive's `streamSlotOnPipBack` input.
  - `streamSlotPipControlsColor?`: `Signal<RegisteredColorThemeName | undefined>`. Forwarded from the host directive's `streamSlotPipControlsColor` input.
  - `streamSlotLoadingComponent`: `Signal<Type<unknown> | null | undefined>`. Forwarded from the host directive's `streamSlotLoadingComponent` input.
  - `streamSlotAutoPip?`: `Signal<boolean>`. Forwarded from the host directive's `streamSlotAutoPip` input.
  - `createPlayer`: `(envInjector: EnvironmentInjector, elementInjector: Injector) => ComponentRef<unknown>`. Creates and returns the platform player `ComponentRef`.
  - `directiveName?`: `string`. Used in dev-mode warnings to identify which directive misconfigured consent.
- `StreamPlayerState`:
  - `isReady`: `boolean`.
  - `isLoading`: `boolean`.
  - `error`: `null | unknown`.
  - `isPlaying`: `boolean`.
  - `isMuted`: `boolean`.
  - `isEnded`: `boolean`.
  - `duration`: `number | null`. null until the player is ready and duration is available.
  - `currentTime`: `number | null`. null for live streams.
- `StreamSlotEntry`:
  - `playerId`: `StreamPlayerId`. The player id this slot wants to display (e.g. `'youtube-dQw4w9WgXcQ'`).
  - `priority`: `boolean`. Whether this slot is considered high priority.
  - `element`: `HTMLElement`. The host element of the slot - used as the unique key in the manager.
  - `onPipBack?`: `() => void`. Optional callback invoked when the user presses the "back" action inside the PIP chrome while this slot's player is in PIP mode.

## Variables

`--et-stream-overlay-card-heading-letter-spacing`, `--et-stream-overlay-card-heading-line-height`, `--et-stream-overlay-card-heading-size`, `--et-stream-overlay-card-heading-weight`, `--et-stream-player-slot-radius`
