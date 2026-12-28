# forms/form

## `form[etForm]`

Wires a `<form>` to the signal form it edits: it submits through the form's own `submission.action`, and a submit that does not pass validation scrolls the first invalid field into view and focuses it.

- `etForm`: `FieldTree<T>`; required.
