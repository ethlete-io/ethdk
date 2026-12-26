# Progress steps

`et-progress-steps` lays out a row of `et-progress-step`s for a wizard or multi-step flow - each step gets a numbered marker (a checkmark once complete), a label, and a connecting line to its neighbor, all without a single line of layout math. Distinct from `et-number-input`'s `stepper` input (the −/+ increment buttons) - unrelated concept, unrelated name on purpose. Import `PROGRESS_STEPS_IMPORTS`.

```ts
import { PROGRESS_STEPS_IMPORTS } from '@ethlete/components';
```

```html
<et-progress-steps>
  <et-progress-step stepState="complete">Account</et-progress-step>
  <et-progress-step stepState="complete">Shipping</et-progress-step>
  <et-progress-step stepState="current">Payment</et-progress-step>
  <et-progress-step stepState="upcoming">Review</et-progress-step>
</et-progress-steps>
```

## Live demo

@example progress-steps/progress-steps-default 140px

## `stepState` is yours to set, per step

Nothing is derived from a step's position or a "current index" - each `et-progress-step` reads its
own `stepState` (default `'upcoming'`). That keeps a skipped step, an out-of-order retry, or a branching
flow exactly as easy to render as a strictly linear wizard: set whatever `stepState` the step is actually
in, wherever it sits in the projected list.

The input is called `stepState`, not `state`, so it does not collide with the `state` input of `RouterLink` (the
history state) when you put `et-progress-step` on a `routerLink` anchor.

| `stepState`  | Marker                   | Reads as                                                   |
| ------------ | ------------------------ | ---------------------------------------------------------- |
| `'upcoming'` | number, neutral          | not reached yet                                            |
| `'current'`  | number, accent outline   | where the flow is now                                      |
| `'complete'` | checkmark, accent fill   | done, in the surrounding color theme                       |
| `'success'`  | checkmark, success fill  | done with an outcome, in the app's `type: 'success'` theme |
| `'warning'`  | warning triangle, filled | done with an outcome, in the app's `type: 'warning'` theme |
| `'error'`    | cross, filled            | done with an outcome, in the app's `type: 'error'` theme   |

### Outcome states

`success`, `warning` and `error` are for a step that finished with a result worth reporting - an
import that failed, a validation that passed with caveats. They differ from `complete` in two ways:
each carries its own icon, so the outcome never rests on color alone, and each scopes the step to the
app's matching semantic color theme, so the marker, the label and the connector after it all recolor
together without you providing a theme yourself.

Only the theme a rendered step actually uses is resolved, so a flow that never fails does not oblige
the app to register a `type: 'error'` theme. A step that does use one and finds it unregistered
throws - the same contract `et-banner` has.

@example progress-steps/progress-steps-outcomes 140px

## The marker number and connector are pure CSS

`et-progress-steps` puts a CSS `counter-reset` on itself; each `et-progress-step` does
`counter-increment` and reads it back with `content: counter(...)` on its marker - so the numbering
follows DOM order automatically, with no self-registration or index tracked in JS. The connecting
line between two markers is a `::after` pseudo-element spanning from one step's center to the next's,
tinted with the color theme only where the step it's attached to is resolved (`complete`, or one of
the three outcome states) - the line says "the flow got past here".

## A column instead of a row

The default `orientation="auto"` keeps the steps in a row while each step gets at least `minStepSize`
pixels (96 by default) and stacks them into a column below that, so the steps never scroll sideways on a
narrow screen. Set `horizontal` or `vertical` to pin one layout.

@example progress-steps/progress-steps-auto 400px

`orientation="vertical"` on `et-progress-steps` stacks the steps, puts each label beside its marker,
and turns the connector into a vertical bar hanging from one marker down to the next. It is not a
rotation of the horizontal connector - the geometry is its own - and the gap default grows to `20px`,
because in a column the gap _is_ the connector's length.

```html
<et-progress-steps orientation="vertical">
  <et-progress-step stepState="complete">Account</et-progress-step>
  <et-progress-step stepState="current">Shipping</et-progress-step>
  <et-progress-step stepState="upcoming">Payment</et-progress-step>
</et-progress-steps>
```

@example progress-steps/progress-steps-vertical 220px

## Start-aligned steps

In a row, each step centers its marker, label and description by default. `align="start"` moves all
three to the step's start edge, and the connector then runs from marker to marker at that edge. A column
always aligns to the start, so `align` only changes a row.

```html
<et-progress-steps align="start">
  <et-progress-step stepState="complete">Account</et-progress-step>
  <et-progress-step stepState="current">Shipping</et-progress-step>
  <et-progress-step stepState="upcoming">Payment</et-progress-step>
</et-progress-steps>
```

## A second line under the label

