# overlay

## `[etOverlayAnchor]`

Marks the element an overlay positions itself against when it should not anchor to its trigger.

## `[et-overlay-body], et-overlay-body`

The scrollable body of an overlay, with optional dividers.

Takes as content: anything.

- `dividers`: `OverlayBodyDividerType`; such as `static`, `dynamic`; default `false`.

## `[et-overlay-close], [etOverlayClose]`

Apply `[etOverlayClose]` or `[et-overlay-close]` to a button to close the overlay with an optional result.

- `aria-label`: `string`; not set by default.
- `type`: `button`, `submit`, `reset`; default `button`.
- `etOverlayClose`: `unknown`; not set by default.
- `et-overlay-close`: `unknown`; not set by default.

## `et-overlay-container`

The container the overlay system renders an overlay component into, with its arrow and drag handle.

- `component`: `Type<object>`; required.
- `componentBindings`: `Binding[]`; not set by default.
- `componentDirectives`: `(Type<unknown> | DirectiveWithBindings<unknown>)[]`; not set by default.
- `renderArrow`: `boolean`; default `false`.
- `renderDragHandle`: `boolean`; default `false`.

## `[etOverlay]`

Opens a centered modal or non-modal overlay, or anchors a non-modal overlay when an origin is available.

- `mode`: `modal`, `non-modal`; default `non-modal`.
- `role`: `dialog`, `alertdialog`; not set by default.
- `[(open)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `disableClose`: `boolean`; default `false`.
- `autoFocus`: `string | false`; not set by default.
- `restoreFocus`: `boolean`; default `true`.
- `hasBackdrop`: `boolean`; not set by default.
- `closeOnEscape`: `boolean`; default `true`.
- `closeOnOutsidePointer`: `boolean`; default `true`.
- `closeOnNavigation`: `boolean`; default `true`.
- `hostClass`: `string | string[]`; not set by default.
- `backdropClass`: `string | string[]`; not set by default.
- `panelClass`: `string | string[]`; not set by default.
- `container`: `HTMLElement`; not set by default. The element the overlay mounts into instead of the document body.
- `placement`: `left`, `right`, `top-start`, `top-end`, `top`, `bottom`, `left-start`, `left-end`, `right-start`, `right-end`, `bottom-start`, `bottom-end`; default `bottom`. Floating-ui placement of an anchored overlay.
- `fallbackPlacements`: `Placement[]`; not set by default. Placements tried when `placement` does not fit.
- `offset`: `OffsetOptions`; default `8`. Distance between the overlay and its anchor.
- `viewportPadding`: `Padding`; default `8`. Minimum distance between the overlay and the viewport edges.
- `autoResize`: `boolean`; default `false`. Constrains the overlay's size to the available space.
- `minAvailableSpace`: `number`; not set by default. Shrinks the overlay into its current side above this many pixels instead of flipping.
- `shift`: `boolean`; default `true`. Slides the overlay along its axis to keep it in the viewport.
- `autoHide`: `boolean`; default `false`. Hides the overlay while its anchor is outside the viewport.
- `autoCloseIfReferenceHidden`: `boolean`; default `false`. Closes the overlay instead of hiding it when its anchor leaves the viewport.
- `mirrorWidth`: `boolean`; default `false`. Matches the overlay's width to its anchor.

## `[etOverlayFooter], et-overlay-footer`

Styles the projected actions at the bottom of an overlay.

## `[etOverlayHeader], et-overlay-header`

Styles the title and controls at the top of an overlay.

## `ng-template[etOverlayHeaderTemplate]`

Provides a template that replaces the header of an overlay, including on routed pages.

## `[etOverlayMain], et-overlay-main`

Makes the host the overlay's scrollable layout region when `enabled` is true.

- `etOverlayMain`: `boolean`; default `true`.

## `ng-template[etOverlaySurface]`

Marks the `ng-template` that holds the content an `[etOverlay]` renders.

## `[et-overlay-title], [etOverlayTitle]`

Marks the title of an overlay and labels the overlay with it for assistive tech.

- `id`: `string`.

## `[etOverlayTrigger]`

Opens its `[etOverlay]` on click and gives the host the matching ARIA attributes.

## `[etQueryParamOverlayLink]`

Opens a query-param overlay declaratively by navigating its query param - the counterpart to `createOverlayOpener` for links.

- `etQueryParamOverlayLink`: `Pick<QueryParamOverlayDefinition, "queryParamKey">`; required. The query-param overlay definition this link opens.
- `etQueryParamOverlayLinkValue`: `string | number`; required. The query param value the overlay opens with.

## Variables

`--et-floating-panel-distance`, `--et-floating-panel-enter-duration`, `--et-floating-panel-leave-duration`, `--et-floating-tip-background`, `--et-floating-tip-border`, `--et-floating-tip-color`, `--et-floating-tip-max-width`, `--et-floating-tip-radius`, `--et-overlay-backdrop-color`, `--et-overlay-backdrop-filter`, `--et-overlay-body-divider-color`, `--et-overlay-body-min-block-size`, `--et-overlay-body-padding-block`, `--et-overlay-footer-padding-block-start`, `--et-overlay-header-padding-block-end`, `--et-overlay-max-width`, `--et-overlay-padding-block`, `--et-overlay-padding-inline`, `--et-overlay-radius`, `--et-overlay-surface-background`, `--et-overlay-surface-border-color`, `--et-overlay-surface-border-width`, `--et-overlay-surface-color`, `--et-scrim-color`
