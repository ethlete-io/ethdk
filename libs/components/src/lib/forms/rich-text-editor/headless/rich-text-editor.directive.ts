import { DOCUMENT } from '@angular/common';
import {
  booleanAttribute,
  computed,
  DestroyRef,
  Directive,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormValueControl, ValidationError } from '@angular/forms/signals';
import {
  htmlToMarkdown,
  injectRenderer,
  injectStyleManager,
  isSafeLinkUrl,
  MARKDOWN_VERBATIM_ATTR,
  markdownToHtml,
  mountEasingTokens,
  RuntimeError,
  sanitizeRichTextHtml,
} from '@ethlete/core';
import { fromEvent, tap } from 'rxjs';
import { KBD_PLATFORM } from '../../../kbd';
import { FORM_FIELD_CONTROL_TYPES, FORM_FIELD_TOKEN, FormFieldControl } from '../../form-field/headless';
import { RICH_TEXT_EDITOR_ERROR_CODES } from '../rich-text-editor-errors';
import { injectRichTextEditorLabels, RichTextEditorLabels } from '../rich-text-editor-labels';
import { RICH_TEXT_EDITOR_TOKEN_CODEC } from '../rich-text-editor-token-codec.token';
import {
  DEFAULT_RICH_TEXT_EDITOR_TOOLS,
  RICH_TEXT_EDITOR_TOOL_BUTTONS,
  RICH_TEXT_EDITOR_TOOLS,
  injectRichTextEditorTools,
  RichTextEditorTool,
  RichTextEditorToolDefinition,
} from '../rich-text-editor-tools';
import { RichTextEditorTriggerItem } from '../rich-text-editor-trigger';
import {
  injectRichTextEditorDom,
  InlineTag,
  provideRichTextEditorDom,
  RichTextMarkStates,
} from './internals/rich-text-editor-dom';
import {
  ALIGN_CLASS_PREFIX,
  EditableSelection,
  EditorRenderer,
  RichTextEditorHeadingLevel,
  MARK_SELECTOR,
  unwrapEmptyMarks,
} from './internals/rich-text-editor-dom-core';
import { injectRegisteredRichTextEditorTools } from './internals/rich-text-editor-registered-tools';
import {
  cloneSelection,
  readEditorCopy,
  rememberEditorCopy,
  removePageColors,
  shapePastedBlocks,
} from './internals/rich-text-editor-clipboard';
import { clipboardPlainText } from './internals/rich-text-editor-dom-paste';
import { shapeForeignHtml } from './internals/rich-text-editor-foreign-paste';
import {
  alignStylesToClasses,
  cloneContent,
  INERT_STYLE_ATTRIBUTE,
  isBlankHtml,
  NO_STORED_LINES,
  readHtmlValue,
  readOwnColors,
  readStoredLines,
  renameStyleAttributes,
  restoreStyleAttributes,
  RichTextValueFormat,
  selectsWholeContent,
  withEditorMarks,
  writeStyledHtml,
} from './internals/rich-text-editor-html-value';
import { createRichTextEditorHistory, RichTextEditorHistoryEntry } from './internals/rich-text-editor-history';
import {
  assertValidToken,
  buildChipElement,
  escapeHtmlText,
  RichTextEditorTokenChip,
  RichTextEditorTokenCodec,
} from './internals/rich-text-editor-token';
import { mountTextFieldShellStyles } from '../../form-field/form-field-text-shell-styles.component';
import { FormFieldRichTextStylesComponent } from '../../form-field/form-field-rich-text-styles.component';
import { FieldStateControlDirective } from '../../form-field/headless/field-state-control.directive';

export type { RichTextEditorHeadingLevel, RichTextValueFormat };

const NAVIGATION_KEYS = /* @__PURE__ */ new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Escape',
  'Delete',
  'Backspace',
]);

const INLINE_RUN_BOUNDARY = /^(?:P|DIV|H[1-6]|UL|OL|BLOCKQUOTE|PRE|TABLE|FIGURE|HR)$/;

const hasContent = (node: Node) =>
  (node.textContent ?? '').trim().length > 0 || (node instanceof Element && node.tagName !== 'BR');

// Chrome's native Enter after a first line typed into an empty editor leaves that line a bare text
// run and puts the next one in a `<div>`; unwrapped, the paragraph break serializes as a soft one, and
// a list made from the next line reads back as text of the first.
const wrapFirstLine = (root: HTMLElement, renderer: EditorRenderer) => {
  const nodes = [...root.childNodes];
  const boundary = nodes.findIndex((node) => node instanceof Element && INLINE_RUN_BOUNDARY.test(node.tagName));
  const run = nodes.slice(0, boundary);
  const [first] = run;

  if (!first || boundary < 1 || !/^(?:DIV|UL|OL)$/.test((nodes[boundary] as Element).tagName) || !run.some(hasContent))
    return;

  const paragraph = renderer.createElement('p') as HTMLElement;

  renderer.insertBefore(root, paragraph, first);
  for (const node of run) renderer.appendChild(paragraph, node);
};

const stripPastedAlignment = (body: HTMLElement, renderer: EditorRenderer) => {
  // eslint-disable-next-line ethlete/no-dom-query -- parsed clipboard document, not the editor's DOM
  for (const el of body.querySelectorAll<HTMLElement>(`[${INERT_STYLE_ATTRIBUTE}], [class*="${ALIGN_CLASS_PREFIX}"]`)) {
    renderer.removeAttribute(el, INERT_STYLE_ATTRIBUTE);

    for (const name of [...el.classList]) {
      if (name.startsWith(ALIGN_CLASS_PREFIX)) renderer.removeClass(el, name);
    }
  }
};

const takeTextBeforeCaret = (editable: EditableSelection | null, text: string) => {
  if (!editable?.range.collapsed) return null;

  const { startContainer: node, startOffset: end } = editable.range;

  if (node.nodeType !== Node.TEXT_NODE || !(node as Text).data.slice(0, end).endsWith(text)) return null;

  const start = end - text.length;

  (node as Text).deleteData(start, text.length);
  editable.selection.collapse(node, start);

  return () => {
    (node as Text).insertData(start, text);
    editable.selection.collapse(node, end);
  };
};

const AUTOFORMAT_CHARS = ' *_~`';

const collectTextNodes = (root: HTMLElement) => {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];

  while (walker.nextNode()) nodes.push(walker.currentNode as Text);

  return nodes;
};

/** Every call must sit inside an `ngDevMode` branch - that is what keeps these strings out of a production bundle. */
type InlineMarkStates = Pick<RichTextMarkStates, 'bold' | 'italic' | 'strike' | 'underline' | 'code'>;

const inlineMarkStates = (tags: InlineTag[]): InlineMarkStates => ({
  bold: tags.includes('strong'),
  italic: tags.includes('em'),
  strike: tags.includes('del'),
  underline: tags.includes('u'),
  code: tags.includes('code'),
});

