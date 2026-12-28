import { BLOCK_SELECTOR, HEADING_SELECTOR, RichTextEditorDomCore } from './rich-text-editor-dom-core';
import { RichTextEditorCaretOffset, RichTextEditorSelectionOffsets } from './rich-text-editor-history';

const LINE_BLOCK_SELECTOR = /* @__PURE__ */ (() =>
  `${BLOCK_SELECTOR}, ${HEADING_SELECTOR}, ul, ol, dl, dt, dd, table, td, th`)();

type DomPoint = { node: Node; offset: number };

type LineStart = { opening: DomPoint; content: DomPoint; text: number; holds: 'nothing' | 'text' | 'image' };

// Rendered Markdown has line breaks between its blocks and list items that typed content does not have.
const isLayoutText = (text: Text, root: HTMLElement) =>
  !text.data.trim() &&
  text.data.includes('\n') &&
  (text.parentNode === root || !!text.parentElement?.matches('ul, ol'));

const isLineBlock = (node: Node | null): node is HTMLElement =>
  node instanceof HTMLElement && node.matches(LINE_BLOCK_SELECTOR);

const visibleLength = (text: string) => text.replace(/[\s\u200b]+/g, '').length;

const beginsLine = (node: Node) =>
  isLineBlock(node) || node instanceof HTMLBRElement || isLineBlock(node.previousSibling);

const pointBefore = (node: Node): DomPoint => {
  const parent = node.parentNode as Node;

  return { node: parent, offset: Array.prototype.indexOf.call(parent.childNodes, node) };
};

const collectLineStarts = (root: HTMLElement) => {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  const starts: LineStart[] = [];
  let opening: DomPoint | null = { node: root, offset: 0 };
  let text = 0;

  const begin = (content: DomPoint) => {
    if (opening) {
      const above = starts.at(-1);

      // Markdown drops a leading break inside a block, so its caret stays with the line below in that block.
      if (above?.opening.offset === 0 && above.opening.node === opening.node) above.holds = 'text';

      starts.push({ opening, content, text, holds: 'nothing' });
    }

    opening = null;
  };

  const fillLine = (holds: 'text' | 'image') => {
    const line = starts.at(-1);

    if (line) line.holds = holds;
  };

  while (walker.nextNode()) {
    const node = walker.currentNode;

    if (node instanceof Text && (!node.data || isLayoutText(node, root))) continue;

    if (isLineBlock(node)) {
      opening = { node, offset: 0 };

      if (!node.firstChild) begin(opening);

      continue;
    }

    if (isLineBlock(node.previousSibling)) opening = pointBefore(node);

    if (node instanceof Text) {
      const length = visibleLength(node.data);

      begin({ node, offset: 0 });
      text += length;
      if (length) fillLine('text');
    } else if (node instanceof HTMLBRElement) {
      const before = pointBefore(node);

      begin(before);
      opening = { node: before.node, offset: before.offset + 1 };
    } else if (node instanceof HTMLImageElement) {
      begin(pointBefore(node));
      fillLine('image');
    } else if (!node.firstChild && node.parentElement?.matches('pre')) {
      begin({ node, offset: 0 });
    }
  }

  return starts;
};

const locateVisibleText = (root: HTMLElement, target: number): DomPoint => {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let missing = target;
  let last: Text | null = null;

  while (walker.nextNode()) {
    const text = walker.currentNode as Text;

    if (isLayoutText(text, root)) continue;

    const length = visibleLength(text.data);

    if (length >= missing) {
      let offset = 0;

      for (; missing > 0; offset++) missing -= visibleLength(text.data.charAt(offset));

      return { node: text, offset };
    }

    missing -= length;
    last = text;
  }

  return last ? { node: last, offset: last.length } : { node: root, offset: root.childNodes.length };
};

/** Fewer spaces can come back than were recorded, so this stops at the next visible character or line. */
const skipSpaces = (root: HTMLElement, options: { from: DomPoint; spaces: number }): DomPoint => {
  const { from, spaces } = options;
  const first = from.node instanceof Text ? from.node : from.node.childNodes[from.offset];

  if (!spaces || !first || first instanceof HTMLBRElement) return from;

  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let node: Node | null = first;
  let offset = from.node instanceof Text ? from.offset : 0;
  let point = from;
  let missing = spaces;

  walker.currentNode = first;

  while (node && (node === first || !beginsLine(node))) {
    if (node instanceof Text && !isLayoutText(node, root)) {
      const found = node.data.slice(offset).search(/\S|$/);
      const end = offset + Math.min(found, missing);

      if (found > 0) point = { node, offset: end };

      missing -= found;

      if (missing <= 0 || end < node.length) return point;
    }

    offset = 0;
    node = walker.nextNode();
  }

  return point;
};

const locateCaret = (root: HTMLElement, options: RichTextEditorCaretOffset): DomPoint => {
  const { text, line, spaces, isLineBlank } = options;
  const starts = line > 0 ? collectLineStarts(root).filter((start) => start.text === text) : [];

  // Markdown drops empty lines, so fewer lines can come back than were recorded.
  const isLineDropped = isLineBlank && starts.every(({ holds }) => holds === 'text');
  const start = isLineDropped ? null : starts[Math.min(line, starts.length) - 1];
  const from = start?.content ?? locateVisibleText(root, text);

  const isBreakNowSpace = line > 0 && !starts.length;

  return skipSpaces(root, { from, spaces: isBreakNowSpace ? spaces + 1 : spaces });
};

export const createRichTextEditorDomHistory = (core: RichTextEditorDomCore) => {
  const { doc, root, getSelection } = core;

  const readSelectionOffsets = (): RichTextEditorSelectionOffsets | null => {
    const el = root();
    const editable = getSelection();

    if (!el || !editable) return null;

    const { range } = editable;

    const lineStarts = collectLineStarts(el);

    const offsetOf = (container: Node, offset: number): RichTextEditorCaretOffset => {
      const prefix = doc.createRange();

      prefix.setStart(el, 0);
      prefix.setEnd(container, offset);

      const readText = () => {
        const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let read = '';

        while (walker.nextNode()) {
          const node = walker.currentNode as Text;

          if (!prefix.intersectsNode(node) || isLayoutText(node, el)) continue;

          const from = node === prefix.startContainer ? prefix.startOffset : 0;
          const to = node === prefix.endContainer ? prefix.endOffset : node.length;

          read += node.data.slice(from, to);
        }

        return read.replaceAll('\u200b', '');
      };

      const text = visibleLength(readText());
      const begun = lineStarts.filter(
        ({ opening, text: before }) => before === text && prefix.comparePoint(opening.node, opening.offset) <= 0,
      );
      const last = begun.at(-1);

      if (last) prefix.setStart(last.opening.node, last.opening.offset);

      return {
        text,
        line: begun.length,
        spaces: /\s*$/.exec(readText())?.[0].length ?? 0,
        isLineBlank: last?.holds === 'nothing',
      };
    };

    return {
      start: offsetOf(range.startContainer, range.startOffset),
      end: offsetOf(range.endContainer, range.endOffset),
    };
  };

  const restoreSelectionOffsets = (offsets: RichTextEditorSelectionOffsets | null) => {
    const el = root();
    const selection = doc.getSelection();

    if (!el || !selection) return;

    const range = doc.createRange();

    if (offsets) {
      const start = locateCaret(el, offsets.start);
      const end = locateCaret(el, offsets.end);

      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
    } else {
      range.selectNodeContents(el);
      range.collapse(false);
    }

    selection.removeAllRanges();
    selection.addRange(range);
  };

  return { readSelectionOffsets, restoreSelectionOffsets };
};
