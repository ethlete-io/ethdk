# forms/multi-language-rich-text-editor

## `et-multi-language-rich-text-editor`

Edits a separate value for each language selected from the toolbar menu.

- `placeholder`: `string`; default `''`.
- `autoformat`: `boolean`; default `true`.
- `tools`: `readonly RichTextEditorTool[]`; not set by default. Formatting tools for the embedded editor (the language switcher is prepended automatically).
- `triggers`: `readonly RichTextEditorTrigger[]`; not set by default. `#`/`@`/… token triggers for the embedded editor, the same as `[triggers]` with `etRichTextEditorTriggers` on a single editor.
- `parsePastedTokens`: `boolean`; default `true`. Passed to the embedded editor's `etRichTextEditorTriggers`.
- `[(value)]`: `MultiLanguageRichTextEditorValue`; default `{}`.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `languages`: `readonly MultiLanguageRichTextEditorLanguage[]`; required. The languages to offer, in switcher order.
- `labels`: `Partial<RichTextEditorLabels>`; not set by default. Per-instance overrides of the editor's strings, merged over the injected label set.

## `[etMultiLanguageRichTextEditor]`

Headless rich text editor that holds one value per language as a single form control.

- `[(value)]`: `MultiLanguageRichTextEditorValue`; default `{}`.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `labels`: `Partial<RichTextEditorLabels>`; not set by default. Per-instance overrides of the editor's strings, merged over the injected label set.
- `languages`: `readonly MultiLanguageRichTextEditorLanguage[]`; required. The languages to offer, in switcher order.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
