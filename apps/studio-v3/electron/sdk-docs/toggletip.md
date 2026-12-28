# toggletip

## `[etToggletipClose]`

Apply to a button to close its toggletip on click.

## `et-toggletip`

The default toggletip bubble that renders the `content` of an `[etToggletip]`.

- `toggletipId`: `string`; required.
- `content`: `ToggletipContent`; required.
- `colorProvider`: `ProvideColorDirective`; required.

## `[etToggletip]`

Headless toggletip: a small anchored popover with `content` that opens on click, unlike a tooltip that opens on hover.

- `etToggletip`: `ToggletipContent`; not set by default.
- `etToggletipAriaLabel`: `string`; not set by default.
- `etToggletipAriaLabelledBy`: `string`; not set by default.
- `placement`: `left`, `right`, `top-start`, `top-end`, `top`, `bottom`, `left-start`, `left-end`, `right-start`, `right-end`, `bottom-start`, `bottom-end`; default `top`.
- `fallbackPlacements`: `Placement[]`; not set by default.
- `offset`: `OffsetOptions`; default `10`.
- `arrowPadding`: `Padding`; default `20`. How close the arrow may get to the panel's corners.
- `viewportPadding`: `Padding`; default `8`.
- `etToggletipDisabled`: `boolean`; default `false`.
- `[(etToggletipOpen)]`: `boolean`; default `false`.

## `[etToggletipTrigger]`

Keeps the button's pressed state in sync with the toggletip and prevents an inactive button from opening it.

## Variables

`--et-toggletip-font-size`, `--et-toggletip-gap`, `--et-toggletip-letter-spacing`, `--et-toggletip-line-height`, `--et-toggletip-min-width`, `--et-toggletip-padding-block`, `--et-toggletip-padding-inline`
