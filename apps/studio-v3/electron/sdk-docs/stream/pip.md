# stream/pip

## `[etPipBack]`

Apply to a button to request a pulse for the stream's page slot and call its optional `onBack` callback.

- `entry`: `StreamPipEntry`; not set by default.

## `[etPipBringBack]`

Apply to a button to return its stream from picture-in-picture to its page slot on click.

## `[etPipCell]`

One cell of the picture-in-picture grid, positioned from its `cell` data and selectable by click or keyboard.

- `etPipCell`: `PipCellData`; required.

## `[etPipClose]`

Apply to a button to exit picture-in-picture for a single entry or the whole window.

- `entry`: `StreamPipEntry`; not set by default.

## `[etPipCollapseOverlay]`

The overlay of a collapsed picture-in-picture window that restores it when dragged by its `dragHandle`.

- `dragHandle`: `DragHandleDirective`; required.

## `[etPipGridToggle]`

Apply to a button to toggle between the featured stream and the picture-in-picture grid.

## `et-pip-player`

Renders the stream player of a picture-in-picture `entry` with an optional thumbnail.

- `entry`: `StreamPipEntry`; not set by default.
- `showThumbnail`: `boolean`; not set by default.

## `et-pip-slot-placeholder`

The placeholder shown in a stream slot while its stream plays in picture-in-picture, with a button to bring it back.

## `[etPipStage]`

The stage of the picture-in-picture chrome that lays its streams out as one view or a grid.

## `[etPipTitleBar]`

Makes the host the picture-in-picture window's drag handle and measures its height for the window layout.

- `dragDisabled`: `boolean`; default `false`.

## `ng-template[etPipTitleBar]`

Supplies a custom title bar by applying `etPipTitleBar` to an `ng-template` inside a picture-in-picture window.

## `et-pip-window`

A draggable, resizable and collapsible floating window that holds picture-in-picture content.

Takes as content: anything.

## PipWindowParamsDirective

Holds the size limits and collapse settings of a picture-in-picture window, taken from the stream pip options.

## `et-stream-pip-chrome`

The picture-in-picture window around the active streams, with title bar, grid toggle and close controls.

## Functions

Called in the class, imported from `@ethlete/components`.

- `createPipChromeAnimations(state: PipChromeState, refs: PipChromeAnimationRefs): PipChromeAnimations` Only in a field or the constructor.
- `createPipChromeState(): PipChromeState` Only in a field or the constructor.

## Types

- `EthleteColorThemeNameRegistry`: `object`.
- `EthleteColorThemeNames`: `object`. Augmentable registry for the literal set of color theme names an app defines.
- `LegacyColorThemeName`: `EthleteColorThemeNameRegistry extends { name: infer N extends string } ? N : never`.
- `PipCellData`:
  - `pip`: `StreamPipEntry`. The underlying pip entry.
  - `playerId`: `StreamPlayerId`. Shortcut to `pip.playerId`.
  - `col`: `number`. CSS grid column (1-based).
  - `row`: `number`. CSS grid row (1-based).
  - `exitH`: `number`. Horizontal exit direction offset (used for CSS `--et-cell-exit-h`).
  - `exitV`: `number`. Vertical exit direction offset (used for CSS `--et-cell-exit-v`).
  - `isFeatured`: `boolean`. Whether this is the currently featured pip.
  - `inertAttr`: ``. `''` when this cell should be inert (single mode, non-featured), `null` otherwise.
  - `playerInertAttr`: ``. `''` when the player inside this cell should be inert, `null` otherwise.
  - `gridRole`: `button`. `'button'` in grid mode (cells are interactive), `null` in single mode.
  - `gridTabIndex`: `0`. `0` in grid mode, `null` in single mode.
- `PipChromeAnimationRefs`:
  - `stageRef`: `Signal<ElementRef<HTMLElement> | undefined>`.
  - `gridBtnRef`: `Signal<ElementRef<HTMLElement> | undefined>`.
  - `pipWindowRef`: `Signal<PipWindowComponent | undefined>`.
- `PipChromeAnimations`: Made by `createPipChromeAnimations`.
  - `enterMultiView`: `() => void`.
  - `exitMultiView`: `() => void`.
  - `toggleMultiView`: `() => void`.
  - `selectCell`: `(playerId: string) => void`.
- `PipChromeState`: Made by `createPipChromeState`.
  - `featuredId`: `WritableSignal<StreamPlayerId | null>`.
  - `multiView`: `WritableSignal<boolean>`.
  - `isExiting`: `WritableSignal<boolean>`.
  - `allPips`: `Signal<StreamPipEntry[]>`.
  - `featuredPip`: `Signal<StreamPipEntry | undefined>`. The currently featured pip, or `undefined` when none is active.
  - `gridCols`: `Signal<number>`.
  - `gridRows`: `Signal<number>`.
  - `cells`: `Signal<PipCellData[]>`. Per-cell layout data - iterate over this in `@for` instead of calling methods.
  - `hasMultiplePips`: `Signal<boolean>`. True when more than one pip is active (shows the grid-toggle button).
  - `showBackButton`: `Signal<boolean>`. True when the back button should be visible.
  - `gridToggleLabel`: `Signal<string>`. Accessible label for the grid toggle button.
  - `featuredAspectRatio`: `Signal<number>`. The natural aspect ratio of the currently featured pip.
  - `windowAspectRatio`: `Signal<number>`. The aspect ratio to apply to the pip window.
  - `setFeatured`: `(playerId: string) => void`.
  - `close`: `(event: Event, pipWindow: PipWindowComponent) => void`. Closes all pip entries, optionally animating via the pip window.
- `RegisteredColorThemeName`: `[keyof EthleteColorThemeNames | LegacyColorThemeName] extends [never] ? string : Extract<keyof EthleteColorThemeNames, string> | LegacyColorThemeName`.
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
- `StreamPlayerId`: `string`. Unique id for a stream player entry.

## Variables

`--et-cell-col`, `--et-cell-exit-h`, `--et-cell-exit-v`, `--et-cell-row`, `--et-pip-backdrop-blur`, `--et-pip-bg`, `--et-pip-border-radius`, `--et-pip-content-ratio`, `--et-pip-grid-cols`, `--et-pip-grid-rows`, `--et-pip-player-ratio`, `--et-pip-slot-placeholder-border-radius`, `--et-pip-slot-placeholder-gap`, `--et-pip-slot-placeholder-icon-size`, `--et-pip-slot-placeholder-message-line-height`, `--et-pip-slot-placeholder-message-size`, `--et-pip-slot-placeholder-message-weight`, `--et-pip-slot-placeholder-padding`, `--et-pip-title-bar-h`, `--et-pip-title-bar-height`, `--et-pip-window-offset-bottom`, `--et-pip-window-offset-right`, `--et-resize-handles-side-top`, `--et-stream-pip-chrome-featured-ring-color`
