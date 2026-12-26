# Element signals

Reactive DOM observation as Angular signals - element size, intersection, mutations, scrollability and children, each backed by the right browser observer and cleaned up automatically on destroy.

```ts
import { signalElementDimensions, signalHostClasses, signalHostElementScrollState } from '@ethlete/core';

@Component({/* … */})
export class ScrollShadowComponent {
  container = viewChild<ElementRef<HTMLElement>>('container');

  scrollState = signalHostElementScrollState();
  containerDimensions = signalElementDimensions(this.container);

  hostClassBindings = signalHostClasses({
    'my-comp--can-scroll': computed(() => this.scrollState().canScroll),
  });
}
```

Shared rules for everything on this page:

- **Injection context required** - call the helpers in a constructor or field initializer.
- **Flexible element binding** - the `el` argument (`SignalElementBindingType`) accepts an `HTMLElement`, `ElementRef`, `QueryList`, an array of those, or a signal/observable of any of them. When the bound element changes, observers move with it. Most helpers also have a `signalHost*` variant that binds to the component's own host element (`signalElementChildren` is the exception).
- **SSR-safe** - the observers only attach after first render (`signalIsRendered()`); until then you get the empty/initial value.

## Dimensions

`signalElementDimensions(el)` / `signalHostElementDimensions()` → `Signal<NullableElementDimensions>` via `ResizeObserver`:

| Field    | Type                | Description                              |
| -------- | ------------------- | ---------------------------------------- |
| `rect()` | `() => ElementRect` | Lazy `getBoundingClientRect()` snapshot. |
| `client` | `ElementSize`       | `clientWidth` / `clientHeight`.          |
| `scroll` | `ElementSize`       | `scrollWidth` / `scrollHeight`.          |
| `offset` | `ElementSize`       | `offsetWidth` / `offsetHeight`.          |

All fields are `null` while no element is bound.

`injectViewportSize()` → `Signal<ElementSize>` for the viewport, preferring `visualViewport` over `window` resize events. Use it for the visual viewport, which shrinks when the soft keyboard opens or the page is pinch-zoomed; use `injectViewportDimensions()` (see [Signal utils](/core/signal-utils)) for the layout viewport, which does not.

## Animated block size

`injectAnimatedBlockSize(config)` smoothly animates an element's `block-size` as its content changes size - a list filtering, a loading state resolving, an error line appearing. Set it up once in an injection context; it observes the content element(s) and animates the host from its previous height to its new natural height (used by `et-menu` and the rich text editor's trigger popup).

```ts
injectAnimatedBlockSize({
  observe: this.bodyElement, // content whose size drives the animation
  resizingClass: 'my-panel--resizing', // toggled on the host while animating (e.g. to `overflow: clip`)
});
```

| Option          | Default           | Description                                                                                              |
| --------------- | ----------------- | -------------------------------------------------------------------------------------------------------- |
| `observe`       | - (required)      | Content element binding(s) whose size changes drive the animation. **Not** the animated host.            |
| `host`          | host `ElementRef` | The element whose size is animated.                                                                      |
| `axes`          | `['block']`       | Axes to animate (`'block'` / `'inline'`), as an array or a signal - e.g. drop `inline` per presentation. |
| `duration`      | `160`             | Animation duration in ms.                                                                                |
| `easing`        | `'ease'`          | Animation easing.                                                                                        |
| `resizingClass` | -                 | Class toggled on the host while animating.                                                               |

Observe the content (children), not the host - observing the animated host would feed the animation back into itself. For the `inline` axis this also means the observed content must be content-sized (e.g. `inline-size: max-content`); a plain block-level child just mirrors the host's animated width back. The baseline size is captured on the first render, so the initial layout never plays as a grow-from-0; an interrupting change continues from the current animated size; and it respects `prefers-reduced-motion` (used with both axes by `et-cascader`'s panel, which grows/shrinks as columns drill in and out).

## Animated list items

