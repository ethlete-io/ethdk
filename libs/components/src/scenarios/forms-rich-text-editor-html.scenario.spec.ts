import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { describe, expect, it } from 'vitest';
import {
  createRichTextEditorTrigger,
  provideOverlay,
  provideRichTextEditorAlignmentTool,
  provideRichTextEditorDefaultTools,
  provideRichTextEditorImageTool,
  provideRichTextEditorTokenRendering,
  RICH_TEXT_EDITOR_IMPORTS,
  RichTextEditorComponent,
  RichTextEditorDirective,
  RichTextValueFormat,
  RichTextViewerComponent,
} from '../index';
import { useScenario } from './harness';

const uploads = { url$: new Subject<string>() };

@Component({
  selector: 'et-scenario-html-article',
  imports: [RICH_TEXT_EDITOR_IMPORTS, RichTextViewerComponent],
  providers: [
    provideRichTextEditorDefaultTools(),
    provideRichTextEditorAlignmentTool(),
    provideRichTextEditorImageTool({ upload: () => uploads.url$ }),
  ],
  template: `
    <et-rich-text-editor [(value)]="body" [valueFormat]="format()" [tools]="['align', 'image']" aria-label="Body" />
    <et-rich-text-viewer [value]="body()" [valueFormat]="format()" />
  `,
})
class HtmlArticleComponent {
  body = signal('');
  format = signal<RichTextValueFormat>('html');
}

@Component({
  selector: 'et-scenario-html-letter',
  imports: [RICH_TEXT_EDITOR_IMPORTS, RichTextViewerComponent],
  providers: [
    provideRichTextEditorTokenRendering([
      createRichTextEditorTrigger({
        char: '#',
        type: 'field',
        items: [
          { id: 'firstName', label: 'First name' },
          { id: 'club', label: 'Club' },
        ],
      }),
    ]),
  ],
  template: `
    <et-rich-text-editor [(value)]="body" valueFormat="html" aria-label="Letter" />
    <et-rich-text-viewer [value]="body()" valueFormat="html" />
  `,
})
class HtmlLetterComponent {
  body = signal('');
  editor = viewChild.required(RichTextEditorComponent, { read: RichTextEditorDirective });
}

const STORED =
  '<P>One <B>bold</B></P><p><br></p><p></p><p style="text-align:center;color:#ff0000">Two</p>' +
  '<p><span style="background-color: rgb(1, 2, 3)">Three</span></p>' +
  '<table style="border-collapse:collapse"><tr><td colspan="2" style="text-align:right">Cell</td></tr></table>' +
  '<p><img src="https://example.com/a.png" width="120" height="80"></p>';

