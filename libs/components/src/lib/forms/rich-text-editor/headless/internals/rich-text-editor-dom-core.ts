import { signal } from '@angular/core';
import { injectRenderer } from '@ethlete/core';

export type EditorRenderer = NonNullable<ReturnType<typeof injectRenderer>>;

export const INLINE_TAGS = ['strong', 'em', 'del', 'u', 'code'] as const;
export type InlineTag = (typeof INLINE_TAGS)[number];
export const MARK_SELECTOR = 'strong, em, del, u, code, a';
export type ListTag = 'ul' | 'ol';
export type HeadingTag = 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';

export type RichTextEditorHeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export const HEADING_SELECTOR = 'h1, h2, h3, h4, h5, h6';
/** Must list only block-level containers: an inline element re-tagged in place loses its mark, so a
 *  bare `<strong>` under the root has to be wrapped by the heading rather than turned into one. */
export const BLOCK_SELECTOR = 'p, div, blockquote, pre, li, figure, section, article';

const ROOT_BLOCK_SELECTOR = /* @__PURE__ */ (() =>
  `${BLOCK_SELECTOR}, ${HEADING_SELECTOR}, ul, ol, dl, table, hr, br`)();
const INLINE_SLICE_BLOCK_SELECTOR = /* @__PURE__ */ (() =>
  `li, dt, dd, p, td, th, div, blockquote, ${HEADING_SELECTOR}`)();

const isInlineRunNode = (node: Node) =>
  node.nodeType === Node.TEXT_NODE || (node instanceof HTMLElement && !node.matches(ROOT_BLOCK_SELECTOR));

/** Whether a child of the root is a line of its own without a block around it. */
export const isLooseLine = (node: Node) => isInlineRunNode(node) || node instanceof HTMLBRElement;

const isParagraphOfLines = (node: Element): node is HTMLElement =>
  node instanceof HTMLElement && node.matches('p, div') && [...node.childNodes].every(isLooseLine);

const isBlock = (node: Node | null) => !!node && !isLooseLine(node);

const isBlockSeparator = (node: Node) =>
  node instanceof Text &&
  /^[ \t\n\r\f]*$/.test(node.data) &&
  (isBlock(node.previousSibling) || isBlock(node.nextSibling));

export const nextNonEmptySibling = (node: Node) => {
  let next = node.nextSibling;

  while (next instanceof Text && !next.data) next = next.nextSibling;

  return next;
};

const isEmptyInline = (node: Node) =>
  !node.textContent?.replaceAll('\u200b', '') && !(node instanceof Element && node.matches('img, :has(img)'));

type LooseLine = { nodes: ChildNode[]; lineBreak: HTMLBRElement | null };

type RangePoint = { container: Node; offset: number } | { before: Node | null } | { after: Node };

/** Alignment persists as a class, not an inline `text-align`, so rendered content passes a strict `style-src`. */
export const ALIGN_CLASS_PREFIX = 'et-rte-align-';

export const alignClassOf = (el: Element) =>
  [...el.classList].find((cls) => cls.startsWith(ALIGN_CLASS_PREFIX)) ?? null;

/** Elements the editor adds for itself; while they are empty, they are left out of an HTML value. */
export const TRANSIENT_ELEMENTS = /* @__PURE__ */ new WeakSet<Element>();

export const setCssText = (element: HTMLElement, cssText: string) => {
  // eslint-disable-next-line ethlete/no-direct-dom-manipulation -- the renderer has no way to write a whole style
  element.style.cssText = cssText;
};

/** Alignment, and in an HTML value also colours and borders, must survive when a command changes a block's tag. */
export const copyBlockStyle = (from: Node, to: HTMLElement) => {
  if (!(from instanceof HTMLElement)) return;

  const align = alignClassOf(from);

  if (align) to.className = `${to.className} ${align}`.trim();
  if (from.style.cssText) setCssText(to, from.style.cssText);
};

