import { copyBlockStyle, isLooseLine, RichTextEditorDomCore, ListTag } from './rich-text-editor-dom-core';

export const createRichTextEditorLists = (core: RichTextEditorDomCore) => {
  const {
    doc,
    renderer,
    root,
    getSelection,
    closestWithin,
    collapseInto,
    trackSelection,
    replaceWith,
    childrenByTag,
    blocksInRange,
    wrapLineBefore,
  } = core;

  const listToParagraphs = (list: HTMLElement): Node[] =>
    childrenByTag(list, 'li').flatMap((li) => {
      const paragraphs: Node[] = [];
      let paragraph = renderer.createElement('p') as HTMLElement;

      copyBlockStyle(li, paragraph);
      paragraphs.push(paragraph);

      while (li.firstChild) {
        const child = li.firstChild;

        if (child instanceof HTMLElement && (child.tagName === 'UL' || child.tagName === 'OL')) {
          renderer.removeChild(li, child);
          paragraphs.push(...listToParagraphs(child));
          paragraph = renderer.createElement('p') as HTMLElement;
          paragraphs.push(paragraph);
        } else {
          renderer.appendChild(paragraph, child);
        }
      }

      return paragraphs.filter((node, index) => index === 0 || node.firstChild);
    });

  const unwrapList = (list: HTMLElement, range: Range) => {
    const select = trackSelection(range);
    const paragraphs = listToParagraphs(list);

    replaceWith(list, paragraphs);

    const first = paragraphs[0];
    const last = paragraphs[paragraphs.length - 1];

    if (first && last) {
      wrapLineBefore(first);
      select(first, last);
    }
  };

  const exitListItem = (li: HTMLElement) => {
    const list = li.parentElement;
    const parent = list?.parentNode;

    if (!list || !parent) {
      return;
    }

    if (list.parentElement instanceof HTMLElement && list.parentElement.tagName === 'LI') {
      outdentListItem();

      return;
    }

    const tag = list.tagName.toLowerCase() as ListTag;

    const trailing: HTMLElement[] = [];
    let sibling = li.nextElementSibling;

    while (sibling) {
      trailing.push(sibling as HTMLElement);
      sibling = sibling.nextElementSibling;
    }

    const paragraph = renderer.createElement('p');
    const refAfterList = list.nextSibling;

    copyBlockStyle(li, paragraph);

    // Carry over the <br> a browser inserts in an empty item: without one a bare <p> gets no line
    // box, and the caret falls through to the next focusable position.
    while (li.firstChild) {
      renderer.appendChild(paragraph, li.firstChild);
    }

    if (!paragraph.firstChild) {
      renderer.appendChild(paragraph, renderer.createElement('br'));
    }

    if (trailing.length > 0) {
      const continuation = renderer.createElement(tag);
      trailing.forEach((item) => renderer.appendChild(continuation, item));
      renderer.insertBefore(parent, continuation, refAfterList);
      renderer.insertBefore(parent, paragraph, continuation);
    } else {
      renderer.insertBefore(parent, paragraph, refAfterList);
    }

    renderer.removeChild(list, li);

    if (childrenByTag(list, 'li').length === 0) {
      renderer.removeChild(parent, list);
    }

    collapseInto(paragraph, 0);
  };

  const mergeParagraphIntoPreviousList = (paragraph: HTMLElement) => {
    const previous = paragraph.previousElementSibling;
    const tag = previous?.tagName.toLowerCase();

    if (!previous || (tag !== 'ul' && tag !== 'ol')) {
      return false;
    }

    const items = childrenByTag(previous as HTMLElement, 'li');
    const lastLi = items[items.length - 1];

    if (!lastLi) {
      return false;
    }

    const parent = paragraph.parentNode;

    if (parent) {
      renderer.removeChild(parent, paragraph);
    }

    const selection = doc.getSelection();

    if (selection) {
      const range = doc.createRange();
      range.selectNodeContents(lastLi);
      range.collapse(false);
      selection.removeAllRanges();
      selection.addRange(range);
    }

    return true;
  };

  const toggleList = (listTag: ListTag) => {
    const editable = getSelection();
    const el = root();

    if (!el || !editable) {
      return;
    }

    const existingList = closestWithin(editable.range.startContainer, listTag);

    if (existingList) {
      unwrapList(existingList, editable.range);
      el.normalize();

      return;
    }

    // Must switch the list's type in place: falling through to the block-wrapping path below would
    // nest the list's <li>s inside a new <li>, going one level deeper on every toggle.
    const otherList = closestWithin(editable.range.startContainer, listTag === 'ul' ? 'ol' : 'ul');

    if (otherList) {
      const converted = renderer.createElement(listTag);
      const select = trackSelection(editable.range);

      copyBlockStyle(otherList, converted);

      while (otherList.firstChild) {
        renderer.appendChild(converted, otherList.firstChild);
      }

      replaceWith(otherList, [converted]);
      select(converted);
      el.normalize();

      return;
    }

    const rawBlocks = blocksInRange(editable.range);
    const blocks = rawBlocks.filter((block) => !(block instanceof HTMLElement && block.tagName === 'TABLE'));

    if (rawBlocks.length > 0 && blocks.length === 0) {
      return;
    }

    const list = renderer.createElement(listTag);

    if (blocks.length === 0) {
      const li = renderer.createElement('li');
      renderer.appendChild(li, renderer.createElement('br'));
      renderer.appendChild(list, li);
      renderer.appendChild(el, list);
      collapseInto(li, 0);

      return;
    }

    const select = trackSelection(editable.range);

    renderer.insertBefore(el, list, blocks[0] ?? null);
    blocks.forEach((block) => {
      // A block that is itself a list contributes its items directly - wrapping it would nest its
      // <li>s inside a new <li>.
      if (block instanceof HTMLElement && (block.tagName === 'UL' || block.tagName === 'OL')) {
        childrenByTag(block, 'li').forEach((item) => renderer.appendChild(list, item));

        return;
      }

      const li = renderer.createElement('li');

      if (isLooseLine(block)) {
        renderer.appendChild(li, block);
      } else {
        copyBlockStyle(block, li);

        while (block.firstChild) {
          renderer.appendChild(li, block.firstChild);
        }
      }

      if (!li.firstChild) renderer.appendChild(li, renderer.createElement('br'));

      renderer.appendChild(list, li);
    });

    blocks.forEach((block) => {
      if (block.parentNode === el) {
        renderer.removeChild(el, block);
      }
    });

    select(list);
    el.normalize();
  };

  const listItemAtCaret = (): HTMLElement | null => {
    const editable = getSelection();

    return editable ? closestWithin(editable.range.startContainer, 'li') : null;
  };

  const indentListItem = () => {
    const editable = getSelection();
    const li = listItemAtCaret();

    if (!editable || !li) return false;

    const prev = li.previousElementSibling;

    if (!(prev instanceof HTMLElement) || prev.tagName !== 'LI') return false;

    const listTag = (li.parentElement?.tagName.toLowerCase() ?? 'ul') as ListTag;
    const last = prev.lastElementChild;
    let sublist: HTMLElement;

    if (last instanceof HTMLElement && (last.tagName === 'UL' || last.tagName === 'OL')) {
      sublist = last;
    } else {
      sublist = renderer.createElement(listTag);
      renderer.appendChild(prev, sublist);
    }

    const { startContainer, startOffset } = editable.range;
    renderer.appendChild(sublist, li);
    collapseInto(startContainer, startOffset);

    return true;
  };

  const outdentListItem = () => {
    const editable = getSelection();
    const li = listItemAtCaret();

    if (!editable || !li) return false;

    const sublist = li.parentElement;
    const parentLi = sublist?.parentElement;

    if (!sublist || !(parentLi instanceof HTMLElement) || parentLi.tagName !== 'LI') return false;

    const outerList = parentLi.parentElement;

    if (!outerList) return false;

    const { startContainer, startOffset } = editable.range;
    const following: Element[] = [];

    for (let sibling = li.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
      following.push(sibling);
    }

    renderer.insertBefore(outerList, li, parentLi.nextSibling);

    if (following.length > 0) {
      const last = li.lastElementChild;
      let continuation: HTMLElement;

      if (last instanceof HTMLElement && (last.tagName === 'UL' || last.tagName === 'OL')) {
        continuation = last;
      } else {
        continuation = renderer.createElement(sublist.tagName.toLowerCase() as ListTag);
        renderer.appendChild(li, continuation);
      }

      following.forEach((item) => renderer.appendChild(continuation, item));
    }

    if (sublist.childElementCount === 0 && sublist.parentElement) {
      renderer.removeChild(sublist.parentElement, sublist);
    }

    collapseInto(startContainer, startOffset);

    return true;
  };

  return { toggleList, indentListItem, outdentListItem, exitListItem, mergeParagraphIntoPreviousList };
};

export type RichTextEditorDomLists = ReturnType<typeof createRichTextEditorLists>;
