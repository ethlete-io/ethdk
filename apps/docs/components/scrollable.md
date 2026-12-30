# Scrollable

`et-scrollable` upgrades a native scroll container with edge masks, scroll-snap, cursor drag-scrolling, prev/next buttons, navigation dots and programmatic scrolling. Import `SCROLLABLE_IMPORTS` for the track, and an extra imports array per feature you actually use.

```html
<et-scrollable etScrollableSnap scrollMode="element" itemSize="third">
  @for (item of items(); track item.id) {
  <article [etScrollableActiveChild]="item.active">{{ item.label }}</article>
  }
</et-scrollable>
```

```ts
import { SCROLLABLE_DRAG_IMPORTS, SCROLLABLE_IMPORTS } from '@ethlete/components';
```

## Opt-in features

Everything optional is a directive you put on the `<et-scrollable>` itself, and each ships in its own imports array. A track you only scroll therefore carries no buttons, no icon button, no spinner and no drag code - you pay for what you write.

| Imports array                   | Directive                  | What it adds                                                                                                                                                                                 |
| ------------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SCROLLABLE_NAVIGATION_IMPORTS` | `[etScrollableButtons]`    | Prev/next buttons. Config: `{ position, sticky, size, variant, enabled }`; `position` is `'inside'`, `'inline'`, `'footer'` or `'corner'`, `size` is the icon-button size, `'xs'` by default |
| `SCROLLABLE_NAVIGATION_IMPORTS` | `[etScrollableNavigation]` | Dot navigation below the track. Config: `{ enabled }`                                                                                                                                        |
| `SCROLLABLE_DRAG_IMPORTS`       | `[etScrollableDrag]`       | Drag the track with a mouse. Takes a boolean to toggle                                                                                                                                       |
| `SCROLLABLE_DRAG_IMPORTS`       | `[etScrollableSnap]`       | Native scroll snap; also takes `snapOrigin` - see [Snapping](#snapping)                                                                                                                      |
| `SCROLLABLE_DARKEN_IMPORTS`     | `[etScrollableDarken]`     | Dims children that are only partly in view. Takes a boolean to toggle                                                                                                                        |

```html
<et-scrollable
  [etScrollableButtons]="{ position: 'footer', sticky: true }"
  etScrollableDrag
  etScrollableNavigation
  etScrollableSnap
  snapOrigin="center"
>
  …
</et-scrollable>
```

```ts
import { SCROLLABLE_DRAG_IMPORTS, SCROLLABLE_IMPORTS, SCROLLABLE_NAVIGATION_IMPORTS } from '@ethlete/components';
```

A directive cannot be applied conditionally, so each takes a value to switch it off at runtime - `[etScrollableDrag]="false"`, `[etScrollableButtons]="{ enabled: canScroll() }"` - rather than being added and removed.

### Buttons app-wide

`provideScrollableConfig` turns the buttons on for every scrollable that imports `SCROLLABLE_NAVIGATION_IMPORTS`, without `etScrollableButtons` on each one. `enabled` and `position` take a value or one per breakpoint; a breakpoint key applies from there up until the next key.

```ts
import { provideScrollableConfig } from '@ethlete/components';

