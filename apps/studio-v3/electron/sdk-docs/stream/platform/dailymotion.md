# stream/platform/dailymotion

## `et-dailymotion-player`

Embeds a Dailymotion video identified by `videoId` with an optional `startTime`.

- `videoId`: `string`; required.
- `startTime`: `number`; default `0`.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.

## DailymotionPlayerDirective

Loads the Dailymotion iframe and exposes its loading and readiness state and a retry operation.

## DailymotionPlayerParamsDirective

Holds the inputs of a Dailymotion video player: `videoId`, size and playback options.

- `videoId`: `string`; required.
- `startTime`: `number`; default `0`.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.

## `et-dailymotion-player-slot`

Slot that plays a Dailymotion video in the page layout and can hand it to picture-in-picture.

Takes as content: anything.

- `videoId`: `string`; required.
- `startTime`: `number`; default `0`.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.
- `streamSlotPriority`: `boolean`; default `false`.
- `streamSlotOnPipBack`: `() => void`; not set by default.
- `streamSlotPipControlsColor`: `string`; not set by default. Color theme of the PiP back and close controls while this slot's player floats.
- `streamSlotLoadingComponent`: `Type<unknown>`; not set by default. Loading component for this slot.
- `streamSlotAutoPip`: `boolean`; default `false`. Moves the playing video into picture-in-picture when the slot is scrolled out of view, and back when it is in view again.
