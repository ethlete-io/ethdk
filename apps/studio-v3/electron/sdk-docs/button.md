# button

## `[etButtonColor]`

Gives a button a theme `color` and a `pressedColor` for its pressed state.

- `color`: `ButtonColor`; not set by default. The color theme the button renders in.
- `pressedColor`: `ButtonColor`; not set by default. The color theme to swap to while the button is `pressed` - `inherit` for a toggle that stays neutral until it is active and then picks up the surrounding theme.

## `[et-button]`

Styles a button or link with `filled`, `outline`, `tonal` or `transparent` variants, loading and pressed states, and an optional icon.

Takes as content: anything, `[etIcon]`.

- `variant`: `filled`, `tonal`, `outline`, `transparent`; default `filled`.
- `size`: `xs`, `sm`, `md`, `lg`, `xl`; default `md`.
- `iconAlignment`: `start`, `end`; default `start`.
- `stretchContents`: `boolean`; default `false`. Lets the projected contents fill the space beside the icon, e.g. to push a trailing element to the far edge.
- `pressedVariant`: `filled`, `tonal`, `outline`, `transparent`; not set by default. The variant the button shows while `pressed`.
- `disabled`: `boolean`; default `false`.
- `loading`: `boolean`; default `false`.
- `progress`: `number`; not set by default. How far along the work behind `loading` is, as a percentage (`0`-`100`).
- `type`: `button`, `submit`, `reset`; default `button`.
- `pressed`: `boolean`; not set by default. Makes the button a toggle: any bound boolean announces `aria-pressed`, including `false` for the off state.
- `emitAriaPressed`: `boolean`; default `true`.
- `color`: `ButtonColor`; not set by default. The color theme the button renders in.
- `pressedColor`: `ButtonColor`; not set by default. The color theme to swap to while the button is `pressed` - `inherit` for a toggle that stays neutral until it is active and then picks up the surrounding theme.

## `[etButton]`

Manages disabled, loading and pressed states and their ARIA attributes, and exposes progress for a separate indicator.

- `disabled`: `boolean`; default `false`.
- `loading`: `boolean`; default `false`.
- `type`: `button`, `submit`, `reset`; default `button`.
- `pressed`: `boolean`; not set by default. Makes the button a toggle: any bound boolean announces `aria-pressed`, including `false` for the off state.
- `emitAriaPressed`: `boolean`; default `true`.
- `progress`: `number`; not set by default. How far along the work behind `loading` is, as a percentage (`0`-`100`).

## `[etButtonStyles]`

Applies the shared button look (`et-button` styles) to a host element without the button component, so a link or custom element can look like a button.

## `[et-fab]`

A floating action button that can expand to show its label next to the icon.

Takes as content: anything, `[etIcon]`.

- `variant`: `filled`, `tonal`, `outline`, `transparent`; default `filled`.
- `size`: `xs`, `sm`, `md`, `lg`, `xl`; default `md`.
- `expanded`: `boolean`; default `false`.
- `iconAlignment`: `start`, `end`; default `start`.
- `disabled`: `boolean`; default `false`.
- `loading`: `boolean`; default `false`.
- `progress`: `number`; not set by default. How far along the work behind `loading` is, as a percentage (`0`-`100`).
- `type`: `button`, `submit`, `reset`; default `button`.
- `color`: `ColorThemeInput`; not set by default.

## `[et-icon-button]`

Renders an icon-only button or link with the same variants and sizes as `et-button`.

Takes as content: `[etIcon]`, anything.

- `variant`: `filled`, `tonal`, `outline`, `transparent`; default `transparent`.
- `size`: `xs`, `sm`, `md`, `lg`, `xl`; default `md`.
- `pressedVariant`: `filled`, `tonal`, `outline`, `transparent`; not set by default. The variant the button shows while `pressed`.
- `disabled`: `boolean`; default `false`.
- `loading`: `boolean`; default `false`.
- `progress`: `number`; not set by default. How far along the work behind `loading` is, as a percentage (`0`-`100`).
- `type`: `button`, `submit`, `reset`; default `button`.
- `pressed`: `boolean`; not set by default. Makes the button a toggle: any bound boolean announces `aria-pressed`, including `false` for the off state.
- `emitAriaPressed`: `boolean`; default `true`.
- `color`: `ButtonColor`; not set by default. The color theme the button renders in.
- `pressedColor`: `ButtonColor`; not set by default. The color theme to swap to while the button is `pressed` - `inherit` for a toggle that stays neutral until it is active and then picks up the surrounding theme.

