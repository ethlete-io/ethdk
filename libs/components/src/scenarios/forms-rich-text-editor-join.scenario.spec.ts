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

    return { s, page, editable, select, edit, undo };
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

  it('types over a selection across blocks as one undo step', () => {
    const { page, select, edit, undo } = open('## Three\n\nmiddle\n\nFour **red** end');

    select(['h2', 2], ['p:last-child', 2]);
    expect(edit('insertText', { data: 'x' })).toBe(true);
    expect(page.body()).toBe('## Thxur **red** end');

    undo();
    expect(page.body()).toBe('## Three\n\nmiddle\n\nFour **red** end');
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
