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
- `aria-label`: `string`; not set by default. Author-supplied accessible name, forwarded onto the element that carries the control's role.
- `aria-labelledby`: `string`; not set by default. Author-supplied `aria-labelledby`, forwarded onto the element that carries the control's role.
- `hidden`: `boolean`; default `false`.
- `warnings`: `FieldWarningResult`; not set by default. Non-blocking advisories to show under the field, for a control that is not bound to a signal-forms field (which would carry them through `warn()` rules instead).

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

## Functions

Called in the class, imported from `@ethlete/components`.

- `createRichTextEditorTrigger(trigger: RichTextEditorTrigger): RichTextEditorTrigger` Declares a trigger for the rich text editor's building-block autocomplete. A thin identity helper - kept as a function so the config type is inferred and the call site reads intentionally. Pass the results to `[etRichTextEditorTriggers]`. `ts createRichTextEditorTrigger({ char: '#', type: 'block', items: MERGE_FIELDS }) `.
- `richTextEditorToolLabel(labels: RichTextEditorLabels, tool: { token: string; label: string }): string` A toolbar button's accessible name: the label set's entry for its tool token, or the `label` on the definition itself for a tool this library doesn't ship (an app's own tool, already in its language). The cast is the price of an extensible token: tool tokens are open strings, so no index signature can describe "the built-in ones happen to be keys of `RichTextEditorLabels`".

## Types

- `RichTextEditorLabels`: Every string the rich text editor renders or announces itself.
  - `toolbar`: `string`. Accessible label for the toolbar.
  - `selectionToolbar`: `string`. Accessible label for the toolbar that follows a selection (`floatingToolbar`).
  - `textStyle`: `(currentStyle: string) => string`. Accessible name for the block-style menu's trigger, given the current style's own label.
  - `paragraph`: `string`. Block-style menu entry: a normal paragraph.
  - `heading`: `(level: number) => string`. Block-style menu entry for a heading level.
  - `linkEditor`: `string`. Accessible label for the link editor popover.
  - `linkEditorEdit`: `string`. The link editor's heading while the caret sits on an existing link.
  - `linkEditorAdd`: `string`. The link editor's heading while adding a new link.
  - `linkEditorClose`: `string`. Accessible label for the link editor's close button.
  - `linkTextLabel`: `string`. Label for the link editor's text field.
  - `linkTextPlaceholder`: `string`. Placeholder for the link editor's text field.
  - `linkUrlLabel`: `string`. Label for the link editor's URL field.
  - `linkUrlPlaceholder`: `string`. Placeholder for the link editor's URL field.
  - `linkUrlUnsupported`: `string`. The link editor's URL field error for a scheme the editor refuses (`javascript:`, `ftp:`, …).
  - `linkNewTab`: `string`. The link editor's "open in a new tab" checkbox.
  - `linkRemove`: `string`. The link editor's action that strips the link, shown only for an existing one.
  - `linkAdd`: `string`. The link editor's confirm action while adding a link.
  - `linkUpdate`: `string`. The link editor's confirm action while editing an existing link.
  - `linkPrompt`: `string`. The browser `prompt()` the link tool asks for a URL with when no link editor is provided.
  - `imageEditor`: `string`. Accessible label for the image popover.
  - `imageEditorClose`: `string`. Accessible label for the image popover's close button.
  - `imageAltLabel`: `string`. Label for the image popover's alt-text field.
  - `imageAltPlaceholder`: `string`. Placeholder for the image popover's alt-text field.
  - `imageAltHint`: `string`. Hint under the image popover's alt-text field.
  - `imageRemove`: `string`. The image popover's action that takes the image out of the document.
  - `imageUpdate`: `string`. The image popover's confirm action.
  - `imageUploading`: `string`. Accessible name of the placeholder shown while an image uploads.
  - `imageUploadFailed`: `string`. Accessible name of the placeholder left behind by a failed upload.
  - `insertToken`: `string`. The token palette's trigger.
  - `noResults`: `string`. Shown by a token popup or palette that has nothing to offer.
  - `loadFailed`: `string`. Shown by a token popup whose items failed to load without a message of their own.
  - `tableSize`: `(rows: number, columns: number) => string`. Accessible label for a cell in the table tool's size picker, e.g. `'3 by 4'`.
  - `tableSizePreview`: `(rows: number, columns: number) => string`. The size picker's readout while a size is hovered, e.g. `'3 × 4'`.
  - `tableInsert`: `string`. The size picker's readout before any size is hovered.
  - `tableInsertHeaderRow`: `string`. Table menu entry: add a header row to a table that has none.
  - `tableInsertRowAbove`: `string`. Table menu entry: insert a row above the caret's.
  - `tableInsertRowBelow`: `string`. Table menu entry: insert a row below the caret's.
  - `tableInsertColumnLeft`: `string`. Table menu entry: insert a column left of the caret's.
  - `tableInsertColumnRight`: `string`. Table menu entry: insert a column right of the caret's.
  - `tableDeleteRow`: `string`. Table menu entry: delete the caret's row.
  - `tableDeleteColumn`: `string`. Table menu entry: delete the caret's column.
  - `tableDeleteTable`: `string`. Table menu entry: delete the whole table.
  - `undo`: `string`. Toolbar tool: undo the last edit.
  - `redo`: `string`. Toolbar tool: reapply the last undone edit.
  - `bold`: `string`. Toolbar tool: bold.
  - `italic`: `string`. Toolbar tool: italic.
  - `strike`: `string`. Toolbar tool: strikethrough.
  - `underline`: `string`. Toolbar tool: underline.
  - `code`: `string`. Toolbar tool: inline code.
  - `bulletedList`: `string`. Toolbar tool: bulleted list.
  - `numberedList`: `string`. Toolbar tool: numbered list.
  - `blockquote`: `string`. Toolbar tool: block quote.
  - `codeBlock`: `string`. Toolbar tool: fenced code block.
  - `link`: `string`. Toolbar tool: link.
  - `align`: `string`. Toolbar tool: the opt-in alignment menu.
  - `alignTrigger`: `string`. Accessible label for the alignment menu's trigger.
  - `alignLeft`: `string`. Alignment menu entry: align left.
  - `alignCenter`: `string`. Alignment menu entry: center.
  - `alignRight`: `string`. Alignment menu entry: align right.
  - `alignJustify`: `string`. Alignment menu entry: justify.
  - `table`: `string`. Toolbar tool: the opt-in table menu, and its trigger.
  - `image`: `string`. Toolbar tool: the opt-in image tool.
  - `language`: `string`. Toolbar tool: the multi-language editor's language switcher.
  - `languageTrigger`: `(currentLanguage: string) => string`. Accessible name for the language switcher's trigger, given the active language's own name.
  - `languageMissing`: `(count: number) => string`. Appended to the language switcher trigger's accessible name while `count` languages still lack content.
  - `languageFilled`: `string`. Accessible label for a language switcher entry's status dot while that language has content.
  - `languageEmpty`: `string`. Accessible label for a language switcher entry's status dot while that language is still empty.
