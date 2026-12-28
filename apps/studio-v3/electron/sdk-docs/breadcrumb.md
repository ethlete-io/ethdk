# breadcrumb

## `[etBreadcrumbCollapse]`

Lets a breadcrumb move the crumbs that don't fit into an overflow control.

## `et-breadcrumb`

The default breadcrumb: an ordered trail of crumbs separated by chevrons.

- `collapse`: `boolean`; default `true`. Move the middle crumbs into an overflow control when the trail doesn't fit.
- `labels`: `Partial<BreadcrumbLabels>`; not set by default. Per-instance overrides for the breadcrumb's accessible labels, merged over the injected `BREADCRUMB_LABELS`.
- `crumbs`: `readonly BreadcrumbCrumb[]`; not set by default. The trail, supplied from outside.

## `[etBreadcrumb]`

Headless breadcrumb: owns the trail, decides how much of it fits, and exposes the slots to render.

- `collapse`: `boolean`; default `true`. Move the middle crumbs into an overflow control when the trail doesn't fit.
- `labels`: `Partial<BreadcrumbLabels>`; not set by default. Per-instance overrides for the breadcrumb's accessible labels, merged over the injected `BREADCRUMB_LABELS`.
- `crumbs`: `readonly BreadcrumbCrumb[]`; not set by default. The trail, supplied from outside.

## `[etBreadcrumbItem]`

The crumb itself, inside an `etBreadcrumbItemTemplate` - an anchor, a `<button>`, or a plain `<span>` for the page you're on.

## `ng-template[etBreadcrumbItemTemplate]`

One crumb of the trail.

- `loading`: `boolean`; default `false`. Render a placeholder instead of the crumb, for a label that hasn't arrived yet.
- `name`: `string`; not set by default. This crumb's plain-text name for **structured data** - read only by [`etBreadcrumbSeo`](/components/breadcrumb#seo-structured-data), never rendered.
- `url`: `string`; not set by default. This crumb's **absolute** URL for structured data, same story as {@link name}.

## `et-breadcrumb-outlet`

Renders the trail composed from every `<ng-template etBreadcrumbSegment>` currently on screen, in view order.

Takes as content: `[etBreadcrumbSeparator]`, anything.

- `collapse`: `boolean`; default `true`. Forwarded to the composed breadcrumb: collapse the middle crumbs when the trail doesn't fit.
- `labels`: `Partial<BreadcrumbLabels>`; not set by default. Forwarded to the composed breadcrumb: per-instance overrides for its accessible labels.

## `et-breadcrumb-overflow`

The control the collapsed middle crumbs live behind.

- `items`: `readonly BreadcrumbCrumb[]`; required. The crumbs that didn't fit, in trail order.
- `crumbTemplate`: `TemplateRef<{ $implicit: BreadcrumbCrumb; }>`; required. The breadcrumb's crumb template, so an overflowed crumb renders exactly like an inline one.

## `ng-template[etBreadcrumbSegment]`

This view's contribution to the trail: the crumbs it owns, and nothing above it.

- `order`: `number`; not set by default. Explicit position in the trail, for a structure whose view-creation order doesn't match its hierarchy.

## `ng-template[etBreadcrumbSeparator]`

Replaces the chevron the default breadcrumb draws between crumbs - a slash, a bullet, an icon of your own.

## Variables

`--et-breadcrumb-current-color`, `--et-breadcrumb-font-size`, `--et-breadcrumb-gap`, `--et-breadcrumb-item-color`, `--et-breadcrumb-item-hover-color`, `--et-breadcrumb-letter-spacing`, `--et-breadcrumb-line-height`, `--et-breadcrumb-loading-width`, `--et-breadcrumb-radius`, `--et-breadcrumb-separator-color`, `--et-breadcrumb-separator-size`
