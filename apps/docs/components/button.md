# Button

Five button flavors, all attribute selectors on native `<button>` or `<a>` elements, plus a [split button](#split-button) container that groups two of them into one control. Import `BUTTON_IMPORTS`; icons inside buttons come from the [icon system](/components/icon).

| Flavor         | Selector                     | For                                                                                              |
| -------------- | ---------------------------- | ------------------------------------------------------------------------------------------------ |
| Surface button | `[et-button]`                | The standard button - label with optional icon                                                   |
| Text button    | `[et-text-button]`           | No background/border; underline on hover                                                         |
| Icon button    | `[et-icon-button]`           | Icon only (needs an `aria-label`)                                                                |
| FAB            | `[et-fab]`                   | Floating action button; `expanded` toggles the extended pill                                     |
| Window control | `[et-window-control-button]` | Titlebar-style controls; `kind: 'default' \| 'close'`, `shape: 'square' \| 'round' \| 'caption'` |

```html
<button [loading]="saving()" et-button type="button" variant="filled" size="md" color="brand">
  <i etIcon="et-arrow-right"></i>
  Continue to checkout
</button>

<button et-icon-button type="button" aria-label="Edit item">
  <i etIcon="et-pencil"></i>
</button>

<button [expanded]="true" et-fab type="button">
  <i etIcon="et-plus"></i>
  Create project
</button>
```

```ts
import { BUTTON_IMPORTS } from '@ethlete/components';
```

## Live demo

@example button/button-surface 400px

## Variants, sizes, color

- `variant`: `'filled' | 'outline' | 'tonal' | 'transparent'` - surface buttons default to `filled`, icon buttons to `transparent`. Text buttons and window controls have no variant.
- `size`: `'xs' | 'sm' | 'md' | 'lg' | 'xl'` (default `md`; window controls: `sm | md | lg`). An `xs` button draws its [focus ring](/components/focus-ring) 1px from its edge instead of 3px, so it fits a 32px bar.
- `color` applies one of your app's [registered color themes](/core/theming), or `'surface'` - see below. Theme names are project-specific - the SDK ships none; examples in these guides use the names this repo's Storybook registers (`brand`, `danger`, …). A change of `color` or of the surrounding theme swaps the colors at once; hover and press still fade.
- `iconAlignment`: `'start' | 'end'` positions the `[etIcon]` slot relative to the label (surface, text and FAB buttons - the single-icon flavors don't have it).
- `pressed` makes surface, icon and window-control buttons toggles; `pressedColor` swaps the color theme and `pressedVariant` the variant while pressed - see [toggle buttons](#toggle-buttons).
- `stretchContents` (surface buttons, default `false`) lets the label box fill the button beside the icon - see below.

Icon buttons are round by default. Their `filled` variant has an inset edge and uses the active theme color on hover.

### Toggle buttons

Bind `pressed` and a surface, icon or window-control button becomes a toggle - a view switcher, a
formatting button, the active entry of a nav bar. Style the active state through these inputs, never
with `!`-utilities or by overriding `--et-*` properties:

- `pressed` sets the state and `aria-pressed` (see [states](#states) for the details).
- The **variant swaps** while pressed and shows on the host as `data-pressed-variant`. Surface and icon
  buttons take `pressedVariant` to pick it; without it the swap is fixed per flavor:

  | Resting variant | Surface button pressed | Icon button pressed |
  | --------------- | ---------------------- | ------------------- |
  | `filled`        | `outline`              | `transparent`       |
  | `outline`       | `filled`               | `filled`            |
  | `tonal`         | `filled`               | `filled`            |
  | `transparent`   | `tonal`                | `tonal`             |

- `pressedColor` re-themes the button while pressed - see [neutral until pressed](#neutral-until-pressed).
  With `variant="outline" pressedVariant="outline"` the pressed button keeps its outline, and its border and
  text take the `pressedColor` theme.

A nav button marks the current route with `routerLinkActive`. The link announces itself with
`aria-current`, so turn `aria-pressed` off:

```html
<a
  #rla="routerLinkActive"
  [pressed]="rla.isActive"
  [emitAriaPressed]="false"
  routerLink="/matches"
  routerLinkActive
  ariaCurrentWhenActive="page"
  et-button
  variant="transparent"
  color="surface"
  pressedColor="inherit"
>
  Matches
</a>
```

### The surface color

`color="surface"` resolves the button's colors from the [surface](/core/theming) it sits on instead of
an accent theme, for the actions that shouldn't compete with the primary one - a cancel next to a
submit, a toolbar of icon buttons, chrome around content:

```html
<button et-button variant="tonal" color="surface" type="button">Cancel</button>
```

`surface` is a color theme like any other, so every variant keeps its structural signature (filled
stays a fill, outline keeps its border) and a row of neutral buttons still reads as a hierarchy. Text
and borders follow the surface too, so it stays readable on light and dark surfaces alike, and it
needs **no neutral color theme registered**. What the neutral fill and its text look like comes from
the surface theme's [`tint` and `controlText`](/core/theming#surface-themes).

### Neutral until pressed

`pressedColor` applies a different theme while the button is `pressed`. Paired with `color="surface"`
it is the toolbar toggle: neutral at rest, adopting the surrounding theme once active - which is what
keeps a row of formatting buttons from reading as noise.

```html
<button [pressed]="isBold()" et-icon-button color="surface" pressedColor="inherit" type="button">…</button>
```

`inherit` means the color theme surrounding the button. Pass a theme name instead when the active
state has its own meaning (`pressedColor="danger"` on a destructive toggle). Left unset, a pressed
button keeps its resting theme and only its variant swaps.

### Stretched contents

A surface button centers its label box and sizes it to the content. Set `stretchContents` when the button is wider
than its content and the label should own that width, e.g. a search field that ends in a shortcut hint:

```html
<button et-button stretchContents type="button" variant="tonal">
  <span class="search-label">Search projects</span>
  <et-kbd keys="mod+k" />
</button>
```

The label box is a flex row with the button's `--et-button-gap`, so a child with `flex: 1` pushes the rest to the
far edge. Don't style `.et-button-contents` from outside; set `--et-button-gap` on the button to change the spacing.

@example button/button-stretch 120px

### Fixed height

The button lines its icon and label up on the label's baseline and takes its height from `padding`. A button given a
fixed height with no block padding (`h-control-md py-0`) keeps that line at the top; add `items-center` to centre it.

## States

All flavors share the headless `ButtonDirective` (`[etButton]`):

- `disabled` and `loading` both make the button **inactive**: `aria-disabled`, no pointer events, and a click that is blocked before your own `(click)` handler runs - keyboard activation included.
- Only `disabled` takes the control out of the tab order (native `disabled` on `<button>`, `tabindex="-1"` on `<a>`). A `tabindex` you put on the element yourself stays - that is how a decorative control (the scrollable's navigation buttons) opts out for good. A **loading** button stays focusable, so it keeps the focus it already had - which matters when the work behind it opens an overlay that restores focus on close.
- `loading` additionally overlays a size-matched spinner (`aria-busy`) on top of the hidden label. The button keeps its normal colours and opacity; only a truly `disabled` button looks disabled.
- `progress` (`0`-`100`) turns that spinner from an indeterminate ring into a determinate arc with a track. Leave it unset for work of unknown length. It pairs directly with a [query batch](/query/batching) or a [query sequence](/query/dependent-queries#imperative-waterfalls-dependent-mutations), whose `progress()` signals use the same scale:

  ```html
  <button [loading]="archive.running()" [progress]="archive.progress()" et-button type="button">
    Archive selected
  </button>
  ```

- `pressed` (surface / icon / window-control buttons) makes the button a toggle. Leave it unset on a plain action; once it is bound, `aria-pressed` reports both states (`"true"` and `"false"`), so bind `false` rather than nothing for a toggle that is off. The visual **variant swaps** only while pressed (e.g. `filled` ↔ `outline`) so the toggle reads at a glance. The `emitAriaPressed` opt-out (for pressed-styled triggers that already announce state via `aria-expanded`) is bindable on the raw headless `[etButton]` and on every flavor that takes `pressed`.
- `pressedColor` (surface / icon buttons) re-themes the button while pressed - see [neutral until pressed](#neutral-until-pressed).
- `type` defaults to `'button'`, so forms don't submit accidentally. A wrapper that forwards it can type it as `ButtonType` (`BUTTON_TYPES`); `variant` on every button, the FAB and icon button included, is a `ButtonVariant`.

## Query button

`etQueryButton` (`QueryButtonDirective`, imported on its own, not part of `BUTTON_IMPORTS`) binds a query to any button flavor. While the query loads, the button is in its `loading` state, and a query that reports progress drives the determinate spinner. The spinner crossfades into the progress arc and holds its highest value until the query settles, so a download phase that restarts at `0` or reports no length never moves it back. The directive only observes: run the query from your own `(click)` handler or form submit, and report the result through a [notification](/components/notification). There is no success or failure flash.

```html
<button [etQueryButton]="deletePost" (click)="delete()" et-button>Delete</button>
<button [etQueryButton]="createPost" [disabled]="form().invalid()" et-button type="submit">Save</button>
```

It accepts a `Query`, a [paged query stack](/query/stacks#paged-queries), a [query batch](/query/batching), a [query sequence](/query/dependent-queries#imperative-waterfalls-dependent-mutations) and a [query group](/query/groups) directly. `null` leaves the button idle, so `[etQueryButton]="scope() === 'team' ? teamQuery : null"` picks one query of several. The `loading` and `progress` inputs keep working next to it: the button loads while either says so, and a bound `progress` wins over the query's.

| Input           | Type                        | Default    | Description                                                         |
| --------------- | --------------------------- | ---------- | ------------------------------------------------------------------- |
| `etQueryButton` | `QueryButtonSource \| null` | (required) | The query to observe                                                |
| `showProgress`  | `boolean`                   | `true`     | Whether a query's progress percentage turns the spinner determinate |

`QueryButtonSource` is structural: either `{ loading: Signal<…> }`, where `loading()` is a boolean or an object with an optional `progress.percentage`, or `{ running: Signal<boolean>; progress: Signal<number> }`.

@example button/button-query 200px

### Legacy queries

A legacy (v2) query, a `createLegacyQueryCreator` query and a query collection go through `queryButtonSourceFromV2Query`, which takes a signal of the query and needs an injection context:

```ts
import { queryButtonSourceFromV2Query } from '@ethlete/components';

export class DeletePostComponent {
  public query = input<AnyV2Query | null>(null);

  protected deleteSource = queryButtonSourceFromV2Query(this.query);
}
```

```html
<button [etQueryButton]="deleteSource" (click)="delete()" et-button>Delete</button>
```

## Anchors

Every flavor works on `<a>` for navigation with identical styling:

```html
<a et-button href="/pricing" variant="outline">See pricing</a>
```

## Split button

`<et-split-button>` groups two buttons into one control: an action segment for the primary action and a trigger segment (usually a chevron icon button) that opens a [menu](/components/menu) with related actions. It's a composition, not a sixth flavor - the segments are regular buttons, so every variant, size, color and state applies unchanged. The container joins the corners, draws a divider between the segments, and sets `role="group"`.

```html
<div etMenu>
  <et-split-button>
    <button (click)="save()" et-button etSplitButtonAction type="button">Save changes</button>

    <button et-icon-button etSplitButtonTrigger etMenuTrigger type="button" aria-label="More save options">
      <i etIcon="et-chevron"></i>
    </button>
  </et-split-button>

  <ng-template etMenuSurface>
    <et-menu>
      <button et-menu-item type="button">Save as copy</button>
      <button et-menu-item type="button">Save and publish</button>
    </et-menu>
  </ng-template>
</div>
```

@example button/button-split 500px

- Give both segments the **same `variant`, `size` and `color`** - the container aligns their heights and outer corner radius, but the segment inputs stay yours to set.
- **Exactly one of each segment**: a missing _or_ a duplicated segment throws in dev mode (see [error codes](#error-codes)). When a duplicate slips through in production, the first segment of each kind is the one the group uses, and it stays registered when the extra one is removed.
- The menu opens below the trigger segment and aligns its **end** edge with the end of the split button, so it sits under the group and extends towards the inline-start (mirrored in RTL). Pass `placement` on `etMenu` to override it. While the menu is open the trigger segment keeps its hover appearance.
- The divider color is themeable via `--et-split-button-divider-color` (defaults to `currentColor` at 32%, so it adapts to the variant).
- For custom-styled split buttons, the headless `SplitButtonDirective` (`[etSplitButton]`) plus the two segment directives carry the grouping semantics without the default styling.

## Accessibility

All flavors keep native `<button>` / `<a>` semantics - no custom key handling, no role juggling. On top of that the headless directive emits `aria-busy` while loading, `aria-disabled` while inactive, and `aria-pressed` for toggles; the loading spinner overlay is `aria-hidden`. A busy control keeps its place in the tab order - native `disabled` (buttons) and `tabindex="-1"` (anchors) come from `disabled` alone - and the directive blocks the click instead. Keyboard focus shows the shared [focus ring](/components/focus-ring).

One thing that stays your job: icon-only buttons have no text content, so always give them an `aria-label` (this is not enforced). That includes a split button's trigger segment; with `etMenuTrigger` on it, the menu system adds `aria-haspopup` / `aria-expanded` for you.

## Design specs & tokens

Base override tokens, all read by the surface button (`et-button`); the other flavors read only the ones their shape uses - the text button takes no padding or radius, and the icon button and FAB size themselves from their own tokens (below): `--et-button-border-radius`, `--et-button-border-width`, `--et-button-font-size`, `--et-button-font-weight`, `--et-button-gap`, `--et-button-icon-size` (the icon's font size, `1em` by default), `--et-button-letter-spacing` and `--et-button-text-transform` (unset, the host keeps its own value: `normal` and `none` on a `<button>`, the inherited value on an `<a>`), `--et-button-outline-border-color` (the outline variant's border; defaults to the theme's ink color), `--et-button-outline-background` (the outline variant's resting background, also when `pressedVariant` is `outline`; defaults to transparent; the hover, active and focus tints still mix on top of it, and `--et-button-outline-hover` / `--et-button-outline-active` replace them when set), `--et-button-filled-hover` (the hover color of a filled surface or icon button, for example `var(--et-tone-fill-hover)`; unset, it hovers to the theme's active color), `--et-button-line-height`, `--et-button-padding`, `--et-button-disabled-opacity`, `--et-button-cursor`, `--et-button-shadow` (a `box-shadow` value; the FAB sets it per variant).

The surface button has no height token: its height comes from its content. It is twice the border width, plus
twice the block padding, plus the font size times the line height. An icon adds height only when it is taller
than the line box, so set `--et-button-line-height` large enough for the icon. The icon is centred on the
label's cap height, not on the line box, so a large icon can need a line height of `2` or more: measure a
button with and without the icon. Then a button with an icon and a
button with text only have the same height, and `--et-button-padding` sets that height exactly:

```css
.app-actions {
  --et-button-font-size: 1.6rem;
  --et-button-line-height: 1.5;
  --et-button-padding: 1.2rem 2.4rem;
}
```

With a `1px` border this gives `2 + 24 + 24 = 50px`.

Surface, FAB and icon button also share one opacity-ramp recipe for their outline/tonal/transparent variants: `--et-button-variant-hover-opacity-delta` (default `0.08`), `--et-button-variant-focus-opacity-delta` (default `0.12`) and `--et-button-variant-active-opacity-delta` (default `0.16`) are added to each variant's resting tint opacity to get its hover/focus/active tint. The filled icon button subtracts the focus delta for its focus tint.

The ramp tints the theme's accent, so it cannot reach an arbitrary color. To give the outline or transparent variant an exact state color, set its background tokens on the surface button, icon button or FAB: `--et-button-outline-hover` and `--et-button-outline-active`, `--et-button-transparent-hover` and `--et-button-transparent-active`. Each takes any CSS color and replaces the background outright. Keyboard focus (`:focus-visible`) shows the hover color; while pressed (`:active`) the active color wins over both. A token left unset keeps the opacity ramp for that state, so setting only the hover token leaves the active state at the ramp's tint. A surface button that is `pressed` from `filled` (it then looks like outline) reads the outline tokens; a pressed button in a tonal or filled look reads none of them.

The outline variant's border takes the same states: `--et-button-outline-hover-border-color` (hover and keyboard focus) and `--et-button-outline-active-border-color` (pressed) replace `--et-button-outline-border-color` for that state, for example `transparent` when the hover fills the button grey. A token left unset keeps the resting border.

```css
.my-toolbar .et-icon-button {
  --et-button-transparent-hover: rgb(40 49 64);
  --et-button-transparent-active: rgb(25 34 45);
}
```

An icon button sizes its projected `etIcon` content with `--et-icon-button-icon-size`, including icon-font glyphs that are not an `et-icon` (the token becomes their `font-size`, `width` and `height`). Keep the `etIcon` attribute on the element:

```html
<button et-icon-button aria-label="Edit"><i class="fa-solid fa-pen" etIcon></i></button>
```

Content without `etIcon` still renders in the icon slot, but the token does not size it, and dev mode logs a warning that names the button.

The two icon-shaped flavors size themselves from their own tokens instead of `padding`: the icon button takes `--et-icon-button-size` (diameter), `--et-icon-button-icon-size` and `--et-icon-button-border-radius`; the FAB takes `--et-fab-size` (collapsed diameter), `--et-fab-icon-size`, `--et-fab-label-font-size` and `--et-fab-contents-gap`. The split button adds `--et-split-button-divider-color`. The window-control button's `kind: 'close'` state colours come from `--et-window-control-button-close-background`, `--et-window-control-button-close-active` and `--et-window-control-button-close-color` (defaults: a Windows-style red with white text). `shape: 'round'` draws a GNOME (Adwaita) style circle with a faint tint at rest instead of the default square tile, and its `close` kind has no red hover. `shape: 'caption'` draws a Windows caption tile: 46px wide, the full height of its container, square corners, a 10px glyph and a fainter hover tint; place it in a stretched flex row.

Most of them are set **per size** by the component (`--et-button-padding`, the two icon-button sizes, all four FAB sizes, …), in a `:where([data-size='…'])` block on the button itself. Two consequences:

- The override has to land **on the button element**, not on an ancestor - the element's own per-size declaration beats anything inherited. A single class in the selector is enough to win: `.my-toolbar .et-icon-button { … }`.
- An override that isn't scoped by size applies to **every** size. Repeat it per `[data-size='…']` to keep a scale.

```css
/* one tighter scale for a whole toolbar */
.my-toolbar .et-icon-button {
  --et-icon-button-border-radius: 0.8rem;

  &[data-size='sm'] {
    --et-icon-button-size: 2.4rem;
    --et-icon-button-icon-size: 1.4rem;
  }

  &[data-size='md'] {
    --et-icon-button-size: 3.2rem;
    --et-icon-button-icon-size: 1.6rem;
  }
}
```

An app-wide button look can sit on `.et-button` and `.et-icon-button` directly, in any layer or none. It does not reach the buttons other SDK components render themselves (pagination cells, table header triggers, the breadcrumb overflow, the scheduler's today button, date range presets, the rich text toolbar): these keep their own padding, radius and size, and the owning component's tokens (`--et-pagination-radius`, `--et-rich-text-editor-button-radius`, …) style them. The shadow, font, colors and disabled opacity are not shielded and still follow the app's tokens.

Full per-flavor design specs (anatomy, exact paddings per size, pressed-state variant maps, the complete CSS custom property override API) live in Storybook's docs pages: [Surface](https://next-ethlete-sdk.web.app/?path=/docs/components-actions-button-surface--docs), [Text](https://next-ethlete-sdk.web.app/?path=/docs/components-actions-button-text--docs), [Icon](https://next-ethlete-sdk.web.app/?path=/docs/components-actions-button-icon--docs), [FAB](https://next-ethlete-sdk.web.app/?path=/docs/components-actions-button-fab--docs), [Window Control](https://next-ethlete-sdk.web.app/?path=/docs/components-actions-button-window-control--docs), [Split](https://next-ethlete-sdk.web.app/?path=/docs/components-actions-button-split--docs).

## Error codes

The split button's structural checks throw in the `ET23xx` range - see [error codes](/components/error-codes#split-button-et23xx).
