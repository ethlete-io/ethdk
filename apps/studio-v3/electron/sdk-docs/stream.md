# stream

## StreamPlayerSlotDirective

Headless slot that hosts a stream player: priority, picture-in-picture hand-off and loading view.

- `streamSlotPriority`: `boolean`; default `false`.
- `streamSlotOnPipBack`: `() => void`; not set by default.
- `streamSlotPipControlsColor`: `string`; not set by default. Color theme of the PiP back and close controls while this slot's player floats.
- `streamSlotLoadingComponent`: `Type<unknown>`; not set by default. Loading component for this slot.
- `streamSlotAutoPip`: `boolean`; default `false`. Moves the playing video into picture-in-picture when the slot is scrolled out of view, and back when it is in view again.
- `surface`: `string`; not set by default.

## Variables

`--et-stream-overlay-card-heading-letter-spacing`, `--et-stream-overlay-card-heading-line-height`, `--et-stream-overlay-card-heading-size`, `--et-stream-overlay-card-heading-weight`, `--et-stream-player-slot-radius`
