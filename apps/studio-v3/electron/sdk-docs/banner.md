# banner

## `et-banner`

A static, dismissible page or section message - icon/description/actions are yours to project, unlike `et-notification`, which is a transient, manager-driven toast.

Takes as content: `[etIcon]`, `[etBannerHeading]`, `[etBannerBody]`, `[etBannerAction]`.

- `heading`: `string`; not set by default.
- `description`: `string`; not set by default.
- `type`: `success`, `warning`, `error`, `info`; default `info`.
- `dismissible`: `boolean`; default `false`.
- `liveRegion`: `alert`, `status`; not set by default. Overrides the live-region role `type` would pick.
- `color`: `string | ColorTheme`; not set by default. Overrides the type's default color theme.

## Variables

`--et-banner-border-radius`, `--et-banner-border-width`, `--et-banner-description-size`, `--et-banner-gap`, `--et-banner-heading-size`, `--et-banner-heading-weight`, `--et-banner-icon-size`, `--et-banner-padding`
