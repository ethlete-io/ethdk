# tabs

## `[etTabBar]`

Headless tab strip: orientation, alignment, divider and underline, with optional scroll buttons and masks.

- `orientation`: `vertical`, `horizontal`; default `horizontal`.
- `fit`: `fill`, `content`; default `content`.
- `align`: `start`, `end`, `center`; default `start`. Where a horizontal bar places its triggers when they do not fill it.
- `variant`: `primary`, `secondary`; default `secondary`.
- `divider`: `boolean`; default `true`.
- `underlineWidth`: `label`, `tab`; not set by default. Whether the active underline spans the whole tab or only its label.
- `scrollableButtons`: `boolean | ScrollableButtonsConfig`; not set by default. Shows the scroll buttons of the bar's scrollable.
  - `position`: `inline`, `inside`, `footer`, `corner`; default `inside`; per screen size too. `'inside'` floats the two buttons over the track's edges; `'inline'` puts them beside the track at the row's ends; `'footer'` puts them in a row below it, next to the dots when `etScrollableNavigation` is on too; `'corner'` groups both buttons in the block-end/inline-end corner over the track.
  - `sticky`: `boolean`; default `false`. Keep the buttons in view while the page scrolls past a tall track, rather than letting them travel off with it.
  - `size`: `xs`, `sm`, `md`, `lg`, `xl`; default `xs`. Size of the two icon buttons.
  - `variant`: `filled`, `tonal`, `outline`, `transparent`; default `transparent`. Button variant.
  - `enabled`: `ScrollableResponsive<boolean>`; default `true`; per screen size too. Turn the buttons on or off, optionally per breakpoint.
- `renderMasks`: `boolean`; default `true`. Fades the bar's edges while it can scroll there, like a plain `<et-scrollable>`.

## `[etTabBarTrigger]`

A tab button of a `[etTabBar]` that can be `disabled`, with roving focus and ARIA tab semantics.

- `disabled`: `boolean`; default `false`.

## `[etTabBarUnderline]`

Draws the animated underline that follows the active tab of a `[etTabBar]`.

## Variables

`--et-nav-tab-link-padding-block`, `--et-nav-tab-link-padding-inline`, `--et-surface-control-text-active`, `--et-surface-control-text-focus`, `--et-surface-control-text-hover`, `--et-tab-active-color`, `--et-tab-bar-justify`, `--et-tab-bar-underline-radius`, `--et-tab-bar-underline-size`, `--et-tab-baseline-color`, `--et-tab-baseline-opacity`, `--et-tab-baseline-size`, `--et-tab-font-size`, `--et-tab-group-trigger-padding-block`, `--et-tab-group-trigger-padding-inline`, `--et-tab-hover-color`, `--et-tab-inactive-color`, `--et-tab-pressed-color`, `--et-tab-underline-hover-opacity`, `--et-tab-underline-radius`, `--et-tab-underline-size`
