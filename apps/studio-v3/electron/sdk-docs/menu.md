# menu

## `et-menu-checkbox-group`

A group of checkbox items inside an `et-menu` that share a multiple-selection value.

Takes as content: `et-menu-group-label`, anything.

- `[(value)]`: `unknown`; not set by default.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.

## `et-menu-checkbox-item`

A menu item that toggles a checked state, with an optional icon.

Takes as content: anything.

- `icon`: `string`; not set by default.
- `loading`: `boolean`; default `false`. Shows a spinner and blocks activation while async work started by this item runs.
- `closeOnActivate`: `boolean`; not set by default.
- `value`: `unknown`; not set by default.
- `[(checked)]`: `boolean`; default `false`.
- `[(indeterminate)]`: `boolean`; default `false`.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.

## `et-menu`

The default menu: an overlay list of actions, checkbox and radio items opened from a trigger.

Takes as content: `input[etMenuSearch]`, anything.

## `[etMenuContextTrigger]`

Opens or repositions the root menu at the coordinates of a `contextmenu` event.

## `[etMenu]`

Headless menu: an anchored overlay with `placement`, `offset`, optional arrow and hover open, plus focus and keyboard handling.

- `placement`: `auto`, `left`, `right`, `top-start`, `top-end`, `top`, `bottom`, `left-start`, `left-end`, `right-start`, `right-end`, `bottom-start`, `bottom-end`; default `auto`.
- `fallbackPlacements`: `Placement[]`; not set by default.
- `offset`: `"auto" | OffsetOptions`; such as `auto`; default `auto`.
- `viewportPadding`: `Padding`; default `8`.
- `arrow`: `boolean`; default `true`. Render an arrow pointing at the trigger.
- `arrowPadding`: `Padding`; default `14`.
- `autoFocus`: `boolean`; default `true`.
- `hoverOpen`: `boolean`; default `true`.
- `loop`: `boolean`; default `true`. Wrap around at the ends: `ArrowDown` on the last item goes to the first.
- `hoverOpenDelay`: `number`; default `120`.
- `hoverCloseDelay`: `number`; default `300`.
- `disabled`: `boolean`; default `false`.
- `container`: `HTMLElement`; not set by default. The element the menu mounts into instead of the document body, e.g. a scaled preview frame.
- `[(open)]`: `boolean`; default `false`.

## `et-menu-group-label`

Renders a menu group heading and registers it as the accessible label of a selection group.

Takes as content: anything.

## `button[et-menu-item], a[et-menu-item]`

An action in an `et-menu`, on a `button` or `a` as `et-menu-item`, with an optional variant.

Takes as content: `[etIcon]`, anything, `et-menu-item-shortcut`.

- `variant`: `default`, `destructive`; default `default`.
- `disabled`: `boolean`; default `false`.
- `loading`: `boolean`; default `false`. Shows a spinner and blocks activation while async work started by this item runs.
- `closeOnActivate`: `boolean`; not set by default.

## `[etMenuItem]`

Headless menu item: keyboard navigation, `disabled` and `loading` state, an `activate` output, and closing the menu on activation unless `closeOnActivate` is off.

- `disabled`: `boolean`; default `false`.
- `loading`: `boolean`; default `false`. Shows a spinner and blocks activation while async work started by this item runs.
- `closeOnActivate`: `boolean`; not set by default.

## `et-menu-item-shortcut`

Displays a projected keyboard shortcut hint at the end of a menu item and hides it from assistive technology.

Takes as content: anything.

## `[etMenuPanel]`

The panel container of a menu that holds its items and handles keyboard navigation.

## `et-menu-radio-group`

A group of radio items inside an `et-menu` where exactly one can be selected.

Takes as content: `et-menu-group-label`, anything.

- `[(value)]`: `unknown`; not set by default.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.

## `et-menu-radio-item`

A menu item that selects one value of an `et-menu-radio-group`, with an optional icon.

Takes as content: anything.

- `icon`: `string`; not set by default.
- `loading`: `boolean`; default `false`. Shows a spinner and blocks activation while async work started by this item runs.
- `closeOnActivate`: `boolean`; not set by default.
- `value`: `unknown`; not set by default.
- `[(checked)]`: `boolean`; default `false`.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.

## `input[etMenuSearch]`

Exposes a menu input's `query`, `loading` and `error` state so the caller can filter its items.

- `[(query)]`: `string`; default `''`.
- `loading`: `boolean`; default `false`.
- `error`: `string`; not set by default.

## `[etMenuSelectionGroup]`

Headless group of selectable menu items that holds a single or multiple `value` and works as a form control.

- `[(value)]`: `unknown`; not set by default.
- `[(touched)]`: `boolean`; default `false`.
- `multiple`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.

## `[etMenuSelectionItem]`

Headless selectable item of an `[etMenuSelectionGroup]`: a `value` that can be checked, with an indeterminate state.

- `value`: `unknown`; not set by default.
- `[(checked)]`: `boolean`; default `false`.
- `[(indeterminate)]`: `boolean`; default `false`.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.

## `et-menu-separator`

Renders a horizontal divider between menu items with `separator` semantics.

## `ng-template[etMenuSurface]`

Marks the `ng-template` that holds the menu content rendered in the overlay.

## `[etMenuTrigger]`

Opens its `[etMenu]` on click and gives the host the matching ARIA attributes.

## Functions

Called in the class, imported from `@ethlete/components`.

- `injectMenuConfig(): MenuConfig | null` Only in a field or the constructor.

## Types

- `MenuConfig`: Made by `injectMenuConfig`.
  - `offset?`: `OffsetOptions`. Replaces the default offset of root menus (4px).

## Variables

`--et-menu-border-radius`, `--et-menu-group-label-font-size`, `--et-menu-item-border-radius`, `--et-menu-item-font-size`, `--et-menu-item-font-weight`, `--et-menu-item-gap`, `--et-menu-item-height`, `--et-menu-item-icon-size`, `--et-menu-item-padding-inline`, `--et-menu-item-submenu-icon-size`, `--et-menu-max-height`, `--et-menu-min-width`, `--et-menu-padding-block`, `--et-menu-padding-inline`, `--et-menu-scroll-fade-size`, `--et-menu-search-height`, `--et-menu-separator-margin-block`, `--et-radius-md`