Project `[etProgressStepDescription]` for detail the label has no room for - what the step covers,
what it produced, why it failed. It is a projected slot rather than a string input, so it can hold a
link, emphasis, or an interpolated value the same way the label does:

```html
<et-progress-steps orientation="vertical">
  <et-progress-step stepState="complete">
    Account
    <span etProgressStepDescription>sam&#64;example.com</span>
  </et-progress-step>
  <et-progress-step stepState="current">
    Payment
    <span etProgressStepDescription>Card ending 4242</span>
  </et-progress-step>
</et-progress-steps>
```

@example progress-steps/progress-steps-vertical-descriptions 280px

The description is smaller and muted, and it stays neutral in the three outcome states - the same
call `et-banner` makes for its own description, so the outcome reads off the marker and the label
rather than off every line at once.

It works in a row too, but a horizontal step is only as wide as its share of the row, so anything
longer than two or three words wraps and the row grows tall. A column is where a description reads;
in a row, keep it to a few words or leave it off.

## Steps a user can go back to

A step is interactive when you write it as one. `et-progress-step` is also an attribute selector, so
put it on your own `<a>` or `<button>` and everything that belongs to you - `routerLink`, `href`, a
click handler, `disabled` - stays where you wrote it:

```html
<et-progress-steps>
  <a [routerLink]="['/checkout/account']" stepState="complete" et-progress-step>Account</a>
  <a [routerLink]="['/checkout/shipping']" stepState="current" et-progress-step>Shipping</a>
  <!-- not reachable yet, so not a link -->
  <et-progress-step stepState="upcoming">Payment</et-progress-step>
</et-progress-steps>
```

Add `etProgressStepRouterActive` to a `routerLink` step and the router decides when it is `current`: the
step is current while its link is active, and keeps the `stepState` you set otherwise. It is opt-in per
step, so nothing is detected behind your back. The match is by prefix (`/checkout/shipping` also matches
`/checkout/shipping/address`); add `etProgressStepExact` to match the link's URL exactly. Query
parameters and fragments are ignored. Steps behind the active one are still yours to mark `complete`.

```html
<a [routerLink]="['/checkout/account']" stepState="complete" et-progress-step>Account</a>
<a [routerLink]="['/checkout/shipping']" etProgressStepRouterActive et-progress-step>Shipping</a>
```

The whole step becomes the target, and it picks up a hover treatment (marker border and label in the
foreground color) plus the library's focus ring. Mixing linked and plain steps in one row is the
normal case: only the steps behind the user are reachable.

## Options

### `et-progress-steps`

| Input         | Type                                   | Default    | Description                                                                             |
| ------------- | -------------------------------------- | ---------- | --------------------------------------------------------------------------------------- |
| `orientation` | `'auto' \| 'horizontal' \| 'vertical'` | `'auto'`   | A row, a column, or a row that stacks into a column once the steps do not fit.          |
| `minStepSize` | `number`                               | `96`       | In `auto`, the narrowest a step may get, in pixels, before the steps stack.             |
| `align`       | `'center' \| 'start'`                  | `'center'` | In a row, whether marker, label and description center in the step or sit at its start. |

### `et-progress-step`

| Input       | Type                                                                                      | Default      | Description                                                                                            |
| ----------- | ----------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------ |
| `stepState` | `'complete' \| 'current' \| 'upcoming' \| 'success' \| 'warning' \| 'error' \| 'skipped'` | `'upcoming'` | Drives the marker (number vs. icon), the connector tint, the label weight, and the step's color theme. |

### `etProgressStepRouterActive`

Applies to an `et-progress-step` that also has a `routerLink`.

| Input                 | Type      | Default | Description                                                 |
| --------------------- | --------- | ------- | ----------------------------------------------------------- |
| `etProgressStepExact` | `boolean` | `false` | Match the link's URL exactly instead of any URL beneath it. |

| Slot                          | Description                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------- |
| _(default)_                   | The step's label.                                                                           |
| `[etProgressStepDescription]` | A second, muted line under the label. Rendered only when you project it; no reserved space. |
| `[etProgressStepContent]`     | Any further content under the text: a card, a button, a result.                             |
| `[etProgressStepMarker]`      | Replaces the number or icon inside the marker.                                              |

## Skipped steps

`skipped` marks a step the process passed without doing it - a qualifier a seeded team does not play, an
optional form page. Its marker shows a dash in a dashed ring, it keeps the surrounding color theme, the
connector after it fills like a completed one, and it is announced as "Skipped".

@example progress-steps/progress-steps-skipped 140px

## Your own look: the headless directives

`et-progress-steps` and `et-progress-step` are the `etProgressSteps` and `etProgressStep` directives plus
the default look. Put the directives on your own markup to keep the list semantics, the states on
`data-state`, `aria-current="step"`, the `auto` orientation on `data-orientation` and
`etProgressStepRouterActive`, and style it any way you like:

