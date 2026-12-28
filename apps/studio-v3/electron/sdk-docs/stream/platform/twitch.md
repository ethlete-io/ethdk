# stream/platform/twitch

## `et-twitch-player`

Embeds a Twitch channel or video from `src`, with optional chat and autoplay.

- `src`: `string`; required.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.
- `autoplay`: `boolean`; default `false`.
- `chat`: `boolean`; default `false`.
- `startTime`: `number`; default `0`.

## TwitchPlayerDirective

Headless Twitch channel or video player: loads the embed and exposes the playback controls and state through the stream player API.

## TwitchPlayerParamsDirective

Holds the inputs of a Twitch channel or video player: `src`, size and playback options.

- `src`: `string`; required.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.
- `autoplay`: `boolean`; default `false`.
- `chat`: `boolean`; default `false`.
- `startTime`: `number`; default `0`.

## `et-twitch-player-slot`

Slot that plays a Twitch channel or video in the page layout and can hand it to picture-in-picture.

Takes as content: anything.

- `src`: `string`; required.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.
- `autoplay`: `boolean`; default `false`.
- `chat`: `boolean`; default `false`.
- `startTime`: `number`; default `0`.
- `streamSlotPriority`: `boolean`; default `false`.
- `streamSlotOnPipBack`: `() => void`; not set by default.
- `streamSlotPipControlsColor`: `string`; not set by default. Color theme of the PiP back and close controls while this slot's player floats.
- `streamSlotLoadingComponent`: `Type<unknown>`; not set by default. Loading component for this slot.
- `streamSlotAutoPip`: `boolean`; default `false`. Moves the playing video into picture-in-picture when the slot is scrolled out of view, and back when it is in view again.
