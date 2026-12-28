import { afterNextRender, Component, ElementRef, inject, InjectionToken, signal, Type, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import '../../../../test-helpers';
import {
  caretIn,
  mountRichTextEditor,
  RichTextEditorDriver,
  selectContents,
} from '../../testing/rich-text-editor-driver';
import { FORM_FIELD_CONTROL_TYPES, FormFieldDirective, LabelDirective } from '../../form-field/headless';
import { RICH_TEXT_EDITOR_ERROR_CODES } from '../rich-text-editor-errors';
import { provideRichTextEditorTool, RICH_TEXT_EDITOR_TOOL } from '../rich-text-editor-tools';
import { RichTextEditorTrigger, RichTextEditorTriggerItem } from '../rich-text-editor-trigger';
import { provideRichTextEditorAlignmentTool } from '../tools/rich-text-editor-align.provider';
import { provideRichTextEditorAutoformat } from '../tools/rich-text-editor-autoformat.provider';
import { provideRichTextEditorDefaultTools } from '../tools/rich-text-editor-default-tools.provider';
import { createRichTextEditorTokenCodec } from './internals/rich-text-editor-token';
import { RichTextEditorDirective } from './rich-text-editor.directive';

@Component({
  template: `
    <div etFormField>
      <et-label>Description</et-label>
      <div etRichTextEditor placeholder="Write something…"></div>
    </div>
  `,
  imports: [RichTextEditorDirective, FormFieldDirective, LabelDirective],
})
class EditorInFormFieldTestHost {}

@Component({
  template: `<div etRichTextEditor placeholder="standalone"></div>`,
  imports: [RichTextEditorDirective],
  providers: [provideRichTextEditorDefaultTools()],
})
class StandaloneEditorTestHost {}

@Component({
  template: `<div etRichTextEditor valueFormat="html"></div>`,
  imports: [RichTextEditorDirective],
  providers: [provideRichTextEditorDefaultTools()],
})
class HtmlEditorTestHost {}

@Component({
  template: `<div etRichTextEditor></div>`,
  imports: [RichTextEditorDirective],
  providers: [provideRichTextEditorDefaultTools(), provideRichTextEditorAlignmentTool()],
})
class AlignableEditorTestHost {}

@Component({
  template: `<div etRichTextEditor placeholder="minimal"></div>`,
  imports: [RichTextEditorDirective],
})
class MinimalEditorTestHost {}

const editorDestroyed = vi.fn();

@Component({
  template: `<div etRichTextEditor></div>`,
  imports: [RichTextEditorDirective],
  providers: [
    { provide: RICH_TEXT_EDITOR_TOOL, useValue: { token: 'custom', label: 'Custom', editorDestroyed }, multi: true },
  ],
})
class EditorWithCustomToolTestHost {}

@Component({
  template: `<div etRichTextEditor></div>`,
  imports: [RichTextEditorDirective],
  providers: [{ provide: RICH_TEXT_EDITOR_TOOL, useValue: { token: 'custom', label: 'Custom' } }],
})
class EditorWithSingleToolProviderTestHost {}

const TOOL_LABEL = new InjectionToken<string>('ToolLabel');

@Component({
  template: `<div etRichTextEditor></div>`,
  imports: [RichTextEditorDirective],
  providers: [
    { provide: TOOL_LABEL, useValue: 'Injected' },
    provideRichTextEditorTool(() => ({ token: 'custom', label: inject(TOOL_LABEL), editorDestroyed })),
  ],
})
class EditorWithFactoryToolTestHost {}

@Component({
  template: `<div [tools]="['bold', 'divider', 'heading', 'sparkle']" etRichTextEditor></div>`,
  imports: [RichTextEditorDirective],
})
class EditorWithUnprovidedToolsTestHost {}

@Component({
  template: `
    <div [(value)]="notes" etRichTextEditor aria-label="Notes">
      <div #editable contenteditable="true" role="textbox" tabindex="0"></div>
    </div>
  `,
  imports: [RichTextEditorDirective],
  providers: [provideRichTextEditorAutoformat()],
})
class AttachedEditableTestHost {
  notes = signal('');
  editor = viewChild.required(RichTextEditorDirective);
  editable = viewChild.required<ElementRef<HTMLElement>>('editable');

  constructor() {
    afterNextRender(() => this.editor().attachEditable(this.editable().nativeElement));
  }
}

describe('RichTextEditorDirective', () => {
  describe('an element handed to attachEditable', () => {
    let driver: RichTextEditorDriver<AttachedEditableTestHost>;

    beforeEach(() => {
      driver = mountRichTextEditor(AttachedEditableTestHost);
      driver.caretAtStart();
    });

    it('syncs typed text into the value', () => {
      driver.type('hi');

      expect(driver.value()).toBe('hi');
      expect(driver.fixture.componentInstance.notes()).toBe('hi');
    });

    it('normalizes pasted HTML', () => {
      const event = driver.paste({ html: '<p style="color: red"><b>bold</b> <span class="x">text</span></p>' });

      expect(event.defaultPrevented).toBe(true);
      expect(driver.value()).toBe('**bold** text');
      expect(driver.editable().querySelector('[style], span.x')).toBeNull();
    });

    it('undoes with Ctrl+Z instead of the native undo stack', () => {
      driver.type('one two');

      const event = driver.press('z', { ctrlKey: true });

      expect(event.defaultPrevented).toBe(true);
      expect(driver.value()).toBe('one');
    });

    it.each([
      ['b', '**one**'],
      ['i', '*one*'],
      ['u', '<u>one</u>'],
    ])('formats the selection on the keydown of Ctrl+%s alone', (key, value) => {
      driver.type('one');
      getSelection()?.selectAllChildren(driver.editable());

      expect(driver.press(key, { ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(false);
      expect(driver.press(key, { ctrlKey: true, altKey: true }).defaultPrevented).toBe(false);
      expect(driver.press(key, { metaKey: true }).defaultPrevented).toBe(false);
      expect(driver.value()).toBe('one');

      expect(driver.press(key, { ctrlKey: true }).defaultPrevented).toBe(true);
      expect(driver.value()).toBe(value);
    });

    it('autoformats a line-start prefix', () => {
      driver.type('- item');

      expect(driver.editable().querySelector('ul li')).not.toBeNull();
      expect(driver.value()).toBe('- item');
    });

    it('becomes touched on blur', () => {
      driver.focus();

      expect(driver.editor.focused()).toBe(true);

      driver.blur();

      expect(driver.editor.focused()).toBe(false);
      expect(driver.editor.touched()).toBe(true);
    });

    it('stops handling the previous element once another one is attached', () => {
      const previous = driver.editable();
      const next = document.createElement('div');

      document.body.appendChild(next);
      onTestFinished(() => next.remove());

      driver.editor.attachEditable(next);

      const event = new Event('paste', { bubbles: true, cancelable: true });

      Object.defineProperty(event, 'clipboardData', {
        value: { files: [], getData: (type: string) => (type === 'text/html' ? '<b>x</b>' : '') },
      });
      previous.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
    });
  });

  describe('a driver-attached headless editor', () => {
    it('handles paste and undo through the handlers attachEditable binds', () => {
      const driver = mountRichTextEditor(StandaloneEditorTestHost, { attachEditable: true });

      driver.caretAtStart();

      const event = driver.paste({ html: '<p><b>bold</b></p>' });

      expect(event.defaultPrevented).toBe(true);
      expect(driver.value()).toBe('**bold**');

      driver.press('z', { ctrlKey: true });

      expect(driver.value()).toBe('');
    });
  });

  describe('tool lifecycle', () => {
    it('tells each registered tool when the editor is destroyed', () => {
      editorDestroyed.mockClear();

      const driver = mountRichTextEditor(EditorWithCustomToolTestHost);

      expect(editorDestroyed).not.toHaveBeenCalled();

      driver.fixture.destroy();

      expect(editorDestroyed).toHaveBeenCalledExactlyOnceWith(driver.editor);
    });

    it('throws ET2507 when RICH_TEXT_EDITOR_TOOL is provided without multi', () => {
      expect(() => mountRichTextEditor(EditorWithSingleToolProviderTestHost)).toThrow(
        `ET${RICH_TEXT_EDITOR_ERROR_CODES.TOOL_NOT_MULTI_PROVIDED}`,
      );
    });

    it('runs a provideRichTextEditorTool factory in an injection context', () => {
      editorDestroyed.mockClear();

      const driver = mountRichTextEditor(EditorWithFactoryToolTestHost);

      driver.fixture.destroy();

      expect(editorDestroyed).toHaveBeenCalledExactlyOnceWith(driver.editor);
    });

    it('warns once per configured tool that nothing registers, naming its provider', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

      mountRichTextEditor(EditorWithUnprovidedToolsTestHost);

      const messages = warn.mock.calls.map(([message]) => String(message));

      expect(messages.filter((message) => message.includes("'heading'"))).toEqual([
        expect.stringContaining('provideRichTextEditorHeadingTool()'),
      ]);
      expect(messages.filter((message) => message.includes("'sparkle'"))).toEqual([
        expect.stringContaining('provideRichTextEditorTool()'),
      ]);
      expect(messages.some((message) => message.includes("'bold'") || message.includes("'divider'"))).toBe(false);
      warn.mockRestore();
    });

    it('does not warn about the default toolbar', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

      mountRichTextEditor(MinimalEditorTestHost);

      expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('is configured but'));
      warn.mockRestore();
    });
  });

  describe('inside form field', () => {
    let formFieldDir: FormFieldDirective;

    beforeEach(() => {
      formFieldDir = mountRichTextEditor(EditorInFormFieldTestHost, {
        directiveSelector: '[etRichTextEditor]',
      }).directive(FormFieldDirective);
    });

    it('should register with the parent form field', () => {
      expect(formFieldDir.registeredControl()).toBeTruthy();
    });

    it('should report the rich-text control type', () => {
      expect(formFieldDir.controlType()).toBe(FORM_FIELD_CONTROL_TYPES.RICH_TEXT);
      expect(formFieldDir.usesTextFieldShell()).toBe(true);
    });
  });

  describe('standalone', () => {
    let dir: RichTextEditorDirective;

    beforeEach(() => {
      dir = mountRichTextEditor(StandaloneEditorTestHost).editor;
    });

    it('should have an empty markdown value by default', () => {
      expect(dir.value()).toBe('');
    });

    it('should not display an error when untouched', () => {
      expect(dir.shouldDisplayError()).toBe(false);
    });

    it('should expose inactive marks by default', () => {
      dir.refreshActiveMarks();
      expect(dir.boldActive()).toBe(false);
      expect(dir.italicActive()).toBe(false);
      expect(dir.linkActive()).toBe(false);
    });

    it('should not throw when commands run without an editable element', () => {
      expect(() => {
        dir.toggleBold();
        dir.toggleItalic();
        dir.toggleStrikethrough();
        dir.toggleUnorderedList();
        dir.toggleOrderedList();
        dir.toggleHeading(1);
        dir.toggleHeading(2);
        dir.applyLink('https://example.com');
      }).not.toThrow();
    });

    it('reports no active heading by default', () => {
      dir.refreshActiveMarks();
      expect(dir.headingLevel()).toBeNull();
    });
  });

  describe('without the opt-in DOM domains', () => {
    let dir: RichTextEditorDirective;

    beforeEach(() => {
      dir = mountRichTextEditor(MinimalEditorTestHost).editor;
    });

    it('leaves the marks and lists working', () => {
      expect(() => {
        dir.toggleBold();
        dir.toggleUnorderedList();
        dir.toggleOrderedList();
      }).not.toThrow();
    });

    it('names the missing provider when a domain command is called', () => {
      expect(() => dir.toggleBlockquote()).toThrow(/provideRichTextEditorBlockquoteTool/);
      expect(() => dir.toggleCodeBlock()).toThrow(/provideRichTextEditorCodeBlockTool/);
      expect(() => dir.toggleHeading(1)).toThrow(/provideRichTextEditorHeadingTool/);
      expect(() => dir.applyLink('https://example.com')).toThrow(/provideRichTextEditorLinkTool/);
      expect(() => dir.removeLink()).toThrow(/provideRichTextEditorLinkTool/);
    });

    it('silently skips autoformat rather than failing on every keystroke', () => {
      expect(dir.handleAutoformat(' ')).toBe(false);
      expect(dir.handleAutoformat('*')).toBe(false);
    });
  });

  describe('pasteHtml', () => {
    let driver: RichTextEditorDriver<StandaloneEditorTestHost>;
    let dir: RichTextEditorDirective;
    let editable: HTMLElement;

    beforeEach(() => {
      driver = mountRichTextEditor(StandaloneEditorTestHost, { attachEditable: true });
      dir = driver.editor;
      editable = driver.editable();
      driver.caretAtStart();
    });

    it('reduces foreign markup to the editor schema and syncs the value', () => {
      const handled = dir.pasteHtml('<div style="color: red"><span class="x">hello <b>world</b></span></div>');

      expect(handled).toBe(true);
      expect(dir.value()).toBe('hello **world**');
      expect(editable.innerHTML).not.toContain('style=');
      expect(editable.innerHTML).toContain('<strong>world</strong>');
    });

    it('drops every pasted alignment when the alignment tool is not provided', () => {
      dir.pasteHtml(
        '<p style="text-align: center">C</p><h2 class="et-rte-align-right">R</h2><table><thead><tr><th style="text-align: right">A</th></tr></thead></table>',
      );

      expect(editable.innerHTML).not.toContain('et-rte-align-');
      expect(dir.value()).toBe('C\n\n## R\n\n| A |\n| --- |');
    });

    it('drops style and script elements including their text content', () => {
      dir.pasteHtml('<style>.x { color: red; }</style><script>evil()</script><p>hi</p>');

      expect(dir.value()).toBe('hi');
      expect(editable.textContent).not.toContain('color: red');
    });

    it('returns false when the clipboard html has no meaningful content', () => {
      expect(dir.pasteHtml('<div>   </div>')).toBe(false);
      expect(dir.value()).toBe('');
    });

    it('does nothing without an editable element', () => {
      dir.editorDom.root.set(null);

      expect(dir.pasteHtml('<p>hi</p>')).toBe(false);
      expect(dir.value()).toBe('');
    });

    it('pastes plain text into a code block, keeping the line breaks between pasted blocks', () => {
      driver.setHtml('<pre><code>ab\n</code></pre>');
      caretIn(editable.querySelector('code')!.firstChild!, 1);

      dir.pasteHtml('<p>x <strong>y</strong></p><ul><li>z</li></ul>');

      expect(editable.querySelectorAll('pre')).toHaveLength(1);
      expect(editable.querySelector('pre')?.nextSibling).toBeNull();
      expect(editable.querySelector('strong, ul')).toBeNull();
      expect(editable.querySelector('code')?.textContent).toBe('ax y\nzb\n');
    });

    it('recognizes a pasted token only in text outside code and attributes', () => {
      dir.tokenCodec.set(
        createRichTextEditorTokenCodec(() => [{ char: '#', type: 'block', items: [{ id: 'intro', label: 'Intro' }] }]),
      );

      dir.pasteHtml('<p><a href="https://site/#intro">x</a> <code>#intro</code> #intro</p>');

      expect(dir.value()).toBe('[x](https://site/#intro) `#intro` {{block:intro}}');
    });

    it('locks the heading tool inside lists and table cells, but not in plain paragraphs', () => {
      driver.setHtml('<p>plain</p><ul><li>item</li></ul><table><tbody><tr><td>cell</td></tr></tbody></table>');

      const caretInside = (selector: string) => {
        const target = editable.querySelector(selector)?.firstChild;

        if (!target) throw new Error(`no text node for ${selector}`);

        caretIn(target, 1);
        driver.refreshMarks();
      };

      caretInside('p');
      expect(dir.headingToolDisabled()).toBe(false);

      caretInside('li');
      expect(dir.headingToolDisabled()).toBe(true);

      caretInside('td');
      expect(dir.headingToolDisabled()).toBe(true);
    });
  });

  describe('pasteHtml with the alignment tool', () => {
    let dir: RichTextEditorDirective;
    let editable: HTMLElement;

    beforeEach(() => {
      const driver = mountRichTextEditor(AlignableEditorTestHost, { attachEditable: true });

      dir = driver.editor;
      editable = driver.editable();
      driver.caretAtStart();
    });

    it('keeps the alignment of pasted inline styles without rewriting other attributes or text', () => {
      dir.pasteHtml(
        '<p title="a style=x" STYLE="text-align: center">style="kept" text</p><p style=\'text-align:right\'>right</p>',
      );

      expect(dir.value()).toContain('style="kept" text');
      expect(editable.innerHTML).toContain('et-rte-align-center');
      expect(editable.innerHTML).toContain('et-rte-align-right');
      expect(editable.innerHTML).not.toContain('data-et-paste-style');
    });

    it('keeps a vendor-prefixed alignment and drops the default and unknown ones as plain Markdown', () => {
      dir.pasteHtml(
        '<p style="text-align: -webkit-center;">Hi <b>bold</b></p><p style="text-align: left">L <b>b</b></p><p style="text-align: start">S</p><p style="text-align: weird-value">W</p>',
      );

      expect(dir.value()).toBe('<p class="et-rte-align-center">Hi <b>bold</b></p>\n\nL **b**\n\nS\n\nW');
      expect(editable.textContent).not.toContain('<');
    });
  });

  describe('pasteHtml of content that other programs write', () => {
    const paste = (host: Type<unknown>, html: string) => {
      TestBed.resetTestingModule();

      const driver = mountRichTextEditor(host, { attachEditable: true });

      driver.caretAtStart();
      driver.editor.pasteHtml(html);

      return driver.editor.value();
    };

    const asHtml = (html: string) => paste(HtmlEditorTestHost, html);
    const asMarkdown = (html: string) => paste(StandaloneEditorTestHost, html);

    const plain = 'font-weight:400;font-style:normal;text-decoration:none';
    const item = (text: string) =>
      `<li style="font-size:11pt"><p style="line-height:1.38" role="presentation"><span style="${plain}">${text}</span></p></li>`;
    const docs = (html: string) =>
      `<b style="font-weight:normal;" id="docs-internal-guid-1">${html}</b><br class="Apple-interchange-newline">`;
    const wordItem = (options: { marker: string; level: number; text: string; list?: number }) =>
      `<p class=MsoListParagraph style='text-indent:-18.0pt;mso-list:l0 level${options.level} lfo${options.list ?? 1}'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>${options.marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><![endif]><span lang=EN-US>${options.text}<o:p></o:p></span></p>`;

    const DOCS_MARKS = docs(
      `<p><span style="${plain}">a </span><span style="font-weight:700">bold</span><span style="${plain}"> </span><span style="font-style:italic">ital</span><span style="${plain}"> </span><span style="text-decoration:underline">under</span><span style="${plain}"> </span><span style="text-decoration:line-through">strike</span></p>`,
    );
    const DOCS_LISTS = docs(`<ul>${item('one')}<ul>${item('nested')}<ol>${item('deep')}</ol></ul>${item('two')}</ul>`);
    const WORD_LISTS = [
      wordItem({ marker: '·', level: 1, text: 'one' }),
      wordItem({ marker: 'o', level: 2, text: 'nested' }),
      wordItem({ marker: '·', level: 1, text: 'two' }),
      '<p class=MsoNormal>text</p>',
      wordItem({ marker: '3.', level: 1, text: 'three' }),
      wordItem({ marker: 'a)', level: 2, text: 'letter' }),
    ].join('\n');

    it('reads the marks from the styles and not from a <b> of normal weight', () => {
      expect(asHtml(DOCS_MARKS)).toBe('<p>a <strong>bold</strong> <em>ital</em> <u>under</u> <del>strike</del></p>');
      expect(asMarkdown(DOCS_MARKS)).toBe('a **bold** *ital* <u>under</u> ~~strike~~');
    });

    it('nests a list that stands beside its item', () => {
      expect(asHtml(DOCS_LISTS)).toBe(
        '<ul><li>one<ul><li>nested<ol><li>deep</li></ol></li></ul></li><li>two</li></ul>',
      );
      expect(asMarkdown(DOCS_LISTS)).toBe('- one\n  - nested\n    1. deep\n- two');
    });

    it('keeps one list when the copy starts in a nested list of the same kind', () => {
      const html = docs(`<ul><ul><ul>${item('deep')}</ul>${item('nested')}</ul>${item('two')}</ul>`);

      expect(asHtml(html)).toBe('<ul><li>deep</li><li>nested</li><li>two</li></ul>');
      expect(asMarkdown(html)).toBe('- deep\n- nested\n- two');
      expect(asHtml(docs(`<ol><ul>${item('nested')}</ul>${item('two')}</ol>`))).toBe(
        '<ul><li>nested</li></ul><ol><li>two</li></ol>',
      );
    });

    it('keeps the numbers of a copy that starts in a nested numbered list', () => {
      const apart = docs(`<ol start="4"><ol start="2">${item('nested')}</ol>${item('outer')}</ol>`);
      const again = docs(`<ol><ol>${item('nested')}</ol>${item('outer')}</ol>`);
      const goingOn = docs(
        `<ol start="4"><ol start="3"><ol start="2">${item('deep')}</ol>${item('nested')}</ol>${item('outer')}</ol>`,
      );

      expect(asHtml(apart)).toBe('<ol start="2"><li>nested</li></ol><ol start="4"><li>outer</li></ol>');
      expect(asMarkdown(apart)).toBe('2. nested\n\n4. outer');
      expect(asHtml(again)).toBe('<ol><li>nested</li></ol><ol><li>outer</li></ol>');
      expect(asMarkdown(again)).toBe('1. nested\n\n1. outer');
      expect(asHtml(goingOn)).toBe('<ol start="2"><li>deep</li><li>nested</li><li>outer</li></ol>');
      expect(asHtml(docs(`<ol start="4"><ol start="2">${item('nested')}</ol></ol>`))).toBe(
        '<ol start="2"><li>nested</li></ol>',
      );
    });

    it('starts a new list where the numbers of another Word list start again', () => {
      const html = [
        wordItem({ marker: '1.', level: 1, text: 'one' }),
        wordItem({ marker: 'a)', level: 2, text: 'letter', list: 2 }),
        wordItem({ marker: 'b)', level: 2, text: 'next', list: 2 }),
        wordItem({ marker: '2.', level: 1, text: 'two' }),
        wordItem({ marker: '1.', level: 1, text: 'other', list: 3 }),
        '<p class=MsoNormal>text</p>',
        wordItem({ marker: '2.', level: 1, text: 'going on', list: 3 }),
      ].join('');

      expect(asHtml(html)).toBe(
        '<ol><li>one<ol><li>letter</li><li>next</li></ol></li><li>two</li></ol><ol><li>other</li></ol><p>text</p><ol start="2"><li>going on</li></ol>',
      );
      expect(asMarkdown(html)).toBe('1. one\n   1. letter\n   2. next\n2. two\n\n1. other\n\ntext\n\n2. going on');
    });

    it('keeps the line break in a Word item, in Markdown as a paragraph below it', () => {
      const html = [
        wordItem({ marker: '1.', level: 1, text: '<b>one<br>\nbelow</b>' }),
        wordItem({ marker: '2.', level: 1, text: 'two<br>' }),
      ].join('');

      expect(asHtml(html)).toMatch(/^<ol><li><strong>one<br>\s*below<\/strong><\/li><li>two(<br>)?<\/li><\/ol>$/);
      expect(asMarkdown(html)).toBe('1. **one**\n\n**below**\n\n2. two');
    });

    it('drops the interchange line break only behind the content', () => {
      const lineBreak = '<br class="Apple-interchange-newline">';

      expect(asHtml(`<p>a</p>${lineBreak}`)).toBe('<p>a</p>');
      expect(asHtml(`<span>a</span>${lineBreak}<span>b</span>`)).toContain('a<br>b');
      expect(asMarkdown(`<span>a</span>${lineBreak}<span>b</span>`)).toBe('a  \nb');
    });

    it('makes lists of Word paragraphs and drops the marker text', () => {
      expect(asHtml(WORD_LISTS)).toBe(
        '<ul><li>one<ul><li>nested</li></ul></li><li>two</li></ul><p>text</p><ol start="3"><li>three<ol><li>letter</li></ol></li></ol>',
      );
      expect(asMarkdown(WORD_LISTS)).toMatch(/^- one\n {2}- nested\n- two\n\ntext\n\n\d\. three\n\s+1\. letter$/);
    });

    it('starts a new list when the marker of a Word level changes its kind', () => {
      const lines = ['·', '1.', 'ii.', '§'].map((marker) => wordItem({ marker, level: 1, text: 'x' })).join('');

      expect(asHtml(lines)).toBe('<ul><li>x</li></ul><ol><li>x</li><li>x</li></ol><ul><li>x</li></ul>');
    });

    it('keeps a numbered Word heading a heading', () => {
      const html = wordItem({ marker: '1.', level: 1, text: 'Title' })
        .replace('<p ', '<h1 ')
        .replace(/<\/p>$/, '</h1>');

      expect(asHtml(html)).toMatch(/^<h1>1\..*Title<\/h1>$/);
    });

    it('adds no bold in a heading or header cell and no underline in a link', () => {
      const bold = '<span style="font-weight:700">x</span>';

      expect(asHtml(docs(`<h2>${bold}</h2>`))).toBe('<h2>x</h2>');
      expect(asHtml(`<table><tbody><tr><th>${bold}</th></tr></tbody></table>`)).not.toContain('strong');
      expect(asHtml('<p><a href="https://example.com/"><span style="text-decoration:underline">x</span></a></p>')).toBe(
        '<p><a href="https://example.com/">x</a></p>',
      );
      expect(
        asHtml('<p><span style="text-decoration:underline">a <a href="https://example.com/">x</a></span></p>'),
      ).toBe('<p><u>a </u><a href="https://example.com/">x</a></p>');
    });

    it('joins neighbours of the same mark into one', () => {
      const html =
        '<p><span style="font-weight:700">a</span><b>b</b><span style="font-weight:bold;font-style:italic">c</span></p>';

      expect(asHtml(html)).toBe('<p><strong>ab<em>c</em></strong></p>');
      expect(asMarkdown(html)).toBe('**ab*c***');
    });

    it('takes a mark off text that a style inside the tag sets back', () => {
      expect(asHtml('<p><b>a <span style="font-weight:normal">b</span></b></p>')).toBe('<p><strong>a </strong>b</p>');
      expect(asHtml("<p><b style='mso-bidi-font-weight:normal'>a</b></p>")).toBe('<p><strong>a</strong></p>');
    });

    it('moves a mark around blocks into them', () => {
      expect(asHtml('<b><p>a</p><p>b</p></b>')).toBe('<p><strong>a</strong></p><p><strong>b</strong></p>');
    });

    it('takes no bold from the page styles that a browser adds to a copy', () => {
      expect(asMarkdown('<span style="font-weight: 700; -webkit-text-stroke-width: 0px;">part</span>')).toBe('part');
      expect(asMarkdown('<b style="font-weight: normal; -webkit-text-stroke-width: 0px;"><p>part</p></b>')).toBe(
        'part',
      );
    });

    it('still sanitizes what it shaped', () => {
      const html =
        '<form><input name="childNodes"><input name="replaceWith"><p style="font-weight:700"><a href="javascript:x()" onclick="x()">a</a><img src="x" onerror="x()"></p></form>';

      expect(asHtml(html)).toBe('<p><strong>a</strong><img src="x" alt=""></p>');
    });
  });

  describe('IME composition', () => {
    let driver: RichTextEditorDriver<StandaloneEditorTestHost>;

    const insertAtCaret = (text: string) => {
      const range = document.getSelection()?.getRangeAt(0);

      if (!range) throw new Error('No caret.');

      if (range.startContainer.nodeType === Node.TEXT_NODE) {
        const node = range.startContainer as Text;
        const offset = range.startOffset;

        node.insertData(offset, text);
        caretIn(node, offset + text.length);

        return;
      }

      const node = document.createTextNode(text);

      range.insertNode(node);
      caretIn(node, text.length);
    };

    let now = 0;

    const compose = (...steps: string[]) => {
      const editable = driver.editable();
      let committed = '';

      editable.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));

      for (const step of steps) {
        now += 1000;
        insertAtCaret(step);
        committed += step;
        editable.dispatchEvent(
          new InputEvent('input', { bubbles: true, inputType: 'insertCompositionText', data: step, isComposing: true }),
        );
      }

      editable.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: committed }));
      driver.detectChanges();
    };

    beforeEach(() => {
      vi.spyOn(Date, 'now').mockImplementation(() => now);
      driver = mountRichTextEditor(StandaloneEditorTestHost, { attachEditable: true });
      driver.caretAtStart();
    });

    it('wraps composed text in the marks toggled before the composition', () => {
      driver.editor.toggleBold();

      compose('東', '京');

      expect(driver.value()).toBe('**東京**');
      expect(driver.html()).toContain('<strong>東京</strong>');
      expect(driver.editor.pendingMarks()).toBeNull();
    });

    it('commits a composition to the value and the history once, at its end', () => {
      compose('t', 'o', 'u');

      expect(driver.value()).toBe('tou');

      driver.editor.undo();

      expect(driver.value()).toBe('');
    });

    it('runs block autoformat for a space committed through the IME', () => {
      driver.type('#');

      compose(' ');

      expect(driver.editable().querySelector('h1')).not.toBeNull();
    });

    it('leaves an Enter that commits a composition to the IME', () => {
      driver.setHtml('<ul><li><br></li></ul>');
      caretIn(driver.editable().querySelector('li') as Node, 0);

      const event = driver.press('Enter', { isComposing: true });

      expect(event.defaultPrevented).toBe(false);
      expect(driver.editable().querySelector('li')).not.toBeNull();
    });
  });

  describe('empty blocks', () => {
    let driver: RichTextEditorDriver<StandaloneEditorTestHost>;

    beforeEach(() => {
      driver = mountRichTextEditor(StandaloneEditorTestHost, { attachEditable: true });
      driver.caretAtStart();
    });

    it('stores an empty heading as no value and never brings back a literal marker on undo', () => {
      driver.type('# ');

      expect(driver.editable().querySelector('h1')).not.toBeNull();
      expect(driver.value()).toBe('');

      driver.type('a');

      expect(driver.value()).toBe('# a');

      driver.editor.undo();

      expect(driver.value()).toBe('');
      expect(driver.editableText()).not.toContain('#');
    });

    it('stores an empty list as no value', () => {
      driver.editor.toggleUnorderedList();

      expect(driver.editable().querySelector('ul')).not.toBeNull();
      expect(driver.value()).toBe('');
    });
  });

  describe('a value written from outside', () => {
    let driver: RichTextEditorDriver<StandaloneEditorTestHost>;

    beforeEach(() => {
      driver = mountRichTextEditor(StandaloneEditorTestHost, { attachEditable: true });
      driver.caretAtStart();
    });

    it('drops the marks toggled for the previous document and refreshes the toolbar state', () => {
      driver.editor.toggleBold();

      expect(driver.editor.boldActive()).toBe(true);

      driver.editor.value.set('fresh');
      driver.detectChanges();

      expect(driver.editor.pendingMarks()).toBeNull();
      expect(driver.editor.boldActive()).toBe(false);

      driver.caretAtEnd();
      driver.type('x');

      expect(driver.value()).toBe('freshx');
    });
  });

  describe('history', () => {
    let driver: RichTextEditorDriver<StandaloneEditorTestHost>;
    let dir: RichTextEditorDirective;
    let editable: HTMLElement;

    const write = (html: string, opts: { boundary?: boolean; caretAt?: number } = {}) => {
      driver.setHtml(html);

      const text = editable.querySelector('p')?.firstChild;

      if (text) caretIn(text, opts.caretAt ?? (text.textContent ?? '').length);

      dir.syncFromDom(opts.boundary ? { boundary: true } : undefined);
    };

    beforeEach(() => {
      driver = mountRichTextEditor(StandaloneEditorTestHost, { attachEditable: true });
      dir = driver.editor;
      editable = driver.editable();
    });

    it('has nothing to undo or redo before the first edit', () => {
      expect(dir.canUndo()).toBe(false);
      expect(dir.canRedo()).toBe(false);
    });

    it('takes a typing burst back as one step, breaking at word boundaries', () => {
      write('<p>hel</p>');
      write('<p>hello</p>');
      write('<p>hello w</p>');
      write('<p>hello world</p>');

      dir.undo();
      expect(dir.value()).toBe('hello');

      dir.undo();
      expect(dir.value()).toBe('');
      expect(dir.canUndo()).toBe(false);

      dir.redo();
      expect(dir.value()).toBe('hello');
      expect(editable.textContent).toBe('hello');
    });

    it('takes a normalized paste back in a single step', () => {
      write('<p>start </p>');
      dir.pasteHtml('<div style="color: red">pasted <b>bold</b></div>');

      expect(dir.value()).toContain('**bold**');

      dir.undo();
      expect(dir.value()).toBe('start');
      expect(editable.innerHTML).not.toContain('bold');

      dir.redo();
      expect(dir.value()).toContain('**bold**');
    });

    it('takes a command back in a single step', () => {
      write('<p>hello</p>');

      selectContents(editable.querySelector('p')!);

      dir.toggleBold();

      expect(dir.value()).toBe('**hello**');

      dir.undo();
      expect(dir.value()).toBe('hello');
    });

    it('restores the caret along with the value', () => {
      write('<p>hello</p>');
      write('<p>hello there</p>', { boundary: true, caretAt: 5 });

      dir.undo();

      const range = document.getSelection()?.getRangeAt(0);
      expect(dir.value()).toBe('hello');
      expect(range?.startContainer.textContent).toBe('hello');
      expect(range?.startOffset).toBe(5);
    });

    it('starts a fresh history for a value the editor did not produce', () => {
      write('<p>typed</p>');
      expect(dir.canUndo()).toBe(true);

      dir.renderExternalValue('replaced');

      expect(dir.canUndo()).toBe(false);
      expect(dir.canRedo()).toBe(false);
      expect(editable.textContent).toBe('replaced');
    });

    it('does nothing at the ends of the stack', () => {
      write('<p>only</p>');
      dir.undo();
      dir.undo();
      expect(dir.value()).toBe('');

      dir.redo();
      dir.redo();
      expect(dir.value()).toBe('only');
    });

    it('does not throw without an editable element', () => {
      dir.editorDom.root.set(null);

      expect(() => {
        dir.undo();
        dir.redo();
        dir.recordHistorySelection();
        dir.renderExternalValue('x');
      }).not.toThrow();
    });
  });

  describe('markdown value', () => {
    let driver: RichTextEditorDriver<StandaloneEditorTestHost>;

    beforeEach(() => {
      driver = mountRichTextEditor(StandaloneEditorTestHost, { attachEditable: true });
    });

    it('drops an empty inline mark of any tag instead of leaking it as raw html', () => {
      driver.setHtml('<p><strong></strong>a<em></em>b<del></del>c<u></u>d<code></code>e<a href="#"></a></p>');

      driver.editor.syncFromDom();

      expect(driver.value()).toBe('abcde');
    });

    it('serializes a native div with attributes as its own paragraph', () => {
      driver.setHtml('<div class="x">alpha</div><div>beta</div>');

      driver.editor.syncFromDom();

      expect(driver.value()).toBe('alpha\n\nbeta');
    });

    it('serializes only the marked span when a selection is taken by text offsets', () => {
      driver.setHtml('<p>alpha beta</p>');
      driver.selectText(6, 10);

      driver.editor.toggleBold();

      expect(driver.value()).toBe('alpha **beta**');
      expect(driver.html()).toContain('<strong>beta</strong>');
    });

    it('re-selects across an existing mark by text offsets and stacks the second mark', () => {
      driver.setHtml('<p>alpha <strong>beta</strong></p>');
      driver.selectText(6, 10);

      driver.editor.toggleItalic();

      expect(driver.value()).toBe('alpha ***beta***');
    });
  });

  describe('insertToken', () => {
    let driver: RichTextEditorDriver<StandaloneEditorTestHost>;
    let dir: RichTextEditorDirective;
    let editable: HTMLElement;

    const MERGE_FIELDS: RichTextEditorTriggerItem[] = [
      { id: 'firstName', label: 'First name' },
      { id: 'company', label: 'Company' },
    ];
    const TRIGGERS: RichTextEditorTrigger[] = [
      {
        char: '#',
        type: 'block',
        items: MERGE_FIELDS,
        resolveItem: (id) => MERGE_FIELDS.find((item) => item.id === id) ?? null,
      },
    ];

    const placeCaretAtStart = () => driver.caretAtStart();

    beforeEach(() => {
      driver = mountRichTextEditor(StandaloneEditorTestHost, { attachEditable: true });
      dir = driver.editor;
      editable = driver.editable();
      dir.tokenCodec.set(createRichTextEditorTokenCodec(() => TRIGGERS));
    });

    it('inserts a chip at the caret and serializes it to token markdown', () => {
      placeCaretAtStart();

      dir.insertToken('block', 'firstName');

      const chip = editable.querySelector('[data-et-token]');
      expect(chip?.getAttribute('data-token-type')).toBe('block');
      expect(chip?.getAttribute('data-token-id')).toBe('firstName');
      expect(chip?.textContent).toContain('First name');
      expect(dir.value()).toContain('{{block:firstName}}');
    });

    it('uses the caller-provided label for insertTokenItem without re-resolving', () => {
      placeCaretAtStart();

      dir.insertTokenItem('block', { id: 'company', label: 'Acme Corp' });

      const chip = editable.querySelector('[data-et-token]');
      expect(chip?.getAttribute('data-token-id')).toBe('company');
      expect(chip?.textContent).toContain('Acme Corp');
      expect(dir.value()).toContain('{{block:company}}');
    });

    it('appends at the end when the editor is not focused (no selection inside it)', () => {
      driver.setHtml('<p>Hello</p>');
      document.getSelection()?.removeAllRanges();

      dir.insertToken('block', 'company');

      const chip = editable.querySelector('[data-et-token]');
      const paragraph = editable.querySelector('p');
      expect(chip).not.toBeNull();
      expect(paragraph).not.toBeNull();
      expect(paragraph!.compareDocumentPosition(chip as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      expect(dir.value()).toContain('Hello');
      expect(dir.value()).toContain('{{block:company}}');
    });

    it('throws in dev when no token codec is installed', () => {
      dir.tokenCodec.set(null);
      placeCaretAtStart();

      expect(() => dir.insertToken('block', 'firstName')).toThrowError(/token codec/);
    });

    it('throws in dev for an invalid token type or id', () => {
      placeCaretAtStart();

      expect(() => dir.insertToken('Block', 'firstName')).toThrow(
        `ET${RICH_TEXT_EDITOR_ERROR_CODES.INVALID_TOKEN_TYPE}`,
      );
      expect(() => dir.insertToken('block', 'has space')).toThrow(`ET${RICH_TEXT_EDITOR_ERROR_CODES.INVALID_TOKEN_ID}`);
    });

    it('does nothing without an editable element', () => {
      dir.editorDom.root.set(null);

      expect(() => dir.insertToken('block', 'firstName')).not.toThrow();
      expect(dir.value()).toBe('');
    });
  });
});