```html
<ol etProgressSteps>
  @for (step of steps; track step.id) {
  <li [stepState]="step.state" etProgressStep>{{ step.label }}</li>
  }
</ol>
```

## Accessibility

The group is a `role="list"` and each plain step a `listitem`, so a screen reader announces the count and
position. Once a step is itself a link or a button, the group is a `role="group"` and no step is a `listitem`:
a list may only own list items, and the link has to stay a link. Give that group an `aria-label`. To keep the
count with links, use the headless directives and wrap each link in a `<li>`. There is no live region - a static
indicator has nothing to announce beyond the labels' own text. If a step's completion should be announced as it
changes, wrap the group in your own `aria-live` region.

The step in the `current` state carries `aria-current="step"`, and every other step carries no
`aria-current`, so a screen reader announces where the user is in the sequence. Keep exactly one step
`current` at a time.

A resolved step also names its state in visually hidden text after the label - "Payment, Failed" -
because its icon is decorative and the outcome must not rest on color. The text comes from
`provideProgressStepLabels({ complete, success, warning, error })`; `current` and `upcoming` add none.

A step written as an `<a>` or `<button>` is keyboard-reachable and focus-ringed by virtue of being a
real link or button; nothing is layered on top of it, so its accessible name is the content you
projected, and a `disabled` button or `aria-disabled` link is inert exactly as it would be anywhere
else. The state text and a projected description are part of that name - "Payment, Completed, Card ending 4242" -
which usually reads well, but keep it short, and give the step an explicit `aria-label` if it does
not.

## Theming

Public design tokens: `--et-progress-steps-gap`, `--et-progress-step-marker-size`,
`--et-progress-step-marker-ring-width` (`2px`), `--et-progress-step-marker-ring-color`,
`--et-progress-step-label-font-size`, `--et-progress-step-description-font-size`. All of them inherit, so
setting one on `et-progress-steps` or any ancestor configures every step inside it.

| Token                                           | Default                                                         | Controls                                                                             |
| ----------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `--et-progress-step-connector-width`            | `2px`                                                           | Thickness of the line between markers (both orientations).                           |
| `--et-progress-step-connector-color`            | surface border                                                  | Line colour before a resolved step. Set it when the line vanishes on a card surface. |
| `--et-progress-step-connector-complete-color`   | theme ink                                                       | Line colour after a resolved step.                                                   |
| `--et-progress-step-current-marker-background`  | surface background                                              | Fill of the `current` marker.                                                        |
| `--et-progress-step-current-dot-size`           | `0px`                                                           | Diameter of a dot centred in the `current` marker. `0px` draws none.                 |
| `--et-progress-step-current-dot-color`          | theme ink                                                       | Colour of that dot.                                                                  |
| `--et-progress-step-current-marker-content`     | step number                                                     | Set to `''` to hide the number so the dot stands alone.                              |
| `--et-progress-step-upcoming-marker-background` | surface background                                              | Fill of the `upcoming` marker.                                                       |
| `--et-progress-step-upcoming-marker-content`    | step number                                                     | Set to `''` for an empty ring on `upcoming` steps.                                   |
| `--et-progress-step-upcoming-label-font-weight` | inherited                                                       | Label weight of `upcoming` steps.                                                    |
| `--et-progress-step-complete-label-font-weight` | `600` for `success`/`warning`/`error`, inherited for `complete` | Label weight of resolved steps.                                                      |
| `--et-progress-step-description-line-height`    | inherited                                                       | Line height of `[etProgressStepDescription]`.                                        |

A filled marker with a dot for the current step:

```css
et-progress-steps {
  --et-progress-step-current-marker-background: var(--et-tone-fill);
  --et-progress-step-current-dot-size: 8px;
  --et-progress-step-current-dot-color: var(--et-tone-on-fill);
  --et-progress-step-current-marker-content: '';
}
```

The `[etProgressStepMarker]` directive replaces the marker content entirely, so the content tokens no longer apply to a step that uses it.

`--et-progress-step-marker-ring-color` has no default: unset, each marker's ring keeps its state colour
(surface border when `upcoming`, the theme ink otherwise). Set it on one step, or scope it with
`.et-progress-step[data-state='upcoming']`, to colour only some rings.

`current`/`complete` markers and the connector after a resolved step read
from the ambient [color theme](/core/theming) (`--et-tone-fill` /
`--et-tone-on-fill`) - scope one with `[etProvideColor]` the same way any other
component in this library picks up an accent. `upcoming` markers and the base connector use the
neutral surface border/text tokens instead, so an unthemed step never reads as colored.

The three outcome states provide their own color scope on the step, so those same tokens resolve to
the semantic theme rather than the ambient one - there is no separate set of error/warning/success
variables to override. Their labels use `--et-tone-text`, the tint meant for text rather
than for a fill.