`injectAnimatedListItems(config)` animates the items of a list when its content changes. An item that stays slides from its old spot to its new one, a new item fades in, and a removed item fades out where it was (used by `et-command-palette`'s result list).

```ts
injectAnimatedListItems({
  host: this.listElement, // holds the items
  items: '.my-row', // leaf rows only, never a row and its container
});
```

| Option          | Default           | Description                                                                      |
| --------------- | ----------------- | -------------------------------------------------------------------------------- |
| `items`         | - (required)      | Selector for the items that move.                                                |
| `host`          | host `ElementRef` | The element that holds the items.                                                |
| `attributes`    | -                 | Attributes that hide an item without removing it (e.g. a filter flag).           |
| `moveDuration`  | `300`             | Duration of a move in ms.                                                        |
| `moveEasing`    | `'ease'`          | Easing of a move - e.g. a spring as a `linear()` curve.                          |
| `enterDuration` | `150`             | Fade-in of a new item in ms.                                                     |
| `leaveDuration` | `100`             | Fade-out of a removed item in ms.                                                |
| `movingClass`   | -                 | Class on the host while items move or fade out, e.g. to clip their overflow.     |
| `maxMoves`      | `30`              | Above this number of moved items, items only fade.                               |
| `animateChange` | -                 | Return `false` to take a change without motion, e.g. a virtual list scroll step. |

A removed item fades out as an inert, `aria-hidden` copy appended to the host and placed absolutely where the item was. A change during a running move starts from where the item is now. With `prefers-reduced-motion`, items only fade.

## Intersection

`signalElementIntersection(el, options?)` / `signalHostElementIntersection(options?)` → `Signal<IntersectionObserverEntryWithDetails[]>`. Options are `IntersectionObserverInit` plus `root` (any element binding) and `enabled` (a `Signal<boolean>`, default enabled); `rootMargin` and `threshold` also take a signal, and a change re-creates the observer. Each entry is the native `IntersectionObserverEntry` enriched with `isAbove` / `isBelow` / `isLeft` / `isRight` / `isVisible`. An initial entry is measured right after render, so you don't wait for the first observer callback - unless a non-zero `rootMargin` is set, where the observer's own first entry is the only correct one. Set `skipInitialMeasure: true` to always wait for that first entry, e.g. when a `ResizeObserver` or `MutationObserver` still moves the element after render.

## Mutations

`signalElementMutations(el, options?)` / `signalHostElementMutations(options?)` → `Signal<MutationRecord[]>` with standard `MutationObserverInit` options. Each value holds every record of one observer batch; it is `[]` until the first mutation and again after the bound element changes.

## Scroll state

`signalElementScrollState(el)` / `signalHostElementScrollState()` → `Signal<ElementScrollState>`:

```ts
type ElementScrollState = {
  canScroll: boolean;
  canScrollHorizontally: boolean;
  canScrollVertically: boolean;
  elementDimensions: NullableElementDimensions;
};
```

Groups resizes and DOM mutations into one measurement per animation frame. The element variant accepts `initialScrollPosition`, a `Signal<ScrollToOptions | null>` that applies a one-time scroll position once the element renders and a truthy value arrives. The `mutations` option takes a `MutationObserverInit` to narrow what the observer watches. The default `{ childList, subtree, attributes: true }` includes style and class changes throughout the subtree. The host variant takes no options.

`signalElementLastScrollDirection(el)` / the host variant track the last scroll direction as `{ type: 'up' | 'down' | 'left' | 'right', time }`. The first scroll is measured from the element's scroll position when it was bound, so an element that starts scrolled reports the right direction.

## Children

`signalElementChildren(el)` → `Signal<HTMLElement[]>` - the element's direct children, kept in sync via a MutationObserver. Handy for headless components that observe projected content. Pass `{ mutations }` (a `MutationObserverInit`) to narrow what is watched; the default includes `attributes: true`, which re-runs on every style or class write in the subtree.

## Class, attribute & style bindings

Declarative host/element bindings driven by signals - the signal flips, the DOM updates, and bindings are cleaned off elements that leave the binding:

| Function                                                  | Effect                                                                                                                                             |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signalClasses(el, map)` / `signalHostClasses(map)`       | Toggles CSS classes; keys may contain multiple space-separated classes.                                                                            |
| `signalAttributes(el, map)` / `signalHostAttributes(map)` | Sets attributes; `null`/`undefined` removes. Boolean-presence attributes (`disabled`, `hidden`, `inert`, …) are set to `""`/removed by truthiness. |
| `signalStyles(el, map)` / `signalHostStyles(map)`         | Sets inline styles (dash-case, so custom properties work); `null` removes.                                                                         |

```ts
hostClassBindings = signalHostClasses({
  'et-scrollable--can-scroll': this.canScroll,
  'et-scrollable--is-at-start': this.isAtStart,
});
```

Each call returns a handle with `push` / `pushMany` / `remove` / `removeMany` / `has` to add or drop bindings at runtime. The lower-level `buildSignalEffects` powers all six, if you need a custom token-applying binding.

## Render guards

- `signalIsRendered()` - `false` until `afterNextRender`, then `true`. The SSR/first-paint guard used by everything above.
- `createCanAnimateSignal()` - returns `{ state }`, a read-only signal that flips `true` one frame after creation; use it to suppress enter animations on initial paint.
- `createIsRenderedSignal()` - manual variant returning `{ state, bind }`, for components that need to control when the "rendered" state binds (call `bind()` at the end of the constructor; a console error is logged next frame if it was never bound).
