import { sanitizeRichTextHtml } from '@ethlete/core';
import {
  ALIGN_CLASS_PREFIX,
  alignClassOf,
  EditorRenderer,
  MARK_SELECTOR,
  setCssText,
  TRANSIENT_ELEMENTS,
  unwrapEmptyMarks,
} from './rich-text-editor-dom-core';

/** How the `value` of a rich text editor or viewer is written: as Markdown or as HTML. */
export type RichTextValueFormat = 'markdown' | 'html';

export const INERT_STYLE_ATTRIBUTE = 'data-et-paste-style';

const HTML_START_TAG = /<[a-z][^\s/>]*(?:\s+[^\s/>=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*\s*\/?>/gi;
const HTML_ATTRIBUTE = /(\s+)([^\s/>=]+)((?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)/g;

const renameStyleAttribute = (attribute: string, ...[space, name, value]: string[]) =>
  name?.toLowerCase() === 'style' ? `${space}${INERT_STYLE_ATTRIBUTE}${value}` : attribute;

export const renameStyleAttributes = (html: string) =>
  html.replace(HTML_START_TAG, (tag) => tag.replace(HTML_ATTRIBUTE, renameStyleAttribute));

export const restoreStyleAttributes = (html: string) => html.replaceAll(` ${INERT_STYLE_ATTRIBUTE}="`, ' style="');

const EDITOR_MARK_TAGS: Partial<Record<string, string>> = { b: 'strong', i: 'em', s: 'del', strike: 'del' };

/** Renames the marks to the tags the editor's commands look for. Takes only the output of the sanitizer. */
export const withEditorMarks = (html: string) =>
  html.replace(
    /<(\/?)(b|i|s|strike)(?=[ >])/g,
    (_, ...[slash, tag]: string[]) => `<${slash}${EDITOR_MARK_TAGS[tag ?? '']}`,
  );

/** Writes sanitized HTML. A strict `style-src` blocks style attributes in `innerHTML`, but not styles set by script. */
export const writeStyledHtml = (root: HTMLElement, options: { html: string; renderer: EditorRenderer }) => {
  const { html, renderer } = options;

  root.innerHTML = renameStyleAttributes(html);

  // eslint-disable-next-line ethlete/no-dom-query -- elements that were just written from a string
  for (const element of root.querySelectorAll<HTMLElement>(`[${INERT_STYLE_ATTRIBUTE}]`)) {
    const style = element.getAttribute(INERT_STYLE_ATTRIBUTE) ?? '';

    renderer.removeAttribute(element, INERT_STYLE_ATTRIBUTE);
    setCssText(element, style);
  }
};

export const alignStylesToClasses = (root: HTMLElement, renderer: EditorRenderer) => {
  // eslint-disable-next-line ethlete/no-dom-query -- elements that were just written from a string
  for (const element of root.querySelectorAll<HTMLElement>('[style]')) {
    const align = element.style.textAlign;

    if (!align) continue;

    renderer.setStyle(element, { textAlign: '' });
    if (!element.getAttribute('style')) renderer.removeAttribute(element, 'style');
    renderer.addClass(element, `${ALIGN_CLASS_PREFIX}${align}`);
  }
};

const alignClassesToStyles = (root: HTMLElement, renderer: EditorRenderer) => {
  // eslint-disable-next-line ethlete/no-dom-query -- detached clone of the editor's content
  for (const element of root.querySelectorAll<HTMLElement>(`[class*="${ALIGN_CLASS_PREFIX}"]`)) {
    const align = alignClassOf(element);

    if (align) renderer.setStyle(element, { textAlign: align.slice(ALIGN_CLASS_PREFIX.length) });
  }
};

const wrapContent = (element: HTMLElement, wrapper: HTMLElement) => {
  wrapper.append(...element.childNodes);
  element.append(wrapper);
};

const COLOR_PROPERTIES = ['color', 'background-color'];
const COLOR_KEYWORD = /^(?:inherit|initial|unset|revert|revert-layer|currentcolor|transparent)$/i;

/** The colours in rendered HTML, also in the computed form a browser writes when it moves text. */
export const readOwnColors = (root: HTMLElement): ReadonlySet<string> => {
  const colors = new Set<string>();

  // eslint-disable-next-line ethlete/no-dom-query -- elements that were just written from a string
  for (const element of root.querySelectorAll<HTMLElement>('[style]')) {
    for (const property of COLOR_PROPERTIES) {
      const color = element.style.getPropertyValue(property);

      if (!color) continue;

      colors.add(color);
      if (!COLOR_KEYWORD.test(color)) colors.add(getComputedStyle(element).getPropertyValue(property));
    }
  }

  return colors;
};

/**
 * A browser that joins blocks or drops dragged text writes the computed theme colours onto it, and
 * Chromium turns a moved `<strong>` or `<del>` into a styled `<span>`.
 */
const removeBrowserStyles = (
  root: HTMLElement,
  options: { renderer: EditorRenderer; ownColors: ReadonlySet<string> },
) => {
  const { renderer, ownColors } = options;

  // eslint-disable-next-line ethlete/no-dom-query -- detached clone of the editor's content
  for (const element of root.querySelectorAll<HTMLElement>('[style]')) {
    const { style } = element;

    for (const property of COLOR_PROPERTIES) {
      if (!ownColors.has(style.getPropertyValue(property))) style.removeProperty(property);
    }

    if (element.tagName !== 'SPAN') continue;
    if (style.fontWeight === 'bolder') wrapContent(element, renderer.createElement('strong') as HTMLElement);
    if (style.textDecorationLine === 'line-through') {
      wrapContent(element, renderer.createElement('del') as HTMLElement);
    }
  }
};

const ROOT_BLOCK = /^(?:P|DIV|H[1-6]|UL|OL|DL|BLOCKQUOTE|PRE|TABLE|FIGURE|HR)$/;

// eslint-disable-next-line ethlete/no-dom-query -- the editor's own content, no component tree to query
const hasInside = (root: Element, selector: string) => !!root.querySelector(selector);

export const isRootBlock = (node: Node) => node instanceof Element && ROOT_BLOCK.test(node.tagName);

const isVisible = (node: Node) =>
  !!node.textContent?.trim() || (node instanceof Element && (node.matches('img') || hasInside(node, 'img')));

export type StoredLines = { blocks: WeakSet<Element>; hasLooseLine: boolean };

export const NO_STORED_LINES: StoredLines = { blocks: /* @__PURE__ */ new WeakSet(), hasLooseLine: false };

// eslint-disable-next-line ethlete/no-dom-query -- the editor's own content, no component tree to query
const lineBlocks = (root: HTMLElement) => [...root.children, ...root.querySelectorAll('div')];

export const readStoredLines = (root: HTMLElement): StoredLines => ({
  blocks: new WeakSet(lineBlocks(root)),
  hasLooseLine: [...root.childNodes].some((node) => !isRootBlock(node) && isVisible(node)),
});

export const selectsWholeContent = (root: HTMLElement, range: Range) =>
  !range.collapsed &&
  range.toString().trim() === root.textContent?.trim() &&
  // eslint-disable-next-line ethlete/no-dom-query -- the editor's own content, no component tree to query
  [...root.querySelectorAll('img, hr')].every((element) => range.intersectsNode(element));

export const isBlankText = (node: Node) => node instanceof Text && !node.data.trim();

const isTrailingBreak = ({ lastChild }: Node) =>
  lastChild instanceof HTMLBRElement &&
  !!lastChild.previousSibling &&
  !(lastChild.previousSibling instanceof HTMLBRElement);

export const wrapInlineRuns = (
  root: HTMLElement,
  options: { renderer: EditorRenderer; keepRun?: (neighbours: Node[]) => boolean },
) => {
  const { renderer, keepRun } = options;
  let run: Node[] = [];

  const wrapRun = () => {
    const [first] = run;
    const neighbours = [first?.previousSibling, run.at(-1)?.nextSibling].filter((node) => !!node);

    if (first && run.some(isVisible) && !keepRun?.(neighbours)) {
      const paragraph = renderer.createElement('p') as HTMLElement;

      renderer.insertBefore(root, paragraph, first);
      for (const node of run) renderer.appendChild(paragraph, node);
      if (isTrailingBreak(paragraph)) paragraph.lastChild?.remove();
    }

    run = [];
  };

  for (const node of [...root.childNodes]) {
    if (isRootBlock(node)) wrapRun();
    else run.push(node);
  }

  wrapRun();
};

const nativeLinesToParagraphs = (
  root: HTMLElement,
  options: { renderer: EditorRenderer; storedLines: StoredLines },
) => {
  const { renderer, storedLines } = options;
  const isStored = (node: Node) => storedLines.blocks.has(node as Element);

  wrapInlineRuns(root, {
    renderer,
    keepRun: (neighbours) => storedLines.hasLooseLine && neighbours.every(isStored),
  });

  // eslint-disable-next-line ethlete/no-dom-query -- detached clone of the editor's content
  for (const div of root.querySelectorAll('div')) {
    if (isStored(div)) continue;

    // Chromium and Safari move a table below a bare line into the `<div>` of the line added between them.
    if ([...div.children].some(isRootBlock)) {
      const [first, second] = div.childNodes;

      if (first instanceof HTMLBRElement && second && isRootBlock(second)) {
        const blank = renderer.createElement('p') as HTMLElement;

        renderer.insertBefore(div, blank, first);
        renderer.appendChild(blank, first);
      }

      wrapInlineRuns(div, { renderer });
      if (!div.getAttribute('style') && !div.className) div.replaceWith(...div.childNodes);

      continue;
    }

    const paragraph = renderer.createElement('p') as HTMLElement;

    paragraph.className = div.className;
    setCssText(paragraph, div.style.cssText);
    while (div.firstChild) renderer.appendChild(paragraph, div.firstChild);
    div.replaceWith(paragraph);
  }
};

/** Clones the editor's content without the empty elements the editor added for itself. */
export const cloneContent = (root: HTMLElement, storedLines: StoredLines) => {
  const clone = root.cloneNode(true) as HTMLElement;
  const clonedLines = lineBlocks(clone);

  lineBlocks(root).forEach((block, index) => {
    const copy = clonedLines[index];

    if (copy && storedLines.blocks.has(block)) storedLines.blocks.add(copy);
  });

  const copies = [...clone.children];
  const transient = [...root.children].flatMap((element, index) => {
    const copy = copies[index];

    if (!copy || !TRANSIENT_ELEMENTS.has(element) || isVisible(element)) return [];
    if (element.tagName !== 'P') return [copy];

    const previous = element.previousElementSibling;

    return previous && (TRANSIENT_ELEMENTS.has(previous) || hasInside(previous, 'img')) ? [copy] : [];
  });

  for (const element of transient) element.remove();

  return clone;
};

/** Whether HTML shows nothing but blank lines. */
export const isBlankHtml = (html: string) =>
  !/<(?:img|hr|table|ul|ol|dl|pre|blockquote)\b/i.test(html) && !html.replace(/<[^>]*>|&nbsp;|\s/g, '');

/** Reads the HTML value off a detached clone of the editor's content, which it changes. */
export const readHtmlValue = (
  clone: HTMLElement,
  options: { renderer: EditorRenderer; storedLines: StoredLines | 'all'; ownColors: ReadonlySet<string> },
) => {
  const { renderer, storedLines } = options;

  removeBrowserStyles(clone, options);
  unwrapEmptyMarks(clone, { renderer, selector: MARK_SELECTOR });
  if (storedLines !== 'all') nativeLinesToParagraphs(clone, { renderer, storedLines });
  alignClassesToStyles(clone, renderer);

  const html = withEditorMarks(sanitizeRichTextHtml(clone.innerHTML.replace(/\u200b/g, '')));

  return isBlankHtml(html) ? '' : html;
};