const TOOL_PROVIDERS: Partial<Record<string, string>> = {
  heading: 'provideRichTextEditorHeadingTool()',
  blockquote: 'provideRichTextEditorBlockquoteTool()',
  codeBlock: 'provideRichTextEditorCodeBlockTool()',
  link: 'provideRichTextEditorLinkTool()',
  align: 'provideRichTextEditorAlignmentTool()',
  table: 'provideRichTextEditorTableTool()',
  image: 'provideRichTextEditorImageTool()',
};

const missingToolWarning = (tool: string) => {
  const provider = TOOL_PROVIDERS[tool];

  return provider
    ? `[etRichTextEditor] The '${tool}' tool is configured but not provided, so the toolbar leaves it out. Add ${provider} to a component or route's providers.`
    : `[etRichTextEditor] The '${tool}' tool is configured but no tool registers that token, so the toolbar leaves it out. Check the spelling, or register it with provideRichTextEditorTool().`;
};

const missingDomFeature = (method: string, provider: string) =>
  new RuntimeError(
    RICH_TEXT_EDITOR_ERROR_CODES.DOM_FEATURE_NOT_PROVIDED,
    `${method} requires ${provider}(). Add it to a component or route's providers so this editor has the DOM operations it drives.`,
  );

/**
 * Headless rich text editor form control: edits formatted content as `value` and exposes the
 * editor commands, without styling.
 */
