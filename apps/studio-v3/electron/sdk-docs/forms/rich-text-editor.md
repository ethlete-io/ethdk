# forms/rich-text-editor

## `et-rich-text-editor`

A rich text editor with a toolbar for formatting, lists and links.

- `[(value)]`: `string`; default `''`. The control's current value.
- `valueFormat`: `html`, `markdown`; default `markdown`. How `value` is read and written.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `placeholder`: `string`; default `''`.
- `tools`: `readonly RichTextEditorTool[]`; not set by default. Which formatting tools the toolbar renders, and in what order.
- `autoformat`: `boolean`; default `true`. Markdown autoformat while typing: `- `, `1.
- `labels`: `Partial<RichTextEditorLabels>`; not set by default. Per-instance overrides for the editor's strings, merged over the injected `RICH_TEXT_EDITOR_LABELS`.

## `[etRichTextEditor]`

Headless rich text editor form control: edits formatted content as `value` and exposes the editor commands, without styling.

- `[(value)]`: `string`; default `''`. The control's current value.
- `[(touched)]`: `boolean`; default `false`.
- `disabled`: `boolean`; default `false`.
- `readonly`: `boolean`; default `false`.
- `invalid`: `boolean`; default `false`.
- `errors`: `readonly ValidationError.WithOptionalFieldTree[]`; default `[]`.
- `required`: `boolean`; default `false`.
- `name`: `string`; default `''`.
- `placeholder`: `string`; default `''`.
- `valueFormat`: `html`, `markdown`; default `markdown`. How `value` is read and written.
- `tools`: `readonly RichTextEditorTool[]`; not set by default. Which formatting tools the toolbar renders, and in what order.
- `autoformat`: `boolean`; default `true`. Markdown autoformat while typing: `- `, `1.
- `labels`: `Partial<RichTextEditorLabels>`; not set by default. Per-instance overrides for the editor's strings, merged over the injected `RICH_TEXT_EDITOR_LABELS`.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.

## `et-rich-text-editor-floating-toolbar`

The toolbar that floats over the selection in a rich text editor with its formatting actions.

- `editor`: `RichTextEditorDirective`; required. The editor whose selection this toolbar formats (passed in - the toolbar is detached from the DOM).

## `[etRichTextEditorFloatingToolbar]`

Adds the selection toolbar to a headless `[etRichTextEditor]`.

## `et-rich-text-editor-image-editor`

The image popover of the opt-in image tool: the alt text of the image at the caret, plus the action that takes the image back out.

- `labels`: `RichTextEditorLabels`; required. The editor's strings, handed in by the tool - the popover renders detached.
- `alt`: `string`; default `''`. The image's current alt text.
- `src`: `string`; default `''`. The image's URL, shown as a thumbnail so it is clear which image is being edited.

## `et-rich-text-editor-link-editor`

The popover of a rich text editor to add, change or remove a link, with `href`, text and new-tab fields.

- `labels`: `RichTextEditorLabels`; required. The editor's strings, handed in by `[etRichTextEditorLinkEditor]` - the popover renders detached.
- `href`: `string`; default `''`.
- `text`: `string`; default `''`.
- `newTab`: `boolean`; default `false`.
- `exists`: `boolean`; default `false`. Whether the caret sits on an existing link (shows the Remove action + "Update"/"Add" wording).

## `[etRichTextEditorLinkEditor]`

Adds the link editor popover to a headless `[etRichTextEditor]`.

## `et-rich-text-editor-token-palette`

An opt-in row of click-to-insert token chips, driven by the same `RichTextEditorTrigger[]` as the `#`/`@` popup.

- `editor`: `RichTextEditorDirective`; required. The editor to insert into - a template ref to its `[etRichTextEditor]` directive.
- `triggers`: `readonly RichTextEditorTrigger[]`; default `[]`. The triggers whose items become chip buttons.
- `label`: `string`; not set by default. Accessible name for the palette group.
- `focusEditorOnInsert`: `boolean`; default `true`. Focus the editor after inserting so the user can keep typing.

## `et-rich-text-editor-token-popup`

The caret-anchored autocomplete list opened by `[etRichTextEditorTriggers]`.

- `items`: `RichTextEditorTriggerItem[]`; required.
- `activeIndex`: `number`; required.
- `loading`: `boolean`; default `false`.
- `error`: `string`; not set by default.
- `emptyLabel`: `string`; required.
- `listboxId`: `string`; required.

## `[etRichTextEditorTriggers]`

Adds inline triggers to a rich text editor, such as `@` mentions, that open a suggestion list and insert tokens.

- `triggers`: `readonly RichTextEditorTrigger[]`; default `[]`.
- `parsePastedTokens`: `boolean`; default `true`. Recognize tokens in pasted text that spell themselves out - `#User Name`, a trigger char plus an item's label or id - and insert them as chips instead of literal text.
- `emptyLabel`: `string`; not set by default. Shown by the popup when a query matches nothing.

## `et-rich-text-viewer`

Renders a stored `et-rich-text-editor` value read-only, styled like the editor's content area, without loading the editor.

- `value`: `string`; default `''`. The value an `et-rich-text-editor` produced.
- `valueFormat`: `html`, `markdown`; default `markdown`. The format of `value`, the same as on the editor that produced it.

## Variables

`--et-divider-color`, `--et-divider-inset`, `--et-divider-spacing`, `--et-font-family-mono`, `--et-form-field-control-border-width`, `--et-form-field-control-padding-block`, `--et-form-field-control-padding-inline`, `--et-progress-bar-border-radius`, `--et-progress-bar-height`, `--et-progress-bar-indicator-color`, `--et-progress-bar-track-color`, `--et-rich-text-editor-button-radius`, `--et-rich-text-editor-code-block-radius`, `--et-rich-text-editor-content-gap`, `--et-rich-text-editor-image-editor-gap`, `--et-rich-text-editor-image-editor-padding`, `--et-rich-text-editor-image-editor-radius`, `--et-rich-text-editor-image-editor-thumb-size`, `--et-rich-text-editor-image-editor-width`, `--et-rich-text-editor-link-editor-gap`, `--et-rich-text-editor-link-editor-padding`, `--et-rich-text-editor-link-editor-radius`, `--et-rich-text-editor-link-editor-width`, `--et-rich-text-editor-min-height`, `--et-rich-text-editor-quote-bar-width`, `--et-rich-text-editor-quote-indent`, `--et-rich-text-editor-token-padding-inline`, `--et-rich-text-editor-token-palette-gap`, `--et-rich-text-editor-token-radius`, `--et-rich-text-editor-toolbar-gap`, `--et-rich-text-editor-toolbar-padding`, `--et-scrollbar-thickness`, `--et-scrollbar-thumb-thickness`
