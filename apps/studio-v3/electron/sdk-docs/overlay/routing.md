# overlay/routing

## `[etOverlayBackOrClose]`

Apply to a button that goes back in the overlay router or closes the overlay when there is no previous history entry.

- `disabled`: `boolean`; default `false`.

## `et-overlay-route-header-template-outlet`

Displays the active overlay route's header template and animates header changes during navigation.

## `[etOverlayRouterLink]`

Navigates an overlay router to `path`, like `routerLink` for pages inside an overlay.

- `etOverlayRouterLink`: `string | (string | number)[]`; required.
- `disabled`: `boolean`; default `false`.
- `navigationDirection`: `forward`, `backward`; not set by default.

## `et-overlay-router-outlet`

Renders the routed pages of an overlay with animated transitions between them.

Takes as content: anything.

- `disabled`: `boolean`; default `false`.

## `ng-template[etOverlayRouterOutletDisabledTemplate]`

Provides the template an `et-overlay-router-outlet` shows while it is `disabled`.

## `ng-template[etOverlaySharedRouteTemplate]`

Marks an `ng-template` as content shared by several overlay routes.

## `et-overlay-shared-route-template-outlet`

Displays the shared template supplied by the enclosing overlay router outlet.

## Variables

`--et-overlay-padding-inline`, `--et-overlay-router-outlet-page-background`
