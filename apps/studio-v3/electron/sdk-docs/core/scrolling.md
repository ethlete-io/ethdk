# core/scrolling

## Functions

Called in the class, imported from `@ethlete/core`.

- `elementCanScroll(element?: HTMLElement | null, direction?: 'x' | 'y'): boolean`
- `getElementScrollCoordinates(options: ScrollToElementOptions): ScrollToOptions`
- `getScrollContainerTarget(entries: IntersectionObserverEntry[], direction: 'start' | 'end'): ScrollContainerTarget`
- `getScrollItemTarget(entries: IntersectionObserverEntry[], container: HTMLElement, direction: 'start' | 'end', scrollOrigin: 'auto' | 'center' | 'start' | 'end', axisDirection: 'horizontal' | 'vertical'): ScrollItemTarget`
- `getScrollSnapTarget(items: HTMLElement[], container: HTMLElement, direction: 'horizontal' | 'vertical', origin: ScrollSnapOrigin, margin?: number, towards?: 'forward' | 'backward'): ScrollSnapTarget`
  - `margin`: default `0`.
- `isElementVisible(options: IsElementVisibleOptions): CurrentElementVisibility | null`
- `scrollToElement(options: ScrollToElementOptions): void`

## Types

- `CurrentElementVisibility`: Made by `isElementVisible`.
  - `inline`: `boolean`. Whether the element is visible in the inline direction.
  - `block`: `boolean`. Whether the element is visible in the block direction.
  - `inlineIntersection`: `number`. The percentage of the element that is visible in the inline direction.
  - `blockIntersection`: `number`. The percentage of the element that is visible in the block direction.
  - `isIntersecting`: `boolean`. Whether the element is intersecting the container.
  - `intersectionRatio`: `number`. The share of the element's area inside the container, like `IntersectionObserverEntry.intersectionRatio`.
  - `element`: `HTMLElement`. The element that is being checked for visibility.
  - `containerRect`: `DOMRect`. The container's rect used for the calculation.
  - `elementRect`: `DOMRect`. The element's rect used for the calculation.
- `IsElementVisibleOptions`:
  - `element?`: `HTMLElement | null`. The element to check if it is visible inside a container.
  - `container?`: `HTMLElement | null`; default `null (viewport)`. The container to check if the element is visible inside.
  - `containerRect?`: `DOMRect | null`; default `container.getBoundingClientRect()`. The container's rect to check if the element is visible inside.
  - `elementRect?`: `DOMRect | null`; default `element.getBoundingClientRect()`. The element's rect.
- `ScrollContainerTarget`: Made by `getScrollContainerTarget`.
  - `element`: `HTMLElement`.
  - `origin`: `end`, `start`.
- `ScrollItemTarget`: Made by `getScrollItemTarget`.
  - `element`: `HTMLElement`.
  - `index`: `number`.
  - `origin`: `center`, `end`, `start`.
- `ScrollSnapOrigin`: `auto`, `center`, `end`, `start`.
- `ScrollSnapTarget`: Made by `getScrollSnapTarget`.
  - `element`: `HTMLElement`. The element to snap to.
  - `origin`: `center`, `end`, `start`. The resolved alignment to use when scrolling to the element.
- `ScrollToElementOptions`:
  - `element?`: `HTMLElement | null`. The element to scroll to.
  - `container?`: `HTMLElement | null`. The scroll container to scroll to the element in.
  - `direction?`: `block`, `both`, `inline`; default `'both'`. The direction to scroll in.
  - `origin?`: `center`, `end`, `nearest`, `start`; default `'nearest'`. The origin of the element to scroll to.
  - `behavior?`: `auto`, `instant`, `smooth`; default `'smooth'`. The scroll behavior.
  - `scrollInlineMargin?`: `number`; default `0`. The scroll inline-margin.
  - `scrollBlockMargin?`: `number`; default `0`. The scroll block-margin.
