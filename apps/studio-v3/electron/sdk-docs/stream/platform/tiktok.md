# stream/platform/tiktok

## `et-tiktok-player`

Embeds a TikTok video identified by `videoId` and accepts `width` and `height`.

- `videoId`: `string`; required.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.

## TikTokPlayerDirective

Headless TikTok video player: loads the embed and exposes the playback controls and state through the stream player API.

## TikTokPlayerParamsDirective

Holds the TikTok embed's `videoId`, `width` and `height` inputs.

- `videoId`: `string`; required.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.

## `et-tiktok-player-slot`

Slot that plays a TikTok video in the page layout and can hand it to picture-in-picture.

Takes as content: anything.

- `videoId`: `string`; required.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.
- `streamSlotPriority`: `boolean`; default `false`.
- `streamSlotOnPipBack`: `() => void`; not set by default.
- `streamSlotPipControlsColor`: `string`; not set by default. Color theme of the PiP back and close controls while this slot's player floats.
- `streamSlotLoadingComponent`: `Type<unknown>`; not set by default. Loading component for this slot.
- `streamSlotAutoPip`: `boolean`; default `false`. Moves the playing video into picture-in-picture when the slot is scrolled out of view, and back when it is in view again.
