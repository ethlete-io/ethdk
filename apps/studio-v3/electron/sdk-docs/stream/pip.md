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

## Variables

`--et-cell-col`, `--et-cell-exit-h`, `--et-cell-exit-v`, `--et-cell-row`, `--et-pip-backdrop-blur`, `--et-pip-bg`, `--et-pip-border-radius`, `--et-pip-content-ratio`, `--et-pip-grid-cols`, `--et-pip-grid-rows`, `--et-pip-player-ratio`, `--et-pip-slot-placeholder-border-radius`, `--et-pip-slot-placeholder-gap`, `--et-pip-slot-placeholder-icon-size`, `--et-pip-slot-placeholder-message-line-height`, `--et-pip-slot-placeholder-message-size`, `--et-pip-slot-placeholder-message-weight`, `--et-pip-slot-placeholder-padding`, `--et-pip-title-bar-h`, `--et-pip-title-bar-height`, `--et-pip-window-offset-bottom`, `--et-pip-window-offset-right`, `--et-resize-handles-side-top`, `--et-stream-pip-chrome-featured-ring-color`