providers: [
  provideScrollableConfig({
    buttons: { enabled: { md: true }, position: { xs: 'inline', lg: 'inside' }, size: 'sm' },
  }),
];
```

- `'inside'` floats the buttons over the track's edges, `'inline'` puts them beside the track at the row's ends (above and below it when vertical), `'footer'` puts them in a row under the track, flanking the dots when navigation is on, `'corner'` groups both buttons in the block-end/inline-end corner over the track (with `sticky`, the corner of the viewport while the page scrolls past a tall track). Move or space the group with plain CSS on its host: `.et-scrollable-buttons { padding-block-end: 2rem; padding-inline-end: 2rem; gap: 0.8rem; }`.
- Below the first `enabled` key the buttons stay off.
- Inputs on an instance win: `[etScrollableButtons]="{ position: 'footer' }"` or `{ enabled: false }` overrides the provider for that scrollable. An instance `enabled` map with no key at or below the current breakpoint is off, e.g. `{ enabled: { md: true } }` hides the buttons below `md`.

### Button colour and spacing

`buttons.color` is the app-wide colour theme of the buttons and `buttons.variant: 'filled'` gives them a fill; fill, icon, hover and active states all resolve from the colour-theme tokens. The `color` input on an `<et-scrollable>` wins over the config default.

```ts
provideScrollableConfig({ buttons: { enabled: true, color: 'brand', variant: 'filled' } });
```

Two CSS custom properties tune the `'inside'` buttons. Set them on the scrollable or any ancestor:

| Property                         | Default          | Effect                                                           |
| -------------------------------- | ---------------- | ---------------------------------------------------------------- |
| `--et-scrollable-buttons-offset` | `0.4rem`         | Distance of both buttons from the scroller's start and end edges |
| `--et-scrollable-buttons-extent` | icon button size | Box size the buttons are centred on the track by                 |

`offset` is a length; `0` puts the buttons on the edges. The inside buttons lie over the items on purpose and hide at the start and end. `extent` follows the `size` of the buttons, so set it only when your own CSS gives them another width or height.

## Live demo

@example scrollable/scrollable-default 360px

## Options

| Input                     | Default        | Notes                                                                                                 |
| ------------------------- | -------------- | ----------------------------------------------------------------------------------------------------- |
| `direction`               | `'horizontal'` | or `'vertical'`                                                                                       |
| `itemSize`                | `'auto'`       | `'auto' \| 'same' \| 'half' \| 'third' \| 'quarter' \| 'full'` - sizes children as viewport fractions |
| `scrollMode`              | `'container'`  | `'element'` scrolls child-by-child (pair with snap)                                                   |
| `scrollOrigin`            | `'auto'`       | Where scrolled-to elements align: `'auto' \| 'start' \| 'center' \| 'end'`                            |
| `scrollMargin`            | `0`            | Extra margin (px) when scrolling elements into view (incl. snap)                                      |
| `renderMasks`             | `true`         | Edge fades; `maskVariant: 'gradient' \| 'border'`.                                                    |
| `renderScrollbars`        | `false`        | Show the native scrollbar instead of hiding it                                                        |
| `loadingTemplatePosition` | `'end'`        | Where `etScrollableLoadingTemplate` content renders                                                   |
| `scrollableRole`          | -              | `role` attribute for the scroll container (e.g. `list`)                                               |
| `scrollableClass`         | -              | Classes for the row that scrolls, for example its gap and padding                                     |
| `color`                   | -              | App-registered color theme for buttons/dots                                                           |

The edge fade is a CSS `mask-image` on the scroll container, so the faded edge shows whatever is behind the track - a card's class background or a background image - instead of a painted colour. Only an edge that can scroll further fades. The fade is `--et-scrollable-mask-size` wide on the `<et-scrollable>` or any ancestor (`25px` for the gradient variant, `32px` for the border variant, which also draws a line on that edge). The legacy unprefixed `--mask-size` still works as a fallback. `buttons.maskSize` in `provideScrollableConfig` (for example `'6rem'`) sets an app-wide length while the buttons render; either CSS variable on an instance wins over it. The native scrollbar (`renderScrollbars`) is not faded.

The end fade shows while the track can scroll and is not at its end, and the start fade while it is not at its start - also when every visible item is whole. On Safari, the fade and arrow for the reached edge stay off while the track rubber-bands past it. To size or switch off one side, set `--et-scrollable-mask-start-size` or `--et-scrollable-mask-end-size`; each defaults to the mask size above, and `0px` turns that side off. No input is needed, a media query does it:

```css
@media (width < 1024px) {
  .stage-nav {
    --et-scrollable-mask-start-size: 0px;
  }
}
```

### Sticky children over the fade

A `position: sticky; inset-inline-start: 0` child sits inside the faded area, so it fades with the content. Put `etScrollableMaskHole` (in `SCROLLABLE_IMPORTS`) on the child: the box of that element stays fully opaque, wherever it is stuck, while the content around it keeps the fade. It works for sticky children on either axis and in RTL, and for any number of children. `[etScrollableMaskHole]="false"` turns a hole off.

```html
<et-scrollable>
  <div class="sticky left-0 w-24" etScrollableMaskHole>Sticky label</div>
  ...
