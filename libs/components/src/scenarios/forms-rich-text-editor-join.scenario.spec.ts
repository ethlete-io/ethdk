import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  provideOverlay,
  provideRichTextEditorDefaultTools,
  RICH_TEXT_EDITOR_IMPORTS,
  RichTextValueFormat,
} from '../index';
import { useScenario } from './harness';

@Component({
  selector: 'et-scenario-join-article',
  imports: [RICH_TEXT_EDITOR_IMPORTS],
  providers: [provideRichTextEditorDefaultTools()],
  template: `<et-rich-text-editor
    [(value)]="body"
    [valueFormat]="format()"
    [readonly]="readonly()"
    aria-label="Body"
  />`,
})
class JoinArticleComponent {
  body = signal('');
  format = signal<RichTextValueFormat>('markdown');
  readonly = signal(false);
}

type Point = [selector: string, offset: number];

describe('forms rich-text-editor block join scenarios', () => {
  const scenario = useScenario({ providers: [provideOverlay()] });

  afterEach(() => vi.unstubAllGlobals());

  const open = (body: string, format: RichTextValueFormat = 'markdown') => {
    const s = scenario();
    const fixture = TestBed.createComponent(JoinArticleComponent);
    const page = fixture.componentInstance;

    page.format.set(format);
    page.body.set(body);
    s.flush();

    const editable = (fixture.nativeElement as HTMLElement).querySelector('[role="textbox"]') as HTMLElement;

    const point = ([selector, offset]: Point): [Node, number] => {
      let node: Node = editable.querySelector(selector) as Element;

      while (node.firstChild) node = node.firstChild;

      return [node, offset];
    };

    const select = (from: Point, to: Point = from) => {
      editable.focus();
      getSelection()?.setBaseAndExtent(...point(from), ...point(to));
    };

    const edit = (inputType: string, init: InputEventInit = {}) => {
      const event = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, ...init });

      editable.dispatchEvent(event);
      s.tick();

      return event.defaultPrevented;
    };

    const undo = () => {
      edit('historyUndo');
      s.flush();
    };

    const redo = () => {
      edit('historyRedo');
      s.flush();
    };

    return { s, page, editable, select, edit, undo, redo };
  };

  it('joins two blocks and one undo brings both back', () => {
    const { page, select, edit, undo } = open('## Three\n\nFour **red** end');

    select(['p', 0]);
    expect(edit('deleteContentBackward')).toBe(true);
    expect(page.body()).toBe('## ThreeFour **red** end');

    undo();
    expect(page.body()).toBe('## Three\n\nFour **red** end');

    select(['h2', 5]);
    expect(edit('deleteContentForward')).toBe(true);
    expect(page.body()).toBe('## ThreeFour **red** end');
  });

  it('keeps bold text readable as Markdown when two bold runs meet', () => {
    const { page, select, edit } = open('One **two**\n\n**three** four');

    select(['p + p strong', 0]);
    edit('deleteContentBackward');
    expect(page.body()).toBe('One **twothree** four');
  });

  it.each([
    ['at the end of the paragraph above', 'one\n\ntwo\n\nthree', 'p', 'one', 3],
    ['at the end of the list item above', '- one\n- two\n- three', 'li', 'one', 3],
    ['below an image above', 'one\n\n![x](/x.png)\n\ntwo\n\nthree', 'p:nth-of-type(n + 2)', 'three', 0],
  ])('puts the caret of an emptied line after redo %s', (_, body, tag, text, offset) => {
    const { page, editable, undo, redo } = open(body);
    const [, emptied] = editable.querySelectorAll(tag);

    if (!emptied) throw new Error('no second line');

    emptied.replaceChildren(document.createElement('br'));
    getSelection()?.collapse(emptied, 0);
    editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));

    const value = page.body();

    undo();
    expect(page.body()).toBe(body);

    redo();
    expect(page.body()).toBe(value);
    expect(getSelection()?.focusNode?.textContent).toBe(text);
    expect(getSelection()?.focusOffset).toBe(offset);
  });

  it('types over a selection across blocks as one undo step', () => {
    const { page, select, edit, undo } = open('## Three\n\nmiddle\n\nFour **red** end');

    select(['h2', 2], ['p:last-child', 2]);
    expect(edit('insertText', { data: 'x' })).toBe(true);
    expect(page.body()).toBe('## Thxur **red** end');

    undo();
    expect(page.body()).toBe('## Three\n\nmiddle\n\nFour **red** end');
  });

  it('keeps the spaces a person sees beside a selection across blocks', () => {
    const { page, select, edit, undo } = open('<p>alpha beta</p><p>gamma delta</p>', 'html');

    select(['p', 6], ['p + p', 5]);
    edit('insertText', { data: 'x' });
    expect(page.body()).toBe('<p>alpha x delta</p>');

    undo();
    select(['p', 6], ['p + p', 5]);
    edit('deleteContentBackward');
    expect(page.body()).toBe('<p>alpha &nbsp;delta</p>');

    undo();
    select(['p', 6], ['p + p', 5]);
    edit('insertParagraph');
    expect(page.body()).toBe('<p>alpha&nbsp;</p><p>&nbsp;delta</p>');
  });

  it('drops the whitespace of the HTML source beside a selection across blocks', () => {
    const { page, select, edit, undo } = open('<p>alpha \n</p><p>\n gamma</p>', 'html');

    select(['p', 7], ['p + p', 2]);
    edit('insertText', { data: 'x' });
    expect(page.body()).toBe('<p>alphaxgamma</p>');

    undo();
    select(['p', 7], ['p + p', 2]);
    edit('insertParagraph');
    expect(page.body()).toBe('<p>alpha</p><p>gamma</p>');
  });

  it('keeps text or a line break typed over a selection from a code block into a paragraph in the one code element', () => {
    const html = '<pre><code>alpha beta</code></pre><p>gamma delta</p>';
    const { page, editable, select, edit, undo } = open(html, 'html');

    select(['code', 6], ['p', 5]);
    edit('insertText', { data: 'x' });

    expect(editable.querySelectorAll('code')).toHaveLength(1);
    expect(page.body()).toBe('<pre><code>alpha x delta</code></pre>');

    undo();
    select(['code', 6], ['p', 5]);
    edit('insertLineBreak');
    expect(page.body()).toBe('<pre><code>alpha \n delta</code></pre>');
  });

  it('leaves no extra line in a code block that is replaced as a whole together with the paragraph below', () => {
    const { page, select, edit, undo } = open('<pre><code>alpha</code></pre><p>beta</p><p>gamma</p>', 'html');

    select(['code', 0], ['p', 4]);
    edit('insertText', { data: 'x' });
    expect(page.body()).toBe('<pre><code>x</code></pre><p>gamma</p>');

    undo();
    select(['code', 0], ['p', 4]);
    edit('insertLineBreak');
    expect(page.body()).toBe('<pre><code>\n\n</code></pre><p>gamma</p>');
  });

  it('keeps the line above a selection that starts behind a line break', () => {
    const { page, editable, edit, undo } = open('<p>one<br>alpha</p><p>beta</p>', 'html');
    const selectSecondLine = () => {
      const [first, second] = [...editable.children];

      editable.focus();
      getSelection()?.setBaseAndExtent(first?.lastChild as Node, 0, second?.firstChild as Node, 4);
    };

    selectSecondLine();
    edit('insertText', { data: 'x' });
    expect(page.body()).toBe('<p>one<br>x</p>');

    undo();
    selectSecondLine();
    edit('deleteContentBackward');
    expect(editable.innerHTML).toBe('<p>one<br><br></p>');
  });

  it('splits a selection from a code block into a paragraph on Enter', () => {
    const { page, editable, select, undo } = open('<pre><code>alpha beta</code></pre><p>gamma delta</p>', 'html');
    const pressEnter = () =>
      editable.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));

    select(['code', 6], ['p', 5]);
    expect(pressEnter()).toBe(true);
    expect(page.body()).toBe('<pre><code>alpha beta</code></pre><p>gamma delta</p>');

    undo();
    select(['code', 6], ['code', 10]);
    expect(pressEnter()).toBe(false);
  });

  it('puts the caret at the start of the second line on redo when Markdown trimmed the first one', () => {
    const { editable, select, edit, undo } = open('alpha beta\n\ngamma delta');

    select(['p', 6], ['p + p', 5]);
    edit('insertParagraph');
    undo();
    edit('historyRedo');

    const { startContainer, startOffset } = getSelection()?.getRangeAt(0) ?? {};

    expect(editable.querySelector('p + p')?.contains(startContainer ?? null)).toBe(true);
    expect(startOffset).toBe(0);
  });

  it('puts only the first line of a code block into the block before it, and plain text into a code block', () => {
    const { page, select, edit } = open('One\n\n```\ntwo\nthree\n```\n\nFour **red**');

    select(['pre', 0]);
    edit('deleteContentBackward');
    expect(page.body()).toBe('Onetwo\n\n```\nthree\n```\n\nFour **red**');

    select(['pre + p', 0]);
    edit('deleteContentBackward');
    expect(page.body()).toBe('Onetwo\n\n```\nthreeFour red\n```');
  });

  it('keeps every line break of a block that joins a code block', () => {
    const { page, select, edit, undo } = open(
      '<pre><code>a</code></pre><p><strong>b<br>c</strong><br>d <em>e<u><br>f</u></em></p>',
      'html',
    );
    const before = page.body();

    select(['code', 1]);
    expect(edit('deleteContentForward')).toBe(true);
    expect(page.body()).toBe('<pre><code>ab\nc\nd e\nf</code></pre>');

    undo();
    expect(page.body()).toBe(before);
  });

  it('takes a drag inside the editor back with one undo', () => {
    const { s, page, editable, select, undo } = open('One two three\n\nFour');
    const change = (inputType: string, run: () => void) => {
      run();
      editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
      s.tick();
    };
    const drag = (text: string) => {
      const [source, target] = [...editable.querySelectorAll('p')].map((p) => p.firstChild as Text);

      select(['p', source?.data.indexOf(text) ?? 0]);
      editable.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
      change('deleteByDrag', () => source?.replaceData(source.data.indexOf(text), text.length, ''));
      change('insertFromDrop', () => target?.insertData(0, text));
    };

    drag('two three');
    expect(page.body()).toBe('One\n\ntwo threeFour');

    undo();
    expect(page.body()).toBe('One two three\n\nFour');

    change('insertText', () => (editable.querySelector('p')?.firstChild as Text).appendData('x'));
    drag('two');
    undo();
    expect(page.body()).toBe('One two threex\n\nFour');
  });

  it('leaves the edit to the browser inside a block, during a composition and next to a table or rule', () => {
    const { select, edit } = open(
      '<p>One</p><hr><p>Two</p><p>Three</p><table><tr><td>A</td><td>B</td></tr></table><p>Four</p>',
      'html',
    );

    select(['p', 1]);
    expect(edit('deleteContentBackward')).toBe(false);

    select(['hr + p', 0]);
    expect(edit('deleteContentBackward')).toBe(false);

    select(['table + p', 0]);
    expect(edit('deleteContentBackward')).toBe(false);

    select(['td', 0], ['td + td', 1]);
    expect(edit('deleteContentBackward')).toBe(false);

    select(['p', 1], ['hr + p', 1]);
    expect(edit('insertCompositionText', { data: 'x', isComposing: true, cancelable: false })).toBe(false);
  });

  it('joins the blocks itself before a composition replaces a selection across them in Firefox', () => {
    vi.stubGlobal('CSS', { supports: (property: string) => property === '-moz-appearance' });

    const { page, editable, select, edit, undo } = open('## Three\n\nFour **red** end');

    select(['h2', 2], ['p', 2]);
    edit('insertCompositionText', { data: '日本', isComposing: true, cancelable: false });
    expect(editable.innerHTML).toBe('<h2>Thur <strong>red</strong> end</h2>');

    const range = getSelection()?.getRangeAt(0);

    expect(range?.collapsed).toBe(true);
    range?.insertNode(document.createTextNode('日本'));
    editable.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日本' }));
    expect(page.body()).toBe('## Th日本ur **red** end');

    undo();
    expect(page.body()).toBe('## Three\n\nFour **red** end');
  });

  it('changes nothing while the editor is read-only', () => {
    const { s, page, select, edit } = open('## Three\n\nFour');

    page.readonly.set(true);
    s.flush();
    select(['p', 0]);
    expect(edit('deleteContentBackward')).toBe(false);
    expect(page.body()).toBe('## Three\n\nFour');
  });

  it('keeps the colour of a joined block', () => {
    const { page, select, edit } = open('<h2>Three</h2><p style="color: rgb(1, 2, 3);">Four <em>x</em></p>', 'html');

    select(['p', 0]);
    edit('deleteContentBackward');
    expect(page.body()).toBe('<h2>Three<span style="color: rgb(1, 2, 3);">Four <em>x</em></span></h2>');
  });
});