/** Removes marks without text but keeps their content: a `<br>` in one can be a blank line the person typed. */
export const unwrapEmptyMarks = (root: HTMLElement, options: { renderer: EditorRenderer; selector: string }) => {
  const { renderer, selector } = options;

  // eslint-disable-next-line ethlete/no-dom-query -- the editor's own content, no component tree to query
  for (const mark of [...root.querySelectorAll(selector)].reverse()) {
    const parent = mark.parentNode;

    // A <code> directly inside a <pre> is an emptied fenced code block, and a bare <pre> cannot round-trip.
    if (!parent || mark.textContent || mark.matches('pre > code, :has(img)')) continue;

    while (mark.firstChild) renderer.insertBefore(parent, mark.firstChild, mark);
    renderer.removeChild(parent, mark);
  }
};

export type EditableSelection = {
  selection: Selection;
  range: Range;
};

export type SavedSelection = {
  range: Range;
  backward: boolean;
};

export const saveSelection = ({ selection, range }: EditableSelection): SavedSelection => ({
  range: range.cloneRange(),
  backward:
    !range.collapsed && selection.focusNode === range.startContainer && selection.focusOffset === range.startOffset,
});

export const applySavedSelection = (selection: Selection | null, { range, backward }: SavedSelection) => {
  const { startContainer, startOffset, endContainer, endOffset } = range;

  if (backward) {
    selection?.setBaseAndExtent(endContainer, endOffset, startContainer, startOffset);
  } else {
    selection?.setBaseAndExtent(startContainer, startOffset, endContainer, endOffset);
  }
};

export type RichTextMarkStates = {
  bold: boolean;
  italic: boolean;
  strike: boolean;
  underline: boolean;
  /** Inline code only - the caret being inside a fenced code block reports {@link codeBlock}. */
  code: boolean;
  unorderedList: boolean;
  orderedList: boolean;
  link: boolean;
  blockquote: boolean;
  codeBlock: boolean;
  heading: RichTextEditorHeadingLevel | null;
  tableCell: boolean;
};

