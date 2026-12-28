# stream/platform/kick

## `et-kick-player`

Embeds a Kick stream by `channel` and accepts a `muted` option.

- `channel`: `string`; required.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.
- `muted`: `boolean`; default `false`.

## KickPlayerDirective

Loads the Kick iframe and exposes its loading and readiness state and a retry operation.

## KickPlayerParamsDirective

Holds the inputs of a Kick channel player: `channel`, size and playback options.

- `channel`: `string`; required.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.
- `muted`: `boolean`; default `false`.

## `et-kick-player-slot`

Slot that plays a Kick channel in the page layout and can hand it to picture-in-picture.

Takes as content: anything.

- `channel`: `string`; required.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.
- `muted`: `boolean`; default `false`.
- `streamSlotPriority`: `boolean`; default `false`.
- `streamSlotOnPipBack`: `() => void`; not set by default.
- `streamSlotPipControlsColor`: `string`; not set by default. Color theme of the PiP back and close controls while this slot's player floats.
- `streamSlotLoadingComponent`: `Type<unknown>`; not set by default. Loading component for this slot.
- `streamSlotAutoPip`: `boolean`; default `false`. Moves the playing video into picture-in-picture when the slot is scrolled out of view, and back when it is in view again.