@Directive({
  selector: '[etRichTextEditor]',
  exportAs: 'etRichTextEditor',
  providers: [provideRichTextEditorDom()],
})
export class RichTextEditorDirective
  extends FieldStateControlDirective
  implements FormValueControl<string>, FormFieldControl
{
  private formField = inject(FORM_FIELD_TOKEN, { optional: true });
  private destroyRef = inject(DestroyRef);
  private document = inject(DOCUMENT);
  private platform = inject(KBD_PLATFORM);
  private renderer = injectRenderer();
  private toolsConfig = injectRichTextEditorTools();
  private injectedLabels = injectRichTextEditorLabels();

  private registeredTools = injectRegisteredRichTextEditorTools();

  /** @internal */
  public editorDom = injectRichTextEditorDom();

  public value = model('');
  public touched = model(false);
  public disabled = input(false, { transform: booleanAttribute });
  public readonly = input(false, { transform: booleanAttribute });
  public invalid = input(false, { transform: booleanAttribute });
  public errors = input<readonly ValidationError.WithOptionalFieldTree[]>([]);
  public required = input(false, { transform: booleanAttribute });
  public name = input('');
  public placeholder = input('');

  /**
   * How `value` is read and written. With `'html'` the value is sanitized HTML: blank paragraphs, alignment,
   * colours, tables and image sizes stay, and a value the user does not edit is never rewritten.
   */
  public valueFormat = input<RichTextValueFormat>('markdown');

  /** Which formatting tools the toolbar renders, and in what order. Falls back to the value from
   *  `provideRichTextEditorTools` (or the full default set). */
  public tools = input<readonly RichTextEditorTool[] | null>(null);

  /** Markdown autoformat while typing: `- `, `1. ` and `# `–`### ` at a line start convert into
   *  lists/headings, and closing `**bold**`, `*italic*`, `` `code` ``, `~~strike~~`, `__`/`_` runs
   *  convert into their marks. Registered token-trigger characters never autoformat. Switches off
   *  what `provideRichTextEditorAutoformat()` turned on; without that provider there is nothing to
   *  switch off. */
  public autoformat = input(true, { transform: booleanAttribute });

  /**
   * Per-instance overrides for the editor's strings, merged over the injected `RICH_TEXT_EDITOR_LABELS`.
   * Prefer `provideRichTextEditorLabels` for app-wide localization; use this for a one-off wording.
   */
  public labels = input<Partial<RichTextEditorLabels> | null>(null);

  public touch = output<void>();

  private history = createRichTextEditorHistory();
  private beforeDrag: RichTextEditorHistoryEntry | null = null;

  /** @internal */
  public toolDefs = ((): ReadonlyMap<string, RichTextEditorToolDefinition> => {
    const defs = new Map<string, RichTextEditorToolDefinition>();

    for (const [token, button] of Object.entries(RICH_TEXT_EDITOR_TOOL_BUTTONS)) {
      if (button) defs.set(token, { token, ...button });
    }

    for (const def of this.registeredTools) defs.set(def.token, def);

    return defs;
  })();

  /**
   * Resolved toolbar tools: the `tools` input if set, otherwise the provided/default config, with
   * every token that has no definition dropped, and no doubled or dangling divider left behind.
   */
  public resolvedTools = computed(() => {
    const configured = this.tools() ?? this.toolsConfig.tools;
    const rendered: RichTextEditorTool[] = [];

    for (const tool of configured) {
      if (tool !== RICH_TEXT_EDITOR_TOOLS.DIVIDER) {
        if (this.toolDefs.has(tool)) rendered.push(tool);
      } else if (rendered.length && rendered[rendered.length - 1] !== RICH_TEXT_EDITOR_TOOLS.DIVIDER) {
        rendered.push(tool);
      }
    }

    if (rendered[rendered.length - 1] === RICH_TEXT_EDITOR_TOOLS.DIVIDER) rendered.pop();

    return rendered;
  });

  /** The strings in effect here: the injected label set with this instance's `labels` applied. */
  public resolvedLabels = computed<RichTextEditorLabels>(() => ({ ...this.injectedLabels(), ...this.labels() }));

  /** @internal `null` when no codec is installed, in which case token markdown stays plain text. */
  public tokenCodec = signal<RichTextEditorTokenCodec | null>(inject(RICH_TEXT_EDITOR_TOKEN_CODEC, { optional: true }));

  public shouldDisplayError = computed(() => this.touched() && this.invalid());
  public hasValue = computed(() => {
    const value = this.value() ?? '';

    return this.valueFormat() === 'html' ? !isBlankHtml(value) : value.trim().length > 0;
  });

  /** Whether {@link undo} would do anything: there is an edit left to take back, and the editor
   *  can currently be edited at all. */
  public canUndo = computed(() => this.canEdit() && this.history.canUndo());

  /** Whether {@link redo} would do anything - see {@link canUndo}. */
  public canRedo = computed(() => this.canEdit() && this.history.canRedo());

  public describedBy = signal<string | null>(null);
  public controlType = signal(FORM_FIELD_CONTROL_TYPES.RICH_TEXT);
  public focused = signal(false);

  private boldActiveState = signal(false);
  public boldActive = this.boldActiveState.asReadonly();
  private italicActiveState = signal(false);
  public italicActive = this.italicActiveState.asReadonly();
  private strikeActiveState = signal(false);
  public strikeActive = this.strikeActiveState.asReadonly();
  private underlineActiveState = signal(false);
  public underlineActive = this.underlineActiveState.asReadonly();
  private codeActiveState = signal(false);
  public codeActive = this.codeActiveState.asReadonly();
  private unorderedListActiveState = signal(false);
  public unorderedListActive = this.unorderedListActiveState.asReadonly();
  private orderedListActiveState = signal(false);
  public orderedListActive = this.orderedListActiveState.asReadonly();
  private linkActiveState = signal(false);
  public linkActive = this.linkActiveState.asReadonly();
  private blockquoteActiveState = signal(false);
  public blockquoteActive = this.blockquoteActiveState.asReadonly();

  /** Whether the caret sits in a fenced code block, where the value is literal text. */
  private codeBlockActiveState = signal(false);
  public codeBlockActive = this.codeBlockActiveState.asReadonly();

  private headingLevelState = signal<RichTextEditorHeadingLevel | null>(null);
  public headingLevel = this.headingLevelState.asReadonly();

  /** Whether the selection sits inside a table cell. */
  private inTableCellState = signal(false);
  public inTableCell = this.inTableCellState.asReadonly();

  public headingToolDisabled = computed(
    () =>
      this.inTableCell() ||
      this.unorderedListActive() ||
      this.orderedListActive() ||
      this.blockquoteActive() ||
      this.codeBlockActive(),
  );

  private inList = computed(() => this.unorderedListActive() || this.orderedListActive());

  public listToolDisabled = computed(() => this.inTableCell() || this.blockquoteActive() || this.codeBlockActive());

  public blockquoteToolDisabled = computed(() => this.inTableCell() || this.codeBlockActive() || this.inList());

  public codeBlockToolDisabled = computed(() => this.inTableCell() || this.blockquoteActive() || this.inList());

  /** @internal `null` means "follow the caret"; a list means the next typed text is wrapped in exactly these marks. */
  public pendingMarks = signal<InlineTag[] | null>(null);

  /** @internal Autoformat rules keyed on these characters never fire, so a `#` trigger keeps opening its autocomplete instead of becoming a heading. */
  public autoformatReservedChars = signal<readonly string[]>([]);

  /** @internal `true` while a token-trigger popup run is active - suspends all autoformat. */
  public autoformatSuppressed = signal(false);

  /** @internal */
  public parsePastedTokens = signal(true);

  /** @internal */
  public lastEmittedMarkdown: string | null = null;

  /** @internal `null` for a bare `[etRichTextEditor]` with no popover, where {@link promptForLink} falls back to a native prompt. */
  public openLinkEditor = signal<(() => void) | null>(null);

  /** @internal */
  public linkEditorOpen = signal(false);

  private renderedFormat: RichTextValueFormat = 'markdown';
  private storedLines = NO_STORED_LINES;
  private ownColors: ReadonlySet<string> = new Set();
  private unedited: { value: string; html: string } | null = null;

  private detachEditableListeners: (() => void) | null = null;

  constructor() {
    mountEasingTokens();
    super();

    injectStyleManager().mount(FormFieldRichTextStylesComponent);

    mountTextFieldShellStyles();

    this.formField?.registerControl(this);
    this.destroyRef.onDestroy(() => this.formField?.unregisterControl(this));
    this.destroyRef.onDestroy(() => {
      for (const tool of this.registeredTools) tool.editorDestroyed?.(this);
    });
    this.destroyRef.onDestroy(() => this.detachEditableListeners?.());

    fromEvent(this.document, 'selectionchange')
      .pipe(
        tap(() => {
          this.refreshActiveMarks();
          this.recordHistorySelection();
        }),
        takeUntilDestroyed(),
      )
      .subscribe();

    if (ngDevMode) this.warnAboutMissingTools();

    // Skips the user's own edits: those already match `lastEmittedMarkdown`, and re-rendering them would reset the caret.
    effect(() => {
      const markdown = this.value() ?? '';

      if (this.valueFormat() === this.renderedFormat && markdown === this.lastEmittedMarkdown) return;

      untracked(() => this.renderExternalValue(markdown));
    });
  }

  /**
   * Attaches the `contenteditable` element this editor edits, renders the current value into it and
   * handles its input, keyboard, clipboard, drop, click and focus events. A headless host calls it
   * once its element exists; attaching another element (or `null`) releases the previous one.
   */
  public attachEditable(element: HTMLElement | null) {
    this.detachEditableListeners?.();
    this.detachEditableListeners = null;
    this.editorDom.root.set(element);

    if (!element) return;

    this.detachEditableListeners = this.listenToEditable(element);
    this.renderExternalValue();
  }

  public activate() {
    this.focus();
  }

  public focus(options?: FocusOptions) {
    if (this.disabled()) return;

    const el = this.editorDom.root();

    // Re-focusing a contenteditable that already holds the caret collapses the selection to its
    // start, so only focus when the editor isn't already focused (e.g. a click on the frame padding).
    if (!el || el.ownerDocument.activeElement === el) return;

    el.focus(options);
  }

  /**
   * Reads the DOM back into `value` and refreshes the toolbar state - the single point every edit
   * funnels through.
   *
   * @param opts.boundary Commit as its own history entry instead of extending the running typing
   *   burst. Every programmatic rewrite (paste, autoformat, a tool, a token insert) passes `true`,
   *   so a single undo takes the whole rewrite back.
   */
  public syncFromDom(opts?: { boundary?: boolean }) {
    const root = this.editorDom.root();

    if (!root) return;

    // A native edit can leave the wrapper of a code block or quote behind after its content was
    // deleted whole - only the browser produces those, so this only runs on the native input path.
    if (!opts?.boundary) {
      this.editorDom.codeBlock?.repairCodeBlock();
      this.editorDom.blockquote?.repairEmptyQuotes();
    }

    const markdown =
      this.valueFormat() === 'html' ? this.readHtml(root) : htmlToMarkdown(this.serializeCleanHtml(root));

    // Applied after reading, so it can never change what was read.
    this.normalizeContent(root);

    this.lastEmittedMarkdown = markdown;
    this.value.set(markdown);
    this.history.commit({ value: markdown, selection: this.editorDom.readSelectionOffsets() }, opts?.boundary);
    this.refreshActiveMarks();
  }

  /** @internal */
  public recordHistorySelection() {
    const offsets = this.editorDom.readSelectionOffsets();

    if (offsets) this.history.recordSelection(offsets);
  }

  /**
   * Restores the value from before the last edit. A burst of typing goes back a word at a time;
   * every programmatic rewrite (paste normalization, autoformat, a tool, a token insert) goes back
   * in one step.
   */
  public undo() {
    if (!this.canEdit()) return;

    this.applyHistoryEntry(this.history.undo());
  }

  /** Reapplies the last undone edit. */
  public redo() {
    if (!this.canEdit()) return;

    this.applyHistoryEntry(this.history.redo());
  }

  /** @internal Restarts the history: an outside write is a new document, so undo must not reach back into the previous one's states. */
  public renderExternalValue(markdown = this.value() ?? '') {
    const root = this.editorDom.root();
    const caret = root && root.ownerDocument.activeElement === root ? this.editorDom.readSelectionOffsets() : null;

    if (!this.writeValueToDom(markdown)) return;

    this.history.reset(markdown);
    this.pendingMarks.set(null);

    if (caret) this.editorDom.restoreSelectionOffsets(caret);

    this.refreshActiveMarks();
  }

  public refreshActiveMarks() {
    const pending = this.pendingMarks();

    if (pending !== null) {
      const states = this.editorDom.markStates();

      this.reflectMarks(inlineMarkStates(pending));
      this.reflectBlockStates(states);

      return;
    }

    const states = this.editorDom.markStates();

    this.reflectMarks(states);
    this.unorderedListActiveState.set(states?.unorderedList ?? false);
    this.orderedListActiveState.set(states?.orderedList ?? false);
    this.linkActiveState.set(states?.link ?? false);
    this.reflectBlockStates(states);
  }

  public toggleBold() {
    this.toggleMark('strong');
  }

  public toggleItalic() {
    this.toggleMark('em');
  }

  public toggleStrikethrough() {
    this.toggleMark('del');
  }

  public toggleUnderline() {
    this.toggleMark('u');
  }

  public toggleInlineCode() {
    this.toggleMark('code');
  }

  /**
   * Runs markdown autoformat for a single typed character (called from `beforeinput`). Returns `true`
   * when the character was consumed by a conversion.
   */
  public handleAutoformat(data: string) {
    const autoformat = this.editorDom.autoformat;

    if (
      !autoformat ||
      !this.autoformat() ||
      this.autoformatSuppressed() ||
      this.disabled() ||
      this.readonly() ||
      !this.editorDom.root()
    ) {
      return false;
    }

    const reserved = new Set(this.autoformatReservedChars());
    const isReserved = (char: string) => reserved.has(char);

    const handled =
      data === ' '
        ? autoformat.applyBlockAutoformat(isReserved)
        : data.length === 1 && '*_~`'.includes(data)
          ? autoformat.applyInlineAutoformat(data, isReserved)
          : false;

    if (handled) this.syncFromDom({ boundary: true });

    return handled;
  }

  public consumePendingInsert(text: string) {
    const pending = this.pendingMarks();

    if (pending === null) return false;

    this.pendingMarks.set(null);

    if (!this.editorDom.getSelection()?.range.collapsed) return false;

    this.runCommand(() => this.editorDom.insertInlineText(text, pending));

    return true;
  }

  public clearPendingMarks() {
    if (this.pendingMarks() !== null) {
      this.pendingMarks.set(null);
      this.refreshActiveMarks();
    }
  }

  public toggleUnorderedList() {
    this.runCommand(() => this.editorDom.toggleList('ul'));
  }

  public toggleOrderedList() {
    this.runCommand(() => this.editorDom.toggleList('ol'));
  }

  /** Quotes the selected blocks as `> ` lines, or lifts the caret's quote out one nesting level.
   *  Needs `provideRichTextEditorBlockquoteTool()`. */
  public toggleBlockquote() {
    const { blockquote } = this.editorDom;

    if (!blockquote) {
      if (ngDevMode) throw missingDomFeature('toggleBlockquote', 'provideRichTextEditorBlockquoteTool');

      return;
    }

    this.runCommand(() => blockquote.toggleBlockquote());
  }

  /** Turns the selected blocks into a fenced code block, or a code block back into paragraphs - only
   *  the text survives either way. Needs `provideRichTextEditorCodeBlockTool()`. */
  public toggleCodeBlock() {
    const { codeBlock } = this.editorDom;

    if (!codeBlock) {
      if (ngDevMode) throw missingDomFeature('toggleCodeBlock', 'provideRichTextEditorCodeBlockTool');

      return;
    }

    this.runCommand(() => codeBlock.toggleCodeBlock());
  }

  /** Needs `provideRichTextEditorHeadingTool()`. */
  public toggleHeading(level: RichTextEditorHeadingLevel) {
    const { headings } = this.editorDom;

    if (!headings) {
      if (ngDevMode) throw missingDomFeature('toggleHeading', 'provideRichTextEditorHeadingTool');

      return;
    }

    this.runCommand(() => headings.toggleHeading(`h${level}`));
  }

  /** Needs `provideRichTextEditorHeadingTool()`. */
  public setHeading(level: RichTextEditorHeadingLevel | null) {
    const current = this.headingLevel();

    if (level === current) return;

    // `toggleHeading` turns a heading back into a paragraph only when handed its own level.
    const tagLevel = level ?? current;

    if (tagLevel === null) return;

    this.toggleHeading(tagLevel);
  }

  /** Applies (or, with an empty `href`, removes) a link on the current selection. `newTab` sets
   *  `target="_blank"` + `rel="noopener noreferrer"`; `text` overrides the visible label. Needs
   *  `provideRichTextEditorLinkTool()`. */
  public applyLink(href: string, options: { newTab?: boolean; text?: string | null } = {}) {
    const { links } = this.editorDom;

    if (!links) {
      if (ngDevMode) throw missingDomFeature('applyLink', 'provideRichTextEditorLinkTool');

      return;
    }

    const url = href.trim();

    if (url && !isSafeLinkUrl(url)) return;

    this.runCommand(() => (url ? links.applyLink(url, options) : links.removeLink()));
  }

  /** Needs `provideRichTextEditorLinkTool()`. */
  public removeLink() {
    const { links } = this.editorDom;

    if (!links) {
      if (ngDevMode) throw missingDomFeature('removeLink', 'provideRichTextEditorLinkTool');

      return;
    }

    this.runCommand(() => links.removeLink());
  }

  /** Needs `provideRichTextEditorLinkTool()`. */
  public promptForLink() {
    if (this.disabled() || this.readonly() || this.codeBlockActive()) return;

    if (!this.editorDom.links) {
      if (ngDevMode) throw missingDomFeature('promptForLink', 'provideRichTextEditorLinkTool');

      return;
    }

    const open = this.openLinkEditor();

    if (open) {
      open();

      return;
    }

    if (this.linkActive()) {
      this.removeLink();

      return;
    }

    const url = this.document.defaultView?.prompt(this.resolvedLabels().linkPrompt);

    if (url === null || url === undefined) return;

    this.applyLink(url);
  }

  public handleBackspace() {
    if (this.disabled() || this.readonly() || !this.editorDom.root()) return false;

    const handled = this.editorDom.handleBackspace();

    if (handled) {
      this.syncFromDom({ boundary: true });
    }

    return handled;
  }

  public pasteHtml(html: string) {
    return this.insertPastedHtml(html);
  }

  /**
   * Inserts plain clipboard text, recognizing tokens written the way they read - `#User Name` - and
   * turning them back into chips. Everything else stays literal; with nothing to recognize this
   * returns `false` so the browser inserts the text itself.
   */
  public pasteText(text: string) {
    const codec = this.tokenCodec();

    if (!codec || !this.canEdit()) return false;

    const parsed = this.parseTokenText(text);

    if (parsed === text) return false;

    this.clearPendingMarks();

    // escape first: only the recognized tokens become markup, the rest of the text stays text
    this.editorDom.insertNormalizedHtml(codec.render(escapeHtmlText(parsed).replace(/\n/g, '<br>')));

    const root = this.editorDom.root();

    if (root) codec.hydrate(root);

    this.syncFromDom({ boundary: true });

    return true;
  }

  public insertAtomicToken(node: Node) {
    if (this.disabled() || this.readonly() || !this.editorDom.root()) return;

    this.editorDom.insertToken(node);
    this.syncFromDom({ boundary: true });
  }

  /**
   * Inserts a `{{type:id}}` token chip at the caret - the same result as picking it from the `#`/`@`
   * trigger popup - resolving its label via the matching trigger's `resolveItem`.
   *
   * Inserts at the current caret, or - if the editor isn't focused - at the position it last held,
   * falling back to the end of the content. The caret is left after the chip. A token codec must be
   * installed (by `[etRichTextEditorTriggers]` or `provideRichTextEditorTokenRendering`); without one
   * this throws in dev and no-ops in production.
   *
   * @param opts.focus Focus the editor after inserting so the user can keep typing. @default true
   */
  // eslint-disable-next-line max-params -- (type, id, opts?) is the documented public API shape, mirroring common editor insert methods
  public insertToken(type: string, id: string, opts?: { focus?: boolean }) {
    const codec = this.requireTokenCodec();

    if (!codec) return;
    if (ngDevMode) assertValidToken(type, id);

    this.insertChip(codec.resolveChip(type, id), { focus: opts?.focus, hydrate: true });
  }

  /**
   * Like {@link insertToken}, but for when the app already holds the resolved `{ id, label }` item
   * (e.g. the row a palette button represents) - the label is used as-is, skipping resolution.
   *
   * @param opts.focus Focus the editor after inserting so the user can keep typing. @default true
   */
  // eslint-disable-next-line max-params -- (type, item, opts?) mirrors insertToken's documented public API shape
  public insertTokenItem(type: string, item: RichTextEditorTriggerItem, opts?: { focus?: boolean }) {
    const codec = this.requireTokenCodec();

    if (!codec || item.disabled) return;
    if (ngDevMode) assertValidToken(type, item.id);

    this.insertChip({ ...codec.resolveChip(type, item.id), label: item.label }, { focus: opts?.focus, hydrate: false });
  }

  private listenToEditable(element: HTMLElement) {
    const listeners = [
      this.renderer.listen(element, 'input', (event) => {
        if (!(event as InputEvent).isComposing) this.readNativeEdit((event as InputEvent).inputType);
      }),
      this.renderer.listen(element, 'compositionend', (event) =>
        this.finishComposition((event as CompositionEvent).data),
      ),
      this.renderer.listen(element, 'beforeinput', (event) => this.interceptBeforeInput(event as InputEvent)),
      this.renderer.listen(element, 'keydown', (event) => this.interceptKeydown(event as KeyboardEvent)),
      this.renderer.listen(element, 'copy', () => this.rememberCopy()),
      this.renderer.listen(element, 'cut', () => this.rememberCopy()),
      this.renderer.listen(element, 'paste', (event) => this.interceptPaste(event as ClipboardEvent)),
      this.renderer.listen(element, 'drop', (event) => this.interceptDrop(event as DragEvent)),
      this.renderer.listen(element, 'click', (event) => this.interceptClick(event as MouseEvent)),
      this.renderer.listen(element, 'pointerdown', () => this.clearPendingMarks()),
      this.renderer.listen(element, 'focus', () => this.focused.set(true)),
      this.renderer.listen(element, 'blur', () => {
        this.focused.set(false);
        this.touched.set(true);
        this.touch.emit();
      }),
    ];

    return () => listeners.forEach((off) => off());
  }

  // The browser reports a drag inside the editor as two edits, `deleteByDrag` and then `insertFromDrop`.
  private readNativeEdit(inputType: string) {
    if (inputType === 'deleteByDrag') {
      this.beforeDrag = this.history.current();
      this.syncFromDom({ boundary: true });

      return;
    }

    if (inputType === 'insertFromDrop' && this.beforeDrag) {
      this.history.rewindTo(this.beforeDrag);
      this.beforeDrag = null;
      this.syncFromDom({ boundary: true });

      return;
    }

    this.syncFromDom();
  }

  private interceptKeydown(event: KeyboardEvent) {
    // The keystrokes of an IME composition (Safari reports its commit as Enter) belong to the IME.
    if (event.isComposing || event.keyCode === 229) return;

    // History first, and always prevented: the native contenteditable undo stack must never run,
    // since paste normalization and autoformat rewrite the DOM behind its back and it would restore
    // a state the value model never had. Ctrl/Cmd+Z undoes, Ctrl+Y and Ctrl/Cmd+Shift+Z redo.
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const key = event.key.toLowerCase();

      if (key === 'z' || key === 'y') {
        event.preventDefault();

        if (key === 'y' || event.shiftKey) this.redo();
        else this.undo();

        return;
      }
    }

    if (this.toggleMarkByShortcut(event)) {
      event.preventDefault();

      return;
    }

    // moving the caret (or deleting) without typing abandons a pending stored-mark toggle
    if (NAVIGATION_KEYS.has(event.key)) {
      this.clearPendingMarks();
    }

    // Tab / Shift+Tab nest / un-nest the current list item, or change a quote's nesting depth.
    // Outside both this falls through to the tool keydown hooks below (the table tool moves between
    // cells) and only then to the default focus move.
    if (event.key === 'Tab') {
      const blockquote = this.editorDom.blockquote;
      const handled = event.shiftKey
        ? this.editorDom.outdentListItem() || blockquote?.outdentBlockquote()
        : this.editorDom.indentListItem() || blockquote?.indentBlockquote();

      if (handled) {
        event.preventDefault();
        this.syncFromDom({ boundary: true });

        return;
      }
    }

    // Escape inside a code block moves the caret to a paragraph after it - everything typed in
    // there is literal, so there is no other way out with the keyboard alone.
    if (event.key === 'Escape' && this.codeBlockActive() && this.editorDom.codeBlock?.exitCodeBlock()) {
      event.preventDefault();
      this.syncFromDom({ boundary: true });

      return;
    }

    // ArrowDown off the last line of a code block that ends the content - or ArrowUp off the first
    // line of one that starts it - creates the line it would move to: the exit people reach for
    // before they think of Escape, and at the top edge the only one there is.
    if (
      (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
      this.codeBlockActive() &&
      this.editorDom.codeBlock?.codeBlockArrowStep(event.key)
    ) {
      event.preventDefault();
      this.syncFromDom({ boundary: true });

      return;
    }

    // Enter on an empty list item steps out of the list one level at a time; Enter at a heading's
    // edge starts a plain paragraph. Shift+Enter stays native (soft line break).
    if (event.key === 'Enter' && !event.shiftKey && this.editorDom.handleEnter()) {
      event.preventDefault();
      this.syncFromDom({ boundary: true });

      return;
    }

    for (const tool of this.registeredTools) {
      if (tool.keydown?.(this, event)) {
        event.preventDefault();
        this.syncFromDom({ boundary: true });

        return;
      }
    }

    // step out of an inline code span so the next typed text isn't code (caret move only, no edit)
    if (event.key.startsWith('Arrow') && this.editorDom.codeExit(event.key)) {
      event.preventDefault();
      this.refreshActiveMarks();

      return;
    }

    if (event.key === 'Backspace' && this.handleBackspace()) {
      event.preventDefault();
    }
  }

  // Firefox reports these shortcuts only as a keydown, never as a `format*` beforeinput (seen in Firefox 157).
  private toggleMarkByShortcut(event: KeyboardEvent) {
    const isApple = this.platform === 'apple';
    const hasModifier = isApple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;

    if (!hasModifier || event.altKey || event.shiftKey || !this.canEdit()) return false;

    switch (event.key.toLowerCase()) {
      case 'b':
        this.toggleBold();

        return true;
      case 'i':
        this.toggleItalic();

        return true;
      case 'u':
        this.toggleUnderline();

        return true;
      default:
        return false;
    }
  }

  private interceptPaste(event: ClipboardEvent) {
    // Tools own their payloads first: the image tool takes the clipboard's image files, which the
    // HTML/text branches below cannot represent.
    for (const tool of this.registeredTools) {
      if (tool.paste?.(this, event)) {
        event.preventDefault();

        return;
      }
    }

    // Files nobody claimed: the browser would insert them itself, and for an image that means a
    // `blob:` URL in the value - one that dies with the tab. Provide the image tool to keep them.
    if (event.clipboardData?.files.length && !event.clipboardData.getData('text/html')) {
      event.preventDefault();

      return;
    }

    const html = event.clipboardData?.getData('text/html');

    if (html) {
      event.preventDefault();

      const text = event.clipboardData?.getData('text/plain') ?? '';

      const copy = this.valueFormat() === 'html' ? readEditorCopy({ html, text }) : null;

      this.insertPastedHtml(copy || html, { isEditorCopy: !!copy });

      return;
    }

    // A plain-text paste is already schema-safe - the browser inserts it as text. The exception is
    // text spelling out a token (`#User Name`), which only the editor can turn back into a chip.
    const text = event.clipboardData?.getData('text/plain');

    if (text && (this.pasteText(text) || this.pasteTextAcrossBlocks(text))) event.preventDefault();
  }

  private pasteTextAcrossBlocks(text: string) {
    if (!this.canEdit()) return false;

    const range = this.editorDom.getSelection()?.range;
    const isPlainLine = /^\S+(?: \S+)*$/.test(text);

    if (!isPlainLine) {
      this.editorDom.deleteAcrossBlocks(range);

      return false;
    }

    const marks = this.editorDom.activeInlineTags();
    const insert = () => this.editorDom.insertInlineText(text, marks);

    if (!this.editorDom.deleteAcrossBlocks(range, { insert })) return false;

    this.announceEdit({ inputType: 'insertFromPaste', data: text });

    return true;
  }

  // Dropping a file on a `contenteditable` has the browser embed it as a `blob:` URL that dies with
  // the tab, so files no tool claims are refused.
  private interceptDrop(event: DragEvent) {
    this.beforeDrag = null;

    for (const tool of this.registeredTools) {
      if (tool.drop?.(this, event)) {
        event.preventDefault();

        return;
      }
    }

    if (event.dataTransfer?.files.length) event.preventDefault();
  }

  private interceptClick(event: MouseEvent) {
    for (const tool of this.registeredTools) {
      if (tool.click?.(this, event)) return;
    }
  }

  private forgetReplacedLines() {
    const root = this.editorDom.root();
    const range = this.editorDom.getSelection()?.range;

    if (root && range && selectsWholeContent(root, range)) this.storedLines = NO_STORED_LINES;
  }

  private interceptBeforeInput(event: InputEvent) {
    if (event.inputType.startsWith('insert')) this.forgetReplacedLines();

    switch (event.inputType) {
      case 'formatBold':
        event.preventDefault();
        this.toggleBold();
        break;
      case 'formatItalic':
        event.preventDefault();
        this.toggleItalic();
        break;
      case 'formatStrikeThrough':
        event.preventDefault();
        this.toggleStrikethrough();
        break;
      case 'formatUnderline':
        event.preventDefault();
        this.toggleUnderline();
        break;
      // The platform's own undo affordances - the macOS Edit menu, iOS shake-to-undo, the Android
      // keyboard's undo key - never produce a keydown, but do arrive here.
      case 'historyUndo':
        event.preventDefault();
        this.undo();
        break;
      case 'historyRedo':
        event.preventDefault();
        this.redo();
        break;
      case 'insertText':
      case 'insertFromComposition':
        if (event.data !== null && this.handleAutoformat(event.data)) {
          event.preventDefault();
          break;
        }

        if (event.data !== null && this.consumePendingInsert(event.data)) {
          event.preventDefault();
          break;
        }

        this.interceptBlockEdit(event);
        break;
      case 'insertCompositionText':
        this.joinBlocksBeforeComposition();
        break;
      default:
        this.interceptBlockEdit(event);
    }
  }

  // A composition cannot be cancelled, and Firefox drops everything after the first inline element of
  // the last selected block (seen in Firefox 157). Other browsers join the blocks themselves.
  private joinBlocksBeforeComposition() {
    const isFirefox = !!this.document.defaultView?.CSS?.supports?.('-moz-appearance', 'none');

    if (!isFirefox || !this.canEdit()) return;

    this.editorDom.deleteAcrossBlocks(this.editorDom.getSelection()?.range);
  }

  private interceptBlockEdit(event: InputEvent) {
    if (!event.cancelable || event.isComposing || !this.canEdit() || !this.editAcrossBlocks(event)) return;

    event.preventDefault();
    this.announceEdit(event);
  }

  private announceEdit({ inputType, data }: Pick<InputEvent, 'inputType' | 'data'>) {
    this.syncFromDom({ boundary: true });
    this.editorDom.root()?.dispatchEvent(new InputEvent('input', { bubbles: true, inputType, data }));
  }

  private editAcrossBlocks(event: InputEvent) {
    const { inputType, data } = event;
    const editable = this.editorDom.getSelection();

    if (!editable) return false;

    const { range } = editable;

    if (inputType === 'insertParagraph') {
      if (this.editorDom.deleteAcrossBlocks(range, { split: true })) return true;

      this.editorDom.wrapLinesAround(editable);

      return false;
    }

    if (inputType === 'insertLineBreak') {
      return this.editorDom.deleteAcrossBlocks(range, { insert: () => this.editorDom.insertBreak() });
    }

    if (inputType === 'insertText') {
      const marks = this.editorDom.activeInlineTags();

      if (!data) return false;

      return this.editorDom.deleteAcrossBlocks(range, {
        insert: () => this.editorDom.insertInlineText(data, marks),
      });
    }

    // `deleteByDrag` stays native: the browser holds the drop point across it.
    if (!inputType.startsWith('delete') || inputType === 'deleteByDrag') return false;
    if (!range.collapsed) return this.editorDom.deleteAcrossBlocks(range);
    if (inputType === 'deleteContentBackward') return this.editorDom.joinAtCaret('backward');
    if (inputType === 'deleteContentForward') return this.editorDom.joinAtCaret('forward');

    const [target] = event.getTargetRanges();

    if (!target) return false;

    const word = this.document.createRange();

    word.setStart(target.startContainer, target.startOffset);
    word.setEnd(target.endContainer, target.endOffset);

    return this.editorDom.deleteAcrossBlocks(word);
  }

  private finishComposition(data: string) {
    if (!this.canEdit()) return;

    const pending = this.pendingMarks();

    if (pending !== null && data && takeTextBeforeCaret(this.editorDom.getSelection(), data)) {
      this.pendingMarks.set(null);
      this.runCommand(() => this.editorDom.insertInlineText(data, pending));

      return;
    }

    const last = data.at(-1);
    const restore = last && AUTOFORMAT_CHARS.includes(last) && takeTextBeforeCaret(this.editorDom.getSelection(), last);

    if (restore && last && this.handleAutoformat(last)) return;

    if (restore) restore();

    this.syncFromDom();
  }

  private warnAboutMissingTools() {
    const warned = new Set<string>();

    effect(() => {
      const configured =
        this.tools() ?? (this.toolsConfig.tools === DEFAULT_RICH_TEXT_EDITOR_TOOLS ? [] : this.toolsConfig.tools);

      for (const tool of configured) {
        if (tool === RICH_TEXT_EDITOR_TOOLS.DIVIDER || this.toolDefs.has(tool) || warned.has(tool)) continue;

        warned.add(tool);
        console.warn(missingToolWarning(tool));
      }
    });
  }

  private insertPastedHtml(html: string, options: { isEditorCopy?: boolean } = {}) {
    if (this.disabled() || this.readonly() || !this.editorDom.root()) return false;

    this.clearPendingMarks();

    // Chromium checks style-src-attr for every parsed style attribute, even in a DOMParser,
    // createHTMLDocument or <template> document, so the attribute is renamed before parsing.
    const body = new DOMParser().parseFromString(renameStyleAttributes(html), 'text/html').body;

    // eslint-disable-next-line ethlete/no-dom-query -- clipboard HTML (e.g. from Word) embeds <style> blocks whose CSS text would survive the tag-strip as plain text
    body.querySelectorAll('style, script, noscript, meta, link, title').forEach((junk) => junk.remove());

    const isHtml = this.valueFormat() === 'html';

    if (this.editorDom.markStates()?.codeBlock) return this.pasteIntoCodeBlock(clipboardPlainText(body));

    if (!options.isEditorCopy) shapeForeignHtml(body, { renderer: this.renderer, keepsItemBreaks: isHtml });
    if (!isHtml && !this.toolDefs.has(RICH_TEXT_EDITOR_TOOLS.ALIGN)) stripPastedAlignment(body, this.renderer);

    const codec = this.tokenCodec();

    this.parseTokensInText(body);
    this.serializeTokens(body);

    if (isHtml) return this.insertHtmlValue(body);

    const markdown = htmlToMarkdown(restoreStyleAttributes(body.innerHTML));

    if (!markdown) return false;

    const normalized = markdownToHtml(markdown, { verbatim: codec?.markdownPattern });

    this.editorDom.insertNormalizedHtml(codec ? codec.render(normalized) : normalized);

    const root = this.editorDom.root();

    if (codec && root) codec.hydrate(root);

    this.syncFromDom({ boundary: true });

    return true;
  }

  private insertHtmlValue(body: HTMLElement) {
    removePageColors(body, this.renderer);

    const html = withEditorMarks(sanitizeRichTextHtml(restoreStyleAttributes(body.innerHTML)));

    if (isBlankHtml(html)) return false;

    const codec = this.tokenCodec();
    const content = this.renderer.createElement('div') as HTMLElement;

    writeStyledHtml(content, { html: codec ? codec.render(html) : html, renderer: this.renderer });
    alignStylesToClasses(content, this.renderer);
    shapePastedBlocks(content, this.renderer);
    this.ownColors = new Set([...this.ownColors, ...readOwnColors(content)]);
    this.forgetReplacedLines();
    this.editorDom.insertContent(content);

    const root = this.editorDom.root();

    if (root) {
      this.ownColors = new Set([...this.ownColors, ...readOwnColors(root)]);
      codec?.hydrate(root);
    }

    this.syncFromDom({ boundary: true });

    return true;
  }

  private rememberCopy() {
    const root = this.editorDom.root();
    const range = this.editorDom.getSelection()?.range;
    const clone =
      root && range && this.valueFormat() === 'html' ? cloneSelection(range, { root, renderer: this.renderer }) : null;

    if (!clone || !range) return rememberEditorCopy(null);

    this.serializeTokens(clone);

    const html = readHtmlValue(clone, { renderer: this.renderer, storedLines: 'all', ownColors: this.ownColors });

    rememberEditorCopy({ text: this.document.getSelection()?.toString() ?? '', html });
  }

  private pasteIntoCodeBlock(text: string) {
    if (!text) return false;

    this.editorDom.insertNormalizedHtml(escapeHtmlText(text));
    this.syncFromDom({ boundary: true });

    return true;
  }

  private parseTokensInText(root: HTMLElement) {
    const codec = this.tokenCodec();

    if (!codec || !this.parsePastedTokens()) return;

    for (const node of collectTextNodes(root)) {
      // eslint-disable-next-line ethlete/no-dom-query -- a detached clipboard document, no component tree to inject from
      if (node.parentElement?.closest('code, pre')) continue;

      const parsed = codec.parseTokenText(node.data);

      if (parsed === node.data) continue;

      const template = this.renderer.createElement('template') as HTMLTemplateElement;

      template.innerHTML = codec.render(escapeHtmlText(parsed));
      node.replaceWith(template.content);
    }
  }

  private parseTokenText(text: string) {
    if (!this.parsePastedTokens()) return text;

    return this.tokenCodec()?.parseTokenText(text) ?? text;
  }

  private requireTokenCodec(): RichTextEditorTokenCodec | null {
    const codec = this.tokenCodec();

    if (!codec && ngDevMode) {
      throw new RuntimeError(
        RICH_TEXT_EDITOR_ERROR_CODES.INSERT_TOKEN_WITHOUT_CODEC,
        'insertToken requires a token codec. Add [etRichTextEditorTriggers] or provideRichTextEditorTokenRendering() so {{type:id}} tokens can (de)serialize.',
      );
    }

    return codec;
  }

  private insertChip(chip: RichTextEditorTokenChip, { focus, hydrate }: { focus?: boolean; hydrate: boolean }) {
    if (this.disabled() || this.readonly()) return;

    const root = this.editorDom.root();

    if (!root || !this.editorDom.ensureCaret()) return;

    this.editorDom.insertToken(buildChipElement(this.renderer, chip));
    this.editorDom.insertToken(this.renderer.createText(' '));

    if (hydrate) this.tokenCodec()?.hydrate(root);

    this.syncFromDom({ boundary: true });

    // Focus last so the caret placed after the nbsp stays live. Skip when already focused -
    // re-focusing a contenteditable that holds the caret collapses the selection to its start.
    if ((focus ?? true) && root.ownerDocument.activeElement !== root) root.focus();
  }

  private normalizeContent(root: HTMLElement) {
    for (const tool of this.registeredTools) tool.normalize?.(root);
  }

  private serializeTokens(root: HTMLElement) {
    const codec = this.tokenCodec();

    if (!codec) return;

    const existing = new Set(collectTextNodes(root));

    codec.serialize(root);

    for (const node of collectTextNodes(root)) {
      if (existing.has(node) || !node.data) continue;

      const verbatim = this.renderer.createElement('span') as HTMLElement;

      this.renderer.setAttribute(verbatim, MARKDOWN_VERBATIM_ATTR, '');
      node.replaceWith(verbatim);
      this.renderer.appendChild(verbatim, node);
    }
  }

  private readHtml(root: HTMLElement) {
    const clone = cloneContent(root, this.storedLines);

    this.serializeTokens(clone);

    const html = readHtmlValue(clone, {
      renderer: this.renderer,
      storedLines: this.storedLines,
      ownColors: this.ownColors,
    });

    if (!html) this.storedLines = NO_STORED_LINES;

    return html === this.unedited?.html ? this.unedited.value : html;
  }

  private serializeCleanHtml(root: HTMLElement) {
    const clone = root.cloneNode(true) as HTMLElement;

    // Must run before the HTML→markdown pass strips unknown tags, which would flatten a chip to its label.
    this.serializeTokens(clone);
    wrapFirstLine(clone, this.renderer);

    unwrapEmptyMarks(clone, { renderer: this.renderer, selector: MARK_SELECTOR });

    // eslint-disable-next-line ethlete/no-dom-query
    clone.querySelectorAll('div').forEach((div) => {
      const paragraph = this.renderer.createElement('p') as HTMLElement;

      while (div.firstChild) this.renderer.appendChild(paragraph, div.firstChild);
      div.replaceWith(paragraph);
    });

    // drop zero-width spaces used transiently to park the caret outside an inline mark (code exit)
    return clone.innerHTML.replace(/\u200b/g, '');
  }

  private toggleMark(tag: InlineTag) {
    if (this.disabled() || this.readonly()) return;

    this.editorDom.restoreSelection();

    // inside a fenced code block every mark would be literal text - read it off the DOM rather
    // than the signal, so a keyboard shortcut fired before the next selectionchange is covered too
    if (this.editorDom.markStates()?.codeBlock) return;

    const selection = this.editorDom.getSelection();

    if (selection && !selection.range.collapsed) {
      this.pendingMarks.set(null);
      this.runCommand(() => this.editorDom.toggleInline(tag));

      return;
    }

    const base = this.pendingMarks() ?? this.editorDom.activeInlineTags();
    const next = base.includes(tag) ? base.filter((mark) => mark !== tag) : [...base, tag];

    this.pendingMarks.set(next);
    this.reflectMarks(inlineMarkStates(next));
  }

  private reflectBlockStates(states: RichTextMarkStates | null) {
    this.blockquoteActiveState.set(states?.blockquote ?? false);
    this.codeBlockActiveState.set(states?.codeBlock ?? false);
    this.headingLevelState.set(states?.heading ?? null);
    this.inTableCellState.set(states?.tableCell ?? false);
  }

  private reflectMarks(states: InlineMarkStates | null) {
    this.boldActiveState.set(states?.bold ?? false);
    this.italicActiveState.set(states?.italic ?? false);
    this.strikeActiveState.set(states?.strike ?? false);
    this.underlineActiveState.set(states?.underline ?? false);
    this.codeActiveState.set(states?.code ?? false);
  }

  private runCommand(command: () => void) {
    if (!this.canEdit()) return;

    this.editorDom.restoreSelection();

    command();
    this.syncFromDom({ boundary: true });
  }

  private canEdit() {
    return !this.disabled() && !this.readonly() && !!this.editorDom.root();
  }

  private applyHistoryEntry(entry: RichTextEditorHistoryEntry | null) {
    if (!entry) return;

    this.clearPendingMarks();
    this.writeValueToDom(entry.value);
    this.value.set(entry.value);
    this.editorDom.restoreSelectionOffsets(entry.selection);
    this.refreshActiveMarks();
  }

  private writeValueToDom(markdown: string) {
    const root = this.editorDom.root();

    if (!root) return false;

    const codec = this.tokenCodec();
    const isHtml = this.valueFormat() === 'html';
    const html = isHtml
      ? withEditorMarks(sanitizeRichTextHtml(markdown))
      : markdownToHtml(markdown, { verbatim: codec?.markdownPattern });
    const rendered = codec ? codec.render(html) : html;

    this.unedited = null;
    this.renderedFormat = this.valueFormat();

    if (isHtml) {
      writeStyledHtml(root, { html: rendered, renderer: this.renderer });
      alignStylesToClasses(root, this.renderer);
      this.storedLines = readStoredLines(root);
      this.ownColors = readOwnColors(root);
      this.unedited = { value: markdown, html: this.readHtml(root) };
    } else {
      root.innerHTML = rendered;
    }

    codec?.hydrate(root);
    this.normalizeContent(root);
    // the DOM now matches this value, so the render effect skips it as "already emitted"
    this.lastEmittedMarkdown = markdown;

    return true;
  }
}
