# stream/platform/soop

## `et-soop-player`

Embeds a SOOP live stream by `userId` or a recording by `videoId`.

- `userId`: `string`; not set by default.
- `videoId`: `string`; not set by default.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.

## SoopPlayerDirective

Loads a SOOP live or recorded video iframe and exposes its loading and readiness state and a retry operation.

## SoopPlayerParamsDirective

Holds the SOOP embed's source (`userId` or `videoId`), `width` and `height`.

- `userId`: `string`; not set by default.
- `videoId`: `string`; not set by default.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.

## `et-soop-player-slot`

Slot that plays a SOOP stream or video in the page layout and can hand it to picture-in-picture.

Takes as content: anything.

- `userId`: `string`; not set by default.
- `videoId`: `string`; not set by default.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.
- `streamSlotPriority`: `boolean`; default `false`.
- `streamSlotOnPipBack`: `() => void`; not set by default.
- `streamSlotPipControlsColor`: `string`; not set by default. Color theme of the PiP back and close controls while this slot's player floats.
- `streamSlotLoadingComponent`: `Type<unknown>`; not set by default. Loading component for this slot.
- `streamSlotAutoPip`: `boolean`; default `false`. Moves the playing video into picture-in-picture when the slot is scrolled out of view, and back when it is in view again.
