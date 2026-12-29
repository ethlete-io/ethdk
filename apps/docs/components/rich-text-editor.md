# Rich text editor

`et-rich-text-editor` is a Markdown-valued editor built on `contenteditable` (no ProseMirror dependency): the `value` model is **Markdown**, converted to/from HTML internally. An app that already stores HTML can keep it: see [HTML as the value](#html-as-the-value). It ships a static toolbar (and, opt-in, [one that follows the selection](#the-selection-toolbar)), and uses the same field shell as the other [form controls](/components/forms). On touch devices, while editing, the toolbar automatically docks above the on-screen keyboard (the top is left to the platform's selection menu), so formatting stays reachable - tracking the keyboard through scrolling and same-origin iframe embeddings. The editable's font size is floored at 16px there, so iOS Safari doesn't zoom the page on focus.

Out of the box the toolbar has undo/redo, the inline marks (bold, italic, underline, strikethrough, inline code) and the two lists. Everything else - the block-style menu, quotes, code blocks, links, Markdown-as-you-type, tables, alignment, images, the selection toolbar - is a provider you add, so an editor only ships the parts it offers. [Choosing which tools appear](#choosing-which-tools-appear) has the whole set; `provideRichTextEditorDefaultTools()` turns on everything the default toolbar names in one line.

## Importing

| Array                                     | Contains                                                                |
| ----------------------------------------- | ----------------------------------------------------------------------- |
| `RICH_TEXT_EDITOR_IMPORTS`                | `et-rich-text-editor`, `[etRichTextEditor]`                             |
| `MULTI_LANGUAGE_RICH_TEXT_EDITOR_IMPORTS` | `et-multi-language-rich-text-editor`, `[etMultiLanguageRichTextEditor]` |

To show a stored value read-only, import `RichTextViewerComponent` on its own - see
[Displaying a stored value](#displaying-a-stored-value).

Spread the editor's imports alongside `FORM_FIELD_IMPORTS` (from the [forms guide](/components/forms)) so the label/hint chrome comes along:

```ts
import { FORM_FIELD_IMPORTS, RICH_TEXT_EDITOR_IMPORTS } from '@ethlete/components';
```

```html
<et-form-field>
  <et-label>Match report</et-label>
  <et-rich-text-editor [formField]="demoForm.report" placeholder="Write something…" />
</et-form-field>
```

@example rich-text-editor/rich-text-editor-default 420px

The editable region is a `role="textbox" aria-multiline="true"` with full invalid/described-by wiring. In a list, **Tab** / **Shift+Tab** nest and un-nest the current item (marker style cycles by depth), and **Enter** / **Backspace** on an empty item step out one level at a time. **Enter** at the start or end of a heading begins a plain paragraph instead of continuing the heading (mid-heading it splits, as everywhere else); **Shift+Enter** is always a soft line break. IME input (Japanese, Chinese, Korean, and Android keyboards that compose every word) commits to the value and the undo history once the composition ends; marks toggled before it, and Markdown-as-you-type, apply to the committed text, and keys pressed while composing belong to the IME. An empty heading or list item is caret scaffolding only: it never reaches the value, so a field holding just one counts as empty.

Pasted HTML is normalized into the editor's own schema before it is inserted: the clipboard markup is reduced through the Markdown pipeline, so foreign tags, inline styles, classes and scripts never enter the editor - only formatting the editor itself can produce survives (token chips copied from an editor keep their identity). Bold, italic, underline and strikethrough also survive when they are written as inline styles, as Google Docs does, and list paragraphs from Word become real lists with their levels; the text below a line break in such an item becomes a paragraph below the item, because a Markdown list item is one line. Plain-text pastes stay literal text - the one exception being text that spells out a [token](#building-blocks-triggers).
This is how a Markdown value works; an [HTML value](#html-as-the-value) keeps more.

Text that would read as Markdown is backslash-escaped in the value, so typing `- not a list` or
`**x**` with autoformat off stores `\- not a list` / `\*\*x\*\*` and reloads as the same literal
text. Only syntax that would otherwise be interpreted is escaped, and code is stored as typed.

A paragraph can hold several lines, separated by <kbd>Shift+Enter</kbd> or by a `<br>` in the stored
value. A list, heading, quote or code block takes only the lines the caret or the selection touches,
and each taken line becomes its own list item or heading. The lines above and below stay paragraphs.

## Markdown autoformat while typing

Add `provideRichTextEditorAutoformat()` and typing Markdown converts live (disable per instance with
`autoformat="false"`):

```ts
import { provideRichTextEditorAutoformat } from '@ethlete/components';

providers: [provideRichTextEditorAutoformat()];
```

- **Blocks** - a space after a line-start prefix converts the line: `-` / `*` / `+` start a bulleted list, `1.` a numbered list, `#`–`###` a heading of that level, `>` a block quote, ` ``` ` a code block. This also works on a line after a soft line break: the lines above and below stay paragraphs. Only when the prefix is the entire line so far, and never inside list items, table cells or code.
- **Inline** - typing the closing delimiter converts the run and leaves the caret _outside_ the mark: `**bold**`, `*italic*`, `` `code` ``, `~~strike~~`, `__bold__`, `_italic_` (underscores never fire inside a word, so `snake_case` stays literal).

A block prefix also needs the tool it converts into: `#`–`###` only convert with the heading tool
registered, `>` with the quote tool, ` ``` ` with the code-block tool. Without them the prefix stays
literal text. The list and inline rules need nothing beyond this provider.

Autoformat is token-aware: characters registered as [trigger characters](#building-blocks-triggers) are reserved - with a `#` trigger configured, `# ` opens the autocomplete instead of becoming a heading - and all autoformat is suspended while a trigger popup is open.

## Undo and redo

The editor keeps its own history of the **value** and routes every undo affordance into it:
<kbd>Ctrl/Cmd+Z</kbd>, <kbd>Ctrl+Y</kbd> / <kbd>Ctrl/Cmd+Shift+Z</kbd>, the platform's own undo (the
macOS Edit menu, iOS shake-to-undo, an Android keyboard's undo key) and the `'undo'` / `'redo'`
toolbar tools, which disable themselves at the ends of the stack.

The browser's native `contenteditable` undo is deliberately never used. The editor rewrites the DOM
behind that stack's back - pasted HTML is normalized through the Markdown pipeline, autoformat turns
typed text into structure - so native undo can restore a DOM state the value model never had, or do
nothing at all.

- A burst of typing goes back **word by word**; each rewrite the editor performed itself (paste
  normalization, an autoformat conversion, a toolbar command, a token insert) goes back in **one**
  step.
- The caret returns to where it sat in the restored state.
- 100 states are kept; the oldest fall off the bottom.
- Writing `value` from outside - a form reset, or the multi-language switcher moving to another
  language - starts a **fresh** history, so undo can never reach back into a document the editor is
  no longer showing.

`canUndo()` / `canRedo()` and `undo()` / `redo()` are on the editor directive, for a custom toolbar.
The directive's state signals for a custom toolbar (`boldActive()`, `italicActive()`, `headingLevel()`,
`inTableCell()`, ...) are read-only; change formatting through the commands (`toggleBold()`,
`toggleHeading(level)`, ...). `toggleHeading()` and `setHeading()` take a `RichTextEditorHeadingLevel`
(`1` to `6`).

## Choosing which tools appear

Two things decide what the toolbar shows: **which tools you provide**, and **which tokens you list**.
A token with no provider renders nothing, which is what keeps an unused tool's code out of the bundle.

Always available, no provider needed:

| Token                                                     | Control          |
| --------------------------------------------------------- | ---------------- |
| `'undo'`, `'redo'`                                        | history          |
| `'bold'`, `'italic'`, `'underline'`, `'strike'`, `'code'` | the inline marks |
| `'bulletedList'`, `'numberedList'`                        | the two lists    |
| `'divider'`                                               | a separator      |

A `'divider'` renders only between two tools that are actually there. Leave an opt-in tool out and
its dividers collapse with it, so the bar never shows a doubled or a dangling separator.

Opt-in - add the provider to a component or route:

| Token          | Provider                                | What else it turns on                                                        |
| -------------- | --------------------------------------- | ---------------------------------------------------------------------------- |
| `'heading'`    | `provideRichTextEditorHeadingTool()`    | the Normal / Heading 1–3 menu, Enter at a heading edge, `#`–`###` autoformat |
| `'blockquote'` | `provideRichTextEditorBlockquoteTool()` | quote nesting, the Enter exit, `>` autoformat                                |
| `'codeBlock'`  | `provideRichTextEditorCodeBlockTool()`  | the fence caret handling, ` ``` ` autoformat                                 |
| `'link'`       | `provideRichTextEditorLinkTool()`       | `applyLink` / `removeLink` / `promptForLink`                                 |
| `'align'`      | `provideRichTextEditorAlignmentTool()`  | block and table-column alignment                                             |
| `'table'`      | `provideRichTextEditorTableTool()`      | table caret navigation                                                       |
| `'image'`      | `provideRichTextEditorImageTool({ … })` | paste/drop upload                                                            |

The first four plus [autoformat](#markdown-autoformat-while-typing) are exactly what
`DEFAULT_RICH_TEXT_EDITOR_TOOLS` names, so one provider registers all of them:

```ts
import { provideRichTextEditorDefaultTools } from '@ethlete/components';

providers: [provideRichTextEditorDefaultTools()];
```

That is also the fastest way to get the pre-v6 behaviour back. Reach for the individual providers
when the editor needs fewer - a comment box wants marks, lists and links, not fences, and skipping
the rest is worth ~3.5 kB gz.

Upgrading? These tools used to be on for everyone, and an editor missing them looks the same as one
that never had them, so run the scan-and-report migration to list the editors that need a provider:

```bash
yarn nx g @ethlete/components:migrate-rich-text-editor-tools
```

@example rich-text-editor/rich-text-editor-minimal 380px

Pass a `tools` input with an ordered list of tokens to pick and order the controls; omit it for
`DEFAULT_RICH_TEXT_EDITOR_TOOLS` (which still only renders what you provided).

```html
<et-rich-text-editor
  [formField]="demoForm.report"
  [tools]="['heading', 'divider', 'bold', 'italic', 'strike', 'divider', 'link']"
/>
```

To set the default for many editors at once, provide `provideRichTextEditorTools(...)` (a
per-instance `tools` input still wins).

```ts
import { provideRichTextEditorTools } from '@ethlete/components';

providers: [provideRichTextEditorTools(['heading', 'divider', 'bold', 'italic', 'link'])];
```

Underline and inline code round-trip through the Markdown value (underline as native `<u>`, since
Markdown has no underline syntax).

## The selection toolbar

Selecting text can float a second toolbar above the selection, with the inline subset of the
configured tools (bold, italic, underline, strikethrough, inline code and - with the link tool - link).
It is opt-in:

```ts
import { provideRichTextEditorFloatingToolbar } from '@ethlete/components';

providers: [provideRichTextEditorFloatingToolbar()];
```

It is a **pointer-device enhancement**: on touch devices it is suppressed (the platform's own
selection menu occupies that space) and the always-visible static toolbar is used instead. So it never
offers an action the static toolbar doesn't, and leaving it out costs an editor no functionality.

Leaving it out is also the single largest byte saving in the editor - ~15 kB gz, and ~22 kB with
`@floating-ui/dom` counted, because this is the only part of a default editor that needs the overlay
runtime and anchored positioning at all.

On a headless `[etRichTextEditor]`, apply `[etRichTextEditorFloatingToolbar]` instead of providing it.

Upgrading from a version where it was always mounted? Run the scan-and-report migration to list the
editors that lose it:

```bash
yarn nx g @ethlete/components:migrate-rich-text-editor-floating-toolbar
```

## Block quotes and code blocks

Both are opt-in - `provideRichTextEditorBlockquoteTool()` and `provideRichTextEditorCodeBlockTool()`:

```ts
import { provideRichTextEditorBlockquoteTool, provideRichTextEditorCodeBlockTool } from '@ethlete/components';

providers: [provideRichTextEditorBlockquoteTool(), provideRichTextEditorCodeBlockTool()];
```

Both round-trip as ordinary GFM - `> ` lines and a ` ``` ` fence - and both are reachable from the
toolbar (`'blockquote'` / `'codeBlock'`) or by typing their prefix (see
[autoformat](#markdown-autoformat-while-typing)). A quote or fence a value already **contains** still
renders without the providers, since Markdown → HTML needs neither; what they add is the tooling to
create, edit and leave one.

**Quotes.** <kbd>Enter</kbd> adds a line to the quote (the whole quote stays one block, matching the
Markdown it serializes to); a second <kbd>Enter</kbd> on the now-empty last line leaves it, like
lists. <kbd>Tab</kbd> / <kbd>Shift+Tab</kbd> change the quote's nesting depth (`>` ↔ `>>`), and at
the top level Shift+Tab lifts the content back out. Depth applies to the whole quote rather than to a
single line, since a quote's lines are one block.

**Code blocks.** Everything inside is literal text: no inline marks, no headings or lists, no
autoformat and no [token triggers](#building-blocks-triggers) - those tools disable themselves while
the caret is in one. <kbd>Enter</kbd> inserts a newline instead of a new block, and
<kbd>Backspace</kbd> in an empty one removes it. Converting text into a fence keeps only its text -
a fence has no markup to carry.

There are three ways out of a fence, so a code block is never a keyboard trap - not even flush
against the start or end of the content, where there is no line to move to: a second <kbd>Enter</kbd>
on the now-empty last line leaves it (like quotes and lists, dropping the blank line it was typed
on), <kbd>ArrowDown</kbd> off the last line and <kbd>ArrowUp</kbd> off the first one create the
paragraph they would move to, and <kbd>Escape</kbd> moves the caret to a paragraph after the block
from anywhere inside. With a block already on that side, the arrow keys just move into it as usual.

Neither can hold the other, and neither can hold a list or table (their Markdown wouldn't survive),
so those tools disable themselves accordingly.

## Links

New-tab links are stored in the Markdown value as raw HTML
(`<a href="…" target="_blank" rel="noopener noreferrer">…</a>`) since Markdown has no `target`
syntax; ordinary links stay `[text](url)`. Only `http:`, `https:`, `mailto:`, `tel:`, relative and
fragment URLs become links: a pasted link with any other scheme (`javascript:`, `data:`, ...) keeps
just its text, and the link editor and the `prompt()` fallback refuse such a URL. The link editor
shows the `linkUrlUnsupported` label as the URL field's error and disables its confirm button, and
it links a bare domain such as `www.example.com` over `https://`.

Pressing Link while the caret or selection is scrolled out of view scrolls it back into view, so the
link editor opens at its text. Scrolling the text away afterwards closes the link editor. With a
selection taller than the view, the link editor opens over the text, fully on screen. The image editor
does the same for its image.

Links are opt-in in two independent steps: `provideRichTextEditorLinkTool()` gives the editor links at
all, and `provideRichTextEditorLinkEditor()` decides what the tool opens.

```ts
import { provideRichTextEditorLinkTool } from '@ethlete/components';

providers: [provideRichTextEditorLinkTool()];
```

With only the tool, it asks for a URL with the browser's `prompt()` — on an existing link it removes
it. That keeps an editor that only needs plain links free of any link UI.

Add `provideRichTextEditorLinkEditor()` for the real thing: a popover that sets a link's **text**,
**URL** and whether it should **open in a new tab**, reachable from the main toolbar and from the
[selection toolbar](#the-selection-toolbar) where that is enabled, pre-filled from the link under the
caret when editing one, and
responsive — an arrow'd popover anchored to the selection on wider screens, a top sheet (pinned above
the on-screen keyboard) on small/touch ones.
The popover only opens from the link tool, so it needs `provideRichTextEditorLinkTool()` next to it;
without that, dev mode warns.

```ts
import { provideRichTextEditorLinkEditor } from '@ethlete/components';

providers: [provideRichTextEditorLinkEditor()];
```

::: tip Bundle size
The popover is a form (URL, text, a "new tab" checkbox) rendered in an overlay, so it pulls the form
field, input, checkbox and choice-field components plus the top-sheet strategy in with it — roughly
half of what a bare editor costs. Providing it once per app is enough; not providing it means none of
that ships.
:::

Upgrading from a version where the popover was always mounted? Run the scan-and-report migration to
list the editors that now fall back to the prompt:

```bash
yarn nx g @ethlete/components:migrate-rich-text-editor-link-editor
```

## The heading menu, tables, alignment and images

These four are the heaviest of the opt-in tools - each brings a menu or an upload flow with it, not
just a button. Add the provider and include its token in `tools`:

```ts
import {
  provideRichTextEditorAlignmentTool,
  provideRichTextEditorHeadingTool,
  provideRichTextEditorTableTool,
} from '@ethlete/components';

providers: [provideRichTextEditorHeadingTool(), provideRichTextEditorTableTool(), provideRichTextEditorAlignmentTool()];
```

`'heading'` is in the **default** toolbar, so `provideRichTextEditorHeadingTool()` is all it takes -
without it the editor renders no block-style control, Markdown `#`/`##`/`###`
[autoformat](#markdown-autoformat-while-typing) stays literal text and Enter at a heading edge behaves
like anywhere else. It is the most expensive of the four default tools, because it is the only one
that needs the menu system - the single largest graph the editor could pull in (~8.5 kB gz).

```html
<et-rich-text-editor [formField]="demoForm.report" [tools]="['heading', 'divider', 'align', 'table']" />
```

- **`'table'`** - a grid-size picker inserts a table (on touch, swipe across the grid to size it;
  with a keyboard, the arrow keys size the grid and <kbd>Enter</kbd> inserts); when the caret is
  inside one, the menu offers insert/delete row and column and delete table. When
  the header row has been deleted, the menu offers **Insert header row** instead of leaving the
  table headerless (a GFM pipe table always has a header, so on round-trip the first body row would
  be promoted into one). Tables round-trip as GFM pipe tables - a cell can
  only hold inline content, so the block tools (heading menu, lists) disable themselves while the
  caret is in a cell. The heading menu likewise disables inside list items (a heading has no
  serialized form there). Block alignment survives switching between paragraph and heading.
  Inside a table, <kbd>Tab</kbd> / <kbd>Shift+Tab</kbd> move to the next/previous cell; past the
  last (or before the first) cell the caret steps out of the table, and the arrow keys step
  in/out across the table's edges - so the keyboard never gets trapped in a table.
- **`'align'`** - a block-alignment menu (left / center / right / justify). Block alignment persists
  in the value as raw HTML with an `et-rte-align-*` class (Markdown has no block-alignment syntax),
  never as an inline `text-align` style, so a strict `style-src` does not drop it. A value written
  with a `style="text-align: …"` still reads as aligned. Only center, right and justify are stored:
  left is the default, so a pasted `text-align: left` / `start` (common in text copied from web
  pages and Word) pastes as plain Markdown. Without this provider, pasted alignment is dropped
  altogether, since the editor would offer no way to remove it. Inside a table it applies
  to the whole column and persists as GFM column alignment (`:---`, `:---:`, `---:`). It disables
  inside lists, where alignment has no serialized form.

@example rich-text-editor/rich-text-editor-with-table-and-alignment 440px

To register your own tool, pass a `RichTextEditorToolDefinition` (a toggle button, or a custom
control component) to `provideRichTextEditorTool`, then list its `token` in `tools`. Pass a factory
instead of the object to `inject()` services - it runs in an injection context:

```ts
import { provideRichTextEditorTool } from '@ethlete/components';

providers: [
  provideRichTextEditorTool({
    token: 'clear',
    icon: 'et-close',
    label: 'Clear',
    run: (editor) => editor.value.set(''),
  }),
];
```

Providing `RICH_TEXT_EDITOR_TOOL` by hand without `multi: true` throws `ET2507` in dev mode. In dev
mode the editor also warns once for every token listed in its `tools` input or
`provideRichTextEditorTools` that no tool registers (a typo, or a missing provider - the warning
names it). The default toolbar stays quiet, since its opt-in tokens are meant to drop out.

Besides the button, a
definition can hook the content itself - `keydown`, `paste`, `drop` and `click` all run for every
provided tool, whether or not its token is in the visible toolbar, because they act on content rather
than on a button (that is how table caret navigation and image paste/drop work). A definition is
created once per injector, so a tool provided on a route serves every editor below it;
`editorDestroyed(editor)` is called when one of them goes away, to cancel what the tool started for it.

## Images

The `'image'` tool is opt-in too, and it carries no transport: you supply the upload, it embeds the
URL you resolve to.

```ts
import { inject } from '@angular/core';
import { provideRichTextEditorImageTool } from '@ethlete/components';

providers: [
  provideRichTextEditorImageTool(() => {
    const api = inject(Api);
    const notifications = inject(Notifications);

    return {
      upload: (file) => api.uploadImage(file).pipe(map((res) => res.url)),
      maxSize: 5 * 1024 * 1024,
      onFailure: ({ file, reason }) =>
        notifications.open({ status: 'error', title: `${file.name} could not be added (${reason})` }),
    };
  }),
];
```

The factory runs in an injection context, so it can `inject()` the services the upload and the
failure handler need. A config that needs no services can be passed as a plain object instead.

| Option      | Type                                                          | Notes                                                                                                     |
| ----------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `upload`    | `(file, { signal }) => Observable<string> \| Promise<string>` | Resolve to the image's URL. Also takes a [dropzone upload config](#upload-progress)                       |
| `accept`    | `string`                                                      | File-picker `accept`, and the filter for pasted/dropped files. Default `'image/*'`                        |
| `maxSize`   | `number`                                                      | Largest file accepted, in bytes                                                                           |
| `onFailure` | `(failure) => void`                                           | `{ file, reason, error?, message? }` - `reason` is `'unsupported-type' \| 'too-large' \| 'upload-failed'` |

Three ways in, all of them going through your handler: the toolbar button (which opens the file
dialog), **pasting** an image file, and **dropping** one. Images are stored as GFM `![alt](url)`, are
always block-level (that is the only shape the Markdown round-trips), and the URL you resolve to must
be an ordinary `http(s)`/relative one - the Markdown pipeline deliberately refuses `data:` URLs, so a
data URI would not survive a re-render.

While a file uploads, a placeholder takes the image's place - a block the size of an image, with the
upload's progress on it (see below) - and **the caret moves to the line below it right away**, so
writing continues under the image from the moment the upload starts. On success the image replaces the
placeholder where it stands, without disturbing the caret; on failure the placeholder shows that
briefly, removes itself and calls `onFailure`; an upload that resolves to an unsafe URL (`javascript:`, `vbscript:`, a non-image `data:`) counts as a failure with reason `'upload-failed'`. **The value never sees the placeholder** - it carries no
text, so an upload in flight leaves the Markdown (and the undo history) untouched, and a single undo
takes the finished image back out.

Destroying the editor cancels its uploads in flight, even when the tool is provided on a route or the
app: an observable upload is unsubscribed, the `signal` aborts (pass it to `fetch` to abort a promise
upload), and nothing is inserted.

An embedded image is an **atom**: its block is not editable, so the caret cannot sit beside it in what
looks like a line of text, and a document never ends on one (there is always a line after it to type
on). Clicking it opens the popover; <kbd>Backspace</kbd> from the line below removes it.

Clicking an image opens the image popover: the **alt text**, and the action that removes the image
again. The toolbar button opens the same popover when the caret is already on an image. Like the link
editor, it is an anchored card on wider screens and a top sheet on phones.

@example rich-text-editor/rich-text-editor-images 520px

### Upload progress

A plain `upload` function has no progress to report, so the placeholder spins. To show a percentage,
hand it a **dropzone upload config** instead - the same `createDropzoneUpload` used by
[the dropzone](/components/dropzone), which runs the upload as a query and reports its progress:

```ts
provideRichTextEditorImageTool({
  upload: createDropzoneUpload({
    // `reportProgress: true` on the creator is what makes the progress events flow
    queryCreator: postImage,
    selectValue: (response) => response.url,
  }),
});
```

### Without the image tool

Image **files** are refused: pasting or dropping one into a `contenteditable` otherwise has the
browser embed it as a `blob:` URL - a URL that dies with the tab and would be saved into your value.
Pasted _markup_ that references an image by URL still keeps it, with or without the tool.

## Building blocks (`#`/`@`/… triggers)

Opt in to Slack-style autocomplete by adding the `etRichTextEditorTriggers` directive and passing
domain-specific triggers. Typing a trigger character at a word boundary opens a caret-anchored
popup; picking an item inserts an atomic **token chip**. The whole feature (detection, popup,
async sources) lives in a separate directive, so editors that don't use it tree-shake it away -
spread `RICH_TEXT_EDITOR_TRIGGERS_IMPORTS` **in addition to** `RICH_TEXT_EDITOR_IMPORTS`.

```ts
import {
  createRichTextEditorTrigger,
  RICH_TEXT_EDITOR_IMPORTS,
  RICH_TEXT_EDITOR_TRIGGERS_IMPORTS,
} from '@ethlete/components';

const MERGE_FIELDS = [
  { id: 'firstName', label: 'First name' },
  { id: 'lastName', label: 'Last name' },
];

triggers = [
  // static list
  createRichTextEditorTrigger({
    char: '#',
    type: 'block',
    items: MERGE_FIELDS,
    resolveItem: (id) => MERGE_FIELDS.find((f) => f.id === id) ?? null,
  }),
  // search-as-you-type (Promise or Observable)
  createRichTextEditorTrigger({
    char: '@',
    type: 'mention',
    items: (query) => this.userService.search(query),
    resolveItem: (id) => this.userService.byId(id),
  }),
];
```

```html
<et-rich-text-editor [triggers]="triggers" [formField]="form.body" etRichTextEditorTriggers />
```

A picked item is stored in the Markdown value as <code v-pre>{{type:id}}</code> (e.g. <code v-pre>{{block:firstName}}</code>) and
rendered as a labelled chip. Chip labels are resolved from `resolveItem` at render time (the raw
id shows if there's no resolver), so they never go stale. The trigger character is never consumed:
it stays as literal text and the popup only opens at a word boundary - so `user@domain` in an
email never triggers, and pressing <kbd>Escape</kbd> dismisses the popup so you can keep typing the
literal character.

| `RichTextEditorTrigger` field | Type                                                 | Default | Notes                                                                                                           |
| ----------------------------- | ---------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------- |
| `char`                        | `string`                                             | -       | Character that opens the popup (unique per editor).                                                             |
| `type`                        | `string`                                             | -       | Namespaces the token (<code v-pre>{{type:id}}</code>); must match `[a-z][a-z0-9-]*` and be unique.              |
| `items`                       | array \| `(query) => items \| Promise \| Observable` | -       | Static arrays are filtered client-side; function sources own their filtering.                                   |
| `resolveItem`                 | `(id) => item \| null \| Promise \| Observable`      | -       | Resolves a stored id to a chip label. With a static `items` list it is optional - that list already answers it. |
| `allowSpaces`                 | `boolean`                                            | `false` | Keep the popup open when the query contains spaces.                                                             |
| `minQueryLength`              | `number`                                             | `0`     | Minimum query length before items are requested.                                                                |
| `debounceTime`                | `number`                                             | `150`   | Debounce (ms) applied to async function sources.                                                                |

Item ids must match `[A-Za-z0-9._:-]+` so the <code v-pre>{{type:id}}</code> token round-trips through Markdown
untouched (a dev-mode error is thrown otherwise). To render stored token values as chips in a
read-only/display context **without** the interactive picker, provide
`provideRichTextEditorTokenRendering(triggers)` on that component instead of the directive - on an
[`et-rich-text-viewer`](#displaying-a-stored-value), or on a `readonly` editor.

**Pasted text becomes chips again.** Text that spells a token out the way it reads - `#First name`,
the trigger character plus an item's label (or its id, case-insensitively) - is recognized on paste
and inserted as a real chip, for both HTML and plain-text clipboards. That covers the round trip
through anything that flattened chips to text: a plain-text copy, an email template, a spreadsheet
cell. Only triggers with a **static `items` list** can be matched - a search source has nothing to
look through synchronously - and a run must sit at a word boundary, so `#Emails` and `user#Email`
stay literal. Set `parsePastedTokens="false"` on `etRichTextEditorTriggers` to keep such text
literal. Nothing else about a plain-text paste changes: it is still inserted verbatim, Markdown in it
is never interpreted.

### Backing a trigger with `@ethlete/query`

For a [query](/query/queries)-backed trigger, use `createRichTextEditorTriggerWithQuery` - it owns
the search signal (writing the typed text so the query re-executes), maps the response to items, and
surfaces a query failure as the popup's error state. (`@ethlete/components` intentionally depends on
`@ethlete/query`, as `@ethlete/cdk` does; the factory is tree-shaken when unused.)

Like a [query stack](/query/stacks), pass the `queryCreator` plus a reactive `args` builder - the
query is created **once** and re-executes as the user types (the factory owns the search signal and
the `withArgs` feature, so you never write them):

```ts
import { createRichTextEditorTriggerWithQuery } from '@ethlete/components';

class Example {
  triggers = [
    createRichTextEditorTriggerWithQuery({
      char: '@',
      type: 'mention',
      queryCreator: searchUsers,
      // reactive: reading `search()` re-executes the query; return null to skip a request
      args: (search) => (search() ? { queryParams: { q: search() } } : null),
      toItems: (res) => res.items.map((u) => ({ id: u.id, label: u.name })),
      resolveItem: (id) => this.userById(id),
    }),
  ];
}
```

Call the factory from a field initializer or constructor (an injection context), the same place
you'd create a query or a query stack. Returning `null` from `args` (e.g. for an empty query) skips
the request, so the popup shows no results without hitting the backend. For a source other than a
query, use the generic `createRichTextEditorTrigger` with an `Observable`/`Promise` `items` function.

@example rich-text-editor/rich-text-editor-triggers 460px

### Inserting tokens from your own UI

Apps often render their own placeholder/merge-field buttons _outside_ the editor. Instead of
appending token Markdown to the bound value (which lands at the end and resets the caret), insert a
token at the caret - the same result as picking one from the popup - with the editor's own codec and
label resolution. Grab the editor through its `etRichTextEditor` `exportAs` (or a
`viewChild(RichTextEditorDirective)`) and call one method:

- **`insertToken(type, id, opts?)`** - resolves the chip label via the matching trigger's
  `resolveItem`, builds the chip, and inserts it at the caret (or at the end when the editor isn't
  focused), leaving the caret after the chip. `opts.focus` (default `true`) refocuses the editor so
  the user can keep typing.
- **`insertTokenItem(type, item, opts?)`** - the same, for when you already hold the resolved
  `{ id, label }` (e.g. the row a button represents); the label is used as-is, skipping resolution.

```html
<et-rich-text-editor #rte="etRichTextEditor" [triggers]="triggers" etRichTextEditorTriggers />
<button (click)="rte.insertToken('placeholder', 'firstName')" type="button">First name</button>
```

A token codec must be installed - by `etRichTextEditorTriggers` or
`provideRichTextEditorTokenRendering(triggers)` - or the call throws in dev (tokens can't
(de)serialize without one).

A codec provided directly through `RICH_TEXT_EDITOR_TOKEN_CODEC` implements the exported
`RichTextEditorTokenCodec` type, and may set `markdownPattern`, a
`RegExp` matching one token in the Markdown value. The editor and `et-rich-text-viewer` pass it to
`markdownToHtml` as `verbatim`, so Markdown characters in a token id (<span v-pre>`{{field:__x__}}`</span>) stay
literal. The built-in codec sets it.

### Built-in token palette

For a ready-made button row, drop in `et-rich-text-editor-token-palette`, driven by the same
`RichTextEditorTrigger[]`. Each available item becomes a tonal [`et-button`](/components/button)
that inserts its token on click, reusing the label resolution and caret handling above. Static item
sources list all their items; search-only sources (with `minQueryLength`) stay empty, since a
palette is a fixed set rather than a search.

```html
<et-rich-text-editor #rte="etRichTextEditor" [triggers]="triggers" etRichTextEditorTriggers />
<et-rich-text-editor-token-palette [editor]="rte" [triggers]="triggers" />
```

Import it via `RICH_TEXT_EDITOR_TOKEN_PALETTE_IMPORTS`. The **Token Palette** story under
_Rich Text Editor/Triggers_ shows it live.

| `et-rich-text-editor-token-palette` input | Type                      | Default      | Notes                                                         |
| ----------------------------------------- | ------------------------- | ------------ | ------------------------------------------------------------- |
| `editor`                                  | `RichTextEditorDirective` | - (required) | The editor to insert into (a template ref to its directive).  |
| `triggers`                                | `RichTextEditorTrigger[]` | `[]`         | The triggers whose items become chips (use the same array).   |
| `label`                                   | `string \| null`          | `null` ¹     | Accessible name for the palette group.                        |
| `focusEditorOnInsert`                     | `boolean`                 | `true`       | Focus the editor after inserting so the user can keep typing. |

¹ `null` falls through to the editor's `insertToken` [label](/components/localization) (`'Insert token'` by default).

## HTML as the value

Set `valueFormat="html"` when the app stores HTML, for example content that another editor wrote over
the years. `value` is then read and written as HTML; the toolbar, undo, tokens and images work as they
do with Markdown. Give the [viewer](#displaying-a-stored-value) the same format:

```html
<et-rich-text-editor [formField]="form.body" valueFormat="html" />
<et-rich-text-viewer [value]="report.body" valueFormat="html" />
```

**A value nobody edits is never rewritten.** Opening, focusing and leaving the editor keeps the stored
string as it is, character by character, and undoing every edit gives that string back. The first real
edit writes the whole value again in the editor's own spelling: `<b>` becomes `<strong>`, `<i>` becomes
`<em>`, `#ff0000` becomes `rgb(255, 0, 0)`, and everything in the right column below is gone.

| Kept                                                                                      | Dropped                                                                    |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Headings, paragraphs (also blank ones), lists, quotes, code, rules                        | Any other tag; its text stays                                              |
| Bold, italic, underline, strikethrough, `sub`, `sup`                                      | Font family, font size, line height, margins, widths and any other style   |
| Alignment, text and background colours, borders                                           | `class`, `id`, `data-*` and event attributes                               |
| Tables with `colspan`, `rowspan` and `caption`                                            | Scripts, styles, frames, video, audio and SVG, together with their content |
| Links with a safe URL, images with their `width` and `height` in pixels                   | `javascript:` links and other unsafe URLs                                  |
| [Tokens](#building-blocks-triggers), stored as <code v-pre>{{type:id}}</code> in the text | -                                                                          |

The rules are those of [`sanitizeRichTextHtml`](/core/utilities), which runs before anything is shown.
An editor with only blank lines in it writes an empty string.

::: warning The stored string is not cleaned until it is edited
The editor and the viewer never show anything unsafe, but a value nobody edited keeps what was in it.
Where other code shows the same HTML, sanitize it there too.
:::

**Pasting follows the same table.** Pasted HTML goes through `sanitizeRichTextHtml` straight into the
editor, without the Markdown step, and one undo takes the whole paste back. Before that, bold,
italic, underline and strikethrough written as inline styles (Google Docs) become tags, and list
paragraphs from Word become nested lists without their marker text; a numbered heading keeps its number
as text. Text cut or copied in an
HTML editor pastes back into one on the same page as it was. Chrome and Safari write the page's text and background colour onto
everything they copy from elsewhere. The editor drops those, and with them the colour of a piece of
text that was copied on its own.

**Choose Markdown when you can.** It is the better format for new content: it is short, readable in a
diff or an email, carries no colours that clash with a dark theme, and works in the multi-language
editor. Choose HTML when stored HTML must survive, or when colours, blank paragraphs, merged table
cells or image sizes matter - Markdown has no way to write those.

What HTML mode does not do:

- **It does not convert.** `valueFormat` says how `value` is written. Changing it at run time reads the
  current string in the new format and starts a fresh undo history, so set the converted `value` along
  with it (`markdownToHtml` and `htmlToMarkdown` from `@ethlete/core`).
- **There is no colour tool.** Colours in the stored HTML stay and can be typed into, but the toolbar
  cannot set or remove one. A fixed colour also stays the same in a light and a dark theme.
- **Dragging text can lose a little.** Safari drops bold from dragged text and Firefox the colour of
  its block, since the browser moves the text itself.
- **The [multi-language editor](#multi-language-rich-text-editor) takes Markdown only.** It would show
  the tags of an HTML value as text.

## Displaying a stored value

`et-rich-text-viewer` renders an editor value - Markdown, or [HTML](#html-as-the-value) with
`valueFormat="html"` - for display. It uses the editor's own reading of the value and the same content stylesheet as the editable region, so a
value reads the same in both, but it ships none of the editor: no toolbar, no selection handling, no
tools. An app that only displays content pays about 12 kB gz for it, against roughly 52 kB for the bare
editor.

```ts
import { RichTextViewerComponent } from '@ethlete/components';
```

```html
<et-rich-text-viewer [value]="report.body" />
```

@example rich-text-editor/rich-text-viewer-beside-editor 560px

| Input         | Type                          | Default      | Description                                                        |
| ------------- | ----------------------------- | ------------ | ------------------------------------------------------------------ |
| `value`       | `string \| null \| undefined` | `''`         | The value an `et-rich-text-editor` produced.                       |
| `valueFormat` | `'markdown' \| 'html'`        | `'markdown'` | The format of `value`, the same as on the editor that produced it. |

- **Safe by construction.** Raw HTML in a Markdown value is escaped and shown as text, an HTML value is
  sanitized, and link and image
  URLs with a `javascript:` or `vbscript:` scheme, or a `data:` URL that is not a raster image, are
  dropped - the same rules the editor applies when it renders a value. Only the markup the editor itself can produce reaches the
  DOM, so a value typed into an API by hand cannot inject a script.
- **Tokens.** Provide `provideRichTextEditorTokenRendering(triggers)` on the component (or a parent)
  with the triggers the content was authored with, and <code v-pre>{{type:id}}</code> tokens render as labelled chips.
  Without it they stay literal text.
- **Tables and images** get the editor's table and image styles, injected only once a rendered value
  contains one.
- **Typography is inherited.** Like the editor, which takes its font from the form field, the viewer
  takes font family, size and color from where it sits. The content tokens under
  [Theming](#theming) (`--et-rich-text-editor-content-gap`, `-quote-*`, `-code-block-radius`,
  `-image-radius`, `-token-*`) apply to both.

The viewer has no chrome of its own - no padding, border or minimum height.

`@ethlete/contentful`'s `et-contentful-rich-text-renderer` is not an alternative to it: that one
renders a Contentful rich-text JSON document, this one renders the value the editor stores.

## Multi-language rich text editor

`et-multi-language-rich-text-editor` wraps the editor above to author the same content in several
languages. Its value is a **`Record<languageCode, markdown>`** (one form field holds every
translation), and a switcher in the toolbar changes which language you edit. The language list is
consumer-provided - nothing is hard-wired - so pass a required `languages` array:

```html
<et-form-field>
  <et-label>Description</et-label>
  <et-multi-language-rich-text-editor
    [formField]="demoForm.translations"
    [languages]="[
      { code: 'en', label: 'English' },
      { code: 'de', label: 'Deutsch' },
      { code: 'fr', label: 'Français' },
    ]"
  />
</et-form-field>
```

```ts
// the field value groups all translations
demoForm.translations().value(); // { en: '# Hello', de: '# Hallo', fr: '' }
```

Each language `{ code, label, icon? }` maps its Markdown under `code`; the first language is active
initially. It embeds a plain `et-rich-text-editor`, so `tools`, `autoformat`, `placeholder`,
`provideRichTextEditorTools` (the fallback when `tools` is not set) and the field chrome all work the
same - the switcher tool is prepended to the toolbar automatically. The `touched` state is forwarded
both ways, so a submit shows a `requiredLanguages` error and a form reset clears it. Switching the language starts a fresh undo history, so undo never
brings back text typed under another language.

**Seeing which languages still need content.** The toolbar switcher shows the active language code
with a badge dot while any language is empty. Opening it marks the active language with a leading
check and shows a trailing status dot per language - solid when it has content, hollow while it is
still empty (announced as `RICH_TEXT_EDITOR_LABELS.languageFilled` / `languageEmpty`, `'has content'` /
`'empty'`); while any language is empty, the trigger's accessible name also says so
(`languageMissing(count)`). Emptiness is "trimmed Markdown is blank", so it reflects real content, not just edits.
Translations stored under a code not in `languages` are preserved untouched (never dropped) and
don't affect the status counts.

The multi-language editor takes the single editor's `labels`, `hidden`, `warnings`, `aria-label` and
`aria-labelledby` inputs and hands them to the editor it embeds.

@example rich-text-editor/rich-text-editor-multi-language-with-existing-translations 420px

**Tokens in every language.** `etRichTextEditorTriggers` cannot sit on the multi-language editor,
since the editor it needs is inside the template. Pass `triggers` (and optionally
`parsePastedTokens`) to the multi-language editor instead; it applies them to the editor it embeds.
The embedded `RichTextEditorDirective` is on the `editor()` signal - one instance edits every
language, so `insertToken()` and the token palette always write into the active language:

```html
<et-multi-language-rich-text-editor #body [formField]="form.body" [languages]="languages" [triggers]="triggers" />

@if (body.editor(); as editor) {
<et-rich-text-editor-token-palette [editor]="editor" [triggers]="triggers" />
}
```

`editor()` is `undefined` until the embedded editor renders, and while `languages` is invalid.

@example rich-text-editor/rich-text-editor-multi-language-with-triggers 420px

**Requiring translations.** To make specific languages mandatory, add the exported `requiredLanguages`
validator to your `form()` schema - a missing translation then surfaces as a normal form-field error,
the same channel every other control uses:

```ts
import { requiredLanguages } from '@ethlete/components';

demoForm = form(this.model, (s) => {
  requiredLanguages(s.translations, { codes: ['en', 'de'] });
});
```

`codes` also takes a function, which is re-read on every validation - pass `() => this.requiredCodes()`
to follow a signal. The default message is English (`Missing translations: en`); `message` replaces
it, either as a string or as a function of the missing codes, which is the localization path:

```ts
requiredLanguages(s.translations, {
  codes: () => this.requiredCodes(),
  message: (missing) => `Fehlende Übersetzungen: ${missing.join(', ')}`,
});
```

The languages are checked when they change: an empty `languages` list (`ET2600`) or a duplicate code
(`ET2601`) is reported through the `ErrorHandler` and the editor renders nothing. The `'language'`
switcher tool only works inside the multi-language editor; placed in a bare `et-rich-text-editor` it
reports `ET2602`. See [`ET26xx`](/components/error-codes#multi-language-rich-text-editor-et26xx).

## Headless editor

`[etRichTextEditor]` carries the value, history, tools and formatting commands without a template of
its own. Render your own `contenteditable` and hand it to the directive with `attachEditable()` once
it exists. The directive renders the value into the element, keeps it in sync when the value changes
from outside, and handles the element's events the same way `et-rich-text-editor` does: undo and redo
shortcuts, list indentation, leaving a code block, paste normalization, refusing dropped files, Markdown
autoformat (`provideRichTextEditorAutoformat()`), the hooks of provided tools such as
`provideRichTextEditorImageTool()`, and `touched` on blur. Attaching another element (or `null`)
releases the previous one.

```ts
@Component({
  imports: [RichTextEditorDirective],
  template: `
    <div #notesEditor="etRichTextEditor" [(value)]="notes" etRichTextEditor aria-label="Notes">
      <button (click)="notesEditor.toggleBold()" type="button">Bold</button>
      <div #editable contenteditable="true" role="textbox"></div>
    </div>
  `,
})
export class NotesComponent {
  notes = signal('');
  editor = viewChild.required(RichTextEditorDirective);
  editable = viewChild.required<ElementRef<HTMLElement>>('editable');

  constructor() {
    afterNextRender(() => this.editor().attachEditable(this.editable().nativeElement));
  }
}
```

The toolbar, the ARIA attributes on the editable element and the docked toolbar on touch devices are
what the component adds on top.

## Localization

Every string the editor renders - both toolbars' names, each tool, the block-style menu, the link
editor's fields and actions, the `prompt()` fallback (`linkPrompt`), the token popup's empty and
error states (`noResults`, `loadFailed`), and the table/alignment menus - comes from
`RICH_TEXT_EDITOR_LABELS`.
Override it app-wide, or per editor with the `labels` input:

```ts
provideRichTextEditorLabels({
  toolbar: 'Textformatierung',
  bold: 'Fett',
  heading: (level) => `Überschrift ${level}`,
  linkEditorAdd: 'Link hinzufügen',
  languageMissing: (count) => (count === 1 ? '1 Sprache fehlt' : `${count} Sprachen fehlen`),
});
```

The tool keys (`bold`, `italic`, `link`, `align`, `table`, `language`, …) are named after their tool
tokens, which is how the toolbar looks a button's name up. A tool **your** app registers through
`RICH_TEXT_EDITOR_TOOL` keeps the `label` on its own definition instead - you wrote that string, so
it is already in your language. See the [localization guide](/components/localization).

## Accessibility

The editable region is a `role="textbox" aria-multiline="true"` and inherits the field shell's
`aria-describedby` / `aria-labelledby` / `*`-marker wiring, so errors and hints work exactly as they
do for [text fields](/components/forms#validation-accessibility). A `required` editor also announces
itself as required (`aria-required`), and an editor named from outside its field takes `aria-label` /
`aria-labelledby` on the control itself. Toolbar buttons expose their
pressed state - buttons that open a menu or popover (block style, alignment, table, link) also show
it while their popover is open (announced via `aria-expanded`, not `aria-pressed`, for the menu
triggers). Undo and redo are actions rather than toggles, so they never report a pressed state; they
are `disabled` when there is nothing to take back or replay. The [selection toolbar](#the-selection-toolbar) is a pointer-only enhancement and never
removes an action that isn't also reachable from the always-visible static toolbar.

An embedded image carries the **alt text** from its popover - empty means decorative, which is the
right answer often enough to be the default. While one uploads, its placeholder is a `role="img"`
whose name says so, and a failed upload says that instead before it disappears.

On touch devices the toolbar docks above the on-screen keyboard while the editor is being edited (the
platform's own selection menu owns the top of the screen). Give your app's viewport meta
`interactive-widget=resizes-content` and that placement is exact and free:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content" />
```

Chrome's default (`resizes-visual`) leaves the layout viewport at full height when the keyboard opens,
so anything `position: fixed; bottom: 0` ends up _behind_ the keyboard - measured on Android Chrome: a
628px layout viewport with only 272px visible, i.e. a fixed bar 356px out of sight. The editor
therefore measures the keyboard from `visualViewport` and offsets the bar itself, which is also what
iOS Safari needs. With the meta above, that measurement resolves to zero and the plain fixed position
does the work.

Tools that do not fit the docked bar scroll horizontally, under an auto-hiding
[`et-scrollbar`](/components/scrollbar) at the bar's bottom edge.

The toolbar follows the [ARIA toolbar pattern](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/):
it is a single tab stop. Tab moves focus into it (onto the last-used button),
<kbd>ArrowLeft</kbd>/<kbd>ArrowRight</kbd> move between buttons (wrapping at the ends,
<kbd>Home</kbd>/<kbd>End</kbd> jump to the first/last), and pressing Tab again moves on to the
editor content instead of stepping through every button.

## Theming

Public design tokens, overridable in your CSS scope - all colors resolve through the
[surface/color theme systems](/core/theming):

| Component                            | Tokens                                                                                                                                                                                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `et-rich-text-editor`                | `--et-rich-text-editor-toolbar-gap`, `-toolbar-padding`, `-button-radius`, `-min-height`, `-content-gap`, `-quote-indent`, `-quote-bar-width`, `-code-block-radius`, `-image-radius`, `-image-upload-height`, `-token-radius`, `-token-padding-inline` |
| `et-rich-text-viewer`                | The content tokens of `et-rich-text-editor`: `-content-gap`, `-quote-indent`, `-quote-bar-width`, `-code-block-radius`, `-image-radius`, `-token-radius`, `-token-padding-inline`                                                                      |
| `et-rich-text-editor-link-editor`    | `--et-rich-text-editor-link-editor-width`, `-radius`, `-gap`, `-padding`                                                                                                                                                                               |
| `et-rich-text-editor-image-editor`   | `--et-rich-text-editor-image-editor-width`, `-radius`, `-gap`, `-padding`, `-thumb-size`                                                                                                                                                               |
| `et-rich-text-editor-token-palette`  | `--et-rich-text-editor-token-palette-gap` (buttons follow the `et-button` `tonal` variant)                                                                                                                                                             |
| `et-multi-language-rich-text-editor` | `--et-multi-language-rich-text-editor-badge-size`, `-dot-size` (plus every `et-rich-text-editor` token, inherited by the embedded editor)                                                                                                              |

## Error codes

The trigger/token building blocks throw [`ET25xx`](/components/error-codes#rich-text-editor-et25xx)
in dev mode (duplicate trigger char/type, a trigger `char` that is not exactly one character, invalid
token type/id - a trigger's `type` is checked as soon as the triggers are set - triggers used outside an
editor, `insertToken` called with no token codec installed, or `RICH_TEXT_EDITOR_TOOL` provided without
`multi: true`).

Calling a command whose tool was never provided - `toggleBlockquote()`, `toggleCodeBlock()`,
`toggleHeading()`, `setHeading()` (both take a level `1`-`6`), `applyLink()`, `removeLink()`, `promptForLink()` - throws `ET2506`
in dev mode and names the provider to add. In production it is a no-op. The hooks the editor calls
itself (autoformat, the key handling) never throw; they just skip what is not there.
