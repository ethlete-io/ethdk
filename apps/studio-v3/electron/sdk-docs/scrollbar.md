# scrollbar

## `et-scrollbar`

A scrollbar for a container whose native one is in the way - a panel with its own chrome, a track that has to look the same on every platform, a surface a light-grey system bar clashes with.

- `for`: `ScrollbarTarget`; not set by default. The scroll container to mirror.
- `orientation`: `vertical`, `horizontal`; default `vertical`. Which axis of the target this scrollbar mirrors.
- `autoHide`: `boolean`; default `false`. Show the thumb only while the target scrolls, while the pointer is over it, and while the thumb is dragged.
- `minThumbSize`: `number`; default `24`. Shortest the thumb may get on a long track, in pixels.
- `disabled`: `boolean`; default `false`. Hide the thumb and ignore the pointer.

## `[etScrollbar]`

Mirrors one axis of a scroll container as a thumb the pointer can drag.

- `for`: `ScrollbarTarget`; not set by default. The scroll container to mirror.
- `orientation`: `vertical`, `horizontal`; default `vertical`. Which axis of the target this scrollbar mirrors.
- `autoHide`: `boolean`; default `false`. Show the thumb only while the target scrolls, while the pointer is over it, and while the thumb is dragged.
- `minThumbSize`: `number`; default `24`. Shortest the thumb may get on a long track, in pixels.
- `disabled`: `boolean`; default `false`. Hide the thumb and ignore the pointer.

## `[etScrollbarThumb]`

The part of a scrollbar that moves.

## Variables

`--et-scrollbar-fade-duration`, `--et-scrollbar-inset`, `--et-scrollbar-thickness`, `--et-scrollbar-thumb-active`, `--et-scrollbar-thumb-color`, `--et-scrollbar-thumb-radius`, `--et-scrollbar-thumb-thickness`
