# stream/platform/vimeo

## `et-vimeo-player`

Embeds a Vimeo video identified by `videoId` with an optional `startTime`.

- `videoId`: `string | number`; required.
- `startTime`: `number`; default `0`.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.

## VimeoPlayerDirective

Headless Vimeo video player: loads the embed and exposes the playback controls and state through the stream player API.

## VimeoPlayerParamsDirective

Holds the inputs of a Vimeo video player: `videoId`, size and playback options.

- `videoId`: `string | number`; required.
- `startTime`: `number`; default `0`.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.

## `et-vimeo-player-slot`

Slot that plays a Vimeo video in the page layout and can hand it to picture-in-picture.

Takes as content: anything.

- `videoId`: `string | number`; required.
- `startTime`: `number`; default `0`.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.
- `streamSlotPriority`: `boolean`; default `false`.
- `streamSlotOnPipBack`: `() => void`; not set by default.
- `streamSlotPipControlsColor`: `string`; not set by default. Color theme of the PiP back and close controls while this slot's player floats.
- `streamSlotLoadingComponent`: `Type<unknown>`; not set by default. Loading component for this slot.
- `streamSlotAutoPip`: `boolean`; default `false`. Moves the playing video into picture-in-picture when the slot is scrolled out of view, and back when it is in view again.
