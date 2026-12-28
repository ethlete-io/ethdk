# overlay/sidebar

## `et-overlay-sidebar`

Displays projected sidebar content beside the overlay router outlet when the pane is wide enough.

Takes as content: anything.

- `pageDividers`: `OverlayBodyDividerType`; such as `static`, `dynamic`; default `false`.

## `et-overlay-sidebar-page`

Renders the collapsed sidebar as a routed page with its supplied header and body templates.

- `headerTemplate`: `OverlayHeaderTemplateDirective`; required.
- `bodyTemplate`: `TemplateRef<unknown>`; required.
- `pageDividers`: `OverlayBodyDividerType`; such as `static`, `dynamic`; default `false`.

## Variables

`--et-overlay-body-divider-color`, `--et-overlay-padding-block`, `--et-overlay-padding-inline`, `--et-overlay-sidebar-inline-size`
