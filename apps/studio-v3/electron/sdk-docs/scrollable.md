# scrollable

## `[etScrollableActiveChild]`

Marks the child a `[etScrollable]` keeps scrolled into view as the active one.

- `etScrollableActiveChild`: `boolean`; default `true`.

## `et-scrollable-buttons, [et-scrollable-buttons]`

The previous and next buttons of an `et-scrollable` that scroll its content.

- `position`: `inline`, `inside`, `footer`, `corner`; default `inside`.
- `size`: `xs`, `sm`, `md`, `lg`, `xl`; default `xs`.
- `variant`: `filled`, `tonal`, `outline`, `transparent`; default `transparent`.
- `color`: `ColorThemeInput`; not set by default.

## `et-scrollable, [etScrollable]`

Adds the previous/next scroll buttons to an `<et-scrollable>`.

- `etScrollableButtons`: `"" | ScrollableButtonsConfig`; not set by default.
  - `position`: `inline`, `inside`, `footer`, `corner`; default `inside`; per screen size too. `'inside'` floats the two buttons over the track's edges; `'inline'` puts them beside the track at the row's ends; `'footer'` puts them in a row below it, next to the dots when `etScrollableNavigation` is on too; `'corner'` groups both buttons in the block-end/inline-end corner over the track.
  - `sticky`: `boolean`; default `false`. Keep the buttons in view while the page scrolls past a tall track, rather than letting them travel off with it.
  - `size`: `xs`, `sm`, `md`, `lg`, `xl`; default `xs`. Size of the two icon buttons.
  - `variant`: `filled`, `tonal`, `outline`, `transparent`; default `transparent`. Button variant.
  - `enabled`: `ScrollableResponsive<boolean>`; default `true`; per screen size too. Turn the buttons on or off, optionally per breakpoint.

## `et-scrollable`

A horizontal or vertical scroll area with edge masks, previous and next buttons and a loading placeholder.

Takes as content: anything.

- `renderMasks`: `boolean`; default `true`.
- `maskVariant`: `border`, `gradient`; default `gradient`.
- `showLoadingTemplate`: `boolean`; default `false`.
- `loadingTemplatePosition`: `start`, `end`; default `end`.
- `scrollableRole`: `string`; not set by default.
- `scrollableClass`: `string`; not set by default. Classes for the row that scrolls: padding set here scrolls along with the items up to the edge of `et-scrollable`, while padding around `et-scrollable` cuts the items off at that padding.
- `itemSize`: `auto`, `same`, `half`, `third`, `quarter`, `full`; default `auto`; per screen size too.
- `direction`: `vertical`, `horizontal`; default `horizontal`; per screen size too.
- `scrollMode`: `container`, `element`; default `container`; per screen size too.
- `scrollOrigin`: `start`, `end`, `auto`, `center`; default `auto`.
- `scrollMargin`: `number`; default `0`.
- `renderScrollbars`: `boolean`; default `false`.
- `color`: `ColorThemeInput`; not set by default.

## `[etScrollableDarken]`

Fades the children that are only partly in view, so a track reads as continuing past its edge.

- `etScrollableDarken`: `boolean`; default `true`.

## `[etScrollable]`

Headless scroll container: scroll by item or smoothly in either direction, with origin, margin and optional custom scrollbars.

- `itemSize`: `auto`, `same`, `half`, `third`, `quarter`, `full`; default `auto`; per screen size too.
- `direction`: `vertical`, `horizontal`; default `horizontal`; per screen size too.
- `scrollMode`: `container`, `element`; default `container`; per screen size too.
- `scrollOrigin`: `start`, `end`, `auto`, `center`; default `auto`.
- `scrollMargin`: `number`; default `0`.
- `renderScrollbars`: `boolean`; default `false`.

## `[etScrollableDrag]`

Lets a mouse drag the track, as a finger already can.

- `etScrollableDrag`: `boolean`; default `true`.

## `[etScrollableIgnoreChild]`

Excludes the host from the item measuring and snapping of its `[etScrollable]`.

- `enabled`: `boolean`; default `true`.

## `ng-template[etScrollableLoadingTemplate]`

Provides the placeholder template an `et-scrollable` repeats while it loads more items.

- `repeatContentCount`: `number`; default `1`.

## `[etScrollableMaskHole]`

Keeps the box of this element out of the scrollable's edge masks, so a sticky child stays fully visible at the edge while the content around it still fades.

- `etScrollableMaskHole`: `boolean`; default `true`.

## `et-scrollable-masks, [et-scrollable-masks]`

The fade masks at the scrollable edges that show more content lies beyond them.

## `et-scrollable-navigation, [et-scrollable-navigation]`

Renders navigation dots that indicate the active scrollable child and scroll to the chosen child on click.

## `et-scrollable[etScrollableNavigation], [etScrollable][etScrollableNavigation]`

Adds the carousel-style dots below an `<et-scrollable>`, one per child, tracking whichever is in view.

- `etScrollableNavigation`: `"" | ScrollableNavigationConfig`; default `''`.
  - `enabled`: `boolean`; default `true`. Turn the dots off without removing the directive.

## `et-scrollable-placeholder`

A static track for skeleton tiles.

Takes as content: anything.

- `direction`: `vertical`, `horizontal`; default `horizontal`; per screen size too.
- `itemSize`: `auto`, `same`, `half`, `third`, `quarter`, `full`; default `auto`; per screen size too.
- `renderMasks`: `boolean`; default `true`.
- `scrollableClass`: `string`; not set by default.

## `[etScrollableSnap]`

Makes the track come to rest on a child rather than wherever the gesture ran out.

- `etScrollableSnap`: `boolean`; default `true`.
- `snapOrigin`: `start`, `end`, `auto`, `center`; default `auto`.

## Variables

`--et-scrollable-buttons-extent`, `--et-scrollable-buttons-offset`, `--et-scrollable-mask-end-size`, `--et-scrollable-mask-inset-end`, `--et-scrollable-mask-inset-start`, `--et-scrollable-mask-size`, `--et-scrollable-mask-start-size`
