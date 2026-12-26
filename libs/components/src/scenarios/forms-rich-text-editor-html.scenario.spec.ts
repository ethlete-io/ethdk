import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { describe, expect, it } from 'vitest';
import {
  provideOverlay,
  provideRichTextEditorAlignmentTool,
  provideRichTextEditorDefaultTools,
  provideRichTextEditorImageTool,
  RICH_TEXT_EDITOR_IMPORTS,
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
});
