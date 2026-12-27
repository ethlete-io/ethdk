import { BLOCK_SELECTOR, HEADING_SELECTOR, RichTextEditorDomCore } from './rich-text-editor-dom-core';
import { RichTextEditorCaretOffset, RichTextEditorSelectionOffsets } from './rich-text-editor-history';

const LINE_BLOCK_SELECTOR = /* @__PURE__ */ (() =>
  `${BLOCK_SELECTOR}, ${HEADING_SELECTOR}, ul, ol, dl, dt, dd, table, td, th`)();

type DomPoint = { node: Node; offset: number };

type LineStart = { opening: DomPoint; content: DomPoint; text: number };

// Rendered Markdown has line breaks between its blocks and list items that typed content does not have.
const isLayoutText = (text: Text, root: HTMLElement) =>
  !text.data.trim() &&
  text.data.includes('\n') &&
  (text.parentNode === root || !!text.parentElement?.matches('ul, ol'));

const isLineBlock = (node: Node | null): node is HTMLElement =>
  node instanceof HTMLElement && node.matches(LINE_BLOCK_SELECTOR);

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
    if (opening) starts.push({ opening, content, text });

    opening = null;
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
      begin({ node, offset: 0 });
      text += node.length;
    } else if (node instanceof HTMLBRElement) {
      const before = pointBefore(node);

      begin(before);
      opening = { node: before.node, offset: before.offset + 1 };
    } else if (node instanceof HTMLImageElement) {
      begin(pointBefore(node));
    }
  }

  return starts;
};

const locateTextOffset = (root: HTMLElement, target: number): DomPoint => {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let consumed = 0;
  let last: Text | null = null;

  while (walker.nextNode()) {
    const text = walker.currentNode as Text;

    if (isLayoutText(text, root)) continue;

    if (consumed + text.length >= target) return { node: text, offset: target - consumed };

    consumed += text.length;
    last = text;
  }

  return last ? { node: last, offset: last.length } : { node: root, offset: root.childNodes.length };
};

const locateCaret = (root: HTMLElement, { text, line }: RichTextEditorCaretOffset): DomPoint => {
  const starts = line > 0 ? collectLineStarts(root).filter((start) => start.text === text) : [];

  // Markdown drops empty lines, so fewer lines can come back than were recorded.
  return starts[Math.min(line, starts.length) - 1]?.content ?? locateTextOffset(root, text);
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

      const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let length = prefix.toString().length;

      while (walker.nextNode() && prefix.intersectsNode(walker.currentNode)) {
        const text = walker.currentNode as Text;

        if (isLayoutText(text, el)) length -= text.length;
      }

      const text = Math.max(0, length);
      const line = lineStarts.filter(
        ({ opening, text: before }) => before === text && prefix.comparePoint(opening.node, opening.offset) <= 0,
      ).length;

      return { text, line };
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
