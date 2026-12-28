# tabs/tabs

## `et-tab`

One tab of an `et-tab-group`: a `label` and optional `icon` with the panel content projected inside.

Takes as content: anything.

- `label`: `string`; default `''`.
- `icon`: `string`; not set by default.
- `ariaLabel`: `string`; not set by default.
- `disabled`: `boolean`; default `false`.

## `et-tab-group`

The default tabs: a tab bar and the panel of the selected `et-tab`.

- `size`: `sm`, `md`, `lg`; default `md`.
- `surface`: `string`; not set by default.
- `color`: `ColorThemeInput`; not set by default.
- `orientation`: `vertical`, `horizontal`; default `horizontal`.
- `fit`: `fill`, `content`; default `content`.
- `align`: `start`, `end`, `center`; default `start`. Where a horizontal bar places its triggers when they do not fill it.
- `divider`: `boolean`; default `true`.
- `variant`: `primary`, `secondary`; default `secondary`.
- `underlineWidth`: `label`, `tab`; not set by default. Whether the active underline spans the whole tab or only its label.
- `scrollableButtons`: `boolean | ScrollableButtonsConfig`; not set by default. Shows the scroll buttons of the bar's scrollable.
  - `position`: `inline`, `inside`, `footer`, `corner`; default `inside`; per screen size too. `'inside'` floats the two buttons over the track's edges; `'inline'` puts them beside the track at the row's ends; `'footer'` puts them in a row below it, next to the dots when `etScrollableNavigation` is on too; `'corner'` groups both buttons in the block-end/inline-end corner over the track.
  - `sticky`: `boolean`; default `false`. Keep the buttons in view while the page scrolls past a tall track, rather than letting them travel off with it.
  - `size`: `xs`, `sm`, `md`, `lg`, `xl`; default `xs`. Size of the two icon buttons.
  - `variant`: `filled`, `tonal`, `outline`, `transparent`; default `transparent`. Button variant.
  - `enabled`: `ScrollableResponsive<boolean>`; default `true`; per screen size too. Turn the buttons on or off, optionally per breakpoint.
- `renderMasks`: `boolean`; default `true`. Fades the bar's edges while it can scroll there, like a plain `<et-scrollable>`.
- `preserveContent`: `boolean`; default `true`.
- `[(selectedIndex)]`: `number`; default `0`.
- `sessionMemoryKey`: `string`; not set by default. Session storage key under which the selected tab is remembered; the stored tab wins over the initial `selectedIndex`.

## `[etTabGroup]`

Headless tab group: holds the selected index, can keep inactive panels alive with `preserveContent` and can remember the selection under `sessionMemoryKey`.

- `preserveContent`: `boolean`; default `true`.
- `[(selectedIndex)]`: `number`; default `0`.
- `sessionMemoryKey`: `string`; not set by default. Session storage key under which the selected tab is remembered; the stored tab wins over the initial `selectedIndex`.

## `[etTabLabel]`

Provides a template as the label of an `et-tab`, for a label that needs markup.

## `[etTabPanel]`

The panel of a tab group, labelled by its trigger and hidden while inactive.

- `triggerId`: `string`; not set by default.

## `[etTabTrigger]`

Associates a tab trigger with its panel through `aria-controls`.

- `panelId`: `string`; not set by default.

## Variables

`--et-tab-bar-underline-radius`, `--et-tab-bar-underline-size`, `--et-tab-baseline-opacity`, `--et-tab-font-size`, `--et-tab-font-weight`, `--et-tab-group-font-size`, `--et-tab-group-gap`, `--et-tab-group-header-gap`, `--et-tab-group-trigger-padding-block`, `--et-tab-group-trigger-padding-inline`, `--et-tab-group-underline-radius`, `--et-tab-group-underline-size`, `--et-tab-letter-spacing`, `--et-tab-line-height`, `--et-tab-text-transform`, `--et-tab-underline-radius`, `--et-tab-underline-size`