- `RichTextEditorTrigger`: A single trigger character and the domain-specific items it offers. Made by `createRichTextEditorTrigger`.
  - `char`: `string`. The single character that opens the popup at a word boundary (e.g. `'#'`, `'@'`).
  - `type`: `RichTextEditorTriggerType`. Namespaces the inserted token.
  - `items`: `RichTextEditorTriggerItemSource`. The items offered while this trigger is active.
  - `resolveItem?`: `RichTextEditorTriggerItemResolver`. Renders stored `{{type:id}}` tokens as labelled chips.
  - `allowSpaces?`: `boolean`; default `false`. Keep the popup open when the query contains spaces.
  - `minQueryLength?`: `number`; default `0`. Minimum query length before items are requested.
  - `debounceTime?`: `number`; default `150`. Debounce applied to async (function) sources, in ms.
- `RichTextEditorTriggerItem`: A single row shown in the trigger popup and the source of an inserted token.
  - `id`: `string`. Stable identity, embedded in the token as `{{type:id}}`.
  - `label`: `string`. Text shown in the popup row and rendered inside the inserted chip.
  - `description?`: `string`. Optional secondary line rendered under the label in the popup.
  - `data?`: `unknown`. Arbitrary passthrough for consumers that render custom rows/chips.
  - `disabled?`: `boolean`. When `true`, the row is shown but cannot be selected.
- `RichTextEditorTriggerItemResolver`: `( id: string, ) => | RichTextEditorTriggerItem | null | Promise<RichTextEditorTriggerItem | null> | Observable<RichTextEditorTriggerItem | null>`. Resolves a stored token id back to an item so a `{{type:id}}` value can render as a labelled chip in display/read contexts.
- `RichTextEditorTriggerItemSource`: `readonly RichTextEditorTriggerItem[] | (( query: string, ) => RichTextEditorTriggerItem[] | Promise<RichTextEditorTriggerItem[]> | Observable<RichTextEditorTriggerItem[]>)`. Where a trigger gets its items from.
- `RichTextEditorTriggerType`: `'block' | 'mention' | 'link' | (string & {})`. Namespaces a token in the serialized Markdown (`{{type:id}}`).

## Variables

`--et-divider-color`, `--et-divider-inset`, `--et-divider-spacing`, `--et-font-family-mono`, `--et-form-field-control-border-width`, `--et-form-field-control-padding-block`, `--et-form-field-control-padding-inline`, `--et-progress-bar-border-radius`, `--et-progress-bar-height`, `--et-progress-bar-indicator-color`, `--et-progress-bar-track-color`, `--et-rich-text-editor-button-radius`, `--et-rich-text-editor-code-block-radius`, `--et-rich-text-editor-content-gap`, `--et-rich-text-editor-image-editor-gap`, `--et-rich-text-editor-image-editor-padding`, `--et-rich-text-editor-image-editor-radius`, `--et-rich-text-editor-image-editor-thumb-size`, `--et-rich-text-editor-image-editor-width`, `--et-rich-text-editor-link-editor-gap`, `--et-rich-text-editor-link-editor-padding`, `--et-rich-text-editor-link-editor-radius`, `--et-rich-text-editor-link-editor-width`, `--et-rich-text-editor-min-height`, `--et-rich-text-editor-quote-bar-width`, `--et-rich-text-editor-quote-indent`, `--et-rich-text-editor-token-padding-inline`, `--et-rich-text-editor-token-palette-gap`, `--et-rich-text-editor-token-radius`, `--et-rich-text-editor-toolbar-gap`, `--et-rich-text-editor-toolbar-padding`, `--et-scrollbar-thickness`, `--et-scrollbar-thumb-thickness`