</et-scrollable>
```

To keep a fixed strip at an edge opaque instead, set `--et-scrollable-mask-inset-start` (and `--et-scrollable-mask-inset-end` for the end) on the `<et-scrollable>` to the strip size: the first that many pixels of the track stay fully opaque and the fade continues behind them. Both default to `0px`. Vertical tracks inset from the top and bottom.

Put the inset of a row on `scrollableClass`: that padding scrolls along, so the items run to the edge of `<et-scrollable>`. Padding around `<et-scrollable>` cuts the items off at that padding.

```html
<et-scrollable scrollableClass="gap-4 px-8">...</et-scrollable>
```

With `itemSize: 'auto'` a child is as wide as its content (`min-content`) unless it sets its own width, and percent widths and margins resolve against the scroll container: `width: 50%` is half the visible track, and `margin-inline-end: 10%` on the last child leaves a tenth of it as trailing space, no `scrollableClass` needed. An `et-segmented-button-group` as a direct child is sized to its content, so it needs no `w-max`.

### Skeleton placeholder

Import `ScrollablePlaceholderComponent` from `@ethlete/components` to reserve a track's space while its data loads. Project one skeleton tile per item.

```html
<et-scrollable-placeholder [style.--item-gap.px]="12" itemSize="third">
  @for (tile of [1, 2, 3, 4]; track tile) {
  <et-skeleton-item [style.block-size.px]="96" shape="rect" />
  }
</et-scrollable-placeholder>
```

Import `SkeletonItemComponent` for the tiles in this example. Give both tracks the same dimensions, item sizes and spacing. Set `--item-gap` on the placeholder to the live track's CSS gap. With `itemSize="auto"`, set the tile's own size when its content does not give it the same size as the loaded item. Set a block size on a vertical track to reserve a fixed height.

| Input             | Default        | Effect                                                                                                                                                    |
| ----------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `direction`       | `'horizontal'` | The track axis. Accepts the same breakpoint map as the live track.                                                                                        |
| `itemSize`        | `'auto'`       | The track's item sizing. Accepts the same sizes and breakpoint maps as the live track.                                                                    |
| `renderMasks`     | `true`         | Shows a fixed end fade. Use the same `--et-scrollable-mask-size` and `--et-scrollable-mask-end-size` as the live track. Turn this off when all tiles fit. |
| `scrollableClass` | `null`         | Extra classes on the track, for example to match the live track's padding.                                                                                |

The track clips overflow with CSS. Its tiles are inert and hidden from assistive technology. Put any loading announcement on the surrounding region.

### Snapping

Snapping is `[etScrollableSnap]` from `SCROLLABLE_DRAG_IMPORTS`, applied on the `<et-scrollable>` itself.

It is **native CSS scroll snap**, so the browser folds it into the fling itself, on the compositor: a
swipe decelerates straight onto a child and stops. `snapOrigin` decides where that child comes to rest, and
maps onto CSS like this:

| `snapOrigin`       | `scroll-snap-type` | `scroll-snap-align` |
| ------------------ | ------------------ | ------------------- |
| `'auto'` (default) | `proximity`        | `start`             |
| `'start'`          | `mandatory`        | `start`             |
| `'center'`         | `mandatory`        | `center`            |
| `'end'`            | `mandatory`        | `end`               |

`'auto'` is `proximity` because that is what "take whichever edge it is already nearest" becomes in CSS:
snap when the gesture ended close to a child, otherwise leave a plain list alone. `'center'` suits a peeking
layout where the point is one current item with its neighbours showing either side (that is what
[carousel](/components/carousel)'s `slideAlign` sets). Children marked `[etScrollableIgnoreChild]` get no
snap position.

Padding on the track's scroll axis is taken as its `scroll-padding`: children rest inside the padding, so a
padded track starts at its very start and ends at its very end. Set your own `scroll-padding` on
`.et-scrollable-container` to rest them elsewhere; it wins, and the arrows and a cursor drag follow it.

This used to be JavaScript throughout - wait 150ms for the scrolling to go quiet, find the nearest child,
animate there - and on a touch screen that made every swipe stop twice: the gesture ended, the track sat
still, and then a second ~200ms animation ran to correct it, sometimes by three pixels.

#### Snapping and programmatic scrolling

`scroll-snap-type: mandatory` does not merely bias where a scroll settles - it **overrules a programmatic
offset outright, and silently.** On a track whose snap positions are 306px apart,
`container.scroll({ left: 950, behavior: 'instant' })` lands at 918 and reports 918; `container.scrollLeft = 1260`
lands at 1224. Anything that means a specific offset therefore has to take snapping off the table while it
writes one, which the directive does internally: it puts
`snap-suspended` on the host, which the CSS gates `scroll-snap-type` on, until the suspension is released. It is
ref-counted, so two overlapping suspensions can't release each other's.

Two things use it already. A **cursor drag** holds it for the whole drag, because it writes the offset on
every mouse move; on release it glides to the nearest child in JavaScript - or, when the release was a flick
faster than 0.5px/ms, to the next child in the flick's direction - and hands snapping back on arrival

- a mouse button produces no fling, so native snap has nothing to decelerate into and letting go would
  otherwise hard-cut the track by up to a slide in a single frame. A looping [carousel](/components/carousel)
  holds it while it shifts the track across the loop seam.

`itemSize`, `direction` and `scrollMode` also accept per-breakpoint maps (e.g. `[itemSize]="{ xs: 'full', md: 'third' }"`) - see [breakpoint inputs](/core/signal-utils#breakpoint-inputs) for how these resolve. The underlying scroll math (snap targets, `scrollToElement`) comes from the [core scrolling primitives](/core/scrolling).

Helper directives: `[etScrollableActiveChild]` marks the child the track should open on - see [Active child](#active-child); `[etScrollableIgnoreChild]` excludes an element from child tracking; `ng-template[etScrollableLoadingTemplate]` renders skeleton content while `showLoadingTemplate` is on.

### Active child

Mark a child with `[etScrollableActiveChild]` and the track opens scrolled to it - for when the selected tab, day or match sits somewhere in the middle of a long list:

```html
<et-scrollable>
  @for (day of days(); track day.id) {
  <button [etScrollableActiveChild]="day.id === selectedDayId()">{{ day.label }}</button>
  }
