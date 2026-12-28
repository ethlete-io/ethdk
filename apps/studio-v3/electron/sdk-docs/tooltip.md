# tooltip

## `et-tooltip`

The default tooltip bubble that renders the `content` of an `[etTooltip]`.

- `tooltipId`: `string`; required.
- `content`: `TooltipContent`; required.
- `colorProvider`: `ProvideColorDirective`; required.

## `[etTooltip]`

Headless tooltip: shows `content` on hover and focus, positioned by `placement` and `offset`, and describes the host for assistive tech.

- `etTooltip`: `TooltipContent`; not set by default.
- `etTooltipAriaDescription`: `string`; not set by default.
- `anchor`: `Element`; not set by default. The element the tooltip points at, when it should differ from the trigger - e.g. one end of a larger hit target.
- `placement`: `left`, `right`, `top-start`, `top-end`, `top`, `bottom`, `left-start`, `left-end`, `right-start`, `right-end`, `bottom-start`, `bottom-end`; default `top`.
- `fallbackPlacements`: `Placement[]`; not set by default.
- `offset`: `OffsetOptions`; default `8`.
- `arrowPadding`: `Padding`; default `20`. How close the arrow may get to the panel's corners.
- `viewportPadding`: `Padding`; default `8`.
- `showDelay`: `number`; default `300`.
- `etTooltipDisabled`: `boolean`; default `false`.

## Variables

`--et-floating-tip-border`, `--et-overlay-arrow-border`, `--et-tooltip-font-size`, `--et-tooltip-font-weight`, `--et-tooltip-letter-spacing`, `--et-tooltip-line-height`, `--et-tooltip-padding-block`, `--et-tooltip-padding-inline`
