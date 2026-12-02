# Accordion

A disclosure: a header that expands a panel. One `<et-accordion>` is a complete
disclosure on its own; wrap several in an `<et-accordion-group>` to get optional
single-open behavior and arrow-key navigation between the headers. Colours come from
the [surface and color theming](/core/theming) systems, so it reads correctly on any
surface it sits on.

```ts
import { ACCORDION_IMPORTS } from '@ethlete/components';
```

```html
<et-accordion-group autoCloseOthers>
  <et-accordion label="How long does shipping take?" isOpenByDefault>
    Orders leave the warehouse within a day and arrive in two to four working days.
  </et-accordion>

  <et-accordion label="Returns">Send anything back within 30 days.</et-accordion>
</et-accordion-group>
```

## Live demo

@example accordion/accordion-default 420px

## Anatomy

| Piece                | What it is                                                                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `et-accordion`       | One disclosure: a `role="heading"` wrapper around a `<button>` trigger, plus the collapsible panel it controls.                  |
| `et-accordion-group` | A stack of accordions separated by hairlines, with single-open and arrow-key navigation.                                         |
| `etAccordionLabel`   | `ng-template` slot replacing the plain `label` text when the header needs markup.                                                |
| `etAccordionHint`    | `ng-template` slot for secondary header content, rendered between the label and the chevron.                                     |
| `etAccordionContent` | `ng-template` slot whose content is created on the first expand instead of up front - see [Deferred content](#deferred-content). |

### Accordion inputs

| Input             | Default | Description                                                                                               |
| ----------------- | ------- | --------------------------------------------------------------------------------------------------------- |
| `label`           | `''`    | The header text. Use `etAccordionLabel` instead when the header needs markup.                             |
| `isOpen`          | `false` | Whether the panel is expanded. Two-way bindable (`[(isOpen)]`).                                           |
| `isOpenByDefault` | `false` | Expand on first render. Only the initial value is honoured - a later change never reopens a closed panel. |
| `disabled`        | `false` | Refuse to toggle. The header stays focusable and is marked `aria-disabled` rather than natively disabled. |
| `headingLevel`    | `3`     | The heading level the header reports (`1`–`6`), so the accordion slots into the page outline.             |
| `scrollOnOpen`    | `true`  | Reveal a panel below the visible area when the user expands it.                                           |

### Revealing the opened panel

When the user expands an accordion with its header, the nearest vertical scroll container
scrolls just far enough to reveal the panel, stopping before the header would scroll off the top.
If the page is the scroll container, it scrolls the page. A tall panel may still need manual
scrolling to reach the end. Scrolling is smooth and becomes instant with `prefers-reduced-motion`.
The scroll stops short of the scroller's `scroll-padding-top`, so a fixed header or sticky nav does not cover
the header. It is skipped when the header is already below that inset and the start of the panel is visible. A wheel,
touch move or scroll key (arrows, Page Up/Down, Home, End, Space) while the panel is still opening cancels it, so the
page never moves against the user.
Opening through `isOpen`, `isOpenByDefault`, `open()` or `toggle()` leaves the scroll position alone.

Set `[scrollOnOpen]="false"` on one accordion or set the app default with
`provideAccordionConfig({ scrollOnOpen: false })`. An explicit input takes precedence.
The same input and default apply to the headless `etAccordion` directive.

### Group inputs

| Input                | Default | Description                                                                        |
| -------------------- | ------- | ---------------------------------------------------------------------------------- |
| `autoCloseOthers`    | `false` | Keep at most one panel open - expanding one collapses the rest.                    |
| `preventCloseLast`   | `false` | Keep at least one panel open - collapsing the last open one does nothing.          |
| `arrowKeyNavigation` | `true`  | Move focus between headers with `ArrowUp`/`ArrowDown`, and jump with `Home`/`End`. |
| `lastDivider`        | `false` | Keep the hairline under the last accordion, which the group drops by default.      |

Leaving `autoCloseOthers` off lets a reader compare two sections side by side; turn it
on when the panels are long enough that several open at once push the headers off
screen. When two accordions both start open under `autoCloseOthers`, the first in DOM
order wins.

### Always keeping one open

`preventCloseLast` is the other half: clicking the header of the only open panel does
nothing. Together with `autoCloseOthers` the group behaves like a radio set - exactly one
section open at a time, which is the right shape for a set of mutually exclusive views.

```html
<et-accordion-group autoCloseOthers preventCloseLast>…</et-accordion-group>
```

@example accordion/accordion-always-one-open 360px

Two things it deliberately does not do:

- **It doesn't mark the header `aria-disabled`.** The control isn't disabled - it works, and
  it will collapse the moment another panel is open. Announcing it as disabled would be wrong
  a second later, and it would also stop conveying `aria-expanded="true"`, which is the state
  that actually matters here.
- **It doesn't force a panel open.** A group that starts with everything closed stays that
  way until the user opens something; the rule is about not losing the last one, not about
  guaranteeing one from the start. Use `isOpenByDefault` on a panel if you want one.

It gates the header's own toggle. `close()`, `closeAll()` and writing `[(isOpen)]` still
collapse the panel - the same way they ignore `disabled` - so a "collapse everything" control
keeps working.

The group's directive also exposes `openAll()` and `closeAll()` for a "expand
everything" control - grab it with `#group="etAccordionGroup"`. `openAll()` does
nothing while `autoCloseOthers` is on, since it would immediately undo itself, and warns in dev mode.

## Rich headers

`label` covers plain text. For anything else, project the two header slots:

```html
<et-accordion>
  <ng-template etAccordionLabel> <i etIcon="et-triangle-exclamation"></i> Unsaved changes </ng-template>
  <ng-template etAccordionHint>3 items</ng-template>

  Your draft is kept locally until you publish it.
</et-accordion>
```

The hint sits between the label and the chevron in muted text - a summary of what's
inside ("3 items", "Optional"), not a second label.

## Deferred content

Children projected into `<et-accordion>` are created with their parent, whether the
panel ever opens or not. When the panel holds something expensive - a table, a chart, a
component that fetches - put it in an `etAccordionContent` template instead: it is
created on the first expand and then stays mounted, so collapsing keeps its state and
still has something to animate.

```html
<et-accordion label="Revenue">
  <ng-template etAccordionContent>
    <app-revenue-chart />
  </ng-template>
</et-accordion>
```

@example accordion/accordion-lazy-content 360px

## Headless

`ACCORDION_IMPORTS` also ships the behavior on its own, with no chrome: `etAccordion`
owns the state and the ids, `etAccordionTrigger` wires up `aria-expanded` /
`aria-controls` and toggles on click, `etAccordionPanel` carries `role="region"`,
`aria-labelledby` and `inert`, and `etAccordionGroup` adds single-open and arrow keys.

```html
<div etAccordionGroup autoCloseOthers>
  <div etAccordion>
    <h3>
      <button etAccordionTrigger type="button">Own markup</button>
    </h3>

    <div etAccordionPanel>
      <div class="clip">Stays mounted; your CSS animates it off data-open.</div>
    </div>
  </div>
</div>
```

Put the trigger on a native `<button>`: that is what gives you Enter/Space, focus and
the right role for free. A panel may also be rendered conditionally with `@if (accordion.isOpen())` - the trigger
drops its `aria-controls` while the panel isn't in the DOM, rather than pointing at a
missing id. The example below keeps the panel mounted instead and animates it with CSS.

`etAccordion` sets `data-can-animate` on its host one frame after the first render, and
the default component only transitions under it, so a panel that starts open renders open
instead of animating in. Gate your own transitions on it the same way:

```css
.faq-item:where([data-can-animate]) .faq-panel {
  transition: grid-template-rows 240ms ease;
}
```

@example accordion/accordion-headless 300px

## Accessibility

The default component emits the ARIA accordion pattern:

- A `role="heading"` wrapper with `aria-level` (from `headingLevel`) around a native
  `<button>`, so the headers appear in the page's heading outline. One element with a
  level input instead of six `<h1>`–`<h6>` branches; assistive tech treats them the same.
- The trigger carries `aria-expanded` and `aria-controls`; the panel carries
  `role="region"` and `aria-labelledby` pointing back at the trigger.
- A collapsed panel is `inert` (nothing inside it can be focused or clicked) and
  `visibility: hidden`, which also keeps it out of find-in-page and the accessibility
  tree until it opens.
- `disabled` marks the trigger `aria-disabled="true"` instead of natively disabling it,
  so the header stays focusable and announces that it won't expand.

| Key                     | Action                                                         |
| ----------------------- | -------------------------------------------------------------- |
| `Enter` / `Space`       | Toggle the focused header (native `<button>` behavior).        |
| `ArrowDown` / `ArrowUp` | Move focus to the next/previous header in the group, wrapping. |
| `Home` / `End`          | Move focus to the first/last header in the group.              |

Arrow-key navigation only acts on the group's own headers, so the same keys keep
working normally inside panel content; switch it off entirely with
`[arrowKeyNavigation]="false"`.

The collapse animation is a `grid-template-rows` transition, dropped under
`prefers-reduced-motion: reduce` - expanding then happens instantly instead of being
paused mid-way.

## Theming

Colours come from the app-registered [surface and color themes](/core/theming): text
and hairlines from the surface tokens, the hover/press tint mixed from
`--et-surface-tint`, and the focus ring from
`--et-tone-fill`. Geometry and timing are tokens:

| Property                                      | Default                                            | Applies to                                                                                                                                                                                |
| --------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--et-accordion-padding-block`                | `14px`                                             | header padding, and the panel's bottom padding                                                                                                                                            |
| `--et-accordion-header-padding-block`         | `--et-accordion-padding-block`                     | header padding only - sets the header height without moving the panel's bottom padding                                                                                                    |
| `--et-accordion-title-font-size`              | inherited                                          | the header label's font size                                                                                                                                                              |
| `--et-accordion-title-font-weight`            | `500`                                              | the header label's weight                                                                                                                                                                 |
| `--et-accordion-hint-font-weight`             | `400`                                              | the hint's weight                                                                                                                                                                         |
| `--et-accordion-padding-inline`               | `12px`                                             | header and panel side padding, so the hover tint has room                                                                                                                                 |
| `--et-accordion-header-padding-inline`        | `--et-accordion-padding-inline`                    | header side padding only - set it apart from the panel's to inset the header label and the panel content differently                                                                      |
| `--et-accordion-header-padding-inline-end`    | `--et-accordion-header-padding-inline`             | header end padding only - insets the chevron apart from the label (`--et-accordion-header-padding-inline` is the start)                                                                   |
| `--et-accordion-header-hover`                 | `7%` mix of `--et-surface-tint`                    | header fill on hover - `transparent` drops it                                                                                                                                             |
| `--et-accordion-header-hover-text-decoration` | `none`                                             | decoration of the title text on header hover                                                                                                                                              |
| `--et-accordion-border-hover-color`           | the rest border colour                             | colour of both dividers around a hovered closed header - `transparent` hides them, so the header reads as one box                                                                         |
| `--et-accordion-header-active`                | `14%` mix of `--et-surface-tint`                   | header fill while pressed - `transparent` drops it                                                                                                                                        |
| `--et-accordion-header-outset-inline`         | `0px`                                              | how far the header reaches past the group's sides, so the hover tint can be wider than the hairlines - pair it with `--et-accordion-header-padding-inline` to keep the label where it was |
| `--et-accordion-header-tint-inset`            | `min(4px, header padding-block)`                   | gap between the hover tint and the hairlines above and below                                                                                                                              |
| `--et-accordion-chevron-color`                | the muted text color, the full text color on hover | chevron color                                                                                                                                                                             |
| `--et-accordion-chevron-stroke-width`         | `0`                                                | outline added to the chevron to make it look bolder                                                                                                                                       |
| `--et-accordion-panel-padding-block-start`    | `0px`                                              | space between the header and the panel content                                                                                                                                            |
| `--et-accordion-gap`                          | `12px`                                             | gap between label, hint and chevron                                                                                                                                                       |
| `--et-accordion-chevron-size`                 | `14px`                                             | chevron box                                                                                                                                                                               |
| `--et-accordion-radius`                       | `8px`                                              | the hover tint's shape - raise it when the group is a card                                                                                                                                |
| `--et-accordion-duration`                     | `240ms`                                            | collapse and chevron rotation                                                                                                                                                             |
| `--et-accordion-color-duration`               | `120ms`                                            | the header's hover response - tint and chevron                                                                                                                                            |

### The hover response

Hovering a header does two things at once, both on `--et-accordion-color-duration`: the row takes
a rounded tint that sits 4px inside the hairlines, and the hint and chevron come up from the muted colour
to full strength. The bottom hairline keeps its rest colour: a hover changes the background or the border,
never both.

Both are behind `@media (hover: hover)`, so a touch device never gets a highlight stuck on the
last row tapped, and a header that is `disabled` responds to none of them.

For an underline hover instead of a tint, set `--et-accordion-header-hover-text-decoration: underline` and
`--et-accordion-header-hover: transparent`.

Under `prefers-reduced-motion: reduce` the chevron stops rotating but keeps its colour fade - a
cross-fade is not motion.

A taller or shorter header is `--et-accordion-header-padding-block`: it sets the space above and below
the header label and leaves the space under an open panel at `--et-accordion-padding-block`.

Every accordion brings its own bottom hairline and the group drops the trailing one, so
a boxed group is a border and a radius away without having to undo anything:

```css
.faq {
  border: 1px solid var(--et-surface-border);
  border-radius: 12px;
  --et-accordion-padding-inline: 16px;
}
```

An open list - one that ends on a rule rather than in a box - keeps that last hairline with
`lastDivider`:

```html
<et-accordion-group lastDivider>
  <et-accordion label="Shipping">Ships in 2–4 days.</et-accordion>
  <et-accordion label="Returns">30 days, no questions asked.</et-accordion>
</et-accordion-group>
```

### App-wide default for the last hairline

`provideAccordionConfig` sets the default of `lastDivider` for every group in the app. A group's own
`[lastDivider]` still wins, `false` included.

```ts
providers: [provideAccordionConfig({ lastDivider: true })];
```

## Error codes

The accordion throws `ET36xx` in dev mode when its parts are misplaced (a trigger,
panel or slot template outside an `[etAccordion]`, or an accordion with no trigger) -
see [error codes](/components/error-codes#accordion-et36xx).