export const createRichTextEditorDomCore = (doc: Document, renderer: EditorRenderer) => {
  const root = signal<HTMLElement | null>(null);

  let lastSelection: SavedSelection | null = null;

  const getSelection = (): EditableSelection | null => {
    const el = root();

    if (!el) {
      return null;
    }

    const selection = doc.getSelection();

    if (!selection || selection.rangeCount === 0) {
      return null;
    }

    const range = selection.getRangeAt(0);

    if (!el.contains(range.commonAncestorContainer)) {
      return null;
    }

    lastSelection = saveSelection({ selection, range });

    return { selection, range };
  };

  const restoreSelection = () => {
    if (getSelection()) return;

    const el = root();

    if (!el) return;

    // The document's selection does not reach into a shadow root, so a missing one says nothing about the caret there.
    const tree = el.getRootNode();
    const inShadowRoot = tree instanceof ShadowRoot;

    if (inShadowRoot && tree.activeElement === el) return;

    el.focus();

    if (!lastSelection || !el.contains(lastSelection.range.commonAncestorContainer)) {
      if (!inShadowRoot) ensureCaret();

      return;
    }

    applySavedSelection(doc.getSelection(), lastSelection);
  };

  const closestWithin = (node: Node | null, selector: string): HTMLElement | null => {
    const el = root();

    if (!el) {
      return null;
    }

    let current: HTMLElement | null = node instanceof HTMLElement ? node : (node?.parentElement ?? null);

    while (current && el.contains(current)) {
      if (current.matches(selector)) {
        return current;
      }

      current = current.parentElement;
    }

    return null;
  };

  const selectNodeContents = (node: Node) => {
    const selection = doc.getSelection();

    if (!selection) {
      return;
    }

    const range = doc.createRange();
    range.selectNodeContents(node);
    selection.removeAllRanges();
    selection.addRange(range);
  };

  const caretRangeAtPoint = (x: number, y: number): Range | null => {
    if (doc.caretPositionFromPoint) {
      const position = doc.caretPositionFromPoint(x, y);

      if (!position) return null;

      const range = doc.createRange();
      range.setStart(position.offsetNode, position.offset);

      return range;
    }

    return doc.caretRangeFromPoint?.(x, y) ?? null;
  };

  const placeCaretAtPoint = (x: number, y: number) => {
    const el = root();
    const selection = doc.getSelection();
    const range = caretRangeAtPoint(x, y);

    if (!el || !selection || !range || !el.contains(range.startContainer)) return false;

    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    lastSelection = saveSelection({ selection, range });

    return true;
  };

  const collapseAfter = (node: Node) => {
    const selection = doc.getSelection();

    if (!selection) {
      return;
    }

    const range = doc.createRange();
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  };

  /** The added space must be a no-break space: a plain trailing space at the end of a line is
   *  CSS-collapsed and Chrome drops it from the text node on the next keystroke, gluing the word to
   *  the inline after all. Serialization normalizes `&nbsp;` back to a plain space. */
  const collapseAfterInline = (node: Node) => {
    const parent = node.parentNode;
    const next = node.nextSibling;
    const endsLine = !next || (next instanceof Text && next.data.length === 0);

    if (parent && endsLine) {
      const space = renderer.createText('\u00a0');
      renderer.insertBefore(parent, space, next);
      collapseAfter(space);

      return;
    }

    collapseAfter(node);
  };

  const selectAcross = (first: Node, last: Node) => {
    const selection = doc.getSelection();

    if (!selection) {
      return;
    }

    const range = doc.createRange();
    range.setStartBefore(first);
    range.setEndAfter(last);
    selection.removeAllRanges();
    selection.addRange(range);
  };

  const selectText = (node: Node, { start, end }: { start: number; end: number }) => {
    const selection = doc.getSelection();

    if (!selection) {
      return;
    }

    const range = doc.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    selection.removeAllRanges();
    selection.addRange(range);
  };

  const collapseInto = (node: Node, offset: number) => selectText(node, { start: offset, end: offset });

  /**
   * Remembers a selection across a command that moves its nodes into other blocks. The returned
   * function puts both ends back where they were, or at the edge of the new blocks when the place is gone.
   */
  const trackSelection = ({ collapsed, startContainer, startOffset, endContainer, endOffset }: Range) => {
    const trackPoint = (container: Node, offset: number) => {
      const isText = container.nodeType === Node.TEXT_NODE;
      const next = isText ? null : (container.childNodes[offset] ?? null);
      const previous = isText ? null : (container.childNodes[offset - 1] ?? null);

      return (el: HTMLElement, edge: 'start' | 'end'): RangePoint | null => {
        const before = next && el.contains(next) ? { before: next } : null;
        const after = previous && el.contains(previous) ? { after: previous } : null;

        if (isText) return el.contains(container) ? { container, offset } : null;

        return edge === 'start' ? (before ?? after) : after;
      };
    };

    const startPoint = trackPoint(startContainer, startOffset);
    const endPoint = trackPoint(endContainer, endOffset);

    return (first: Node, last: Node = first) => {
      const el = root();
      const selection = doc.getSelection();

      if (!el || !selection) return;

      // Firefox types beside a list whose items are selected from the list element itself.
      const firstBlock =
        first instanceof HTMLElement && first.matches('ul, ol') ? (first.firstElementChild ?? first) : first;
      const lastBlock = last instanceof HTMLElement && last.matches('ul, ol') ? (last.lastElementChild ?? last) : last;
      const start = startPoint(el, 'start') ?? { container: firstBlock, offset: 0 };
      const end = endPoint(el, 'end') ?? { container: lastBlock, offset: lastBlock.childNodes.length };
      const range = doc.createRange();

      range.setStart(...pointBoundary(el, start));

      if (collapsed) range.collapse(true);
      else range.setEnd(...pointBoundary(el, end));

      selection.removeAllRanges();
      selection.addRange(range);
    };
  };

  const unwrapElement = (el: HTMLElement) => {
    const parent = el.parentNode;

    if (!parent) {
      return;
    }

    while (el.firstChild) {
      renderer.insertBefore(parent, el.firstChild, el);
    }

    renderer.removeChild(parent, el);
  };

  const replaceWith = (oldEl: HTMLElement, newNodes: Node[]) => {
    const parent = oldEl.parentNode;

    if (!parent) {
      return;
    }

    newNodes.forEach((node) => renderer.insertBefore(parent, node, oldEl));
    renderer.removeChild(parent, oldEl);
  };

  const collectDescendants = (node: Node, selector: string): HTMLElement[] => {
    const out: HTMLElement[] = [];

    node.childNodes.forEach((child) => {
      if (child instanceof HTMLElement) {
        if (child.matches(selector)) {
          out.push(child);
        }

        out.push(...collectDescendants(child, selector));
      }
    });

    return out;
  };

  const childrenByTag = (parent: HTMLElement, tag: string): HTMLElement[] => {
    const out: HTMLElement[] = [];

    Array.from(parent.children).forEach((child) => {
      if (child instanceof HTMLElement && child.tagName.toLowerCase() === tag) {
        out.push(child);
      }
    });

    return out;
  };

  const pointBoundary = (el: HTMLElement, point: RangePoint): [Node, number] => {
    if ('container' in point) return [point.container, point.offset];

    const node = 'after' in point ? point.after : point.before;
    const parent = node?.parentNode;

    if (!parent) return [el, el.childNodes.length];

    return [parent, Array.prototype.indexOf.call(parent.childNodes, node) + ('after' in point ? 1 : 0)];
  };

  const pointOf = (container: Node, offset: number): RangePoint => {
    if (!container.firstChild) return { container, offset };

    const before = container.childNodes[offset] ?? null;
    let after: Node | null = container.childNodes[offset - 1] ?? null;

    if (!after || (before && (!isInlineRunNode(after) || isInlineRunNode(before)))) return { before };
    if (!isInlineRunNode(after)) return { after };

    while (after.lastChild) after = after.lastChild;

    return { after };
  };

  /** The end of a range, moved back to the line before when it is at the very start of a line. */
  const endWithoutNextLine = (range: Range): [Node, number] => {
    const el = root();
    const end: [Node, number] = [range.endContainer, range.endOffset];
    let [parent, offset] = end;

    if (range.collapsed || (parent instanceof Text && offset > 0)) return end;

    while (true) {
      const previous = parent.childNodes[offset - 1];

      if (previous instanceof Text && !previous.data.trim()) {
        offset--;
      } else if (previous) {
        const isLineEnd = previous instanceof HTMLElement && previous.matches(ROOT_BLOCK_SELECTOR);

        return isLineEnd && range.comparePoint(parent, offset) === 0 ? [parent, offset] : end;
      } else {
        const outer = parent.parentNode;

        if (parent === el || !outer) return end;

        offset = Array.prototype.indexOf.call(outer.childNodes, parent);
        parent = outer;
      }
    }
  };

  /** Moving a node drops the range boundaries in it, so they are put back after the change. */
  const keepRangeAcross = (range: Range, change: (el: HTMLElement) => void) => {
    const el = root();

    if (!el) return;

    const start = pointOf(range.startContainer, range.startOffset);
    const end = pointOf(range.endContainer, range.endOffset);

    change(el);
    range.setStart(...pointBoundary(el, start));
    range.setEnd(...pointBoundary(el, end));
    range.setEnd(...endWithoutNextLine(range));
  };

  const liftTo = (el: HTMLElement, node: Node) => {
    while (node.parentElement && node.parentElement !== el) {
      const mark = node.parentElement;
      const rest = mark.cloneNode() as HTMLElement;

      while (node.nextSibling) renderer.appendChild(rest, node.nextSibling);

      renderer.insertBefore(mark.parentNode as Node, node, mark.nextSibling);
      if (rest.firstChild) renderer.insertBefore(mark.parentNode as Node, rest, node.nextSibling);
      if (!mark.firstChild) renderer.removeChild(mark.parentNode as Node, mark);
    }
  };

  const looseLines = (el: HTMLElement): LooseLine[] => {
    const lines: LooseLine[] = [];
    let nodes: ChildNode[] = [];

    const endLine = (lineBreak: HTMLBRElement | null) => {
      if (nodes.length > 0 || lineBreak) lines.push({ nodes, lineBreak });

      nodes = [];
    };

    el.childNodes.forEach((child) => {
      if (isInlineRunNode(child)) nodes.push(child);
      else endLine(child instanceof HTMLBRElement ? child : null);
    });

    endLine(null);

    return lines;
  };

  const isChosen = (range: Range, node: Node) =>
    range.intersectsNode(node) && (range.collapsed || !isBlockSeparator(node));

  // Chrome keeps the first typed lines as loose nodes under the root; a block command must see each
  // line as one block, not one per text node or mark, and without the break to the next line.
  const looseLinesInRange = (el: HTMLElement, range: Range) => {
    const caretAt = range.collapsed && range.startContainer === el ? range.startOffset : null;

    return looseLines(el).filter(({ nodes, lineBreak }) =>
      caretAt === null
        ? [...nodes, lineBreak].some((node) => node && isChosen(range, node))
        : nodes.length === 0
          ? lineBreak === el.childNodes[caretAt]
          : nodes.some((node) => node === el.childNodes[caretAt] || node === el.childNodes[caretAt - 1]),
    );
  };

  /** Markdown joins a line without a block to the list or quote before it, so it needs its own paragraph. */
  const wrapLinesFrom = (el: HTMLElement, first: ChildNode) => {
    if (!isLooseLine(first) || isBlockSeparator(first)) return;

    const paragraph = renderer.createElement('p');

    renderer.insertBefore(el, paragraph, first);

    while (paragraph.nextSibling && isLooseLine(paragraph.nextSibling)) {
      renderer.appendChild(paragraph, paragraph.nextSibling);
    }

    const { lastChild } = paragraph;

    if (lastChild instanceof HTMLBRElement && lastChild.previousSibling && isInlineRunNode(lastChild.previousSibling)) {
      renderer.removeChild(paragraph, lastChild);
    }
  };

  const wrapLinesAbove = (el: HTMLElement, block: HTMLElement) => {
    let first: ChildNode = block;

    for (let node = block.previousSibling; node && isLooseLine(node); node = node.previousSibling) {
      if (!(node instanceof Text) || node.data.trim()) first = node;
    }

    wrapLinesFrom(el, first);
  };

  const looseChildAt = (el: HTMLElement, { startContainer, startOffset }: Range) => {
    if (startContainer === el) {
      const beside = [el.childNodes[startOffset], el.childNodes[startOffset - 1]];

      return beside.find((node) => !!node && isLooseLine(node)) ?? null;
    }

    const child = [...el.childNodes].find((node) => node.contains(startContainer));

    return child && isLooseLine(child) ? child : null;
  };

  /** Firefox makes every loose line a paragraph of its own when one of them is split, so they need one around them all. */
  const wrapLinesAround = ({ selection, range }: EditableSelection) => {
    const el = root();
    const child = el && looseChildAt(el, range);

    if (!child) return;

    let first = child;

    for (let node = child.previousSibling; node && isLooseLine(node); node = node.previousSibling) {
      if (!isBlockSeparator(node)) first = node;
    }

    keepRangeAcross(range, () => wrapLinesFrom(el, first));
    selection.removeAllRanges();
    selection.addRange(range);
  };

  const liftBreaksInRange = (parent: HTMLElement, range: Range) => {
    const breaksInMarks = looseLinesInRange(parent, range).flatMap(({ nodes }) =>
      nodes.flatMap((node) => (node instanceof HTMLElement ? collectDescendants(node, 'br') : [])),
    );

    keepRangeAcross(range, () => breaksInMarks.forEach((lineBreak) => liftTo(parent, lineBreak)));
  };

  const moveLine = ({ nodes, lineBreak }: LooseLine, options: { to: HTMLElement; keepBreak: boolean }) => {
    const { to, keepBreak } = options;

    nodes.forEach((node) => renderer.appendChild(to, node));

    if (!lineBreak) return;
    if (keepBreak || nodes.every(isEmptyInline)) renderer.appendChild(to, lineBreak);
    else renderer.removeChild(lineBreak.parentNode as Node, lineBreak);
  };

  const splitParagraph = (source: HTMLElement, range: Range) => {
    if (collectDescendants(source, 'br').every(isLastInBlock)) return;

    liftBreaksInRange(source, range);

    const lines = looseLines(source);
    const taken = looseLinesInRange(source, range).map(({ nodes, lineBreak }) => nodes[0] ?? lineBreak);
    const isTaken = ({ nodes, lineBreak }: LooseLine) => taken.includes(nodes[0] ?? lineBreak);

    if (taken.length === 0) return;

    const groups: LooseLine[][] = [];

    lines.forEach((line, index) => {
      const above = lines[index - 1];

      if (!above || isTaken(above) || isTaken(line)) groups.push([line]);
      else groups.at(-1)?.push(line);
    });

    keepRangeAcross(range, (el) => {
      wrapLinesAbove(el, source);

      for (const group of groups) {
        const paragraph = renderer.createElement('p');

        copyBlockStyle(source, paragraph);
        renderer.insertBefore(el, paragraph, source);
        group.forEach((line) => moveLine(line, { to: paragraph, keepBreak: line !== group.at(-1) }));
      }

      renderer.removeChild(el, source);
    });
  };

  const wrapLooseLines = (el: HTMLElement, range: Range) => {
    liftBreaksInRange(el, range);

    const lines = looseLinesInRange(el, range);

    keepRangeAcross(range, (el) => {
      const paragraphs = lines.map((line) => {
        const paragraph = renderer.createElement('p');

        renderer.insertBefore(el, paragraph, line.nodes[0] ?? line.lineBreak);
        moveLine(line, { to: paragraph, keepBreak: false });

        return paragraph;
      });

      for (const { nextSibling } of paragraphs) if (nextSibling) wrapLinesFrom(el, nextSibling);
    });
  };

  const isLastInBlock = (node: Node) => {
    const el = root();
    let current: Node = node;

    while (true) {
      const next = nextNonEmptySibling(current);
      const parent = current.parentElement;

      if (next) return !isLooseLine(next);
      if (!parent || parent === el) return true;
      if (parent.matches(`${ROOT_BLOCK_SELECTOR}, ${INLINE_SLICE_BLOCK_SELECTOR}`)) return true;

      current = parent;
    }
  };

  /** The <br> that held an empty line open would stay in an HTML value once the line has content. */
  const removeFillerBreakAfter = (content: Node) => {
    const next = nextNonEmptySibling(content);

    if (next instanceof HTMLBRElement && isLastInBlock(next)) renderer.removeChild(next.parentNode as Node, next);
  };

  /** Markdown joins a line without a block to the paragraph after it, so it needs its own paragraph. */
  const wrapLineBefore = (block: Node) => {
    const parent = block.parentNode;
    let first = block.previousSibling;

    if (!parent || parent !== root() || !first || !isInlineRunNode(first)) return;

    const paragraph = renderer.createElement('p');

    renderer.insertBefore(parent, paragraph, block);

    while (first && isInlineRunNode(first)) {
      const previous: ChildNode | null = first.previousSibling;

      renderer.insertBefore(paragraph, first, paragraph.firstChild);
      first = previous;
    }
  };

  /** Firefox selects all from the root element, and a split removes the paragraphs such a range is anchored to. */
  const moveRangeIntoParagraphs = (el: HTMLElement, range: Range) => {
    if (range.collapsed) return;

    const first = range.startContainer === el ? el.childNodes[range.startOffset] : null;
    const last = range.endContainer === el ? el.childNodes[range.endOffset - 1] : null;

    if (first instanceof HTMLElement && isParagraphOfLines(first)) range.setStart(first, 0);

    if (last instanceof HTMLElement && isParagraphOfLines(last)) {
      const { lastChild } = last;
      const textBeforeBreak = lastChild instanceof HTMLBRElement ? lastChild.previousSibling : null;
      const endsWithBreak = !!textBeforeBreak && isInlineRunNode(textBeforeBreak);

      range.setEnd(last, last.childNodes.length - (endsWithBreak ? 1 : 0));
    }
  };

  const blocksInRange = (range: Range): ChildNode[] => {
    const el = root();
    const blocks: ChildNode[] = [];

    if (el) {
      moveRangeIntoParagraphs(el, range);
      wrapLooseLines(el, range);

      for (const child of [...el.children]) {
        if (isParagraphOfLines(child) && range.intersectsNode(child)) {
          splitParagraph(child, range);
        }
      }
    }

    el?.childNodes.forEach((child) => {
      if (isChosen(range, child)) {
        blocks.push(child);
      }
    });

    return blocks;
  };

  const rangeTouches = (range: Range, tags: ReadonlySet<string>) => {
    const lines = range.cloneRange();

    lines.setEnd(...endWithoutNextLine(range));

    return Array.from(root()?.children ?? []).some((child) => tags.has(child.tagName) && lines.intersectsNode(child));
  };

  const isBlockEmpty = (el: HTMLElement) => (el.textContent ?? '').trim().length === 0;

  // A mark applied to whitespace at the edge of the selection is invisible and has no markdown
  // representation, so the range is shrunk inward past it before (un)marking.
  const trimRangeWhitespace = (range: Range) => {
    if (range.collapsed) {
      return;
    }

    const { startContainer, endContainer } = range;

    if (startContainer.nodeType === Node.TEXT_NODE) {
      const data = startContainer.textContent ?? '';
      const limit = startContainer === endContainer ? range.endOffset : data.length;
      let offset = range.startOffset;

      while (offset < limit && /\s/.test(data[offset] ?? '')) {
        offset++;
      }

      range.setStart(startContainer, offset);
    }

    if (range.collapsed) {
      return;
    }

    if (endContainer.nodeType === Node.TEXT_NODE) {
      const data = endContainer.textContent ?? '';
      const limit = endContainer === startContainer ? range.startOffset : 0;
      let offset = range.endOffset;

      while (offset > limit && /\s/.test(data[offset - 1] ?? '')) {
        offset--;
      }

      range.setEnd(endContainer, offset);
    }
  };

  // An inline wrapper must stay inside its block: a range crossing <li>/<p> boundaries would clone
  // the partially covered blocks into the wrapper, which serializes to broken markdown.
  const blockSlices = (range: Range): Range[] => {
    const el = root();
    const startBlock = closestWithin(range.startContainer, INLINE_SLICE_BLOCK_SELECTOR);
    const endBlock = closestWithin(range.endContainer, INLINE_SLICE_BLOCK_SELECTOR);

    if (!el || startBlock === endBlock) {
      return [range];
    }

    const leaves: Node[] = [];

    el.childNodes.forEach((child) => {
      if (!range.intersectsNode(child)) {
        return;
      }

      if (child instanceof HTMLElement && /^(?:UL|OL|DL)$/.test(child.tagName)) {
        child.childNodes.forEach((item) => {
          if (range.intersectsNode(item)) {
            leaves.push(item);
          }
        });
      } else if (child instanceof HTMLTableElement) {
        for (const section of child.children) {
          if (!(section instanceof HTMLTableSectionElement)) continue;

          for (const tr of section.children) {
            if (!(tr instanceof HTMLTableRowElement)) continue;

            for (const cell of tr.cells) if (range.intersectsNode(cell)) leaves.push(cell);
          }
        }
      } else {
        leaves.push(child);
      }
    });

    const slices: Range[] = [];

    leaves.forEach((leaf) => {
      const slice = doc.createRange();
      slice.selectNodeContents(leaf);

      if (leaf.contains(range.startContainer)) {
        slice.setStart(range.startContainer, range.startOffset);
      }

      if (leaf.contains(range.endContainer)) {
        slice.setEnd(range.endContainer, range.endOffset);
      }

      trimRangeWhitespace(slice);

      if (!slice.collapsed && slice.toString().trim().length > 0) {
        slices.push(slice);
      }
    });

    return slices;
  };

  // A selection can be anchored on an element boundary rather than in a text node, and marks below
  // such an anchor are invisible to an ancestor walk - so mark detection must resolve the leaf here
  // first rather than read the raw container.
  const resolveBoundaryNode = (container: Node, offset: number): Node => {
    let node: Node = container;
    let o = offset;

    while (node.nodeType === Node.ELEMENT_NODE && node.childNodes.length > 0) {
      node = node.childNodes[Math.min(o, node.childNodes.length - 1)] as Node;
      o = 0;
    }

    return node;
  };

  const resolveStartNode = (range: Range): Node => resolveBoundaryNode(range.startContainer, range.startOffset);

  const markStates = (): RichTextMarkStates | null => {
    const editable = getSelection();

    if (!editable) {
      return null;
    }

    const node = resolveStartNode(editable.range);
    const headingEl = closestWithin(node, HEADING_SELECTOR);
    const codeBlock = !!closestWithin(node, 'pre');

    return {
      bold: !!closestWithin(node, 'strong'),
      italic: !!closestWithin(node, 'em'),
      strike: !!closestWithin(node, 'del'),
      underline: !!closestWithin(node, 'u'),
      code: !codeBlock && !!closestWithin(node, 'code'),
      unorderedList: !!closestWithin(node, 'ul'),
      orderedList: !!closestWithin(node, 'ol'),
      link: !!closestWithin(node, 'a'),
      blockquote: !!closestWithin(node, 'blockquote'),
      codeBlock,
      heading: headingEl ? (Number(headingEl.tagName[1]) as RichTextEditorHeadingLevel) : null,
      tableCell: !!closestWithin(node, 'td, th'),
    };
  };

  const ensureCaret = () => {
    const el = root();

    if (!el) {
      return false;
    }

    if (getSelection()) {
      return true;
    }

    const selection = doc.getSelection();

    if (!selection) {
      return false;
    }

    const range = doc.createRange();

    if (lastSelection && el.contains(lastSelection.range.commonAncestorContainer)) {
      range.setStart(lastSelection.range.startContainer, lastSelection.range.startOffset);
      range.collapse(true);
    } else {
      range.selectNodeContents(el);
      range.collapse(false);
    }

    selection.removeAllRanges();
    selection.addRange(range);

    return true;
  };

  const insertToken = (node: Node) => {
    const editable = getSelection();

    if (!editable) {
      return;
    }

    const { selection, range } = editable;

    range.deleteContents();
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  };

  return {
    doc,
    renderer,
    root,
    getSelection,
    restoreSelection,
    closestWithin,
    selectNodeContents,
    collapseAfter,
    collapseAfterInline,
    selectAcross,
    collapseInto,
    selectText,
    trackSelection,
    unwrapElement,
    replaceWith,
    collectDescendants,
    childrenByTag,
    blocksInRange,
    rangeTouches,
    wrapLineBefore,
    wrapLinesAround,
    isLastInBlock,
    removeFillerBreakAfter,
    isBlockEmpty,
    trimRangeWhitespace,
    blockSlices,
    resolveBoundaryNode,
    resolveStartNode,
    markStates,
    ensureCaret,
    placeCaretAtPoint,
    insertToken,
  };
};

export type RichTextEditorDomCore = ReturnType<typeof createRichTextEditorDomCore>;
