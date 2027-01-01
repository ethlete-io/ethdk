# Forms

Signal-forms-native form controls plus the shared field chrome (labels, hints,
errors, affixes) that wires accessibility for you. This page covers the pieces
every control shares - the field shell, importing, validation, bulk editing and
theming. Each control family has its own guide:

| Guide                                              | Controls                                                                     |
| -------------------------------------------------- | ---------------------------------------------------------------------------- |
| [Text inputs](/components/text-inputs)             | text field, number, password, textarea, color, masked input, OTP, tag, phone |
| [Date & time inputs](/components/date-time-inputs) | date, date range, time, time range, date-time, date-time range, duration     |
| [Choice & rating](/components/choice-inputs)       | checkbox, switch, radio / checkbox / segmented selection lists, rating       |
| [Select](/components/select)                       | single/multi dropdown, searchable combobox, custom values                    |
| [Cascader](/components/cascader)                   | hierarchical multi-level select                                              |
| [Slider](/components/slider)                       | single-value and range sliders                                               |
| [Rich text editor](/components/rich-text-editor)   | Markdown-valued content editor                                               |
| [Dropzone](/components/dropzone)                   | file uploads                                                                 |

::: info Signal forms only
These controls implement Angular's [signal forms](https://angular.dev/guide/forms)
contracts (`FormValueControl` / `FormCheckboxControl`) and bind via `[formField]`
from `@angular/forms/signals`. There is no `ngModel`/`ControlValueAccessor` layer -
the classic stack lives only in the legacy `@ethlete/cdk`. Two-way `[(value)]`
/ `[(checked)]` also works for simple cases. `et-checkbox` and `et-switch` implement
`FormCheckboxControl` (`[formField]` binds `checked`); every other control, including
`et-radio-group` and `et-segmented-button-group`, implements `FormValueControl`
(`[formField]` binds `value`). Moving an app over is covered in
[Coming from reactive forms](#coming-from-reactive-forms).
:::

```ts
private formModel = signal({ email: '' });

protected demoForm = form(this.formModel, (s) => {
  required(s.email, { message: 'Email is required' });
});
```

## Importing

Each control family ships its own imports array - combine the field shell with
the controls you use. The field-shell array is shared by every text-based
control:

| Array                           | Contains                                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------- |
| `FORM_IMPORTS`                  | `[etForm]` - the `<form>` element's [submission wiring](#submitting)                    |
| `FORM_FIELD_IMPORTS`            | `et-form-field`, `et-label`, `et-hint`, `et-counter`, `etInputPrefix` / `etInputSuffix` |
| `INPUT_IMPORTS`                 | `et-input`                                                                              |
| `NUMBER_INPUT_IMPORTS`          | `et-number-input`                                                                       |
| `PASSWORD_INPUT_IMPORTS`        | `et-password-input`                                                                     |
| `TEXTAREA_IMPORTS`              | `et-textarea`                                                                           |
| `COLOR_INPUT_IMPORTS`           | `et-color-input`                                                                        |
| `MASKED_INPUT_IMPORTS`          | `etInputMask` (layers onto `et-input`)                                                  |
| `CHECKBOX_IMPORTS`              | `et-checkbox`                                                                           |
| `SWITCH_IMPORTS`                | `et-switch`                                                                             |
| `CHOICE_FIELD_IMPORTS`          | `et-choice-field` + label/hint chrome                                                   |
| `RATING_IMPORTS`                | `et-rating`                                                                             |
| `CHECKBOX_GROUP_IMPORTS`        | `et-checkbox-group`, `et-checkbox-option`, `et-checkbox-group-select-all`               |
| `RADIO_GROUP_IMPORTS`           | `et-radio-group`, `et-radio`                                                            |
| `SEGMENTED_BUTTON_IMPORTS`      | `et-segmented-button-group`, `et-segmented-button`                                      |
| `SELECTION_LIST_IMPORTS`        | the headless engine: `etSelectionList`, `etSelectionOption`, `etSelectionListControl`   |
| `DESCRIPTION_IMPORTS`           | `et-description`                                                                        |
| `OTP_INPUT_IMPORTS`             | `et-otp-input`                                                                          |
| `TAG_INPUT_IMPORTS`             | `et-tag-input`                                                                          |
| `PHONE_INPUT_IMPORTS`           | `et-phone-input`                                                                        |
| `DATE_INPUT_IMPORTS`            | `et-date-input`                                                                         |
| `DATE_RANGE_INPUT_IMPORTS`      | `et-date-range-input`                                                                   |
| `TIME_INPUT_IMPORTS`            | `et-time-input`                                                                         |
| `TIME_RANGE_INPUT_IMPORTS`      | `et-time-range-input`                                                                   |
| `DATE_TIME_INPUT_IMPORTS`       | `et-date-time-input`                                                                    |
| `DATE_TIME_RANGE_INPUT_IMPORTS` | `et-date-time-range-input`                                                              |
| `DURATION_INPUT_IMPORTS`        | `et-duration-input`                                                                     |

```ts
import { FORM_FIELD_IMPORTS, INPUT_IMPORTS } from '@ethlete/components';
```

The select, cascader, slider, rich-text-editor and dropzone imports live in their
own guides.

## The field shell

`et-form-field` renders the shell for the text-based controls (label, prefix/suffix
affixes via `etInputPrefix` / `etInputSuffix`, hint/error support region); the
control registers itself into it via DI - no manual wiring. The shell also draws the frame: an
`et-input` (or number, password, phone, tag, textarea, colour input) outside `et-form-field` has no frame.

```html
<et-form-field appearance="box" labelMode="floating-inside">
  <et-label>Email</et-label>
  <span etInputPrefix>@</span>
  <et-input [formField]="demoForm.email" type="email" placeholder="you@example.com" />
  <et-hint>We never share your email.</et-hint>
</et-form-field>
```

@example forms/form-field-affixes 320px

An affix takes a text glyph or an [`[etIcon]`](/components/icon#inside-sdk-components-the-size-is-already-set) -
the shell sizes a directly-projected icon via `--et-form-field-affix-icon-size` (`16px`), so no
size class is needed. A prefix without an `svg` or icon element counts as text and sits closer to the value.

### One suffix stack

A control's own in-field affordances - the date/time clear button and picker trigger, the phone
input's clear button, the password reveal toggle - render in the same suffix box as your
`etInputSuffix`, in a fixed order:

| Position | What                                                          |
| -------- | ------------------------------------------------------------- |
| 1        | the control's own affordances (clear, picker trigger, reveal) |
| 2        | your `[etInputSuffix]`                                        |
| 3        | the field's busy spinner                                      |

So a busy field never displaces a clear button, and your suffix never lands between a field and the
button that clears it. Spacing is `--et-form-field-control-affix-gap` - the same token
the shell uses between the affixes and the control, so it tracks `size` (6/8/10px for `sm`/`md`/`lg`).

Projected affix content and the spinner render at `0.78` opacity so they recede; a control's own
affordances render at full strength, because they are controls rather than decoration.

A custom field chrome built on `etFormField` renders these affordances itself, from the directive's
`controlSuffixTemplate` signal:

```html
<ng-container [ngTemplateOutlet]="field.controlSuffixTemplate()" />
```

#### The transient ones take no space

The clear button and the busy spinner come and go while the reader is working in the field, so they
claim no column of their own: the suffix leaves the flex line by exactly what they add, and they sit
over the value's tail, which the control slot fades out with an alpha mask over the same short strip.
A mask rather than a ramp painted in a background colour, because a `transparent` fill shows whatever
you painted behind the field - not necessarily the surface scope's background. The control area keeps
its width whether the affordances are there or not - a long value never re-ellipsises, and nothing
shifts under the pointer when a value makes the clear button appear.

The clear button's icon stays at the affix icon size, but its hit area is 24px square (44px on a
`pointer: coarse` device), reaching halfway into the gap to a neighbouring picker trigger. Hover and
press tint a round backdrop behind the icon.

Persistent affordances - a picker trigger, a reveal toggle, your `[etInputSuffix]` - stay in the flow
and keep their space, because they never appear or disappear mid-edit.

A caret still has to stay visible, so the control's own box stops short of that strip **while it has
focus**: the end of a long value keeps its own room for as long as it is being edited, and since the
text is start-aligned nothing moves - only the tail that was already fading out is cut. On blur the
box widens again and the value runs its full length behind the fade.

Alignment is the exception. A value set to `textAlign="end"` or `"center"` (on `et-input` /
`et-number-input`) would land under the affordance from the first frame, not just when it overflows,
and its tail is the part that carries the meaning - the least significant digits of a number. Those
controls keep the room reserved whether or not they have focus.

::: warning Renamed in this release
The clear button and picker trigger used to be per-control classes inside the control's own element.
They are now one shared pair in the field's suffix slot - restyle against the new names:

| Was                                                                                                                                           | Now                        |
| --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `.et-date-input-clear`, `.et-date-time-input-clear`, `.et-date-range-input-clear`, `.et-time-input-clear`, `.et-phone-input-clear`            | `.et-input-clear`          |
| `.et-date-input-picker-trigger`, `.et-date-time-input-picker-trigger`, `.et-date-range-input-picker-trigger`, `.et-time-input-picker-trigger` | `.et-input-picker-trigger` |

`.et-password-input-reveal` keeps its name. A selector that reached these through the control
(`et-date-input .et-date-input-clear`) no longer matches - target them under
`.et-form-field-suffix`, or by class alone.
:::

<a id="field-shell-variants"></a>

Field shell variants (as `data-*`-reflected inputs on `et-form-field`):

| Input           | Values                                                            | Default         |
| --------------- | ----------------------------------------------------------------- | --------------- |
| `appearance`    | `'box' \| 'underline'`                                            | `'box'`         |
| `fill`          | `'transparent' \| 'filled' \| 'sunken'`                           | `'transparent'` |
| `labelMode`     | `'static' \| 'inline' \| 'floating-inside' \| 'floating-outside'` | `'static'`      |
| `size`          | `'sm' \| 'md' \| 'lg'`                                            | `'md'`          |
| `variant`       | `'default' \| 'ghost'`                                            | `'default'`     |
| `labelPosition` | `'top' \| 'start'`                                                | `'top'`         |

`variant="ghost"` draws no border at rest or on hover; the focus ring still shows.

`labelPosition="start"` moves the label out of the control frame to its start, vertically
centred, and the control takes the remaining width. It replaces `labelMode` with a static label
(floating and inline labels do not apply), and hints and errors stay under the control. It only
applies to text-field controls such as `et-input` and `et-select`.

In `floating-inside` and `floating-outside`, the placeholder stays hidden until the label floats. A field without an `<et-label>` has nothing to float, so its placeholder stays visible.

The label column and the control column are `auto` and `minmax(0, 1fr)`. Set
`--et-form-field-label-column: 1fr` and `--et-form-field-control-column: auto` to give the free
space to the label instead. `--et-form-field-label-gap` (default `12px`) sets the space between them.

```html
<et-form-field labelPosition="start">
  <et-label>Name</et-label>
  <input [formField]="demoForm.name" etInput />
</et-form-field>
```

To change these defaults for a whole app or a subtree, call `provideFormFieldDefaults()` in its
providers. An input set on a field still wins:

```ts
bootstrapApplication(AppComponent, {
  providers: [provideFormFieldDefaults({ labelMode: 'floating-inside', fill: 'filled' })],
});
```

The `size` default also applies to `et-choice-field`, `et-checkbox-group`, `et-radio-group` and
`et-segmented-button-group`. The call is partial: what you leave out or set to `undefined` keeps the built-in default. A
nested `provideFormFieldDefaults()` replaces the outer one, so it does not inherit the outer values.

`appearance: 'underline'` is the compact one: it has no box to fill, so its frame is
content-height and the rule sits right under the value (`sm` renders at 27px vs 42px for
`box`). That density also means a smaller tap target - prefer `box`/`filled`, or a larger
`size`, where touch matters more than compactness.

A box field's minimum height is 32px, 50px and 58px for `sm`, `md` and `lg`. To change one size app-wide, set
`--et-form-field-control-min-height-sm`, `-md` or `-lg` in a scope above the fields; an underline field
keeps its content height:

```css
:root {
  --et-form-field-control-min-height-lg: 62px;
}
```

Put the `hidden` attribute on an
`et-label` to drop it from the layout: the static label then reserves no height above the field.

`fill: 'filled'` paints the surface one elevation above the field's parent behind the control and
raises the surface elevation for its contents. `fill: 'sunken'` paints the surface one elevation
below, so the field reads as recessed into the page. It needs a surface theme of the same `type` at
that elevation (e.g. `elevation: -1` under a page at `0`); without one the field paints the parent
surface. A `transparent` field stays flush with its parent surface. An overlay anchored inside a field (the select panel, the
date picker, the rich text editor's autocomplete) stacks on the surface around the field,
so it paints the same elevation whatever the field's `fill`.

The hover treatment belongs to the **frame and the label** - the two boxes that
activate the control - not to the whole field. The field's box also spans the
label band, the gap and the hint/counter row, so a pointer resting next to the
counter leaves the frame at rest.

A text field's frame sits near 3:1 against its surface at rest, in light and dark
(a mix of the surface text colour into its background), and keeps at least 3:1 in
error. Hover draws it in the label's hover colour (`-label-active-color`, the surface text
colour), the same rule every form control follows. An OTP input's segments use the same rest and
hover colours. Focus keeps the 1px border and turns it
the theme colour (the error theme's ink while erroring); hover leaves it alone,
and there is no halo. The placeholder keeps 4.5:1 and stays lighter than the value.

Every value control distinguishes **read-only** from **disabled**: a read-only
control (from a `readonly(...)` schema) keeps its normal box and stays focusable
but drops every interactive affordance - no hover change, full-contrast value - so
it reads as view-only content; **disabled** stays dimmed. A read-only text field
draws a quiet solid frame in the surface border colour over a faint tinted fill,
and on focus draws a 2px frame in the surface text colour, so keyboard focus stays
visible while the value is selected or copied. A read-only number input draws no
stepper. Set
`--et-form-field-control-border-color-readonly` to change its frame colour. The choice
controls use `et-choice-field` instead of `et-form-field` - see
[Choice & rating](/components/choice-inputs).

The mouse cursor follows the same split, across every control:

| State     | Cursor             | What it says                                             |
| --------- | ------------------ | -------------------------------------------------------- |
| Enabled   | `text` / `pointer` | Type here, or open this picker                           |
| Read-only | `default`          | Nothing to do here - the value is content, not a control |
| Disabled  | `not-allowed`      | There is a control here and it is switched off           |

So a read-only field never shows `not-allowed`: it is view-only, not broken. That
includes the affordances a control puts in its suffix - the picker trigger, the
clear button, the select and cascader arrows - which stay visible and legible but
stop answering a hover.

The Storybook story **Components / Forms / Control States** renders every control
in all four states side by side (default, read-only, disabled, mixed); its
**Focus walk** story is the same set with a live readout of what holds focus.

### Character counter

Project an `<et-counter />` to get an `x / N` count at the inline-end of the support region. It takes its limit from the bound field's `maxLength()` - signal forms binds the schema limit into the control, so you don't repeat it:

```ts
const bioForm = form(model, (s) => {
  maxLength(s.bio, 180, { message: 'Keep the bio under 180 characters' });
});
```

```html
<et-form-field>
  <et-label>Bio</et-label>
  <et-textarea [formField]="bioForm.bio" />
  <et-hint>Shown on your profile.</et-hint>
  <et-counter />
</et-form-field>
```

@example forms/form-field-counter 360px

| Input      | Type                         | Notes                                                                                                            |
| ---------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `max`      | `number \| undefined`        | Wins over the schema's `maxLength()`. Use it for an unvalidated or softer limit. A static `max="100"` works too. |
| `lengthOf` | `(value: unknown) => number` | How the value is measured. Defaults to string length / array & set size / stringified length.                    |

From 90% of the limit on, the counter announces the remaining count through a polite live region. The three messages are `counterRemaining`, `counterLimitReached` and `counterOverLimit` in [`FORM_FIELD_LABELS`](/components/localization) - localize them with `provideFormFieldLabels({ … })`, or word them as tags for an `et-tag-input`.

The counter is **persistent** - unlike the hint, it does not swap out when an error appears, so a reader who just crossed the limit sees the message and the count that caused it together. Past the limit it takes `data-over-limit` and the [semantic error color](/core/theming).

"Past the limit" is the control's own `maxLength` validation error, not a second length check, so the count can never turn red while the field reports itself valid. An explicit `[max]` has no validator behind it and is compared against `lengthOf` directly.

While the control is [mixed](/components/mixed-state), the counter shows `0` and never turns red or announces anything, so the hidden raw value's length does not leak. The field's validation still sees that value.

Because the default `lengthOf` counts array elements, the same element counts tags in an `et-tag-input`. By default the controls do **not** forward `maxLength` to the native `maxlength` attribute: truncating typed input would stop the validator from ever reporting the violation the counter exists to make visible.

Set `enforceMaxLength` on an `et-input`, `et-password-input` or `et-textarea` when you want a hard stop instead: the browser then refuses typed and pasted characters past the limit. The limit is the schema's `maxLength()`, or `[maxLength]` on a control without `[formField]`. A longer value set from code is not cut and still reports its error. The number, color and phone inputs ignore `enforceMaxLength`, and so does an `et-input` with an active [`etInputMask`](/components/text-inputs#masked-input).

```html
<et-input [formField]="answerForm.answer" enforceMaxLength />
```

Counting is opt-in per control family: a control declaring a `maxLength` input receives the schema limit. The controls built on the shared text-field base (`et-input`, `et-number-input`, `et-password-input`, `et-color-input`, `et-textarea`), `et-tag-input`, and the multi `et-select` and `et-cascader` (which count their selected values) do; others fall back to an explicit `[max]`.

### Busy state

While an async validator is in flight for the bound field, the field sets `aria-busy` - no wiring
needed, for the same reason the counter needs none. It shows no spinner for it: a check that runs on
every keystroke would keep one blinking next to the text being typed.

```html
<!-- aria-busy while the handle is being checked, no spinner -->
<et-input [formField]="handleForm.handle" />
```

Set `[busy]="true"` on `et-form-field` for work the form doesn't know about (a save, a lookup of your
own). That shows a small spinner after your own suffix, plus `aria-busy` - deliberately subtle: no
text, and nothing blocks.

The spinner appears ~200ms into the wait, stays for at least ~300ms once shown, and fades in and out
on opacity alone, so work that settles inside those 200ms never flashes one; `aria-busy` reports the
real state from the first moment, and [the spinner takes no space](#the-transient-ones-take-no-space)
when it does arrive. The same treatment
runs across the library - the [select](/components/select#how-a-wait-is-reported) and
[cascader](/components/cascader) panels, the [menu](/components/menu)'s search spinner, the
[table](/components/table)'s busy bar - and `signalDeferredLoading` from
[`@ethlete/core`](/core/signal-utils#deferred-loading) is what your own components can use for it.

### How a field panel closes

The controls that open a panel from the field share one set of close rules: the
[select](/components/select), the [cascader](/components/cascader), the
[date and time pickers](/components/date-time-inputs) and the
[color input](/components/text-inputs#color-input). A panel closes on <kbd>Escape</kbd>, on a
pointer down outside the panel and the field, and as soon as focus lands on an element outside
both. A <kbd>Tab</kbd> past the panel's last control - or a <kbd>Shift</kbd>+<kbd>Tab</kbd>
before its first - closes it too, even when the field is the page's last tab stop and focus lands
nowhere; focus stays where it went. An <kbd>Escape</kbd> close hands focus back to the field
instead.

These panels are not modal, so nothing traps <kbd>Tab</kbd> inside them. A pointer down or a
focus move into a popover the panel itself opened - a nested select, a menu, a tooltip - does
not count as outside. A press inside the panel that hits no control - its padding, a heading,
a disabled button - leaves the panel open and the focus where it is.

A control of your own gets the same rules from `createAnchoredPanelController`. Hand it the open
model, the surface template and the anchor; it renders the template in the pane with a `close`
function in its context, next to anything `context` returns:

```ts
overlayRef = signal<AnchoredPanelOverlayRef | null>(null);

panel = createAnchoredPanelController({
  canOpen: computed(() => !this.disabled()),
  open: this.open,
  overlayRef: this.overlayRef,
  surface: computed(() => ({ templateRef: this.surfaceRef() })),
  anchor: () => this.anchor().nativeElement,
  context: () => ({ current: this.value() }),
  config: ({ origin }) => ({
    mode: 'non-modal',
    closeOnOutsidePointer: false,
    origin,
    strategies: anchoredOverlayStrategy({ placement: 'bottom-start' }),
  }),
});
```

## Mixed values (bulk editing)

When one form edits several records whose values disagree, every value control
implements the SDK-wide [mixed state contract](/components/mixed-state): set
`[(mixed)]="true"` and the control masks its hidden raw value (nothing reads as
selected, the field renders empty) and exposes `data-mixed` for styling; the
first user commit **replaces** the value and resolves `mixed` to `false`. It is
explicitly controlled - external value writes never resolve it, so set it back to
`false` yourself once external data establishes one value. See the shared guide
for the full contract, wiring recipe, and per-control presentation table.

- **Text-slot controls take a `mixedLabel`** (unset → [`FORM_FIELD_LABELS.mixed`](/components/localization), `'Mixed'`) shown in place
  of the value while mixed: `et-input`, `et-number-input`, `et-password-input`,
  `et-textarea` (placeholder), `et-color-input`, `et-tag-input`,
  `et-phone-input`, and the date/time family (`et-date-input`,
  `et-date-range-input`, `et-time-input`, `et-time-range-input`,
  `et-date-time-input`, `et-date-time-range-input`, `et-duration-input`).
- **Controls without a text slot** express it through ARIA/visual masking only -
  no `mixedLabel`: `et-rating` (`aria-valuetext`), and the selection groups
  `et-radio-group`, `et-checkbox-group`, `et-segmented-button-group` (nothing
  `aria-checked`).
- **Boundaries.** `et-checkbox` and `et-switch` carry this concept as their
  platform-named `indeterminate` input rather than `mixed` - both render a
  first-class indeterminate state. `et-checkbox` reflects it as
  `aria-checked="mixed"`, so it is announced; `et-switch` shows it visually
  (thumb parked mid-track, dashed accent) but keeps `aria-checked` boolean, since
  `role="switch"` has no `"mixed"` in ARIA - reach for `et-checkbox` when the
  state itself must reach assistive tech. `et-otp-input` and the rich text
  editors are not bulk-edit fields.

Each control's `Mixed` Storybook story (under its `Components/Forms/…` entry)
demonstrates the masking and the first-commit-replaces behavior.

## Validation & accessibility

The field chrome handles error display and aria wiring uniformly:

- Errors show once a control is **touched and invalid** - by a blur, or by
  anything that marks the field touched programmatically, which is what a
  [submit attempt](#submitting) does to the whole tree. Each signal-forms
  `ValidationError` renders as an `et-form-error` in the support region
  (`aria-live="polite"`), replacing the hint with an animated transition. While
  erroring, the field forces the app's error color theme (the theme registered
  with `type: 'error'`). A text field's border (in the theme's full tone, not a
  faded one) and label, a checkbox's box, a dropzone's border and a switch's
  track switch to that theme and keep their rest, hover and focus states, so
  each state stays visible while the field shows an error. On hover, the borders, box and track
  use the theme's hover tone (`--et-tone-fill-hover`) in light and its
  active ink tone (`--et-tone-text-active`) in dark, a step stronger
  than the rest tone on either surface.
- Only a message that appears after the field first lays out animates in. A
  hint, warning or error that is there from the first render - also in a field
  mounted hidden and revealed later, or one shown again when its tab panel is
  selected - shows in place in its first frame, without the transition and
  without pushing the content below it.
- Every control emits a `touch` output whenever it marks itself touched - signal
  forms listens to it, so the bound field's `touched()` follows the user leaving
  the control. Outside signal forms, `[(touched)]` still works.
- A **parse error** (unparseable typed text in the date/time/date-time/duration
  inputs) is surfaced the same way once touched: its `parseErrorMessage` renders
  as an error, with matching `aria-invalid` and `aria-describedby` - no more
  silent invalid state.
- `aria-describedby` on the control automatically points at the active error
  (else a [warning](#warnings-valid-but-worth-a-look), else the hint),
  `aria-labelledby` at the `et-label`; the label renders a `*` marker when the
  control is `required`, in the theme's ink tone (the error ink while erroring).
  The same marker shows on every form field, checkboxes and radios included.
- An `et-description` projected into `et-form-field` renders between the control
  and the support row, indented to the label and value, and the control's `aria-describedby` names it ahead of the
  error, warning or hint.
- The `et-label` is **optional**, but every control needs an accessible name.
  When you omit the label, give the control its own `aria-label` or
  `aria-labelledby`. Every control forwards both onto the element that carries
  its role - the native input, the trigger, the editable, the group - and a
  consumer `aria-labelledby` overrides the projected label. A placeholder is
  **not** an accessible name. Without a label, the
  layout no longer reserves the label band in `static` / `floating-outside`
  modes.
- Selection groups use correct roles for their mode: a single-select group is a
  `radiogroup` of `radio`s; a multi-select checkbox group is a `role="group"` of
  `role="checkbox"` items (and the tri-state select-all is a `checkbox`, not an
  `option`).
- Remove a schema-`hidden` field (signal-forms `hidden`) with `@if (!form.x().hidden())`.
  If a hidden field stays rendered, `et-form-field` sets `display: none` on it as a
  fallback, and Angular logs `NG01916` in dev mode. The controls that host their own
  field (`et-slider`, `et-range-slider`, `et-rating`, `et-otp-input`, `et-dropzone`) and
  `et-choice-field` and the selection groups do the same on themselves. Every form control also
  takes a plain `hidden` input for a control that is not bound to signal forms.
- Dev mode throws an actionable error if an `et-form-field` contains no control
  ([`ET2200`](/components/error-codes#form-field-et22xx)) or a control with no
  accessible name - no `et-label` and no `aria-label`/`aria-labelledby`
  ([`ET2201`](/components/error-codes#form-field-et22xx)).

### Warnings: valid, but worth a look

Validity is binary, and some values are neither. A password that meets every rule
yet appears in a leak list, a date far enough out to be a likely typo, a quantity
above what you normally stock: all accepted, all worth a sentence under the field.
That sentence is a **warning** - a `warn()` rule in the schema, next to the
validators:

```ts
import { warn } from '@ethlete/components';

form(model, (s) => {
  required(s.password);
  minLength(s.password, 8);

  warn(s.password, ({ value }) => (isLeaked(value()) ? 'This password appears in a known leak.' : null));
  warn(s.quantity, ({ value }) =>
    value() > stock() ? { kind: 'aboveStock', message: 'More than we usually have in stock.' } : null,
  );
});
```

@example forms/form-field-warning 420px

A `warn()` callback runs like a validator's - same `FieldContext`, so it can read
the value, the field's state, or any signal outside the form - but its result never
reaches validity. Return `null` for no warning, a string (which becomes
`kind: 'etWarning'`), a `{ kind, message }` object, or an array of either;
several `warn()` rules on one field concatenate.

What the field does with them:

| Aspect         | Behavior                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------ |
| Validity       | Untouched. The field stays valid, `submit()` proceeds, `aria-invalid` stays `false`                                |
| Display        | Immediately, without waiting for `touched` - a warning is about the value, not about the user not having filled it |
| The error slot | An error wins outright: while one shows, the warning is hidden and returns once the error is fixed                 |
| The hint       | A warning replaces it, with the same animated swap the error uses                                                  |
| Color          | The app's `type: 'warning'` theme, on the message only - the control frame keeps its normal border                 |
| Announcement   | `aria-live="polite"`, and `aria-describedby` points at it while it is the visible message                          |

The app only needs a `type: 'warning'` color theme registered if something
actually warns - the theme is resolved on first render of a warning, not on field
creation.

Controls that render their own support region (`et-slider`, `et-rating`,
`et-otp-input`, the selection groups, `et-dropzone`, `et-choice-field`) show
warnings in the same place, from the same rule.

A control that is **not** bound to a signal-forms field has no schema to carry a
`warn()` rule, so it takes its advisories directly - `[warnings]` accepts the same
shapes a `warn()` rule may return, and the field shows them the same way. Every form control
takes it (an `et-choice-field` shows what its `et-checkbox` or `et-switch` carries):

```html
<et-form-field>
  <et-label>Color</et-label>
  <et-input [(value)]="hex" [warnings]="converted() ? 'Converted to hex.' : null" />
</et-form-field>
```

Warning texts localize like error texts, through their own resolver keyed by
`kind`:

```ts
import { provideFormWarningMessageResolver } from '@ethlete/components';

provideFormWarningMessageResolver((warning) => (warning.kind === 'aboveStock' ? t('stock.above') : null));
```

### Validators the library ships

Signal forms bring their own (`required`, `min`, `pattern`, …); these fill gaps where a control
documents a value format that nothing was actually checking. Add them to a `form()` schema like any
other validator.

| Validator                                      | From                       | Reports unless the value is                                                                          |
| ---------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------- |
| `hexColor(path, options?)`                     | `et-color-input`           | a hex color - strict `#rrggbb` by default                                                            |
| `rgbColor(path, options?)`                     | `et-color-input`           | a functional `rgb()` color, comma or space form, channels in 0-255                                   |
| `colorContrast(path, { against, … })`          | `et-color-input`           | far enough from another color to be readable on it                                                   |
| `requiredLanguages(path, { codes, message? })` | the multi-language RTE     | non-empty for every listed language code                                                             |
| `dateRangeOrder(path, options?)`               | `et-date-range-input`      | a range whose start is not after its end                                                             |
| `dateTimeRangeOrder(path, options?)`           | `et-date-time-range-input` | a range whose start is not after its end, to the millisecond                                         |
| `timeRangeOrder(path, options?)`               | `et-time-range-input`      | a range whose start time is not after its end time; `allowOvernight` accepts a range across midnight |
| `dateRangeBounds(path, { min?, max?, … })`     | `et-date-range-input`      | a range whose ends both lie within `min`/`max`, in whole days                                        |
| `dateTimeRangeBounds(path, { min?, max?, … })` | `et-date-time-range-input` | a range whose ends both lie within `min`/`max`, to the millisecond                                   |
| `dateBounds(path, { min?, max?, … })`          | `et-date-input`            | a date within `min`/`max`, in whole days                                                             |
| `dateTimeBounds(path, { min?, max?, … })`      | `et-date-time-input`       | a date-time within `min`/`max`, to the millisecond                                                   |
| `timeBounds(path, { min?, max?, … })`          | `et-time-input`            | a time of day within `min`/`max`, across midnight if `min > max`                                     |
| `timeRangeBounds(path, { min?, max?, … })`     | `et-time-range-input`      | a range whose ends both lie within the `min`/`max` time of day                                       |

```ts
import { hexColor, rgbColor } from '@ethlete/components';

form(model, (s) => {
  hexColor(s.brandColor);
  hexColor(s.overlayTint, { allowShorthand: true, allowAlpha: true });
  rgbColor(s.legacyTint, { allowAlpha: true });
});
```

`et-color-input`'s own picker can only ever produce `#rrggbb`, so `hexColor` is not there to police
the picker - it guards the value's contract when it arrives from somewhere else (an API response, a
`patchValue`, a pasted string). `allowShorthand` additionally accepts `#rgb`, `allowAlpha`
additionally accepts `#rrggbbaa`, and both together also accept `#rgba`.

All of them **pass on an empty or `null` value** - emptiness is `required`'s job, and doubling it up
would report two errors for one blank field. Each takes a `message` to override the generated text,
and reports its own `kind` (`'hexColor'`, `'rgbColor'`, `'colorContrast'`) so a
[custom error resolver](#custom-error-messages) can translate it.

### Color contrast, across two fields

`colorContrast` is the one rule here that reads a second field. Point `against` at another path in
the same `form()` and the two need no wiring beyond that - the field context resolves it, and either
field changing re-measures:

```ts
import { colorContrast, WCAG_CONTRAST_RATIOS } from '@ethlete/components';

form(model, (s) => {
  colorContrast(s.textColor, { against: s.background });
  colorContrast(s.accent, { against: s.background, min: WCAG_CONTRAST_RATIOS.nonText, severity: 'warning' });
});
```

@example forms/color-input-contrast 640px

| Option     | Default | What it does                                                                                                                       |
| ---------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `against`  | -       | Another color field's path, or a fixed color string (`'#ffffff'`) when the other side is not editable                              |
| `min`      | `4.5`   | The ratio to reach, as the `n` in `n:1`. A function instead of a number lets it follow another field - signal forms' `min()` shape |
| `severity` | `error` | `'error'` blocks `submit()`; `'warning'` reports through [`warn()`](#warnings-valid-but-worth-a-look) and leaves the field valid   |
| `message`  | -       | Replaces the generated "Contrast is 3.45:1, needs at least 4.5:1"                                                                  |

`WCAG_CONTRAST_RATIOS` names the thresholds so a call site doesn't repeat the numbers: `aaNormal`
(4.5), `aaLarge` (3), `aaaNormal` (7), `aaaLarge` (4.5) and `nonText` (3, for icons, control borders
and focus rings). Pass a function for `min` when the requirement is itself a form value - a "large
text" switch relaxing 4.5 to 3:

```ts
colorContrast(s.textColor, {
  against: s.background,
  min: ({ valueOf }) => (valueOf(s.largeText) ? WCAG_CONTRAST_RATIOS.aaLarge : WCAG_CONTRAST_RATIOS.aaNormal),
});
```

Reach for `severity: 'warning'` when the color is a brand decision rather than a rule - the demo
above uses it for the accent, so it shows the moment the value is bad rather than waiting for the
field to be touched, and never stops the form submitting.

The same math is exported on its own for anything outside a form - a live preview, a palette
generator, a test:

```ts
import { getColorContrastRatio } from '@ethlete/components';

getColorContrastRatio('#767676', '#ffffff'); // 4.54
getColorContrastRatio('nope', '#ffffff'); // null
```

It reads hex (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`) and functional `rgb()`/`rgba()` in either
form, and returns `null` when either color is blank or unparseable - which is also when the validator
passes, so a malformed value is `hexColor`'s error to report, not two errors at once. **Alpha is
ignored**: compositing a translucent color needs a backdrop neither the helper nor the validator is
given, so both measure the colors at full opacity.

### Range validators {#range-validators}

The three range controls never reorder or clamp their two ends, and their `minDate`/`maxDate`
(`minTime`/`maxTime`) only shape the picker, so a typed, pasted or patched value can be out of order
or out of bounds. These five validators close that gap on the range path itself, so the error shows
in the control's single error area:

```ts
import {
  dateRangeBounds,
  dateRangeOrder,
  dateTimeRangeBounds,
  dateTimeRangeOrder,
  timeRangeOrder,
} from '@ethlete/components';

form(model, (s) => {
  dateRangeOrder(s.stay);
  dateRangeBounds(s.stay, { min: new Date() });
  dateTimeRangeOrder(s.slot, { strict: true });
  dateTimeRangeBounds(s.slot, { min: () => new Date() });
  timeRangeOrder(s.openingHours);
});
```

| Option        | On                              | Default                      | What it does                                                                                                          |
| ------------- | ------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `valueFormat` | all                             | the matching control's token | `DATE_FORMAT`, `DATE_TIME_FORMAT` or `TIME_FORMAT` - pass the control's `valueFormat` when it names another           |
| `strict`      | the orders                      | `false`                      | Also fail while both ends are equal                                                                                   |
| `min` / `max` | the bounds                      | -                            | A `Date`, or a function of the field context returning one (or `null` for no bound)                                   |
| `precision`   | `dateRangeBounds`, `dateBounds` | `'day'`                      | The unit ends and bounds are compared in - match the control's `precision`                                            |
| `timeZone`    | the date-time validators        | `provideDateTimeZone()` zone | The date-time control's `timeZone` - offset-less wire values are read in its wall clock, and the bound is named in it |
| `message`     | all                             | -                            | Replaces the generated text                                                                                           |

They parse both ends and compare the dates, not the strings, so two ISO values with different
offsets order correctly. An empty or unparseable end passes - `required()` on the child path and
the control's own parse error cover those. The kinds are `'rangeOrder'`, `'rangeMin'` and
`'rangeMax'`; the last two carry the bound as `min`/`max`. The generated text comes from the
`rangeOrder`, `rangeMin` and `rangeMax` keys of [`DATE_TIME_LABELS`](/components/localization),
with the bound formatted in the `DATE_LOCALE`; a [custom error resolver](#custom-error-messages)
can still format the error its own way.

`dateBounds` and `dateTimeBounds` are the single-value counterparts of the two range bounds: same options, same
`'rangeMin'`/`'rangeMax'` kinds and labels, applied to one date string.

### Server-side violations

`@ethlete/query` ships a bridge that maps an API error response's violation list
onto a signal form, so backend validation surfaces on the exact fields it belongs
to. Return `mapViolationsToFormErrors` from a `submit()` action - mapped
violations render in each field's error region like any other validation error,
and signal forms clears them automatically when the user edits the field:

```ts
import { submit } from '@angular/forms/signals';
import { executeUntilSettled, mapViolationsToFormErrors } from '@ethlete/query';

protected async save() {
  await submit(this.form, async (field) => {
    const snapshot = await executeUntilSettled(this.createUserQuery, { args: { body: field().value() } });
    const error = snapshot.error();

    if (!error) return;

    return mapViolationsToFormErrors({ fieldTree: field, error });
  });
}
```

Violation property paths (e.g. `items[2].name`) resolve against the form's field
tree; anything that doesn't match a field becomes a form-level error on the
submitted field, and a failure without violations degrades to a form-level error
built from the normalized message - a failed submit never disappears silently.
The mapping options (`rewritePath`, `onUnmappedViolation`) and accepted error
shapes are documented in the
[query error guide](/query/errors#mapping-violations-onto-signal-forms).

### Custom error messages

`et-form-error` shows, in order: the text a resolver returns, the error's own
`message`, then a built-in English default for the `required`, `min`, `max`,
`minLength`, `maxLength`, `pattern` and `email` kinds. Those defaults are the
`errorRequired`, `errorMin`, `errorMax`, `errorMinLength`, `errorMaxLength`,
`errorPattern` and `errorEmail` entries of
[`FORM_FIELD_LABELS`](/components/localization). The ones that carry a parameter are
functions of the error (`errorMin: (error) => 'Must be at least ' + error.min`), and
`provideFormFieldLabels({ errorRequired: 'Pflichtfeld' })` localizes them. Any
other kind without a message renders the `errorFallback` label ("This value is
invalid"; override it with `provideFormFieldLabels({ errorFallback: '...' })`), and
dev mode warns once per error `kind` when that happens. To centralize or override texts per kind, provide a
resolver - it sees every `ValidationError` (including the bridge's
`etServerViolation` kind) and returns the text to show, or `null` to fall back:

```ts
import { provideFormErrorMessageResolver } from '@ethlete/components';

provideFormErrorMessageResolver((error) => {
  switch (error.kind) {
    case 'required':
      return 'This field is required';
    case 'minLength':
      return 'Too short';
    default:
      return null;
  }
});
```

`provideFormErrorMessages` takes the same texts as a map per kind, and each function
receives the validator value typed for its kind (`min`: `{ min, actual }`, `max`,
`minlength` / `maxlength`: `{ requiredLength, actualLength }`, `minLength` /
`maxLength`, `pattern`, `required`, `email`, `etServerViolation`). Return `null` to
fall back to the default text; `otherwise` receives every kind outside the map.
`formErrorContext(error, 'min')` reads the same typed value inside any resolver.

```ts
provideFormErrorMessages({
  min: ({ min }) => `At least ${min}`,
  minlength: ({ requiredLength }) => `At least ${requiredLength} characters`,
  otherwise: (error) => (error.kind === 'taken' ? 'Already taken' : null),
});
```

## Submitting

`[etForm]` connects a `<form>` to the signal form it edits. It sets `novalidate`,
calls `preventDefault()` on the submit event, submits through the form's own
`submission.action`, and - when the attempt does not go through - scrolls the
first invalid field into view and focuses its control.

```ts
import { FORM_IMPORTS } from '@ethlete/components';

protected form = form(this.model, createUserSchema(), {
  submission: {
    action: async (field) => {
      const snapshot = await executeUntilSettled(this.createUserQuery, { args: { body: field().value() } });
      const error = snapshot.error();

      return error ? mapViolationsToFormErrors({ fieldTree: field, error }) : undefined;
    },
  },
});
```

```html
<form [etForm]="form" id="create-user">
  <et-form-field>
    <et-label>Email</et-label>
    <et-input [formField]="form.email" type="email" />
  </et-form-field>

  <button [loading]="form().submitting()" et-button type="submit">Create user</button>
</form>
```

Because the form declares what submitting means, the template needs no submit
handler and no `$event.preventDefault()`. A submit control outside the form
(a button in an `et-overlay-footer`, say) still reaches it through
`form="create-user"`.

The `Components/Forms/Submission` story in Storybook demonstrates the whole flow.

### Native reset buttons

A `<button type="reset">` does not change a signal form: every control keeps showing the value the
form holds. Call `form().reset(value)` to go back to a value. In a reactive form Angular resets the
`FormGroup`, and the controls show the result.

A text, password, number, masked, textarea, phone, OTP, date, time or duration field without a form or `value` binding resets like a native one: to its `value` attribute, or to empty. A range field without one resets to empty.

### Leave the submit button enabled

**Do not disable a submit button because the form is invalid.** Submitting marks
every field touched - which is exactly what makes the errors appear - and lands
the user on the first one. A disabled button says "no" without ever saying why,
and on a long form it says it from a screen where no error is visible.

| State                  | What to bind                                                                      |
| ---------------------- | --------------------------------------------------------------------------------- |
| Form invalid           | nothing - the button stays enabled and the submit attempt reports what is missing |
| Submission in flight   | `[loading]="form().submitting()"` (`submit()` also ignores a second attempt)      |
| Not submittable at all | `disabled` - a missing permission, options still loading, nothing edited yet      |

### Landing on the first error

`focusFirstInvalidField(field, options?)` is what `[etForm]` calls, and it is
exported for forms that submit through their own handler or want it in a
`submission.onInvalid` hook:

```ts
import { focusFirstInvalidField } from '@ethlete/components';

protected async save() {
  const success = await submit(this.form, async (field) => saveUser(field().value()));

  if (!success) {
    focusFirstInvalidField(this.form);
  }
}
```

"First" is the first invalid field in **DOM order**, not in field-tree order, and
fields that are not currently rendered - a collapsed section, another wizard step

- are skipped, so the target is always an error the user can see. The scroll
  target is the whole `et-form-field` (label and message included) rather than the
  bare control, and focus goes to the control itself. It returns `false` when no
  rendered field owns any of the errors, which is the case for a form-level error
  from [server-side violations](#server-side-violations).

| Option     | Default                                   | What it does                                   |
| ---------- | ----------------------------------------- | ---------------------------------------------- |
| `block`    | `'center'`                                | Where the field lands in its scroll container  |
| `behavior` | `'smooth'`, `'auto'` under reduced motion | Scroll behavior                                |
| `focus`    | `true`                                    | Whether to move focus into the field's control |

#### Focusing one control

Every control implements signal forms' optional `focus()`, so Angular's own
`field().focusBoundControl()` reaches the focusable element inside the wrapper -
the `<input>` in an `<et-input>`, the trigger of an `<et-select>`, the checked
option of a `<et-radio-group>`:

```ts
this.form.email().focusBoundControl();
```

It only focuses. Unlike clicking the field's label, it never toggles a checkbox,
opens a picker, or selects an option.

## Coming from reactive forms {#coming-from-reactive-forms}

Each control implements the signal-forms `FormValueControl` (or `FormCheckboxControl`)
contract: a `value` (or `checked`) model the `[formField]` directive reads and writes, plus
the field state - `disabled`, `readonly`, `required`, `invalid`, `touched` - as inputs. Signal
forms are the recommended path for new code. A `FormControl` still binds through Angular's
custom control mode - see [Reactive forms on `et-*` controls](#reactive-forms-on-et-controls).

A `@ethlete/cdk` text field on reactive forms:

```ts
import { InputImports } from '@ethlete/cdk';

@Component({ imports: [InputImports, ReactiveFormsModule] })
export class SignupComponent {
  email = new FormControl('', [Validators.required, Validators.email]);
}
```

```html
<et-input-field [formControl]="email">
  <et-label>E-mail</et-label>
  <et-email-input />
</et-input-field>
```

The same field with `@ethlete/components` and signal forms:

```ts
import { FORM_FIELD_IMPORTS, INPUT_IMPORTS } from '@ethlete/components';
import { email, form, FormField, required } from '@angular/forms/signals';

@Component({ imports: [FORM_FIELD_IMPORTS, INPUT_IMPORTS, FormField] })
export class SignupComponent {
  private model = signal({ email: '' });

  protected signupForm = form(this.model, (s) => {
    required(s.email, { message: 'Email is required' });
    email(s.email, { message: 'Enter a valid email' });
  });
}
```

```html
<et-form-field>
  <et-label>E-mail</et-label>
  <et-input [formField]="signupForm.email" type="email" />
</et-form-field>
```

What moves:

- The binding sits on the control, not on the field wrapper: `[formField]` goes on
  `et-input`, and `et-form-field` picks the control up from its content.
- Validators move from the `FormControl` constructor into the form schema, and the
  error message travels with the rule - no `provideValidatorErrorsService()`.
- The value lives in your model signal; read it with `signupForm.email().value()` instead
  of `email.value`.

### Mapping the pieces

| Reactive forms                                                       | Signal forms with `@ethlete/components`                                                                |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `new FormGroup({ … })` / `FormBuilder`                               | a model `signal({ … })` plus `form(model, schema)`; each leaf is `myForm.<name>`                       |
| `[formGroup]` / `formControlName`                                    | `[formField]="myForm.<name>"` on each control                                                          |
| `Validators.required`, `Validators.email`, `Validators.minLength(n)` | schema rules: `required`, `email`, `minLength` from `@angular/forms/signals`, each with its `message`  |
| a custom `ValidatorFn`                                               | a `validate(path, fn)` rule in the schema                                                              |
| `provideValidatorErrorsService()` message map                        | the `message` on the rule, or the [error resolver](#custom-error-messages)                             |
| `control.value`, `valueChanges`, `controlValueSignal(control)`       | `myForm.<name>().value()` or the model signal itself - already a signal, no bridge needed              |
| `control.setValue()` / `patchValue()`                                | `model.set()` / `model.update()`                                                                       |
| `control.disable()`                                                  | the `disabled` schema rule                                                                             |
| `form.valid` / `form.invalid` / `markAllAsTouched()`                 | `myForm().valid()` / `invalid()`, and `submit()` touches every field                                   |
| `QueryForm` with `[formControl]`                                     | [`defineQueryForm`](/query/query-forms#legacy-queryform) - `qf.fields.<name>` binds with `[formField]` |
| server validation errors written with `control.setErrors()`          | [`mapViolationsToFormErrors`](#server-side-violations) returned from `submit()`                        |

Names of the schema rules are Angular's; check them against the signal forms version you have installed.

### Reactive forms on `et-*` controls {#reactive-forms-on-et-controls}

`[formControl]`, `formControlName` and `[(ngModel)]` bind directly to every `et-*` control. The controls
have no `ControlValueAccessor`; Angular's `NgControl` drives them in its custom control mode instead and
writes the value (or `checked`), `touched`, `dirty`, `invalid`, `disabled`, `required` and `errors` into
the control. Typing, clicking and blurring flow back into the `FormControl`, and `reset()` restores the
untouched, pristine state.

```ts
import { FORM_FIELD_IMPORTS, INPUT_IMPORTS } from '@ethlete/components';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';

@Component({ imports: [FORM_FIELD_IMPORTS, INPUT_IMPORTS, ReactiveFormsModule] })
export class SignupComponent {
  protected email = new FormControl('', [Validators.required, Validators.email]);
}
```

```html
<et-form-field>
  <et-label>E-mail</et-label>
  <et-input [formControl]="email" type="email" />
</et-form-field>
```

Put every validator on the `FormControl`. Template validators do not work in this mode before Angular 22.3:

| Gap                                                                                    | Workaround                                                                             |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Before Angular 22.3, a template `required` beside `[formControl]` switches itself off. | `Validators.required` on the `FormControl`, no `required` in the template.             |
| Before Angular 22.3, a template `required` with `[(ngModel)]` never validates.         | Use `[formControl]` with `Validators.required`, or signal forms.                       |
| `Validators.requiredTrue` on a checkbox or switch shows the error but no marker.       | Add `Validators.required` beside it: `[Validators.required, Validators.requiredTrue]`. |

Error texts:

- A bare `et-checkbox` or `et-switch` renders no error text. Wrap it in an
  [`et-choice-field`](/components/choice-inputs) to show the message.
- The built-in texts cover `required`, `email`, `pattern`, `min`, `max`, `minlength` and `maxlength`,
  with the bound read from the reactive error. Any other key - one you pass to `setErrors()` - needs a
  [custom error resolver](#custom-error-messages); the reactive error's object arrives as `error.context`:

```ts
provideFormErrorMessageResolver((error) =>
  error.kind === 'backend' ? String((error as { context?: unknown }).context) : null,
);
```

### Migrating screen by screen

A form can be migrated one screen at a time; the cdk and the components controls live side by side in one app.

1. Run the [`migrate-from-cdk`](/cdk/migration#run-the-codemod) codemod. It rewrites the imports it can and
   lists every cdk control still bound with `formControl`, `formControlName` or `[formGroup]` in the section
   "Form controls that need signal forms first" of `migrate-from-cdk-tasks.md`, grouped by component.
2. Pick one screen, leaf-most first. Either keep its reactive form and swap the cdk controls for `et-*`
   controls bound with `[formControl]` - move every template `required` to `Validators.required`, and add
   `Validators.required` beside `Validators.requiredTrue` for the marker (see the gaps above) - or move the
   whole form to signal forms together: the model and schema, every control's binding, the error messages,
   any `controlValueSignal` call sites, and the submit handler.
3. A filter bar on `QueryForm` moves with its screen to `defineQueryForm`; the query args read `qf.value()`.
4. Move the server-error handling to `mapViolationsToFormErrors`.
5. Repeat. Remove `ReactiveFormsModule` and `provideValidatorErrorsService()` from an app once its last
   reactive screen is gone. The [CDK forms guide](/cdk/forms) maps each cdk control to its successor.

## Theming

The field shell declares public design tokens; override them in your CSS scope:

| Component       | Tokens                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `et-form-field` | `--et-form-field-gap`, `-control-border-radius` / `-border-width` / `-padding-block` / `-padding-inline` / `-font-size` / `-line-height` / `-affix-gap` / `-disabled-opacity` / `-min-height`, `-control-min-height-sm` / `-md` / `-lg`, `-affix-icon-size`, `-label-font-size`, `-error-font-size`, `-warning-font-size`, `-hint-font-size`, `-support-duration`, `-control-border-color` / `-hover-border-color` / `-focus-border-color` / `-focus-ring-width`, `-value-color` / `-value-active-color`, `-label-color` / `-label-active-color`, `-label-font-weight` / `-label-letter-spacing`, `-letter-spacing`, `-supporting-inset` |

The border colours and `-value-color` default to the surface theme; `-control-hover-border-color` falls back to `-label-active-color`, so the hovered frame and label share one colour. `-value-active-color` applies
while the frame is hovered, focused or open, and falls back to `-value-color`. `-control-focus-border-color`
colours the focused border (default: the theme colour, on a read-only field the surface text colour). A
focused read-only field adds a ring inside the border at `-control-focus-ring-width` (default: the border
width); set it to `0px` for a plain border. In the error state the error theme still colours the border.
`-letter-spacing` sets the value text; unset, it is inherited.

`-label-color` colours the label at rest (default: the muted surface text colour) and `-label-active-color`
while the field is focused or filled (default: the surface text colour). The error state still colours the label.

`--et-form-field-supporting-inset` is the inline-start inset of the label (in `static` label mode), hint,
errors, warnings and `et-description`. Unset, it is the control's `-padding-inline` plus `-border-width`, so the
text lines up with the value inside the frame. Set it to `0px` to align them with the frame's outer edge:

```css
et-form-field {
  --et-form-field-supporting-inset: 0px;
}
```

`--et-form-field-control-border-radius` is read from any ancestor, `:root` included; unset, the
radius follows `size` (`4px` / `5px` / `6px` for `sm` / `md` / `lg`).

In `floating-inside`, the control text renders at `--et-form-field-control-font-size` times
`--et-form-field-floating-inside-control-font-scale`. The scale is read from any ancestor and
defaults to `0.96`. Set it to `1` for the same text size as the other label modes.

The size heights are a floor, not a fixed height. A `floating-inside` field adds the floated label
above the text, so it grows past the floor when both borders, twice
`--et-form-field-control-padding-block`, the label offset and the text line height add up to more.
For example, an `md` field with a `14px` label (a `12.5px` offset) and an `18px` line height stays at
`50px` up to a padding of `8.75px`. The `md` default padding is `6px`.

On a touch device (`pointer: coarse`), the text of a native input or textarea inside a field
never renders below `16px`, whatever `--et-form-field-control-font-size` says. Below that size,
iOS Safari zooms the page when the field takes focus.

Per-control tokens live in each control guide:
[text inputs](/components/text-inputs#theming),
[choice & rating](/components/choice-inputs#theming). All colors resolve through
the [surface/color theme systems](/core/theming) (the error state forces the
theme registered with `type: 'error'`, a warning message uses `type: 'warning'`).

## Error codes

An `et-form-field` wrapped around a field of its own (such as `<et-rating>`) throws
[`ET2200`](/components/error-codes#form-field-et22xx) in dev mode, and a control
with no accessible name throws
[`ET2201`](/components/error-codes#form-field-et22xx) once it renders. A control
inside an `@if` that is still false (data loading) is checked when it appears.
The per-control ranges (tag, phone, masked, date & time) are documented in their
guides and on the
central [error codes](/components/error-codes) page.
