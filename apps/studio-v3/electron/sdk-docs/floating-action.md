# floating-action

## `[etFloatingActionAnchor]`

The trigger's home in the document flow - the element that stays put and keeps its space when the trigger detaches.

## `[etFloatingAction]`

Keeps an action reachable after the reader has scrolled past it: the trigger sits in the flow where it was written, and pins itself to a corner of the viewport once its place in the page has scrolled away.

- `disabled`: `boolean`; default `false`. Keep the trigger in the flow, whatever the scroll position.
- `scrollToTopOnlyUp`: `boolean`; not set by default. Make `scrollToTop()` scroll only up: it does nothing while the target is already at or below the top edge of the scroll container, and otherwise stops at the target's `scroll-margin-top`.

## `[etFloatingActionScope]`

The region the trigger acts on - the results list a filter button filters, the form a save bar saves.

## `[etFloatingActionTop]`

Where `scrollToTop()` scrolls to.

## `[etFloatingActionTrigger]`

The button (or link) itself.

## Variables

`--et-floating-action-duration`, `--et-floating-action-inset-block-end`, `--et-floating-action-inset-inline-end`, `--et-floating-action-z-index`, `--et-viewport-inset-bottom`