</et-scrollable>
```

The first enabled marker in DOM order wins, and `scrollOrigin` decides where it comes to rest. It is applied the first time the track is actually able to scroll to that child, and re-applied whenever the track or one of its children resizes (a font swap, a late icon, a hidden track that becomes visible) until the user scrolls, clicks, touches or types in the track. Where it rests depends only on the final layout, not on the steps that led there; with `scrollOrigin="auto"` that is the smallest scroll from the start of the track that shows the child. A track your code scrolled elsewhere stays there while the child is visible. Changes to the bindings alone don't re-scroll it - drive those with `scrollToElement(...)` instead.

An `et-segmented-button` inside an `et-scrollable` needs no marker: it registers itself, so the checked segment is the initial position and a later selection scrolls it into view (centered). A marker bound to `false` registers the child but never claims the initial position, so `[etScrollableActiveChild]="false"` on every child means the track opens at the start.

## State & programmatic scrolling

- `(scrollStateChange)` emits `{ canScroll, isAtStart, isAtEnd }`. A track without children never scrolls, and it renders no buttons.
- `(intersectionChange)` emits per-child visibility ratios (debounced), which is what powers the dots and darkening. The children are observed as soon as something listens; without a listener or a feature that needs them, nothing is observed.
- On the headless `ScrollableDirective` (exported as `etScrollable`): `scrollToElement(...)`, `scrollToElementByIndex({ index })`, and `scrollToStartDirection()` / `scrollToEndDirection()` - one container or item step back/forward, which is what the prev/next buttons call. `getActiveChildren()` and `getScrollContainerRef()` expose the tracked children and the container element as readonly signals.

@example scrollable/scrollable-snap 360px

## Accessibility

The prev/next buttons and dot navigation are pointer conveniences: both are `aria-hidden` and removed from the tab order, since the same content is reachable by scrolling natively. A track that overflows and holds nothing focusable is a tab stop (`tabindex="0"`) with a focus ring, so the arrow keys scroll it; with a `scrollableRole` of `presentation` or `none` it never is. Every other track that overflows carries `tabindex="-1"`, so Firefox does not add a stop of its own. A dialog does not pick it as its `first-tabbable` focus. The scroll container itself carries no implicit semantics - describe your content via `scrollableRole` (e.g. `role="list"`) and the children's own markup. The wrapper it sits in is `role="presentation"`, so a composite role on an ancestor (a `tablist`, a `listbox`) still owns the scrolled children - set `scrollableRole="presentation"` on the container too when that is what you need.

## Error codes

A scrollable without a registered scroll container throws [`ET2100`](/components/error-codes#scrollable-et21xx) in dev mode.
