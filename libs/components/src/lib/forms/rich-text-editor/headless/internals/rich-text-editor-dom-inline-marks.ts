import { INLINE_TAGS, InlineTag, nextNonEmptySibling, RichTextEditorDomCore } from './rich-text-editor-dom-core';

export const createRichTextEditorInlineMarks = (core: RichTextEditorDomCore) => {
  const {
    doc,
    renderer,
    root,
    getSelection,
    closestWithin,
    selectNodeContents,
    selectAcross,
    unwrapElement,
    replaceWith,
    collectDescendants,
    trimRangeWhitespace,
    resolveBoundaryNode,
    isLastInBlock,
    blockSlices,
  } = core;

  const wrapInline = (range: Range, tag: InlineTag) => {
    const wrappers: HTMLElement[] = [];

    blockSlices(range).forEach((slice) => {
      const wrapper = renderer.createElement(tag);

      try {
        slice.surroundContents(wrapper);
      } catch {
        renderer.appendChild(wrapper, slice.extractContents());
        slice.insertNode(wrapper);
      }

      collectDescendants(wrapper, tag).forEach((nested) => unwrapElement(nested));
      wrappers.push(wrapper);
    });

    const first = wrappers[0];
    const last = wrappers[wrappers.length - 1];

    if (!first || !last) {
      return;
    }

    if (first === last) {
      selectNodeContents(first);

      return;
    }

    // markStates() reads the active marks off the selection's start container, so the restored
    // selection must start inside the first wrapper rather than before it (selectAcross).
    const selection = doc.getSelection();

    if (!selection) {
      return;
    }

    const restored = doc.createRange();
    restored.setStart(first, 0);
    restored.setEnd(last, last.childNodes.length);
    selection.removeAllRanges();
    selection.addRange(restored);
  };

  const pathFromAncestor = (ancestor: Node, node: Node): number[] | null => {
    const path: number[] = [];
    let current: Node | null = node;

    while (current && current !== ancestor) {
      const parent: Node | null = current.parentNode;

      if (!parent) {
        return null;
      }

      path.unshift(Array.from(parent.childNodes).indexOf(current as ChildNode));
      current = parent;
    }

    return current === ancestor ? path : null;
  };

  const resolvePath = (ancestor: Node, path: number[]): Node | null => {
    let current: Node = ancestor;

    for (const index of path) {
      const next: Node | undefined = current.childNodes[index];

      if (!next) {
        return null;
      }

      current = next;
    }

    return current;
  };

  // `range.cloneContents()` collapses to plain text whenever the range's start and end share a
  // container, silently dropping nested marks; trim a clone of `markEl` down to the span instead.
  const extractMarkedMiddle = (markEl: HTMLElement, range: Range): Node[] => {
    const startPath = pathFromAncestor(markEl, range.startContainer);
    const endPath = pathFromAncestor(markEl, range.endContainer);

    if (!startPath || !endPath) {
      return Array.from(range.cloneContents().childNodes);
    }

    const clone = markEl.cloneNode(true) as HTMLElement;
    const clonedStart = resolvePath(clone, startPath);
    const clonedEnd = resolvePath(clone, endPath);

    if (!clonedStart || !clonedEnd) {
      return Array.from(range.cloneContents().childNodes);
    }

    const trimAfter = doc.createRange();
    trimAfter.setStart(clonedEnd, range.endOffset);
    trimAfter.setEnd(clone, clone.childNodes.length);
    trimAfter.deleteContents();

    const trimBefore = doc.createRange();
    trimBefore.setStart(clone, 0);
    trimBefore.setEnd(clonedStart, range.startOffset);
    trimBefore.deleteContents();

    return Array.from(clone.childNodes);
  };

  // A mark wrapping nothing but whitespace has no markdown representation (`** **` is not valid
  // CommonMark emphasis), so a split must never leave one behind.
  const markSegmentNodes = (frag: DocumentFragment, tag: InlineTag): Node[] => {
    const text = frag.textContent ?? '';

    if (text.length === 0) {
      return [];
    }

    if (text.trim().length === 0) {
      return Array.from(frag.childNodes);
    }

    const wrapper = renderer.createElement(tag);
    renderer.appendChild(wrapper, frag);

    return [wrapper];
  };

  const unwrapInline = (range: Range, tag: InlineTag) => {
    const startEl = closestWithin(range.startContainer, tag);
    const endEl = closestWithin(range.endContainer, tag);

    if (startEl && startEl === endEl) {
      const beforeRange = doc.createRange();
      beforeRange.selectNodeContents(startEl);
      beforeRange.setEnd(range.startContainer, range.startOffset);

      const afterRange = doc.createRange();
      afterRange.selectNodeContents(startEl);
      afterRange.setStart(range.endContainer, range.endOffset);

      const beforeFrag = beforeRange.cloneContents();
      const afterFrag = afterRange.cloneContents();
      const selectedNodes = extractMarkedMiddle(startEl, range);
      const replacement: Node[] = [];

      replacement.push(...markSegmentNodes(beforeFrag, tag));
      selectedNodes.forEach((node) => replacement.push(node));
      replacement.push(...markSegmentNodes(afterFrag, tag));

      replaceWith(startEl, replacement);

      const first = selectedNodes[0];
      const last = selectedNodes[selectedNodes.length - 1];

      if (first && last) {
        selectAcross(first, last);
      }

      return;
    }

    const affected = new Set<HTMLElement>();

    if (startEl) affected.add(startEl);
    if (endEl) affected.add(endEl);

    const el = root();

    if (el) {
      collectDescendants(el, tag).forEach((marked) => {
        if (range.intersectsNode(marked)) {
          affected.add(marked);
        }
      });
    }

    affected.forEach((marked) => unwrapElement(marked));
  };

  // wrapInline's surroundContents fallback can leave an untouched same-tag sibling next to the new
  // wrapper; left unmerged, markdown serialization emits a duplicated `**` delimiter per element.
  const mergeAdjacentSameTag = (tag: InlineTag) => {
    const el = root();

    if (!el) {
      return;
    }

    let merged = true;

    while (merged) {
      merged = false;

      for (const node of collectDescendants(el, tag)) {
        const next = node.nextSibling;

        if (next instanceof HTMLElement && next.tagName.toLowerCase() === tag) {
          while (next.firstChild) {
            renderer.appendChild(node, next.firstChild);
          }

          renderer.removeChild(next.parentNode as Node, next);
          merged = true;

          break;
        }
      }
    }
  };

  const pruneEmptyInline = () => {
    const el = root();

    if (!el) {
      return;
    }

    let removed = true;

    while (removed) {
      removed = false;

      for (const t of INLINE_TAGS) {
        for (const node of collectDescendants(el, t)) {
          // A <code> directly inside a <pre> is an emptied fenced code block, not a stranded mark
          // shell - removing it leaves a bare <pre> the Markdown pipeline cannot round-trip.
          if (t === 'code' && node.parentElement?.tagName === 'PRE') continue;

          // extractContents() drains a wholly-selected text node via replaceData rather than removing
          // it, so an "empty" shell still holds a zero-length Text child: test textContent, not
          // childNodes.length.
          if ((node.textContent ?? '').length === 0) {
            renderer.removeChild(node.parentNode as Node, node);
            removed = true;
          }
        }
      }
    }
  };

  const toggleInline = (tag: InlineTag) => {
    const editable = getSelection();
    const el = root();

    if (!el || !editable || editable.range.collapsed) {
      return;
    }

    trimRangeWhitespace(editable.range);

    if (editable.range.collapsed || editable.range.toString().trim().length === 0) {
      return;
    }

    const { range } = editable;
    const startLeaf = resolveBoundaryNode(range.startContainer, range.startOffset);
    const endLeaf = resolveBoundaryNode(range.endContainer, range.endOffset);
    const fullyMarked = !!closestWithin(startLeaf, tag) && !!closestWithin(endLeaf, tag);

    if (fullyMarked) {
      unwrapInline(range, tag);
    } else {
      wrapInline(range, tag);
    }

    pruneEmptyInline();
    mergeAdjacentSameTag(tag);
    el.normalize();
  };

  const inlineMarkTags = new Set<string>(INLINE_TAGS.map((tag) => tag.toUpperCase()));

  const activeInlineTags = (): InlineTag[] => {
    const editable = getSelection();
    const el = root();

    if (!editable || !el) return [];

    const tags: InlineTag[] = [];
    const start = editable.range.startContainer;
    let node: HTMLElement | null = start.nodeType === Node.ELEMENT_NODE ? (start as HTMLElement) : start.parentElement;

    while (node && node !== el) {
      if (inlineMarkTags.has(node.tagName)) tags.push(node.tagName.toLowerCase() as InlineTag);
      node = node.parentElement;
    }

    return tags;
  };

  const splitInlineAncestorsAtCaret = (range: Range) => {
    const el = root();

    if (!el) return;

    let guard = 0;

    while (guard++ < 32) {
      const start = range.startContainer;
      let mark: HTMLElement | null =
        start.nodeType === Node.ELEMENT_NODE ? (start as HTMLElement) : start.parentElement;

      while (mark && mark !== el && mark.tagName !== 'A' && !inlineMarkTags.has(mark.tagName)) {
        mark = mark.parentElement;
      }

      if (!mark || mark === el || !inlineMarkTags.has(mark.tagName)) return;

      const tail = doc.createRange();
      tail.setStart(range.startContainer, range.startOffset);
      tail.setEnd(mark, mark.childNodes.length);
      const frag = tail.extractContents();

      if ((frag.textContent ?? '').length > 0) {
        const clone = mark.cloneNode(false) as HTMLElement;
        while (frag.firstChild) renderer.appendChild(clone, frag.firstChild);
        renderer.insertBefore(mark.parentNode as Node, clone, mark.nextSibling);
      } else {
        const following = mark.nextSibling;

        for (const lineBreak of collectDescendants(frag, 'br')) {
          renderer.insertBefore(mark.parentNode as Node, lineBreak, following);
        }
      }

      range.setStartAfter(mark);
      range.collapse(true);
    }
  };

  const insertInlineText = (text: string, tags: InlineTag[]) => {
    const editable = getSelection();
    const el = root();

    if (!editable || !el || !editable.range.collapsed) return;

    const range = editable.range;

    splitInlineAncestorsAtCaret(range);

    let content: Node = renderer.createText(text);

    for (const tag of tags) {
      const wrapper = renderer.createElement(tag) as HTMLElement;
      renderer.appendChild(wrapper, content);
      content = wrapper;
    }

    range.insertNode(content);

    let deepest: Node = content;
    while (deepest.firstChild) deepest = deepest.firstChild;

    const next = nextNonEmptySibling(content);
    const endsLine = !next || next instanceof HTMLBRElement;

    if (endsLine && deepest instanceof Text && deepest.data.endsWith(' ')) {
      deepest.data = deepest.data.replace(/ +$/, (spaces) => '\u00a0'.repeat(spaces.length));
    }

    // The <br> that held an empty line open would stay in an HTML value.
    if (next instanceof HTMLBRElement && isLastInBlock(next)) renderer.removeChild(next.parentNode as Node, next);

    const caret = doc.createRange();
    caret.setStart(deepest, (deepest.textContent ?? '').length);
    caret.collapse(true);
    const selection = doc.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(caret);

    pruneEmptyInline();
  };

  return { toggleInline, activeInlineTags, insertInlineText };
};