describe('forms rich-text-editor HTML value scenarios', () => {
  const scenario = useScenario({ providers: [provideOverlay()] });

  const open = (body: string) => {
    const s = scenario();
    const fixture = TestBed.createComponent(HtmlArticleComponent);
    const page = fixture.componentInstance;

    page.body.set(body);
    s.flush();

    const host = fixture.nativeElement as HTMLElement;
    const editable = host.querySelector('[role="textbox"]') as HTMLElement;
    const viewer = host.querySelector('et-rich-text-viewer') as HTMLElement;
    const input = () => {
      editable.dispatchEvent(new InputEvent('input', { bubbles: true }));
      s.tick();
    };

    return { s, page, editable, viewer, input };
  };

  it('leaves an unedited value byte-identical and keeps its markup through an edit', () => {
    const { page, editable, input } = open(STORED);

    editable.focus();
    editable.blur();
    expect(page.body()).toBe(STORED);
    input();
    expect(page.body()).toBe(STORED);

    editable.querySelector('p')?.append('!');
    input();
    input();
    expect(page.body()).toBe(
      '<p>One <strong>bold</strong>!</p><p><br></p><p></p>' +
        '<p style="color: rgb(255, 0, 0); text-align: center;">Two</p>' +
        '<p><span style="background-color: rgb(1, 2, 3);">Three</span></p>' +
        '<table style="border-collapse: collapse;"><tbody><tr><td colspan="2" style="text-align: right;">Cell</td></tr></tbody></table>' +
        '<p><img src="https://example.com/a.png" alt="" width="120" height="80"></p>',
    );
  });

  it('writes nothing dangerous into the page or the value', () => {
    const { page, editable, viewer, input } = open(
      '<p onclick="x()">a<script>x()</script><a href="javascript:x()">b</a></p><img src="x" onerror="x()">',
    );

    for (const root of [editable, viewer]) expect(root.innerHTML).not.toMatch(/onclick|script|onerror/);

    editable.querySelector('p')?.append('c');
    input();
    expect(page.body()).toBe('<p>abc</p><img src="x" alt="">');
  });

  it('writes typed lines as paragraphs and an emptied editor as an empty value', () => {
    const { page, editable, input } = open('');

    editable.innerHTML = 'one<div>two</div>';
    input();
    expect(page.body()).toBe('<p>one</p><p>two</p>');

    editable.innerHTML = '<p><br></p>';
    input();
    expect(page.body()).toBe('');
  });

  it.each([
    ['Terms &amp; Conditions', '<div>two</div>', '<p>Terms &amp; Conditions</p><p>two</p>'],
    ['one<br>two', '<div><br></div><div>x</div>', '<p>one<br>two</p><p><br></p><p>x</p>'],
    ['<div>one</div><div>two</div>', '<div>x</div>', '<div>one</div><div>two</div><p>x</p>'],
    ['bare<p>one</p><div>two</div>', '<div>x</div>', 'bare<p>one</p><div>two</div><p>x</p>'],
    ['bare', '<ul><li>x</li></ul>', '<p>bare</p><ul><li>x</li></ul>'],
  ])('writes a line added to %s as a paragraph', (stored, added, expected) => {
    const { page, editable, input } = open(stored);

    editable.insertAdjacentHTML('beforeend', added);
    input();
    expect(page.body()).toBe(expected);

    editable.innerHTML = '<br>';
    input();
    expect(page.body()).toBe('');

    editable.innerHTML = 'new<div>text</div>';
    input();
    expect(page.body()).toBe('<p>new</p><p>text</p>');
  });

  it.each([
    ['one<br>two', 'two', 3, '<p>one<br>two</p>'],
    ['one<br>two', 'one', 2, '<p>one<br>two</p>'],
    ['one<br><strong>two</strong>', 'two', 2, '<p>one<br><strong>two</strong></p>'],
    ['<div>zero</div>one<br>two<ul><li>x</li></ul>', 'two', 1, '<div>zero</div><p>one<br>two</p><ul><li>x</li></ul>'],
    ['bare<p>one<br>two</p>', 'two', 3, 'bare<p>one<br>two</p>'],
  ])('puts the bare lines of %s into one paragraph before a split at %s', (stored, text, offset, expected) => {
    const { editable } = open(stored);
    const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);

    while (walker.nextNode()?.textContent !== text);

    const caretNode = walker.currentNode;
    const enter = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertParagraph' });

    document.getSelection()?.collapse(caretNode, offset);
    editable.dispatchEvent(enter);

    const selection = document.getSelection();

    expect(enter.defaultPrevented).toBe(false);
    expect(editable.innerHTML).toBe(expected);
    expect([selection?.anchorNode, selection?.anchorOffset, selection?.isCollapsed]).toEqual([caretNode, offset, true]);
  });

  it('keeps the stored lines of a value when a line of it is edited', () => {
    for (const stored of ['bare<div>one</div><p>two</p>', 'one<br>two', '<div><div>one</div>two</div>']) {
      const { page, editable, input } = open(stored);
      const [text] = [...editable.childNodes].flatMap((node) => (node instanceof Text ? [node] : [node.firstChild]));

      (text as ChildNode).before('!');
      input();
      expect(page.body()).toBe(stored.replace(/^((?:<div>)?)/, '$1!'));
    }
  });

  const caretIn = (element: Element | null) => {
    const range = document.createRange();

    range.selectNodeContents(element as Element);
    range.collapse(false);
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  };

  it('saves the colours a value had, not the ones a browser writes when it moves text', () => {
    const { page, editable, input } = open('<p>One</p><p style="color: red">Two</p>');
    const moved =
      '<span style="color: rgb(255, 0, 0); background-color: rgba(0, 0, 0, 0); font-size: 14px;">red</span>' +
      '<span style="color: inherit; font-weight: bolder;">bold</span>' +
      '<span style="text-decoration-line: line-through;">gone</span>' +
      '<a href="https://example.com/" style="color: rgb(0, 255, 161);">link</a>' +
      '<span style="color: color-mix(in srgb, currentcolor 82%, transparent 18%);">quote</span>';

    editable.querySelector('p')?.insertAdjacentHTML('beforeend', moved);
    input();

    expect(page.body()).toBe(
      '<p>One<span style="color: rgb(255, 0, 0);">red</span><strong>bold</strong><del>gone</del>' +
        '<a href="https://example.com/">link</a>quote</p><p style="color: red;">Two</p>',
    );
  });

  it('keeps an upload in flight out of the value', () => {
    uploads.url$ = new Subject<string>();

    const { s, page, editable, input } = open('<p>One</p>');
    const file = new File(['x'], 'photo.png', { type: 'image/png' });
    const paste = new Event('paste', { bubbles: true, cancelable: true });

    Object.defineProperty(paste, 'clipboardData', { value: { types: ['Files'], files: [file], getData: () => '' } });
    editable.focus();
    caretIn(editable.querySelector('p'));
    editable.dispatchEvent(paste);
    s.tick();

    expect(editable.querySelector('[data-state="uploading"]')).not.toBeNull();
    input();
    expect(page.body()).toBe('<p>One</p>');

    editable.querySelector('p')?.append('!');
    input();
    expect(page.body()).toBe('<p>One!</p>');

    uploads.url$.next('https://example.com/a.png');
    uploads.url$.complete();
    s.flush();
    expect(page.body()).toMatch(/^<p>One!<\/p><p><img src="https:\/\/example\.com\/a\.png"[^>]*><\/p>$/);
  });

  it('writes the alignment tool as text-align and reads it back', () => {
    const { s, page, editable, viewer } = open('<p style="text-align: center">One</p><p>Two</p>');
    const trigger = () => document.querySelector('.et-rte-align-tool button') as HTMLElement;
    const pick = (label: string) => {
      caretIn(editable.querySelectorAll('p')[1] ?? null);
      trigger().click();
      s.flush();

      const option = [...document.querySelectorAll('[role^="menuitem"]')].find(
        (el) => el.textContent?.trim() === label,
      );

      // jsdom moves the selection with the focus, a browser keeps it in the text.
      caretIn(editable.querySelectorAll('p')[1] ?? null);
      (option as HTMLElement).click();
      s.flush();
    };

    editable.focus();
    pick('Align right');
    expect(page.body()).toBe('<p style="text-align: center;">One</p><p style="text-align: right;">Two</p>');
    expect((viewer.querySelectorAll('p')[1] as HTMLElement).style.textAlign).toBe('right');

    page.body.set(page.body() + '<p>Three</p>');
    s.flush();
    pick('Align left');
    expect(page.body()).toBe('<p style="text-align: center;">One</p><p>Two</p><p>Three</p>');
  });

  it('gives the stored string back when every edit is undone', () => {
    const { s, page, editable, input } = open(STORED);
    const key = (init: KeyboardEventInit) => {
      editable.dispatchEvent(new KeyboardEvent('keydown', { ...init, ctrlKey: true, bubbles: true, cancelable: true }));
      s.tick();
    };
    const type = (text: string) => {
      editable.querySelector('p')?.append(text);
      input();
    };

    editable.focus();
    caretIn(editable.querySelector('p'));
    type(' first');
    type(' second');

    const edited = page.body();

    expect(edited).toContain('</strong> first second</p>');

    key({ key: 'z' });
    key({ key: 'z' });
    expect(page.body()).toBe(STORED);

    key({ key: 'y' });
    key({ key: 'y' });
    expect(page.body()).toBe(edited);

    key({ key: 'z' });
    key({ key: 'z' });
    input();
    expect(page.body()).toBe(STORED);

    type('!');
    editable.querySelector('p')?.lastChild?.remove();
    input();
    expect(page.body()).toBe(STORED);
    s.flush();
  });

  it('saves a blank line without the marks that are still on in it', () => {
    const { page, editable, input } = open('<p>One</p>');
    const blank = (mark: string) => `<p>One</p><p>${mark}</p><p>r</p>`;

    for (const mark of [
      '<em><br></em>',
      '<strong><u><del><br></del></u></strong>',
      '<code><br></code>',
      '<a href="https://a.dev"><br></a>',
    ]) {
      editable.innerHTML = blank(mark);
      input();
      expect(page.body()).toBe(blank('<br>'));
    }

    page.format.set('markdown');
    page.body.set('One');
    TestBed.tick();
    editable.innerHTML = '<blockquote><em>a</em><br><em><br></em>r</blockquote>';
    input();
    expect(page.body()).toBe('> *a*\n> \n> r');
  });

  it('follows a change of the format, also when the value stays the same', () => {
    const { s, page, editable, viewer, input } = open('<p>One <strong>bold</strong></p>');
    const undo = () => {
      editable.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }),
      );
      s.tick();
    };

    editable.focus();
    editable.querySelector('p')?.append('!');
    input();

    page.format.set('markdown');
    page.body.set('One **bold**');
    s.flush();
    for (const root of [editable, viewer]) expect(root.innerHTML).toBe('<p>One <strong>bold</strong></p>');

    undo();
    expect(page.body()).toBe('One **bold**');

    editable.querySelector('p')?.append('?');
    input();
    expect(page.body()).toBe('One **bold**?');

    page.format.set('html');
    s.flush();
    for (const root of [editable, viewer]) expect(root.innerHTML).toBe('One **bold**?');
    expect(page.body()).toBe('One **bold**?');

    page.body.set('<p style="text-align: center">Two</p>');
    s.flush();
    editable.querySelector('p')?.append('!');
    input();
    expect(page.body()).toBe('<p style="text-align: center;">Two!</p>');
    s.flush();
  });

  it('shows tokens as chips and keeps them in the value through edits, inserts and undo', () => {
    const s = scenario();
    const fixture = TestBed.createComponent(HtmlLetterComponent);
    const page = fixture.componentInstance;
    const letter =
      '<p style="color: red;">Dear <strong>{{field:firstName}}</strong>,</p>' +
      '<p><a href="https://example.com/?club={{field:club}}">your club</a></p><p>{{field:club}}</p>';

    page.body.set(letter);
    s.flush();

    const host = fixture.nativeElement as HTMLElement;
    const editable = host.querySelector('[role="textbox"]') as HTMLElement;
    const viewer = host.querySelector('et-rich-text-viewer') as HTMLElement;
    const labels = (root: HTMLElement) =>
      [...root.querySelectorAll('.et-rte-token-label')].map((label) => label.textContent);

    for (const root of [editable, viewer]) expect(labels(root)).toEqual(['First name', 'Club']);

    editable.focus();
    editable.querySelector('p')?.append('!');
    editable.dispatchEvent(new InputEvent('input', { bubbles: true }));
    s.tick();

    const edited = letter.replace(',</p>', ',!</p>');

    expect(page.body()).toBe(edited);

    caretIn(editable.querySelectorAll('p')[1] ?? null);
    page.editor().insertToken('field', 'firstName');
    s.flush();
    expect(page.body().match(/\{\{field:firstName\}\}/g)).toHaveLength(2);
    expect(page.body()).not.toContain('et-rte-token');
    expect(labels(viewer)).toEqual(['First name', 'First name', 'Club']);

    page.editor().undo();
    page.editor().undo();
    s.flush();
    expect(page.body()).toBe(letter);
    expect(labels(editable)).toEqual(['First name', 'Club']);
  });
});
