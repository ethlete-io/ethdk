import '../../../../../test-helpers';
import {
  caretAtEndOf,
  RichTextEditorDomHarness,
  richTextEditorDomHarness,
  selectRange,
  selectText,
} from '../../../testing/rich-text-editor-driver';
import { provideRichTextEditorAutoformat } from '../../tools/rich-text-editor-autoformat.provider';
import { provideRichTextEditorDefaultTools } from '../../tools/rich-text-editor-default-tools.provider';

describe('RichTextEditorDom', () => {
  let setup: (html: string) => RichTextEditorDomHarness;

  beforeEach(() => {
    setup = richTextEditorDomHarness([provideRichTextEditorDefaultTools()]).setup;
  });

  describe('insertInlineText (stored marks)', () => {
    it('breaks out of a mark at a collapsed caret so the inserted text is unformatted', () => {
      const { root, dom } = setup('<strong>abc</strong>');
      const strong = root.firstChild as HTMLElement;
      const text = strong.firstChild as Node;
      selectRange(text, 3, text, 3); // collapsed caret at the end, inside <strong>

      dom.insertInlineText('x', []);

      expect(root.innerHTML).toBe('<strong>abc</strong>x');
    });

    it('keeps blank lines, images and their colours when it drops empty marks', () => {
      const { root, dom } = setup(
        '<p><em><u><br></u></em></p><p><strong><img src="/a.png"></strong></p><p><em><span style="color: red;"><br></span></em></p><p>r</p>',
      );
      const text = (root.lastChild as HTMLElement).firstChild as Node;
      selectRange(text, 1, text, 1);

      dom.insertInlineText('x', []);

      expect(root.innerHTML).toBe(
        '<p><br></p><p><strong><img src="/a.png"></strong></p><p><span style="color: red;"><br></span></p><p>rx</p>',
      );
    });

    it('keeps the line breaks of stored code after the caret', () => {
      const { root, dom } = setup('<pre><code>one<br>two</code></pre>');
      const text = root.querySelector('code')?.firstChild as Node;
      selectRange(text, 3, text, 3);

      dom.insertInlineText('x', []);

      expect(root.innerHTML).toBe('<pre><code>onex<br>two</code></pre>');
    });

    it('splits a mark and inserts unformatted text mid-word', () => {
      const { root, dom } = setup('<strong>abcd</strong>');
      const text = (root.firstChild as HTMLElement).firstChild as Node;
      selectRange(text, 2, text, 2);

      dom.insertInlineText('X', []);

      expect(root.innerHTML).toBe('<strong>ab</strong>X<strong>cd</strong>');
    });

    it('wraps inserted text in the given marks at a plain collapsed caret', () => {
      const { root, dom } = setup('hi');
      const text = root.firstChild as Node;
      selectRange(text, 2, text, 2);

      dom.insertInlineText('Q', ['strong']);

      expect(root.innerHTML).toBe('hi<strong>Q</strong>');
    });

    it('inserts a line-ending space as nbsp so the next keystroke cannot collapse it away', () => {
      // A plain trailing space at line end is CSS-collapsed and Chrome drops it on the next
      // keystroke, snapping the caret back inside the mark - the toggle-off would silently undo.
      const { root, dom } = setup('one <strong>two</strong>');
      const text = (root.querySelector('strong') as HTMLElement).firstChild as Node;
      selectRange(text, 3, text, 3); // collapsed caret at the end, inside <strong>

      dom.insertInlineText(' ', []);

      expect(root.innerHTML).toBe('one <strong>two</strong>&nbsp;');
    });

    it('keeps a mid-line inserted space as a plain space', () => {
      const { root, dom } = setup('<strong>two</strong>rest');
      const text = (root.querySelector('strong') as HTMLElement).firstChild as Node;
      selectRange(text, 3, text, 3);

      dom.insertInlineText(' ', []);

      expect(root.innerHTML).toBe('<strong>two</strong> rest');
    });

    it('prunes an underline shell emptied by the split, instead of leaking the tag', () => {
      const { root, dom } = setup('<u>abc</u>');
      const text = (root.firstChild as HTMLElement).firstChild as Node;
      selectRange(text, 0, text, 0);

      dom.insertInlineText('X', []);

      expect(root.innerHTML).toBe('X<u>abc</u>');
    });

    it('prunes an inline-code shell emptied by the split', () => {
      const { root, dom } = setup('<code>abc</code>');
      const text = (root.firstChild as HTMLElement).firstChild as Node;
      selectRange(text, 0, text, 0);

      dom.insertInlineText('X', []);

      expect(root.innerHTML).toBe('X<code>abc</code>');
    });

    it('leaves an emptied fenced code block alone - it is not a stranded mark shell', () => {
      const { root, dom } = setup('<pre><code></code></pre><p>ab</p>');
      const text = (root.querySelector('p') as HTMLElement).firstChild as Node;
      selectRange(text, 1, text, 1);

      dom.insertInlineText('X', []);

      expect(root.querySelector('pre > code')).toBeTruthy();
    });

    it('keeps a link whole when the caret sits in a link inside a mark', () => {
      const { root, dom } = setup('<strong><a href="https://x.test">abcd</a></strong>');
      const text = (root.querySelector('a') as HTMLElement).firstChild as Node;
      selectRange(text, 2, text, 2);

      dom.insertInlineText('X', ['em']);

      expect(root.querySelectorAll('a')).toHaveLength(1);
      expect(root.querySelector('a')?.textContent).toBe('abXcd');
    });

    it.each([
      ['a mark', '<p><strong>x<br></strong>rest</p>', '<p><strong>x</strong>Y<br>rest</p>'],
      ['nested marks', '<p><strong><em>x<br></em></strong>rest</p>', '<p><strong><em>x</em></strong>Y<br>rest</p>'],
      ['a link', '<p><a href="#">x<br></a>rest</p>', '<p><a href="#">xY<br></a>rest</p>'],
    ])('keeps a line break that ends %s when text follows it', (_name, html, expected) => {
      const { root, dom } = setup(html);
      const text = document.createTreeWalker(root, NodeFilter.SHOW_TEXT).nextNode() as Node;
      selectRange(text, 1, text, 1);

      dom.insertInlineText('Y', []);

      expect(root.innerHTML).toBe(expected);
    });

    it.each([
      ['a paragraph', '<p><strong>x<br></strong></p><p>next</p>', '<p><strong>x</strong>Y</p><p>next</p>'],
      ['a link', '<p><a href="#">x<br></a></p><p>next</p>', '<p><a href="#">xY</a></p><p>next</p>'],
    ])('removes the line break that only holds the line open at the end of %s', (_name, html, expected) => {
      const { root, dom } = setup(html);
      const text = document.createTreeWalker(root, NodeFilter.SHOW_TEXT).nextNode() as Node;
      selectRange(text, 1, text, 1);

      dom.insertInlineText('Y', []);

      expect(root.innerHTML).toBe(expected);
    });

    it('reports the inline marks wrapping the caret', () => {
      const { root, dom } = setup('<strong><em>x</em></strong>');
      const text = (root.querySelector('em') as HTMLElement).firstChild as Node;
      selectRange(text, 1, text, 1);

      expect(dom.activeInlineTags().sort()).toEqual(['em', 'strong']);
    });
  });

  describe('toggleInline', () => {
    it('wraps a plain selection in the tag', () => {
      const { root, dom } = setup('hello world');
      selectRange(root.firstChild as Node, 0, root.firstChild as Node, 5);

      dom.toggleInline('strong');

      expect(root.innerHTML).toBe('<strong>hello</strong> world');
    });

    it('uses em and del for italic and strikethrough', () => {
      const italic = setup('hello');
      selectRange(italic.root.firstChild as Node, 0, italic.root.firstChild as Node, 5);
      italic.dom.toggleInline('em');
      expect(italic.root.innerHTML).toBe('<em>hello</em>');

      const strike = setup('bye');
      selectRange(strike.root.firstChild as Node, 0, strike.root.firstChild as Node, 3);
      strike.dom.toggleInline('del');
      expect(strike.root.innerHTML).toBe('<del>bye</del>');
    });

    it('unwraps when the whole selection is already marked', () => {
      const { root, dom } = setup('<strong>hello</strong> world');
      const strong = root.firstChild as Node;
      selectRange(strong.firstChild as Node, 0, strong.firstChild as Node, 5);

      dom.toggleInline('strong');

      expect(root.innerHTML).not.toContain('<strong>');
      expect(root.textContent).toBe('hello world');
    });

    it('unwraps only the selected portion of a marked element', () => {
      const { root, dom } = setup('<strong>hello</strong> world');
      const strong = root.firstChild as Node;
      selectRange(strong.firstChild as Node, 0, strong.firstChild as Node, 2);

      dom.toggleInline('strong');

      expect(root.innerHTML).toBe('he<strong>llo</strong> world');
    });

    it('is a no-op for a collapsed selection', () => {
      const { root, dom } = setup('hello');
      selectRange(root.firstChild as Node, 2, root.firstChild as Node, 2);

      dom.toggleInline('em');

      expect(root.innerHTML).toBe('hello');
    });

    it('keeps nested marks when the outermost mark is toggled off', () => {
      const { root, dom } = setup('<strong><em><del>First item</del></em></strong>');
      const del = root.querySelector('del') as HTMLElement;
      const text = del.firstChild as Text;

      selectRange(text, 0, text, text.length);

      dom.toggleInline('strong');

      expect(root.innerHTML).toBe('<em><del>First item</del></em>');
    });

    it('preserves nested marks in the untouched before/after portions when unwrapping partially', () => {
      const { root, dom } = setup('<strong><em>abc def</em></strong>');
      const text = (root.querySelector('em') as HTMLElement).firstChild as Node;

      selectRange(text, 4, text, 7);

      dom.toggleInline('strong');

      expect(root.innerHTML).toBe('<strong><em>abc </em></strong><em>def</em>');
    });

    it('does not strand an empty ancestor shell when a wrap range starts at the edge of another mark', () => {
      // Range.extractContents() leaves the original ancestor in place (now empty) whenever the
      // range fully drains its content - here the range starts exactly at the beginning of
      // <strong>'s text, so wrapping in <em> triggers that fallback and used to leave `<strong></strong>`.
      const { root, dom } = setup('<strong>ab</strong>cd');
      const strongText = (root.querySelector('strong') as HTMLElement).firstChild as Node;
      const cd = root.lastChild as Node;

      selectRange(strongText, 0, cd, 1);

      dom.toggleInline('em');

      expect(root.innerHTML).toBe('<em><strong>ab</strong>c</em>d');
    });

    it('excludes trailing whitespace from a new mark', () => {
      const { root, dom } = setup('A short intro');

      selectRange(root.firstChild as Node, 0, root.firstChild as Node, 8);

      dom.toggleInline('strong');

      expect(root.innerHTML).toBe('<strong>A short</strong> intro');
    });

    it('excludes leading whitespace from a new mark', () => {
      const { root, dom } = setup('intro A short');

      selectRange(root.firstChild as Node, 5, root.firstChild as Node, 13);

      dom.toggleInline('strong');

      expect(root.innerHTML).toBe('intro <strong>A short</strong>');
    });

    it('is a no-op when the selection is only whitespace', () => {
      const { root, dom } = setup('A  short');
      const text = root.firstChild as Node;

      selectRange(text, 1, text, 3);

      dom.toggleInline('strong');

      expect(root.innerHTML).toBe('A  short');
    });

    it('does not leave a whitespace-only mark behind when unwrapping a partial selection', () => {
      const { root, dom } = setup('A short intro');

      selectRange(root.firstChild as Node, 0, root.firstChild as Node, 8);
      dom.toggleInline('strong');
      expect(root.innerHTML).toBe('<strong>A short</strong> intro');

      const strongText = (root.querySelector('strong') as HTMLElement).firstChild as Node;
      selectRange(strongText, 0, strongText, 7);
      dom.toggleInline('strong');

      expect(root.innerHTML).toBe('A short intro');
      expect(root.innerHTML).not.toContain('<strong>');
    });

    it('drops a pre-existing trailing whitespace-only mark segment when splitting instead of re-wrapping it', () => {
      const { root, dom } = setup('<strong>A short </strong>intro');
      const text = (root.querySelector('strong') as HTMLElement).firstChild as Node;

      selectRange(text, 0, text, 7);

      dom.toggleInline('strong');

      expect(root.innerHTML).toBe('A short intro');
    });

    it('produces clean markup with no empty shells across bold → italic → strike → remove-bold with an imprecise first selection', () => {
      const { root, dom } = setup('A short');

      selectText(root, 0, 6);
      dom.toggleInline('strong');

      selectText(root, 0, 7);
      dom.toggleInline('em');

      selectText(root, 0, 7);
      dom.toggleInline('del');

      // The trailing "t" was never bolded above, so this selection is only partially marked -
      // toggling applies the mark to the whole selection rather than removing it, per existing
      // toggle semantics. What matters here is that no empty shells or duplicate marks survive.
      selectText(root, 0, 7);
      dom.toggleInline('strong');

      expect(root.innerHTML).toBe('<em><del><strong>A short</strong></del></em>');
    });

    it('merges into a single element when the selection extends partway into an already-marked word', () => {
      const { root, dom } = setup('A <strong>short</strong>');
      const textA = root.firstChild as Node;
      const strongText = (root.lastChild as HTMLElement).firstChild as Node;

      selectRange(textA, 0, strongText, 4);

      dom.toggleInline('strong');

      expect(root.innerHTML).toBe('<strong>A short</strong>');
    });
  });

  describe('toggleInline across blocks', () => {
    it('wraps each list item slice separately when the selection spans items', () => {
      const { root, dom } = setup('<ul><li>one</li><li>two</li></ul>');
      const [li1, li2] = Array.from(root.querySelectorAll('li'));
      selectRange(li1?.firstChild as Node, 0, li2?.firstChild as Node, 3);

      dom.toggleInline('em');

      expect(root.innerHTML).toBe('<ul><li><em>one</em></li><li><em>two</em></li></ul>');
    });

    it('does not create list items when the selection sweeps up an empty item', () => {
      const { root, dom } = setup('<ol><li><br></li><li>two</li><li>three</li></ol>');
      const [li1, li2] = Array.from(root.querySelectorAll('li'));
      selectRange(li1 as Node, 0, li2?.firstChild as Node, 3);

      dom.toggleInline('em');

      expect(root.innerHTML).toBe('<ol><li><br></li><li><em>two</em></li><li>three</li></ol>');
    });

    it('reports the mark as active right after wrapping across items', () => {
      const { root, dom } = setup('<ol><li><br></li><li>two</li><li>three</li></ol>');
      const [li1, li3] = [root.querySelectorAll('li')[0], root.querySelectorAll('li')[2]];
      selectRange(li1 as Node, 0, li3?.firstChild as Node, 5);

      dom.toggleInline('em');

      expect(dom.markStates()?.italic).toBe(true);
    });

    it('keeps reporting earlier marks after stacking a second mark across items', () => {
      const { root, dom } = setup('<ul><li>one</li><li>two</li></ul>');
      const [li1, li2] = Array.from(root.querySelectorAll('li'));
      selectRange(li1?.firstChild as Node, 0, li2?.firstChild as Node, 3);

      dom.toggleInline('strong');
      dom.toggleInline('em');

      expect(root.innerHTML).toBe(
        '<ul><li><em><strong>one</strong></em></li><li><em><strong>two</strong></em></li></ul>',
      );
      expect(dom.markStates()?.bold).toBe(true);
      expect(dom.markStates()?.italic).toBe(true);
    });

    it('wraps each paragraph slice separately when the selection spans paragraphs', () => {
      const { root, dom } = setup('<p>one</p><p>two</p>');
      const [p1, p2] = Array.from(root.children);
      selectRange(p1?.firstChild as Node, 0, p2?.firstChild as Node, 3);

      dom.toggleInline('strong');

      expect(root.innerHTML).toBe('<p><strong>one</strong></p><p><strong>two</strong></p>');
    });
  });

  describe('codeExit', () => {
    it('moves the caret out of inline code on ArrowRight at its end', () => {
      const { root, dom } = setup('<code>ab</code>');
      const text = root.querySelector('code')?.firstChild as Node;
      selectRange(text, 2, text, 2); // collapsed at end, inside <code>

      expect(dom.codeExit('ArrowRight')).toBe(true);
      const range = document.getSelection()!.getRangeAt(0);
      expect(dom.closestWithin(range.startContainer, 'code')).toBeNull();
    });

    it('is a no-op when the caret is not at a code boundary', () => {
      const { root, dom } = setup('<code>abc</code>');
      const text = root.querySelector('code')?.firstChild as Node;
      selectRange(text, 1, text, 1); // middle of the code

      expect(dom.codeExit('ArrowRight')).toBe(false);
    });
  });

  describe('toggleInline across table cells', () => {
    it('wraps each cell within itself instead of tearing the table apart', () => {
      const { root, dom } = setup('<table><tbody><tr><td>a</td><td>b</td></tr></tbody></table>');
      selectText(root, 0, 2); // across both cells

      dom.toggleInline('strong');

      expect(root.innerHTML).toBe(
        '<table><tbody><tr><td><strong>a</strong></td><td><strong>b</strong></td></tr></tbody></table>',
      );
    });
  });

  describe('toggleHeading', () => {
    it('wraps bare inline content in the heading, preserving the mark, and a single toggle still removes it', () => {
      // bold-then-heading on unwrapped text: the <strong> must be moved INTO the <h2>, not
      // re-tagged into it (which dropped the mark), and the mark stays detectable so one toggle removes it
      const { root, dom } = setup('<strong>hello</strong>');
      const strong = root.firstChild as Node;
      selectRange(strong.firstChild as Node, 0, strong.firstChild as Node, 5);

      dom.headings!.toggleHeading('h2');
      expect(root.innerHTML).toBe('<h2><strong>hello</strong></h2>');

      // toggleHeading left the selection on the heading's contents (block-level range); a single
      // toggleInline must still detect the nested mark and remove it
      dom.toggleInline('strong');
      expect(root.innerHTML).toBe('<h2>hello</h2>');
    });

    it('is a no-op when the caret is inside a table (never wraps the table in a heading)', () => {
      const { root, dom } = setup('<table><tbody><tr><td>x</td></tr></tbody></table>');
      const cellText = root.querySelector('td')?.firstChild as Node;
      selectRange(cellText, 0, cellText, 1);

      dom.headings!.toggleHeading('h2');

      expect(root.innerHTML).toBe('<table><tbody><tr><td>x</td></tr></tbody></table>');
    });

    it('keeps the block alignment when re-tagging between paragraph and heading', () => {
      const { root, dom } = setup('<p class="et-rte-align-center">middle</p>');
      const text = (root.firstChild as HTMLElement).firstChild as Node;
      selectRange(text, 0, text, 0);

      dom.headings!.toggleHeading('h2');
      expect(root.innerHTML).toBe('<h2 class="et-rte-align-center">middle</h2>');

      dom.headings!.toggleHeading('h2');
      expect(root.innerHTML).toBe('<p class="et-rte-align-center">middle</p>');
    });

    it('re-tags an existing paragraph in place, keeping its inline children', () => {
      const { root, dom } = setup('<p>a <strong>b</strong> c</p>');
      selectText(root, 0, 5);

      dom.headings!.toggleHeading('h2');
      expect(root.innerHTML).toBe('<h2>a <strong>b</strong> c</h2>');
    });
  });

  describe('toggleList', () => {
    it('wraps the covered paragraphs into a list', () => {
      const { root, dom } = setup('<p>one</p><p>two</p>');
      const [p1, p2] = Array.from(root.children);
      selectRange(p1?.firstChild as Node, 0, p2?.firstChild as Node, 3);

      dom.toggleList('ul');

      expect(root.innerHTML).toBe('<ul><li>one</li><li>two</li></ul>');
    });

    it('unwraps a list back to paragraphs when toggled again', () => {
      const { root, dom } = setup('<ul><li>one</li></ul>');
      const li = (root.firstChild as Node).firstChild as Node;
      selectRange(li.firstChild as Node, 0, li.firstChild as Node, 3);

      dom.toggleList('ul');

      expect(root.innerHTML).toBe('<p>one</p>');
    });

    it('creates an ordered list with ol', () => {
      const { root, dom } = setup('<p>one</p>');
      const p = root.firstChild as Node;
      selectRange(p.firstChild as Node, 0, p.firstChild as Node, 3);

      dom.toggleList('ol');

      expect(root.innerHTML).toBe('<ol><li>one</li></ol>');
    });

    it('starts a list with one empty item when the editor is empty', () => {
      const { root, dom } = setup('');
      selectRange(root, 0, root, 0);

      dom.toggleList('ul');

      expect(root.innerHTML).toBe('<ul><li><br></li></ul>');

      const li = root.querySelector('li') as HTMLElement;
      const range = document.getSelection()?.getRangeAt(0);
      expect(range?.collapsed).toBe(true);
      expect(li.contains(range?.startContainer ?? null)).toBe(true);
    });

    it('converts a list to the other type instead of nesting it', () => {
      const { root, dom } = setup('<ul><li>one</li><li>two</li></ul>');
      const li = root.querySelector('li') as HTMLElement;
      selectRange(li.firstChild as Node, 0, li.firstChild as Node, 3);

      dom.toggleList('ol');

      expect(root.innerHTML).toBe('<ol><li>one</li><li>two</li></ol>');
    });

    it('toggles an empty-editor list back and forth without nesting items', () => {
      const { root, dom } = setup('');
      selectRange(root, 0, root, 0);

      dom.toggleList('ul');
      dom.toggleList('ol');
      dom.toggleList('ul');

      expect(root.innerHTML).toBe('<ul><li><br></li></ul>');
    });

    it('hoists the items of a covered list when the selection also spans a paragraph', () => {
      const { root, dom } = setup('<p>one</p><ol><li>two</li></ol>');
      const p = root.querySelector('p') as HTMLElement;
      const li = root.querySelector('li') as HTMLElement;
      selectRange(p.firstChild as Node, 0, li.firstChild as Node, 3);

      dom.toggleList('ul');

      expect(root.innerHTML).toBe('<ul><li>one</li><li>two</li></ul>');
    });

    it('is a no-op when the caret is inside a table (never nests the table in a list)', () => {
      const html = '<table><tbody><tr><td>cell</td></tr></tbody></table>';
      const { root, dom } = setup(html);
      const cellText = (root.querySelector('td') as HTMLElement).firstChild as Node;
      selectRange(cellText, 1, cellText, 1);

      dom.toggleList('ul');

      expect(root.innerHTML).toBe(html);
    });

    it('marks the list state active after starting a list in an empty editor', () => {
      const { root, dom } = setup('');
      selectRange(root, 0, root, 0);

      dom.toggleList('ol');

      expect(dom.markStates()?.orderedList).toBe(true);
    });
  });

  describe('toggleBlockquote', () => {
    it('quotes the covered paragraphs as one quote, a line each', () => {
      const { root, dom } = setup('<p>one</p><p>two</p>');
      const [p1, p2] = Array.from(root.children);
      selectRange(p1?.firstChild as Node, 0, p2?.firstChild as Node, 3);

      dom.blockquote!.toggleBlockquote();

      expect(root.innerHTML).toBe('<blockquote>one<br>two</blockquote>');
    });

    it('lifts a quote back to paragraphs when toggled again, splitting on its line breaks', () => {
      const { root, dom } = setup('<blockquote>one<br>two</blockquote>');
      const quote = root.firstChild as HTMLElement;
      selectRange(quote.firstChild as Node, 0, quote.firstChild as Node, 3);

      dom.blockquote!.toggleBlockquote();

      expect(root.innerHTML).toBe('<p>one</p><p>two</p>');
    });

    it('starts an empty quote with a line box when the editor is empty', () => {
      const { root, dom } = setup('');
      selectRange(root, 0, root, 0);

      dom.blockquote!.toggleBlockquote();

      expect(root.innerHTML).toBe('<blockquote><br></blockquote>');
    });

    it('leaves a list or table alone', () => {
      const { root, dom } = setup('<ul><li>one</li></ul>');
      const li = root.querySelector('li') as HTMLElement;
      selectRange(li.firstChild as Node, 0, li.firstChild as Node, 3);

      dom.blockquote!.toggleBlockquote();

      expect(root.innerHTML).toBe('<ul><li>one</li></ul>');
    });

    it('nests and un-nests a quote with indent/outdent', () => {
      const { root, dom } = setup('<blockquote>one</blockquote>');
      const quote = root.firstChild as HTMLElement;
      selectRange(quote.firstChild as Node, 1, quote.firstChild as Node, 1);

      expect(dom.blockquote!.indentBlockquote()).toBe(true);
      expect(root.innerHTML).toBe('<blockquote><blockquote>one</blockquote></blockquote>');

      expect(dom.blockquote!.outdentBlockquote()).toBe(true);
      expect(root.innerHTML).toBe('<blockquote>one</blockquote>');
    });

    it('outdents out of the quote entirely at the top level', () => {
      const { root, dom } = setup('<blockquote>one</blockquote>');
      const quote = root.firstChild as HTMLElement;
      selectRange(quote.firstChild as Node, 1, quote.firstChild as Node, 1);

      expect(dom.blockquote!.outdentBlockquote()).toBe(true);
      expect(root.innerHTML).toBe('<p>one</p>');
    });

    it('keeps the lines above when lifting a nested quote', () => {
      const { root, dom } = setup('<blockquote>one<br><blockquote>two</blockquote></blockquote>');
      const inner = root.querySelector('blockquote blockquote') as HTMLElement;
      selectRange(inner.firstChild as Node, 1, inner.firstChild as Node, 1);

      expect(dom.blockquote!.outdentBlockquote()).toBe(true);
      expect(root.innerHTML).toBe('<blockquote>one<br>two</blockquote>');
    });

    it('breaks the line inside the quote on Enter instead of splitting it in two', () => {
      const { root, dom } = setup('<blockquote>one</blockquote>');
      const quote = root.firstChild as HTMLElement;
      selectRange(quote.firstChild as Node, 2, quote.firstChild as Node, 2);

      expect(dom.handleEnter()).toBe(true);
      expect(root.innerHTML).toBe('<blockquote>on<br>e</blockquote>');
      expect(root.querySelectorAll('blockquote').length).toBe(1);
    });

    it('leaves the quote on a second Enter, once the last line is empty', () => {
      const { root, dom } = setup('<blockquote>one</blockquote>');
      const quote = root.firstChild as HTMLElement;
      selectRange(quote.firstChild as Node, 3, quote.firstChild as Node, 3);

      // the first Enter opens an empty last line (with the trailing break that gives it a line box)
      expect(dom.handleEnter()).toBe(true);
      expect(root.innerHTML).toBe('<blockquote>one<br><br></blockquote>');

      expect(dom.handleEnter()).toBe(true);
      expect(root.innerHTML).toBe('<blockquote>one</blockquote><p><br></p>');
    });

    it('takes an emptied quote with it when leaving', () => {
      const { root, dom } = setup('<blockquote><br></blockquote>');
      const quote = root.firstChild as HTMLElement;
      selectRange(quote, 0, quote, 0);

      expect(dom.handleEnter()).toBe(true);
      expect(root.innerHTML).toBe('<p><br></p>');
    });

    it('turns a code block the browser emptied back into a paragraph', () => {
      // what Chrome leaves behind when the whole content of a code block is selected and deleted
      const { root, dom } = setup('<pre><br></pre>');
      const pre = root.firstChild as HTMLElement;
      selectRange(pre, 0, pre, 0);

      expect(dom.codeBlock!.repairCodeBlock()).toBe(true);
      expect(root.innerHTML).toBe('<p><br></p>');
    });
  });

  describe('toggleCodeBlock', () => {
    it('turns the covered blocks into one fenced block of plain text', () => {
      const { root, dom } = setup('<p>one</p><p><strong>two</strong></p>');
      const [p1, p2] = Array.from(root.children);
      selectRange(p1?.firstChild as Node, 0, p2?.firstChild as Node, 1);

      dom.codeBlock!.toggleCodeBlock();

      expect(root.innerHTML).toBe('<pre><code>one\ntwo</code></pre>');
    });

    it('turns a code block back into a paragraph per line', () => {
      const { root, dom } = setup('<pre><code>one\ntwo</code></pre>');
      const code = root.querySelector('code') as HTMLElement;
      selectRange(code.firstChild as Node, 0, code.firstChild as Node, 3);

      dom.codeBlock!.toggleCodeBlock();

      expect(root.innerHTML).toBe('<p>one</p><p>two</p>');
    });

    it('starts an empty code block with a newline so the caret has a line', () => {
      const { root, dom } = setup('');
      selectRange(root, 0, root, 0);

      dom.codeBlock!.toggleCodeBlock();

      expect(root.innerHTML).toBe('<pre><code>\n</code></pre>');
    });

    it('inserts a newline on Enter instead of a new block', () => {
      const { root, dom } = setup('<pre><code>one</code></pre>');
      const code = root.querySelector('code') as HTMLElement;
      selectRange(code.firstChild as Node, 3, code.firstChild as Node, 3);

      expect(dom.handleEnter()).toBe(true);
      expect((root.querySelector('code') as HTMLElement).textContent).toBe('one\n\n');
      expect(root.querySelector('p')).toBeNull();
    });

    it('leaves the code block on Enter when the last line is already empty', () => {
      const { root, dom } = setup('<pre><code>one\n\n</code></pre>');
      const code = root.querySelector('code') as HTMLElement;
      selectRange(code.firstChild as Node, 5, code.firstChild as Node, 5);

      expect(dom.handleEnter()).toBe(true);
      expect(root.innerHTML).toBe('<pre><code>one</code></pre><p><br></p>');
    });

    it('leaves the code block on a second Enter, from where the first one left the caret', () => {
      const { root, dom } = setup('<pre><code>one</code></pre>');
      const code = root.querySelector('code') as HTMLElement;
      selectRange(code.firstChild as Node, 3, code.firstChild as Node, 3);

      // the first Enter opens the empty last line; the caret sits *between* the two newlines, since
      // the trailing one is what gives that line a line box
      expect(dom.handleEnter()).toBe(true);

      expect(dom.handleEnter()).toBe(true);
      expect(root.innerHTML).toBe('<pre><code>one</code></pre><p><br></p>');
    });

    it('creates a paragraph on ArrowDown off the last line of a trailing code block', () => {
      const { root, dom } = setup('<pre><code>one\ntwo</code></pre>');
      const code = root.querySelector('code') as HTMLElement;
      selectRange(code.firstChild as Node, 7, code.firstChild as Node, 7);

      expect(dom.codeBlock!.codeBlockArrowStep('ArrowDown')).toBe(true);
      expect(root.innerHTML).toBe('<pre><code>one\ntwo</code></pre><p><br></p>');
    });

    it('creates a paragraph on ArrowUp off the first line of a leading code block', () => {
      const { root, dom } = setup('<pre><code>one\ntwo</code></pre>');
      const code = root.querySelector('code') as HTMLElement;
      selectRange(code.firstChild as Node, 2, code.firstChild as Node, 2);

      expect(dom.codeBlock!.codeBlockArrowStep('ArrowUp')).toBe(true);
      expect(root.innerHTML).toBe('<p><br></p><pre><code>one\ntwo</code></pre>');
    });

    it('leaves the arrow keys alone away from the edge line', () => {
      const { root, dom } = setup('<pre><code>one\ntwo</code></pre>');
      const code = root.querySelector('code') as HTMLElement;

      selectRange(code.firstChild as Node, 3, code.firstChild as Node, 3);
      expect(dom.codeBlock!.codeBlockArrowStep('ArrowDown')).toBe(false);

      selectRange(code.firstChild as Node, 7, code.firstChild as Node, 7);
      expect(dom.codeBlock!.codeBlockArrowStep('ArrowUp')).toBe(false);

      expect(root.querySelectorAll('p').length).toBe(0);
    });

    it('leaves the arrow keys alone with a block already on that side', () => {
      const { root, dom } = setup('<p>before</p><pre><code>one</code></pre><p>after</p>');
      const code = root.querySelector('code') as HTMLElement;
      selectRange(code.firstChild as Node, 3, code.firstChild as Node, 3);

      expect(dom.codeBlock!.codeBlockArrowStep('ArrowDown')).toBe(false);
      expect(dom.codeBlock!.codeBlockArrowStep('ArrowUp')).toBe(false);
      expect(root.querySelectorAll('p').length).toBe(2);
    });

    it('removes an empty code block on Backspace', () => {
      const { root, dom } = setup('<pre><code>\n</code></pre>');
      const code = root.querySelector('code') as HTMLElement;
      selectRange(code.firstChild as Node, 0, code.firstChild as Node, 0);

      expect(dom.handleBackspace()).toBe(true);
      expect(root.innerHTML).toBe('<p><br></p>');
    });

    it('exits to a paragraph after the block', () => {
      const { root, dom } = setup('<pre><code>one</code></pre>');
      const code = root.querySelector('code') as HTMLElement;
      selectRange(code.firstChild as Node, 1, code.firstChild as Node, 1);

      expect(dom.codeBlock!.exitCodeBlock()).toBe(true);
      expect(root.innerHTML).toBe('<pre><code>one</code></pre><p><br></p>');
    });

    it('reports the code-block context without reporting inline code', () => {
      const { root, dom } = setup('<pre><code>one</code></pre>');
      const code = root.querySelector('code') as HTMLElement;
      selectRange(code.firstChild as Node, 1, code.firstChild as Node, 1);

      expect(dom.markStates()?.codeBlock).toBe(true);
      expect(dom.markStates()?.code).toBe(false);
      expect(root.querySelector('pre')).not.toBeNull();
    });
  });

  describe('applyLink / removeLink', () => {
    it('wraps the selection in an anchor', () => {
      const { root, dom } = setup('hello');
      selectRange(root.firstChild as Node, 0, root.firstChild as Node, 5);

      dom.links!.applyLink('https://example.com');

      // a link that ends the line gets a trailing space so the caret can continue after it - a
      // no-break one, since a plain space at line end is CSS-collapsed and Chrome drops it from
      // the text node on the next keystroke
      expect(root.innerHTML).toBe('<a href="https://example.com">hello</a>&nbsp;');
    });

    it('does not add a trailing space when the link is mid-line', () => {
      const { root, dom } = setup('one two three');
      const text = root.firstChild as Node;
      selectRange(text, 4, text, 7);

      dom.links!.applyLink('https://example.com');

      expect(root.innerHTML).toBe('one <a href="https://example.com">two</a> three');
    });

    it('keeps whitespace at the selection edges outside the anchor', () => {
      const { root, dom } = setup('hello world');
      const text = root.firstChild as Node;
      selectRange(text, 0, text, 6);

      dom.links!.applyLink('https://example.com');

      expect(root.innerHTML).toBe('<a href="https://example.com">hello</a> world');
    });

    it('keeps whitespace outside the anchor when the popover provides a trimmed label', () => {
      const { root, dom } = setup('hello world');
      const text = root.firstChild as Node;
      selectRange(text, 0, text, 6); // "hello " - the link editor trims the label it emits

      dom.links!.applyLink('https://example.com', { text: 'hello' });

      expect(root.innerHTML).toBe('<a href="https://example.com">hello</a> world');
    });

    it('updates the href when the caret is already in a link', () => {
      const { root, dom } = setup('<a href="https://old.com">hello</a>');
      const anchor = root.firstChild as Node;
      selectRange(anchor.firstChild as Node, 1, anchor.firstChild as Node, 3);

      dom.links!.applyLink('https://new.com');

      expect(root.innerHTML).toContain('href="https://new.com"');
    });

    it('removes the link but keeps the text', () => {
      const { root, dom } = setup('<a href="https://example.com">hello</a>');
      const anchor = root.firstChild as Node;
      selectRange(anchor.firstChild as Node, 0, anchor.firstChild as Node, 5);

      dom.links!.removeLink();

      expect(root.innerHTML).not.toContain('<a');
      expect(root.textContent).toBe('hello');
    });

    it('replaces an existing link cleanly when linking a selection that extends beyond it', () => {
      // Range.surroundContents() throws when the range starts before an existing <a> and ends
      // inside it, so this goes through the extract+insert fallback - which used to nest the old
      // <a> inside the new one and strand the drained original as an empty <a></a> shell.
      const { root, dom } = setup('test <a href="dddd">link</a>');
      const testText = root.firstChild as Node;
      const linkText = (root.querySelector('a') as HTMLElement).firstChild as Node;

      selectRange(testText, 0, linkText, (linkText.textContent ?? '').length);

      dom.links!.applyLink('dddddd');

      expect(root.innerHTML).toBe('<a href="dddddd">test link</a>&nbsp;');
    });
  });

  describe('handleBackspace', () => {
    it('exits the list when the caret is in an empty trailing item', () => {
      const { root, dom } = setup('<ul><li>one</li><li></li></ul>');
      const emptyLi = root.firstChild?.lastChild as Node;
      selectRange(emptyLi, 0, emptyLi, 0);

      const handled = dom.handleBackspace();

      expect(handled).toBe(true);
      // A bare `<p></p>` has no line box in a real browser and can't hold a caret, which pushed
      // it into the following line - the replacement paragraph must carry a `<br>` like a
      // browser-created empty <li> would.
      expect(root.innerHTML).toBe('<ul><li>one</li></ul><p><br></p>');
    });

    it('removes the whole list when the only item is empty', () => {
      const { root, dom } = setup('<ul><li></li></ul>');
      const emptyLi = root.firstChild?.firstChild as Node;
      selectRange(emptyLi, 0, emptyLi, 0);

      const handled = dom.handleBackspace();

      expect(handled).toBe(true);
      expect(root.innerHTML).toBe('<p><br></p>');
    });

    it('carries over an existing <br> instead of adding a second one', () => {
      const { root, dom } = setup('<ul><li>one</li><li><br></li></ul>');
      const emptyLi = root.firstChild?.lastChild as Node;
      selectRange(emptyLi, 0, emptyLi, 0);

      dom.handleBackspace();

      expect(root.innerHTML).toBe('<ul><li>one</li></ul><p><br></p>');
    });

    it('splits the list when the empty item is in the middle', () => {
      const { root, dom } = setup('<ul><li>one</li><li></li><li>three</li></ul>');
      const emptyLi = root.firstChild?.childNodes[1] as Node;
      selectRange(emptyLi, 0, emptyLi, 0);

      dom.handleBackspace();

      expect(root.innerHTML).toBe('<ul><li>one</li></ul><p><br></p><ul><li>three</li></ul>');
    });

    it('merges an empty paragraph into the previous list on the next backspace', () => {
      const { root, dom } = setup('<ul><li>one</li></ul><p></p>');
      const paragraph = root.lastChild as Node;
      selectRange(paragraph, 0, paragraph, 0);

      const handled = dom.handleBackspace();

      expect(handled).toBe(true);
      expect(root.innerHTML).toBe('<ul><li>one</li></ul>');
    });

    it('does nothing for a non-empty list item', () => {
      const { root, dom } = setup('<ul><li>one</li></ul>');
      const li = root.firstChild?.firstChild as Node;
      selectRange(li.firstChild as Node, 0, li.firstChild as Node, 0);

      expect(dom.handleBackspace()).toBe(false);
      expect(root.innerHTML).toBe('<ul><li>one</li></ul>');
    });
  });

  describe('markStates', () => {
    it('reflects the marks at the caret', () => {
      const { root, dom } = setup('<strong>hello</strong>');
      const strong = root.firstChild as Node;
      selectRange(strong.firstChild as Node, 1, strong.firstChild as Node, 1);

      expect(dom.markStates()?.bold).toBe(true);
      expect(dom.markStates()?.italic).toBe(false);
    });

    it('reports whether the caret sits inside a table cell', () => {
      const { root, dom } = setup('<p>out</p><table><tbody><tr><td>in</td></tr></tbody></table>');
      const cellText = (root.querySelector('td') as HTMLElement).firstChild as Node;

      selectRange(cellText, 1, cellText, 1);
      expect(dom.markStates()?.tableCell).toBe(true);

      const paragraphText = (root.firstChild as HTMLElement).firstChild as Node;

      selectRange(paragraphText, 1, paragraphText, 1);
      expect(dom.markStates()?.tableCell).toBe(false);
    });
  });

  describe('handleEnter on a heading', () => {
    it('starts a paragraph after the heading when the caret is at its end', () => {
      const { root, dom } = setup('<h2>title</h2>');
      const text = (root.firstChild as HTMLElement).firstChild as Node;
      selectRange(text, 5, text, 5);

      expect(dom.handleEnter()).toBe(true);
      expect(root.innerHTML).toBe('<h2>title</h2><p><br></p>');

      const range = document.getSelection()?.getRangeAt(0);
      expect(dom.closestWithin(range?.startContainer ?? null, 'p')).not.toBeNull();
    });

    it('inserts an empty paragraph above when the caret is at the heading start', () => {
      const { root, dom } = setup('<h2>title</h2>');
      const text = (root.firstChild as HTMLElement).firstChild as Node;
      selectRange(text, 0, text, 0);

      expect(dom.handleEnter()).toBe(true);
      expect(root.innerHTML).toBe('<p><br></p><h2>title</h2>');
    });

    it('lets the browser split the heading on a mid-heading Enter', () => {
      const { root, dom } = setup('<h2>title</h2>');
      const text = (root.firstChild as HTMLElement).firstChild as Node;
      selectRange(text, 2, text, 2);

      expect(dom.handleEnter()).toBe(false);
      expect(root.innerHTML).toBe('<h2>title</h2>');
    });

    it('treats the end of a marked run inside the heading as the heading end', () => {
      const { root, dom } = setup('<h2>a <strong>b</strong></h2>');
      const strongText = (root.querySelector('strong') as HTMLElement).firstChild as Node;
      selectRange(strongText, 1, strongText, 1);

      expect(dom.handleEnter()).toBe(true);
      expect(root.innerHTML).toBe('<h2>a <strong>b</strong></h2><p><br></p>');
    });
  });

  describe('applyBlockAutoformat', () => {
    const noneReserved = () => false;

    it('converts "- " at a line start into a bulleted list', () => {
      const { root, dom } = setup('<p>-</p>');
      caretAtEndOf((root.firstChild as HTMLElement).firstChild as Node);

      expect(dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(true);
      expect(root.innerHTML).toBe('<ul><li><br></li></ul>');
    });

    it('converts "1. " into a numbered list', () => {
      const { root, dom } = setup('<p>1.</p>');
      caretAtEndOf((root.firstChild as HTMLElement).firstChild as Node);

      expect(dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(true);
      expect(root.innerHTML).toBe('<ol><li><br></li></ol>');
    });

    it('keeps the typed number as the start of the numbered list', () => {
      const { root, dom } = setup('<p>3.</p>');
      caretAtEndOf((root.firstChild as HTMLElement).firstChild as Node);

      expect(dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(true);
      expect(root.innerHTML).toBe('<ol start="3"><li><br></li></ol>');
    });

    it('converts "## " into a heading of that level', () => {
      const { root, dom } = setup('<p>##</p>');
      caretAtEndOf((root.firstChild as HTMLElement).firstChild as Node);

      expect(dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(true);
      expect(root.innerHTML).toBe('<h2><br></h2>');
    });

    it('converts "> " into a block quote, but not inside one', () => {
      const { root, dom } = setup('<p>&gt;</p>');
      caretAtEndOf((root.firstChild as HTMLElement).firstChild as Node);

      expect(dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(true);
      expect(root.innerHTML).toBe('<blockquote><br></blockquote>');

      const quote = root.firstChild as HTMLElement;
      quote.innerHTML = '&gt;';
      caretAtEndOf(quote.firstChild as Node);

      expect(dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(false);
    });

    it('converts "``` " into a fenced code block', () => {
      const { root, dom } = setup('<p>```</p>');
      caretAtEndOf((root.firstChild as HTMLElement).firstChild as Node);

      expect(dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(true);
      expect(root.innerHTML).toBe('<pre><code>\n</code></pre>');
    });

    it('keeps existing text after the prefix as the converted block content', () => {
      const { root, dom } = setup('<p>-hello</p>');
      const text = (root.firstChild as HTMLElement).firstChild as Node;
      selectRange(text, 1, text, 1); // caret right after the '-'

      expect(dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(true);
      expect(root.innerHTML).toBe('<ul><li>hello</li></ul>');
    });

    it('converts the loose first line of an empty editor', () => {
      const { root, dom } = setup('-');
      caretAtEndOf(root.firstChild as Node);

      expect(dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(true);
      expect(root.innerHTML).toBe('<ul><li><br></li></ul>');
    });

    it('converts a browser-created div line (Chrome inserts divs on Enter)', () => {
      const { root, dom } = setup('first line<div>-</div>');
      caretAtEndOf((root.querySelector('div') as HTMLElement).firstChild as Node);

      expect(dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(true);
      expect(root.innerHTML).toBe('first line<ul><li><br></li></ul>');
    });

    it('does not fire mid-line', () => {
      const { root, dom } = setup('<p>a #</p>');
      caretAtEndOf((root.firstChild as HTMLElement).firstChild as Node);

      expect(dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(false);
      expect(root.innerHTML).toBe('<p>a #</p>');
    });

    it('does not fire for a reserved trigger char', () => {
      const { root, dom } = setup('<p>#</p>');
      caretAtEndOf((root.firstChild as HTMLElement).firstChild as Node);

      expect(dom.autoformat!.applyBlockAutoformat((char) => char === '#')).toBe(false);
      expect(root.innerHTML).toBe('<p>#</p>');
    });

    it('does not fire inside a list item or table cell', () => {
      const inList = setup('<ul><li>-</li></ul>');
      caretAtEndOf(inList.root.querySelector('li')?.firstChild as Node);
      expect(inList.dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(false);

      const inCell = setup('<table><tbody><tr><td>#</td></tr></tbody></table>');
      caretAtEndOf(inCell.root.querySelector('td')?.firstChild as Node);
      expect(inCell.dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(false);
    });

    it.each([
      ['a last line', '<p>one<br>-</p>', '<p>one</p><ul><li><br></li></ul>'],
      ['a line between two others', '<p>one<br>-two<br>three</p>', '<p>one</p><ul><li>two</li></ul><p>three</p>'],
      ['a line without a paragraph', 'one<br>-two', 'one<br><ul><li>two</li></ul>'],
    ])('converts %s after a line break and keeps the others', (_, html, expected) => {
      const { dom, root } = setup(html);
      const line = [...(root.querySelector('p') ?? root).childNodes].find((node) => node.textContent?.startsWith('-'));

      document.getSelection()?.collapse(line as Node, 1);
      expect(dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(true);
      expect(root.innerHTML).toBe(expected);
    });
  });

  describe('applyInlineAutoformat', () => {
    const noneReserved = () => false;

    it('converts **bold** when the closing star is typed', () => {
      const { root, dom } = setup('<p>see **bold*</p>');
      caretAtEndOf((root.firstChild as HTMLElement).firstChild as Node);

      expect(dom.autoformat!.applyInlineAutoformat('*', noneReserved)).toBe(true);
      expect(root.innerHTML.replace(/\u200b/g, '')).toBe('<p>see <strong>bold</strong></p>');
    });

    it('does not convert *italic yet* while it may still become bold', () => {
      const { root, dom } = setup('<p>**bold</p>');
      caretAtEndOf((root.firstChild as HTMLElement).firstChild as Node);

      expect(dom.autoformat!.applyInlineAutoformat('*', noneReserved)).toBe(false);
    });

    it('converts *italic*, `code` and ~~strike~~', () => {
      const em = setup('<p>an *i</p>');
      caretAtEndOf((em.root.firstChild as HTMLElement).firstChild as Node);
      expect(em.dom.autoformat!.applyInlineAutoformat('*', noneReserved)).toBe(true);
      expect(em.root.innerHTML.replace(/\u200b/g, '')).toBe('<p>an <em>i</em></p>');

      const code = setup('<p>`x</p>');
      caretAtEndOf((code.root.firstChild as HTMLElement).firstChild as Node);
      expect(code.dom.autoformat!.applyInlineAutoformat('`', noneReserved)).toBe(true);
      expect(code.root.innerHTML.replace(/\u200b/g, '')).toBe('<p><code>x</code></p>');

      const del = setup('<p>~~s~</p>');
      caretAtEndOf((del.root.firstChild as HTMLElement).firstChild as Node);
      expect(del.dom.autoformat!.applyInlineAutoformat('~', noneReserved)).toBe(true);
      expect(del.root.innerHTML.replace(/\u200b/g, '')).toBe('<p><del>s</del></p>');
    });

    it('places the caret after the mark so typing continues unformatted', () => {
      const { root, dom } = setup('<p>*i</p>');
      caretAtEndOf((root.firstChild as HTMLElement).firstChild as Node);

      dom.autoformat!.applyInlineAutoformat('*', noneReserved);

      const range = document.getSelection()?.getRangeAt(0);

      expect(range?.collapsed).toBe(true);
      expect(dom.closestWithin(range?.startContainer ?? null, 'em')).toBeNull();
      expect(root.querySelector('em')).not.toBeNull();
    });

    it('does not fire inside a word for underscores', () => {
      const { dom, root } = setup('<p>snake_case</p>');
      caretAtEndOf((root.firstChild as HTMLElement).firstChild as Node);

      expect(dom.autoformat!.applyInlineAutoformat('_', noneReserved)).toBe(false);
    });

    it('does not fire for a reserved char or inside code', () => {
      const reserved = setup('<p>*i</p>');
      caretAtEndOf((reserved.root.firstChild as HTMLElement).firstChild as Node);
      expect(reserved.dom.autoformat!.applyInlineAutoformat('*', (char) => char === '*')).toBe(false);

      const inCode = setup('<p><code>a *b</code></p>');
      caretAtEndOf(inCode.root.querySelector('code')?.firstChild as Node);
      expect(inCode.dom.autoformat!.applyInlineAutoformat('*', noneReserved)).toBe(false);
    });
  });

  describe('outdentListItem', () => {
    it('keeps the siblings after the outdented item nested under it, in order', () => {
      const { root, dom } = setup('<ul><li>A<ul><li>B</li><li>C</li></ul></li></ul>');
      const b = root.querySelector('li li') as HTMLElement;
      selectRange(b.firstChild as Node, 1, b.firstChild as Node, 1);

      expect(dom.outdentListItem()).toBe(true);
      expect(root.innerHTML).toBe('<ul><li>A</li><li>B<ul><li>C</li></ul></li></ul>');
    });

    it('appends the following siblings to the sublist the outdented item already has', () => {
      const { root, dom } = setup('<ul><li>A<ul><li>B<ul><li>b1</li></ul></li><li>C</li></ul></li></ul>');
      const b = root.querySelector('li li') as HTMLElement;
      selectRange(b.firstChild as Node, 1, b.firstChild as Node, 1);

      expect(dom.outdentListItem()).toBe(true);
      expect(root.innerHTML).toBe('<ul><li>A</li><li>B<ul><li>b1</li><li>C</li></ul></li></ul>');
    });
  });

  describe('indentListItem', () => {
    it('nests the item in a new sublist under the item before it', () => {
      const { root, dom } = setup('<ul><li>A</li><li>B</li></ul>');
      const b = root.querySelectorAll('li')[1] as HTMLElement;
      selectRange(b.firstChild as Node, 1, b.firstChild as Node, 1);

      expect(dom.indentListItem()).toBe(true);
      expect(root.innerHTML).toBe('<ul><li>A<ul><li>B</li></ul></li></ul>');
    });

    it('opens the sublist with the same list type as the item', () => {
      const { root, dom } = setup('<ol><li>A</li><li>B</li></ol>');
      const b = root.querySelectorAll('li')[1] as HTMLElement;
      selectRange(b.firstChild as Node, 0, b.firstChild as Node, 0);

      expect(dom.indentListItem()).toBe(true);
      expect(root.innerHTML).toBe('<ol><li>A<ol><li>B</li></ol></li></ol>');
    });

    it('appends to the sublist the previous item already has', () => {
      const { root, dom } = setup('<ul><li>A<ul><li>a1</li></ul></li><li>B</li></ul>');
      const b = root.querySelectorAll('li')[2] as HTMLElement;
      selectRange(b.firstChild as Node, 1, b.firstChild as Node, 1);

      expect(dom.indentListItem()).toBe(true);
      expect(root.innerHTML).toBe('<ul><li>A<ul><li>a1</li><li>B</li></ul></li></ul>');
    });

    it('keeps the caret where it was in the moved item', () => {
      const { root, dom } = setup('<ul><li>A</li><li>Bcd</li></ul>');
      const b = root.querySelectorAll('li')[1] as HTMLElement;
      selectRange(b.firstChild as Node, 2, b.firstChild as Node, 2);

      dom.indentListItem();

      const range = window.getSelection()?.getRangeAt(0);

      expect(range?.startContainer).toBe(b.firstChild);
      expect(range?.startOffset).toBe(2);
    });

    it('does nothing for the first item of a list', () => {
      const { root, dom } = setup('<ul><li>A</li><li>B</li></ul>');
      const a = root.querySelector('li') as HTMLElement;
      selectRange(a.firstChild as Node, 1, a.firstChild as Node, 1);

      expect(dom.indentListItem()).toBe(false);
      expect(root.innerHTML).toBe('<ul><li>A</li><li>B</li></ul>');
    });

    it('does nothing outside a list', () => {
      const { root, dom } = setup('<p>A</p>');
      selectRange(root.firstChild?.firstChild as Node, 1, root.firstChild?.firstChild as Node, 1);

      expect(dom.indentListItem()).toBe(false);
    });
  });

  describe('insertNormalizedHtml', () => {
    it('splices a single paragraph inline into the caret block', () => {
      const { root, dom } = setup('<p>ab</p>');
      const text = (root.firstChild as HTMLElement).firstChild as Node;
      selectRange(text, 1, text, 1);

      dom.insertNormalizedHtml('<p>X <strong>y</strong></p>');

      expect(root.innerHTML).toBe('<p>aX <strong>y</strong>b</p>');
    });

    it('replaces a non-collapsed selection with the pasted content', () => {
      const { root, dom } = setup('<p>hello</p>');
      const text = (root.firstChild as HTMLElement).firstChild as Node;
      selectRange(text, 1, text, 4);

      dom.insertNormalizedHtml('<p>X</p>');

      expect(root.innerHTML).toBe('<p>hXo</p>');
    });

    it('merges a leading pasted paragraph into the caret block and keeps later blocks unnested', () => {
      const { root, dom } = setup('<p>ab</p><p>cd</p>');
      const text = (root.firstChild as HTMLElement).firstChild as Node;
      selectRange(text, 2, text, 2);

      dom.insertNormalizedHtml('<p>one</p><ul><li>two</li></ul>');

      expect(root.innerHTML).toBe('<p>abone</p><ul><li>two</li></ul><p>cd</p>');
    });

    it('splits the caret paragraph and merges the outer pasted paragraphs into its halves', () => {
      const { root, dom } = setup('<p>Hello world</p>');
      const text = (root.firstChild as HTMLElement).firstChild as Node;
      selectRange(text, 6, text, 6);

      dom.insertNormalizedHtml('<p>A</p><p>B</p>');

      expect(root.innerHTML).toBe('<p>Hello A</p><p>Bworld</p>');

      const range = document.getSelection()?.getRangeAt(0);

      expect(range?.collapsed).toBe(true);
      expect(range?.startContainer.textContent).toBe('Bworld');
      expect(range?.startOffset).toBe(1);
    });

    it('lands pasted blocks before the caret block when the caret is at its start', () => {
      const { root, dom } = setup('<p>ab</p>');
      const text = (root.firstChild as HTMLElement).firstChild as Node;
      selectRange(text, 0, text, 0);

      dom.insertNormalizedHtml('<h2>t</h2><ul><li>x</li></ul>');

      expect(root.innerHTML).toBe('<h2>t</h2><ul><li>x</li></ul><p>ab</p>');
    });

    it('splits a list at the caret item instead of pasting after the whole list', () => {
      const { root, dom } = setup('<ul><li>ab</li><li>cd</li></ul>');
      const text = (root.querySelector('li') as HTMLElement).firstChild as Node;
      selectRange(text, 1, text, 1);

      dom.insertNormalizedHtml('<p>X</p><p>Y</p>');

      expect(root.innerHTML).toBe('<ul><li>a</li></ul><p>X</p><p>Y</p><ul><li>b</li><li>cd</li></ul>');
    });

    it('inserts at the caret offset when the caret sits directly on the root', () => {
      const { root, dom } = setup('<p>ab</p><p>cd</p>');
      selectRange(root, 1, root, 1);

      dom.insertNormalizedHtml('<h2>t</h2><p>x</p>');

      expect(root.innerHTML).toBe('<p>ab</p><h2>t</h2><p>x</p><p>cd</p>');
    });

    it('appends blocks to an empty editor', () => {
      const { root, dom } = setup('');
      selectRange(root, 0, root, 0);

      dom.insertNormalizedHtml('<h2>title</h2><p>body</p>');

      expect(root.innerHTML).toBe('<h2>title</h2><p>body</p>');
    });

    it('places the caret at the end of the inserted content', () => {
      const { root, dom } = setup('<p>ab</p>');
      const text = (root.firstChild as HTMLElement).firstChild as Node;
      selectRange(text, 1, text, 1);

      dom.insertNormalizedHtml('<p>XY</p>');

      const range = document.getSelection()?.getRangeAt(0);

      expect(range?.collapsed).toBe(true);
      expect(range?.startContainer.textContent).toBe('aXYb');
      expect(range?.startOffset).toBe(3);
    });
  });

  describe('block commands on content that is not one block per root child', () => {
    const noneReserved = () => false;
    const LOOSE = 'foo <strong>bar</strong> baz<p>next</p>';
    const caretInLooseRun = (root: HTMLElement) => selectRange(root.firstChild as Node, 1, root.firstChild as Node, 1);

    it('toggles a list off with its nested items as paragraphs of their own', () => {
      const { root, dom } = setup('<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>');
      const text = root.querySelector('li')?.firstChild as Node;
      selectRange(text, 0, text, 1);

      dom.toggleList('ul');

      expect(root.innerHTML).toBe('<p>a</p><p>b</p><p>c</p>');
    });

    it('turns a loose first line with marks into one list item', () => {
      const { root, dom } = setup(LOOSE);
      caretInLooseRun(root);

      dom.toggleList('ul');

      expect(root.innerHTML).toBe('<ul><li>foo <strong>bar</strong> baz</li></ul><p>next</p>');
    });

    it('turns a loose first line with marks into one heading', () => {
      const { root, dom } = setup(LOOSE);
      caretInLooseRun(root);

      dom.headings!.toggleHeading('h1');

      expect(root.innerHTML).toBe('<h1>foo <strong>bar</strong> baz</h1><p>next</p>');
    });

    it('turns a loose first line with marks into one quote line', () => {
      const { root, dom } = setup(LOOSE);
      caretInLooseRun(root);

      dom.blockquote!.toggleBlockquote();

      expect(root.innerHTML).toBe('<blockquote>foo <strong>bar</strong> baz</blockquote><p>next</p>');
    });

    it('turns a loose first line with marks into one code line', () => {
      const { root, dom } = setup(LOOSE);
      caretInLooseRun(root);

      dom.codeBlock!.toggleCodeBlock();

      expect(root.innerHTML).toBe('<pre><code>foo bar baz</code></pre><p>next</p>');
    });

    it.each([
      ['one<br>two<br>three', '<p>one</p>two<p>three</p>'],
      ['one<br>two<br><br>three', '<p>one</p>two<p><br>three</p>'],
      ['one<br>two<br>', '<p>one</p>two'],
      ['<em>one<br>two<br>three</em>', '<p><em>one</em></p><em>two</em><p><em>three</em></p>'],
    ])('takes one loose line out of %s without its line break', (html, expected) => {
      for (const [toggle, open, close] of [
        ['ul', '<ul><li>', '</li></ul>'],
        ['h2', '<h2>', '</h2>'],
      ] as const) {
        const { root, dom } = setup(html);
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (walker.nextNode() && walker.currentNode.textContent !== 'two');
        selectRange(walker.currentNode, 1, walker.currentNode, 1);

        if (toggle === 'ul') dom.toggleList('ul');
        else dom.headings!.toggleHeading('h2');

        const line = expected.includes('<em>two') ? '<em>two</em>' : 'two';

        expect(root.innerHTML.replace(/^(<em>one<\/em>|one)<br>/, '<p>$1</p>')).toBe(
          expected.replace(line, `${open}${line}${close}`),
        );
        expect(document.getSelection()?.anchorNode?.textContent).toBe('two');
      }
    });

    it.each([
      ['<p>one<br>two<br>three</p>', '<p>one</p>', '<p>three</p>'],
      ['<div>one<br>two<br>three</div>', '<p>one</p>', '<p>three</p>'],
      ['<p>one<br>two</p>', '<p>one</p>', ''],
      ['<p>two<br>three</p>', '', '<p>three</p>'],
      ['<p>one<br>two<br><br>three</p>', '<p>one</p>', '<p><br>three</p>'],
      [
        '<p class="et-rte-align-center">one<br>two</p>',
        '<p class="et-rte-align-center">one</p>',
        '',
        ' class="et-rte-align-center"',
      ],
    ])('takes one line out of the paragraph %s', (html, before, after, style = '') => {
      const commands: [(dom: RichTextEditorDomHarness['dom']) => void, string][] = [
        [(dom) => dom.toggleList('ol'), `<ol><li${style}>two</li></ol>`],
        [(dom) => dom.headings!.toggleHeading('h2'), `<h2${style}>two</h2>`],
        [(dom) => dom.blockquote!.toggleBlockquote(), '<blockquote>two</blockquote>'],
        [(dom) => dom.codeBlock!.toggleCodeBlock(), '<pre><code>two</code></pre>'],
      ];

      for (const [run, block] of commands) {
        const { root, dom } = setup(html);
        selectText(root, (root.textContent ?? '').indexOf('two') + 1);

        run(dom);

        expect(root.innerHTML).toBe(`${before}${block}${after}`);
      }
    });

    it.each([
      ['zero<div>one<br>two</div>', '<p>zero</p><p>one</p><ul><li>two</li></ul>'],
      ['a<br>zero<div>one<br>two</div>', '<p>a<br>zero</p><p>one</p><ul><li>two</li></ul>'],
      ['<p>zero</p>\n<p>one<br>two</p>', '<p>zero</p>\n<p>one</p><ul><li>two</li></ul>'],
    ])('keeps what stands above the paragraph apart from its lines in %s', (html, expected) => {
      const { root, dom } = setup(html);
      selectText(root, (root.textContent ?? '').indexOf('two') + 1);

      dom.toggleList('ul');

      expect(root.innerHTML).toBe(expected);
    });

    it('takes every selected line of two paragraphs on its own', () => {
      const { root, dom } = setup('<p>one<br>two</p><p>three<br>four</p>');
      selectRange(root.firstChild?.lastChild as Node, 1, root.lastChild?.firstChild as Node, 2);

      dom.toggleList('ul');

      expect(root.innerHTML).toBe('<p>one</p><ul><li>two</li><li>three</li></ul><p>four</p>');
    });

    it('keeps the line breaks of a list item, a heading and a quote', () => {
      const cases: [string, (dom: RichTextEditorDomHarness['dom']) => void, string][] = [
        ['<ul><li>one<br>two</li></ul>', (dom) => dom.toggleList('ol'), '<ol><li>one<br>two</li></ol>'],
        ['<ul><li>one<br>two</li></ul>', (dom) => dom.toggleList('ul'), '<p>one<br>two</p>'],
        ['<h2>one<br>two</h2>', (dom) => dom.headings!.toggleHeading('h3'), '<h3>one<br>two</h3>'],
        ['<h2>one<br>two</h2>', (dom) => dom.toggleList('ul'), '<ul><li>one<br>two</li></ul>'],
        ['<blockquote>one<br>two</blockquote>', (dom) => dom.toggleList('ul'), '<ul><li>one<br>two</li></ul>'],
      ];

      for (const [html, run, expected] of cases) {
        const { root, dom } = setup(html);
        selectText(root, (root.textContent ?? '').indexOf('two') + 1);

        run(dom);

        expect(root.innerHTML).toBe(expected);
      }
    });

    it('takes the line of a caret that stands at the root', () => {
      for (const offset of [2, 3]) {
        const { root, dom } = setup('one<br>two<br>three');
        selectRange(root, offset, root, offset);

        dom.toggleList('ul');

        expect(root.innerHTML).toBe('one<br><ul><li>two</li></ul><p>three</p>');
      }
    });

    it('leaves a list alone when the caret stands beside it', () => {
      const { root, dom } = setup('<ul><li>a</li><li>b</li></ul>');
      selectRange(root, 1, root, 1);

      dom.codeBlock!.toggleCodeBlock();

      expect(root.innerHTML).toContain('<ul><li>a</li><li>b</li></ul>');
    });

    it('leaves loose lines alone when a selected list cannot be quoted', () => {
      const html = 'one<br>two<ul><li>a</li></ul>';
      const { root, dom } = setup(html);
      selectRange(root.firstChild as Node, 0, root.querySelector('li')?.firstChild as Node, 1);

      dom.blockquote!.toggleBlockquote();
      dom.codeBlock!.toggleCodeBlock();

      expect(root.innerHTML).toBe(html);
    });

    it('leaves a list or heading prefix inside a quote alone', () => {
      for (const html of ['<blockquote>-</blockquote><p>x</p>', '<blockquote><p>#</p></blockquote><p>x</p>']) {
        const { root, dom } = setup(html);
        caretAtEndOf(root.querySelector('blockquote')?.lastChild?.lastChild ?? (root.firstChild?.firstChild as Node));

        expect(dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(false);
        expect(root.innerHTML).toBe(html);
      }
    });

    it('marks each heading of a selection across headings on its own', () => {
      const { root, dom } = setup('<h1>one</h1><h2>two</h2>');
      selectRange(root.firstChild?.firstChild as Node, 0, root.lastChild?.firstChild as Node, 3);

      dom.toggleInline('strong');

      expect(root.innerHTML).toBe('<h1><strong>one</strong></h1><h2><strong>two</strong></h2>');
    });

    it('links each paragraph of a selection across paragraphs on its own', () => {
      const { root, dom } = setup('<p>xone</p><p>twoy</p>');
      selectRange(root.firstChild?.firstChild as Node, 1, root.lastChild?.firstChild as Node, 3);

      dom.links!.applyLink('https://example.com', { text: 'onetwo' });

      expect(root.innerHTML).toBe(
        '<p>x<a href="https://example.com">one</a></p><p><a href="https://example.com">two</a>y</p>',
      );
    });
  });
});

describe('RichTextEditorDom without the block domains', () => {
  let setup: (html: string) => RichTextEditorDomHarness;

  beforeEach(() => {
    setup = richTextEditorDomHarness([provideRichTextEditorAutoformat()]).setup;
  });

  const setupWithCaretAtEnd = (html: string) => {
    const harness = setup(html);

    caretAtEndOf((harness.root.firstChild as HTMLElement).firstChild as Node);

    return harness;
  };

  const noneReserved = () => false;

  it('leaves the domains absent', () => {
    const { dom } = setupWithCaretAtEnd('<p>x</p>');

    expect(dom.headings).toBeNull();
    expect(dom.blockquote).toBeNull();
    expect(dom.codeBlock).toBeNull();
    expect(dom.links).toBeNull();
    expect(dom.autoformat).not.toBeNull();
  });

  it('still converts the list prefixes, which need no opt-in domain', () => {
    const { root, dom } = setupWithCaretAtEnd('<p>-</p>');

    expect(dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(true);
    expect(root.innerHTML).toBe('<ul><li><br></li></ul>');
  });

  it.each([
    ['##', 'heading'],
    ['&gt;', 'quote'],
    ['```', 'fence'],
  ])('leaves "%s" literal with no %s domain', (prefix) => {
    const { root, dom } = setupWithCaretAtEnd(`<p>${prefix}</p>`);
    const before = root.innerHTML;

    expect(dom.autoformat!.applyBlockAutoformat(noneReserved)).toBe(false);
    expect(root.innerHTML).toBe(before);
  });

  it('still converts inline marks', () => {
    const { root, dom } = setupWithCaretAtEnd('<p>**bold*</p>');

    expect(dom.autoformat!.applyInlineAutoformat('*', noneReserved)).toBe(true);
    expect(root.innerHTML).toContain('<strong>bold</strong>');
  });

  it('does not break Enter or Backspace', () => {
    const { dom } = setupWithCaretAtEnd('<p>x</p>');

    expect(dom.handleEnter()).toBe(false);
    expect(dom.handleBackspace()).toBe(false);
  });
});
