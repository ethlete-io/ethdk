# copy-button

## `[etCopyButton]`

Copies `text` to the clipboard on click and ticks `copied()` for `resetDelay` ms - the icon-swap feedback every copy button in this library wants, without each one hand-rolling its own reset timer.

- `text`: `string | (() => string)`; default `''`. The value to copy, or a getter for it - a getter avoids re-serializing on every change detection.
- `resetDelay`: `number`; default `1200`. How long `copied()` (or `copyFailed()`) stays `true` after a copy attempt.
