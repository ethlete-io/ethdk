import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import {
  provideOverlay,
  provideRichTextEditorDefaultTools,
  RICH_TEXT_EDITOR_IMPORTS,
  RichTextValueFormat,
  RichTextViewerComponent,
} from '../index';
import { useScenario } from './harness';

@Component({
  selector: 'et-scenario-paste-article',
  imports: [RICH_TEXT_EDITOR_IMPORTS, RichTextViewerComponent],
  providers: [provideRichTextEditorDefaultTools()],
  template: `
    <et-rich-text-editor [(value)]="body" [valueFormat]="format()" aria-label="Body" />
    <et-rich-text-viewer [value]="body()" [valueFormat]="format()" />
  `,
})
class PasteArticleComponent {
  body = signal('');
  format = signal<RichTextValueFormat>('html');
}

const RED = '<span style="color: rgb(255, 0, 0);">red</span>';

describe('forms rich-text-editor paste scenarios', () => {
  const scenario = useScenario({ providers: [provideOverlay()] });

  const open = (body: string) => {
    const s = scenario();
    const fixture = TestBed.createComponent(PasteArticleComponent);
    const page = fixture.componentInstance;

    page.body.set(body);
    s.flush();

    const host = fixture.nativeElement as HTMLElement;
    const editable = host.querySelector('[role="textbox"]') as HTMLElement;
    const viewer = host.querySelector('et-rich-text-viewer') as HTMLElement;

    const select = (from: [string, number], to = from) => {
      const [start, end] = [from, to].map(([selector, offset]) => {
        let node = editable.querySelector(selector) as Node;

        while (node.firstChild) node = node.firstChild;

        return { node, offset };
      });

      editable.focus();
      document
        .getSelection()
        ?.setBaseAndExtent(start?.node as Node, start?.offset ?? 0, end?.node as Node, end?.offset ?? 0);
      document.dispatchEvent(new Event('selectionchange'));
    };

    const paste = (html: string, text = '') => {
      const event = new Event('paste', { bubbles: true, cancelable: true });
      const getData = (type: string) => (type === 'text/html' ? html : text);

      Object.defineProperty(event, 'clipboardData', { value: { files: [], getData } });
      editable.dispatchEvent(event);
      s.flush();
    };

    const undo = () => {
      editable.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
      s.flush();
    };

    return { page, editable, viewer, select, paste, undo };
  };

  it('keeps colours, blank lines, image sizes and merged cells of pasted HTML, and undo takes it back', () => {
    const { page, select, paste, undo } = open('<p>Start</p>');
    const blocks =
      '<p style="text-align: center;">B</p><p><br></p>' +
      '<table><tbody><tr><td colspan="2" rowspan="0" style="background-color: rgb(1, 2, 3);">C</td></tr></tbody></table>' +
      '<p><img src="https://example.com/a.png" alt="" width="120">H<sub>2</sub>O</p>';

    select(['p', 5]);
    paste(`<div>\n<p>A <span style="color: #ff0000">red</span></p>\n${blocks}\n</div>`);
    expect(page.body()).toBe(`<p>StartA ${RED}</p>${blocks}`);

    undo();
    expect(page.body()).toBe('<p>Start</p>');
  });

  it('lets no script, handler or foreign style of pasted HTML into the page or the value', () => {
    const { page, editable, viewer, select, paste } = open('<p>Start</p>');

    select(['p', 5]);
    paste(
      '<p onclick="x()" class="x" style="position:fixed;font-size:90px;color:url(x)">a<script>x()</script></p>' +
        '<p><a href="javascript:x()">b</a><img src="x" onerror="x()"><svg onload="x()"><style>p{}</style></svg></p>' +
        '<p style="color: rgb(9, 9, 9); background-color: rgb(8, 8, 8); -webkit-text-stroke-width: 0px;">c</p>',
    );
    expect(page.body()).toBe('<p>Starta</p><p>b<img src="x" alt=""></p><p>c</p>');

    for (const root of [editable, viewer]) {
      expect(root.innerHTML).not.toMatch(/onclick|script|onerror|onload|svg|fixed|90px|rgb/);
    }
  });

  it('joins the blocks of the selection it replaces', () => {
    const { page, select, paste, undo } = open('<h2>Three</h2><p>Four <strong>bold</strong> end</p>');

    select(['h2', 2], ['p', 2]);
    paste('<p style="color: #ff0000">red</p>');
    expect(page.body()).toBe(`<h2>Th${RED}ur <strong>bold</strong> end</h2>`);

    undo();
    expect(page.body()).toBe('<h2>Three</h2><p>Four <strong>bold</strong> end</p>');
  });

  it('takes a copy of its own text from the value, not from what the browser wrote', () => {
    const { page, editable, select, paste } = open('<p style="color: #ff0000">red</p><p>Two</p>');

    select(['p', 0], ['p', 3]);
    editable.dispatchEvent(new Event('copy', { bubbles: true }));
    select(['p + p', 3]);
    paste('<span style="color: rgb(255, 0, 0); -webkit-text-stroke-width: 0px;">red</span>', 'red');
    expect(page.body()).toContain(`<p>Two${RED}</p>`);

    paste('<i>other</i>', 'other');
    expect(page.body()).toContain('<em>other</em>');
  });

  it('pastes a foreign text that differs from the last copy only in a space', () => {
    const { page, editable, select, paste } = open('<p>AB</p><p>Two</p>');

    select(['p', 0], ['p', 2]);
    editable.dispatchEvent(new Event('copy', { bubbles: true }));
    select(['p + p', 3]);
    paste('<span>A B</span>', 'A B');
    expect(page.body()).toBe('<p>AB</p><p>TwoA B</p>');
  });

  it.each([
    ['a mark', '<b>X</b>', '<p>one<br><strong>X</strong></p>'],
    ['two paragraphs', '<p>X</p><p>Y</p>', '<p>one<br>X</p><p>Y</p>'],
    ['a list', '<ul><li>X</li></ul>', '<p>one</p><ul><li>X</li></ul>'],
  ])('leaves no line break behind when %s replaces a last line and the paragraph below', (_, html, value) => {
    const { page, select, paste } = open('<p>one<br><em>two</em></p><p>three</p>');

    select(['em', 0], ['p + p', 5]);
    paste(html);
    expect(page.body()).toBe(value);
  });

  it('still reduces pasted HTML to Markdown in Markdown mode', () => {
    const { page, select, paste } = open('');

    page.format.set('markdown');
    page.body.set('Start');
    TestBed.tick();
    select(['p', 5]);
    paste(`<p> ${RED} <b>bold</b></p>`);
    expect(page.body()).toContain('red **bold**');
    expect(page.body()).not.toContain('color');
  });
});