## `[etQueryButton]`

Puts the host button into its loading state while a query runs, and shows the query's progress on the spinner.

- `etQueryButton`: `QueryButtonSource`; required. The query to observe.
- `showProgress`: `boolean`; default `true`. Whether the spinner shows the query's progress percentage when it reports one.

## `[etSplitButtonAction]`

Registers the projected main action with its `[etSplitButton]`.

## `et-split-button`

Groups and styles a projected main action and a separately wired menu trigger.

Takes as content: anything.

## `[etSplitButton]`

Headless split button: ties a main action to a trigger that opens a menu of related actions.

## `[etSplitButtonTrigger]`

Registers the menu trigger with its `[etSplitButton]` and aligns the menu to the trigger's end edge.

## `[et-text-button]`

A low-emphasis button that renders as plain text with an optional icon.

Takes as content: anything, `[etIcon]`.

- `size`: `xs`, `sm`, `md`, `lg`, `xl`; default `md`.
- `iconAlignment`: `start`, `end`; default `start`.
- `disabled`: `boolean`; default `false`.
- `loading`: `boolean`; default `false`.
- `progress`: `number`; not set by default. How far along the work behind `loading` is, as a percentage (`0`-`100`).
- `type`: `button`, `submit`, `reset`; default `button`.
- `color`: `ColorThemeInput`; not set by default.

## `[et-window-control-button]`

Styles a button for window chrome with `default` or `close` styling selected by `kind`.

Takes as content: anything.

- `size`: `sm`, `md`, `lg`; default `md`.
- `kind`: `default`, `close`; default `default`.
- `shape`: `square`, `round`, `caption`; default `square`. `square` is a Windows-style tile with a red close hover; `round` is a GNOME (Adwaita) style circle; `caption` is a 46px wide, full-height Windows caption tile with a 10px glyph.
- `disabled`: `boolean`; default `false`.
- `loading`: `boolean`; default `false`.
- `progress`: `number`; not set by default. How far along the work behind `loading` is, as a percentage (`0`-`100`).
- `type`: `button`, `submit`, `reset`; default `button`.
- `pressed`: `boolean`; not set by default. Makes the button a toggle: any bound boolean announces `aria-pressed`, including `false` for the off state.
- `emitAriaPressed`: `boolean`; default `true`.
- `color`: `ColorThemeInput`; not set by default.

## Variables

`--et-button-border-radius`, `--et-button-border-width`, `--et-button-cursor`, `--et-button-disabled-opacity`, `--et-button-filled-hover`, `--et-button-font-size`, `--et-button-font-weight`, `--et-button-gap`, `--et-button-icon-size`, `--et-button-letter-spacing`, `--et-button-line-height`, `--et-button-outline-active`, `--et-button-outline-active-border-color`, `--et-button-outline-background`, `--et-button-outline-border-color`, `--et-button-outline-hover`, `--et-button-outline-hover-border-color`, `--et-button-padding`, `--et-button-text-transform`, `--et-button-transparent-active`, `--et-button-transparent-hover`, `--et-button-variant-active-opacity-delta`, `--et-button-variant-focus-opacity-delta`, `--et-button-variant-hover-opacity-delta`, `--et-fab-contents-gap`, `--et-fab-icon-size`, `--et-fab-label-font-size`, `--et-fab-size`, `--et-focus-ring-offset`, `--et-icon-button-border-radius`, `--et-icon-button-icon-size`, `--et-icon-button-size`, `--et-radius-lg`, `--et-radius-md`, `--et-radius-xs`, `--et-spinner-duration`, `--et-split-button-divider-color`, `--et-tone-on-fill-hover`, `--et-tone-on-fill-rest`, `--et-window-control-button-close-active`, `--et-window-control-button-close-background`, `--et-window-control-button-close-color`
