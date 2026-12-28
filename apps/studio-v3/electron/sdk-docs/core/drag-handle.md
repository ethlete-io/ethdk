# core/drag-handle

## `[etDragHandle]`

From `@ethlete/core`.

- `commitThreshold`: `number`; default `8`.
- `touchHoldDelay`: `number`. Ms a touch must hold still before it drags; a touch that moves first scrolls the page.
- `disabled`: `boolean`; default `false`.

## Functions

Called in the class, imported from `@ethlete/core`.

- `dragGestureFrom(event: PointerEvent, element: HTMLElement, options?: { commitThreshold?: number; touchHoldDelay?: number }): Observable<DragGestureEvent>` Observe one drag gesture, starting from a `pointerdown` on `element`. Emits `start` once the pointer has travelled `commitThreshold` px (so a click is not a drag), immediately followed by a catch-up `move`, then a `move` per pointer move, and finally `end` carrying the release position. A pointer released before crossing the threshold emits a single `tapped` instead - its position is the `pointerdown` the caller already holds. The stream completes with the gesture, so there is nothing to unsubscribe on the happy path. Text selection is suppressed on the element's document for as long as the gesture runs, so a drag does not sweep a selection across the page. A gesture the browser takes away - a `pointercancel` from a system gesture, an incoming call, the tab going to the background - ends on `cancelled` rather than `end` or `tapped`. Treat it as "revert", not "drop here": the user never let go, so there is no position they chose. With `touchHoldDelay`, a touch must hold still that many ms before the drag starts; a touch that moves first ends on `cancelled` and is left to the browser, so the page can scroll. The host then needs a `touch-action` that allows panning. Mouse and pen are unaffected. This is the primitive behind `DragHandleDirective`. Prefer the directive; reach for this when the draggable element belongs to someone else's template (e.g. a table feature attaching a drag to header cells the table itself renders) and you can only work from a delegated `pointerdown`.

## Types

- `DragEndEvent`:
  - `clientX`: `number`. Pointer position at release - the last move can lag it by a frame of movement.
  - `clientY`: `number`.
  - `totalDx`: `number`. Cumulative delta from the pointerdown position.
  - `totalDy`: `number`.
- `DragGestureEvent`: `{ readonly type: 'tapped' } | { readonly type: 'start'; readonly data: DragStartEvent } | { readonly type: 'move'; readonly data: DragMoveEvent } | { readonly type: 'end'; readonly data: DragEndEvent } | { readonly type: 'cancelled' }`. Made by `dragGestureFrom`.
- `DragMoveEvent`:
  - `stepX`: `number`.
  - `stepY`: `number`.
  - `clientX`: `number`.
  - `clientY`: `number`.
  - `totalDx`: `number`. Cumulative delta from the pointerdown position.
  - `totalDy`: `number`.
- `DragStartEvent`:
  - `clientX`: `number`. Pointer position at pointerdown - NOT at commit-threshold crossing.
  - `clientY`: `number`.
