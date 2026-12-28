# stream/platform/youtube

## `et-youtube-player`

Embeds a YouTube video identified by `videoId` and accepts `startTime`, `autoplay` and `playerVars`.

- `videoId`: `string`; required.
- `startTime`: `number`; default `0`.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.
- `autoplay`: `boolean`; default `false`. Starts the video once the player is ready.
- `host`: `string`; default `www.youtube.com`. The host that serves the embed, e.g. `www.youtube-nocookie.com`.
- `playerVars`: `YtPlayerVars`; default `{}`. Player vars merged over the SDK defaults, e.g. `{ controls: 0 }`.

## YoutubePlayerDirective

Headless YouTube video player: loads the embed and exposes the playback controls and state through the stream player API.

## YoutubePlayerParamsDirective

Holds the inputs of a YouTube video player: `videoId`, size and playback options.

- `videoId`: `string`; required.
- `startTime`: `number`; default `0`.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.
- `autoplay`: `boolean`; default `false`. Starts the video once the player is ready.
- `host`: `string`; default `www.youtube.com`. The host that serves the embed, e.g. `www.youtube-nocookie.com`.
- `playerVars`: `YtPlayerVars`; default `{}`. Player vars merged over the SDK defaults, e.g. `{ controls: 0 }`.

## `et-youtube-player-slot`

Slot that plays a YouTube video in the page layout and can hand it to picture-in-picture.

Takes as content: anything.

- `videoId`: `string`; required.
- `startTime`: `number`; default `0`.
- `width`: `string | number`; default `100%`.
- `height`: `string | number`; default `100%`.
- `autoplay`: `boolean`; default `false`. Starts the video once the player is ready.
- `host`: `string`; default `www.youtube.com`. The host that serves the embed, e.g. `www.youtube-nocookie.com`.
- `playerVars`: `YtPlayerVars`; default `{}`. Player vars merged over the SDK defaults, e.g. `{ controls: 0 }`.
- `streamSlotPriority`: `boolean`; default `false`.
- `streamSlotOnPipBack`: `() => void`; not set by default.
- `streamSlotPipControlsColor`: `string`; not set by default. Color theme of the PiP back and close controls while this slot's player floats.
- `streamSlotLoadingComponent`: `Type<unknown>`; not set by default. Loading component for this slot.
- `streamSlotAutoPip`: `boolean`; default `false`. Moves the playing video into picture-in-picture when the slot is scrolled out of view, and back when it is in view again.
