import { EditorRenderer, HEADING_SELECTOR } from './rich-text-editor-dom-core';
import { INERT_STYLE_ATTRIBUTE, isBlankText, isRootBlock, wrapInlineRuns } from './rich-text-editor-html-value';

const CONTAINER_SELECTOR = 'ul, ol, dl, blockquote, table, thead, tbody, tfoot, tr';
const LINE_SELECTOR = /* @__PURE__ */ (() => `p, div, li, dt, dd, ${HEADING_SELECTOR}`)();
const CELL_SELECTOR = 'td, th, caption';

type EditorCopy = { text: string; html: string };

let lastCopy: EditorCopy | null = null;

const collapseSpace = (text: string) =>
  text
    .replace(/\u200b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** The browser still fills the clipboard and deletes the cut text; it only cannot say which colours are the value's. */
export const rememberEditorCopy = (copy: EditorCopy | null) => {
  lastCopy = copy && { ...copy, text: collapseSpace(copy.text) };
};

/** The value's own HTML of a paste that was copied from an editor on this page. */
export const readEditorCopy = (clipboard: { html: string; text: string }) => {
  if (!lastCopy) return null;

  const { html, text } = lastCopy;
  const images = [...html.matchAll(/<img src="([^"]*)" alt="([^"]*)"/g)];
  // Safari and Chromium write the alternative text of an image into the plain text.
  const alts = images.map(([, , alt]) => collapseSpace(alt ?? ''));
  const pasted = collapseSpace(clipboard.text);
  const rest = collapseSpace(alts.reduce((left, alt) => left.replace(alt, ''), pasted));
  const isSameText = [pasted, rest].includes(text);

  return isSameText && images.every(([, src]) => clipboard.html.includes(src ?? '')) ? html : null;
};

const endBeforeUntouchedBlock = (range: Range, root: HTMLElement) => {
  const end = range.cloneRange();
  let node: Node = range.endContainer;

  if (range.endOffset > 0) return end;

  while (node !== root && !node.previousSibling && node.parentNode && !(node as Element).matches?.(LINE_SELECTOR)) {
    node = node.parentNode;
  }

  if (node !== root && node instanceof Element && node.matches(LINE_SELECTOR) && !node.contains(range.startContainer)) {
    end.setEndBefore(node);
  }

  return end;
};

/** Clones the selection with the marks, lists and tables around it, or `null` for the text of a code block. */
export const cloneSelection = (selected: Range, options: { root: HTMLElement; renderer: EditorRenderer }) => {
  const { root, renderer } = options;
  const range = endBeforeUntouchedBlock(selected, root);
  const common = range.commonAncestorContainer;
  const content = renderer.createElement('div') as HTMLElement;
  let node = common instanceof HTMLElement ? common : common.parentElement;

  // eslint-disable-next-line ethlete/no-dom-query -- the editor's own content, no component tree to query
  if (range.collapsed || node?.closest('pre')) return null;

  content.append(range.cloneContents());

  while (node && node !== root && !node.matches(CELL_SELECTOR)) {
    const isLine = node.matches(LINE_SELECTOR) && ![...content.childNodes].some(isRootBlock);
    const isWhole = !node.matches('li, dt, dd') && range.toString() === node.textContent;
    const shell = (isLine && !isWhole ? renderer.createElement('span') : node.cloneNode(false)) as HTMLElement;

    if (isLine && !isWhole) {
      const { color, backgroundColor } = node.style;

      renderer.setStyle(shell, { color, backgroundColor });
    }

    shell.append(...content.childNodes);
    content.append(shell);

    if (isLine && !node.parentElement?.matches(CONTAINER_SELECTOR)) break;
    if (isLine) return content;

    node = node.parentElement;
  }

  return content;
};

/** Chromium writes the computed colours of the page onto the outermost elements it copies. */
export const removePageColors = (root: HTMLElement, renderer: EditorRenderer) => {
  // eslint-disable-next-line ethlete/no-dom-query -- a detached clipboard document
  for (const element of root.querySelectorAll(`[${INERT_STYLE_ATTRIBUTE}*="-webkit-text-stroke-width"]`)) {
    const style = element.getAttribute(INERT_STYLE_ATTRIBUTE) ?? '';

    renderer.setAttribute(
      element as HTMLElement,
      INERT_STYLE_ATTRIBUTE,
      style.replace(/(^|;)\s*(?:background-)?color\s*:[^;]*/gi, '$1'),
    );
  }
};

/** Gives pasted HTML the shape of the editor's own content: one block per line, no wrappers around blocks. */
export const shapePastedBlocks = (root: HTMLElement, renderer: EditorRenderer) => {
  // eslint-disable-next-line ethlete/no-dom-query -- pasted content that is not in the page yet
  for (const div of [...root.querySelectorAll('div')].reverse()) {
    if (![...div.children].some(isRootBlock)) continue;

    wrapInlineRuns(div, { renderer });
    if (!div.getAttribute('style') && !div.className) div.replaceWith(...div.childNodes);
  }

  if (![...root.children].some(isRootBlock)) return;

  wrapInlineRuns(root, { renderer });
  for (const node of [...root.childNodes]) if (isBlankText(node)) node.remove();
};
