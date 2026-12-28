# forms/form

## `form[etForm]`

Wires a `<form>` to the signal form it edits: it submits through the form's own `submission.action`, and a submit that does not pass validation scrolls the first invalid field into view and focuses it.

- `etForm`: `FieldTree<T>`; required.

## Functions

Called in the class, imported from `@ethlete/components`.

- `focusFirstInvalidField<T>(field: FieldTree<T>, options?: FocusFirstInvalidFieldOptions): boolean` Scrolls the first invalid field of `field` into view and focuses its control - what an invalid submit attempt should do, now that a submit button stays enabled while the form is invalid. "First" is the first field in DOM order, not in field-tree order, and fields that are not currently rendered (a collapsed section, another wizard step) are skipped - so the user lands on an error they can see and fix. `[etForm]` calls this on every failed submit. Call it directly from a hand-written submit handler or a `submission.onInvalid` hook. Returns: Whether a field was found. `false` means no rendered field owns any of the form's errors - a form-level error, for instance.

## Types

- `FocusFirstInvalidFieldOptions`:
  - `block?`: `center`, `end`, `nearest`, `start`; default `'center'`. Where the field lands in its scroll container.
  - `behavior?`: `auto`, `instant`, `smooth`; default `'smooth', or 'auto' when the user asked for reduced motion`.
  - `focus?`: `boolean`; default `true`. Whether to move focus into the field's control.
