# Sortable

A vertical list the user puts in order by dragging, by touch or by keyboard. You bring the elements and the data; the directives bring the gesture, the keys, the announcements and a small default look. Import `SORTABLE_IMPORTS`.

```ts
import { moveItem, SORTABLE_IMPORTS, SortableSortChangeEvent } from '@ethlete/components';

tracks = signal<Track[]>([]);

sort(event: SortableSortChangeEvent) {
  this.tracks.update((tracks) => moveItem(tracks, event));
}
```

```html
<ul (sortChange)="sort($event)" etSortableList aria-label="Queue">
  @for (track of tracks(); track track.id) {
  <li [sortableLabel]="track.title" etSortableItem>{{ track.title }}</li>
  }
</ul>
```

## Live demo

@example sortable/sortable-default 320px

## Applying the new order

The list never changes your data. It emits `sortChange` with `{ previousIndex, currentIndex }` when an item was dropped at another place, and `moveItem(list, event)` returns the reordered copy.

- **Apply the event at once.** The new order has to render right after the event, or the item glides back to its old place first. Save to the server afterwards, and put the old order back if that fails.
- **Track the items by identity**, never by `$index`. Otherwise Angular rewrites the rows in place instead of moving them.

The list handles one vertical column. It does not sort horizontally or in a grid, and an item cannot move to another list.

## Options

| Directive            | Input / output     | Default | Description                                                                                    |
| -------------------- | ------------------ | ------- | ---------------------------------------------------------------------------------------------- |
| `[etSortableList]`   | `sortableDisabled` | `false` | Turns sorting off. A drag that is under way ends without an event.                             |
| `[etSortableList]`   | `labels`           | `null`  | Overrides single strings of this list, see [localization](/components/localization).           |
| `[etSortableList]`   | `sortChange`       | -       | Emits `{ previousIndex, currentIndex }` after a drop at another place.                         |
| `[etSortableItem]`   | `sortableLabel`    | `''`    | Names the item in the announcements and on its handle. Without it every item is called "Item". |
| `[etSortableHandle]` | -                  | -       | Optional. An item that has one drags from there only.                                          |

## Whole item or handle

Without a handle the whole item drags. A mouse drags it at once, a finger after a short hold, so a swipe over the list still scrolls the page. Buttons, links and inputs inside the item keep their clicks and keys.

With an `[etSortableHandle]` the rest of the item stays free for text selection and taps, and a finger on the handle drags without the hold. Prefer a handle when the item is a link or holds several controls.

## Rows that do not move

A row without `etSortableItem` is not part of the order. It cannot be dragged, and it keeps its place between the items: a divider after the second item stays after the second item.

@example sortable/sortable-rows-between 320px

`previousIndex` and `currentIndex` count the items only. If your data holds a row that must not move, render it without the directive and keep it out of the array you pass to `moveItem`.

## Scrolling

Near the edge of its scroll container a drag scrolls that container, or the page if there is none. Any ancestor with `overflow: auto` works, there is nothing to mark up.

## Accessibility

The item, or its handle, is a tab stop. A handle that is not a `<button>` gets `role="button"`, and `div` and `span` elements get the list roles. The handle is named "Move" plus the `sortableLabel`, unless it has its own `aria-label`.

| Key                                 | Action                                          |
| ----------------------------------- | ----------------------------------------------- |
| <kbd>Space</kbd> / <kbd>Enter</kbd> | Lifts the focused item, or drops the lifted one |
| <kbd>↑</kbd> / <kbd>↓</kbd>         | Moves the lifted item by one place              |
| <kbd>Home</kbd> / <kbd>End</kbd>    | Moves the lifted item to the first / last place |
| <kbd>Esc</kbd>                      | Puts the item back                              |

Moving the focus away puts a lifted item back too. Lift, move, drop and cancel are announced in a live region, and the keys are the description of the item or handle. With `prefers-reduced-motion` the items change places without sliding.

## Theming

The look is a few rules on public classes, with no design tokens of its own. The lifted item gets the background of its [surface](/core/theming) and a shadow, and the focused item or handle gets the [focus ring](/components/focus-ring), which follows the `--et-focus-ring-*` properties.

| Class                        | On                                          |
| ---------------------------- | ------------------------------------------- |
| `et-sortable-list`           | The list                                    |
| `et-sortable-list--dragging` | The list while one of its items is lifted   |
| `et-sortable-item`           | An item                                     |
| `et-sortable-item--dragging` | The lifted item, by pointer and by keyboard |
| `et-sortable-handle`         | A handle                                    |

The rules sit in `@layer components.sdk`, so your own class wins without `!important`:

```css
.track.et-sortable-item--dragging {
  box-shadow: none;
  background: var(--et-surface-next-background);
}
```

The list sets `translate`, `transition`, `z-index` and `position` inline on its items during a drag. Do not animate those on the item itself; use an element inside it.

## Error codes

Misplaced directives throw `ET53xx` errors in dev mode, see [Sortable](/components/error-codes#sortable-et53xx).
