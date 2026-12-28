import { EditorRenderer, HEADING_SELECTOR, ListTag } from './rich-text-editor-dom-core';
import { INERT_STYLE_ATTRIBUTE } from './rich-text-editor-html-value';

type Mark = 'strong' | 'em' | 'u' | 'del';

type TextMarks = { shown: ReadonlySet<Mark>; missing: ReadonlySet<Mark> };

type MarkScope = { wanted: ReadonlySet<Mark>; tagged: ReadonlySet<Mark>; implied: ReadonlySet<Mark> };

type ShapeOptions = {
  renderer: EditorRenderer;
  keepsItemBreaks: boolean;
};

const MARKS: readonly Mark[] = ['strong', 'em', 'u', 'del'];

const MARK_OF_TAG: Partial<Record<string, Mark>> = {
  B: 'strong',
  STRONG: 'strong',
  I: 'em',
  EM: 'em',
  U: 'u',
  S: 'del',
  STRIKE: 'del',
  DEL: 'del',
};

const BLOCK_SELECTOR = /* @__PURE__ */ (() =>
  `p, div, ul, ol, li, dl, dt, dd, blockquote, pre, hr, table, caption, thead, tbody, tfoot, tr, td, th, section, article, main, header, footer, aside, nav, figure, ${HEADING_SELECTOR}`)();
const ATOM_SELECTOR = 'code, pre, [contenteditable="false"]';
const LIST_LINE_SELECTOR = 'p, div';

// eslint-disable-next-line ethlete/no-dom-query -- a detached clipboard document, no component tree to query
const queryAll = (root: Element, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];

const isBlank = (text: string | null) => !text?.trim();

const hasContent = (range: Range) => {
  const content = range.cloneContents();

  // eslint-disable-next-line ethlete/no-dom-query -- a detached clipboard document, no component tree to query
  return !isBlank(content.textContent) || !!content.querySelector('img');
};

const rangesAround = (node: Node, root: Element) => {
  const before = root.ownerDocument.createRange();
  const after = root.ownerDocument.createRange();

  before.selectNodeContents(root);
  before.setEndBefore(node);
  after.selectNodeContents(root);
  after.setStartAfter(node);

  return { before, after };
};

const isElement = (node: Node): node is HTMLElement => node instanceof HTMLElement;

const hasBlock = (element: Element) => element.matches(BLOCK_SELECTOR) || queryAll(element, BLOCK_SELECTOR).length > 0;

/** CSSOM drops `mso-*`, so the declarations are read from the attribute itself. */
const readStyle = (element: Element) => {
  const style = new Map<string, string>();

  for (const declaration of (element.getAttribute(INERT_STYLE_ATTRIBUTE) ?? '').split(';')) {
    const colon = declaration.indexOf(':');

    if (colon < 1) continue;

    const value = declaration.slice(colon + 1).replace(/!\s*important\s*$/i, '');

    style.set(declaration.slice(0, colon).trim().toLowerCase(), value.trim().toLowerCase());
  }

  return style;
};

const isBoldWeight = (weight: string) => {
  if (/^bold(?:er)?$/.test(weight) || Number(weight) >= 600) return true;

  return /^(?:normal|lighter|\d+)$/.test(weight) ? false : null;
};

const readStyleMarks = (element: Element) => {
  const marks = new Map<Mark, boolean>();

  if (element.matches(ATOM_SELECTOR)) return marks;

  const style = readStyle(element);
  const isBold = isBoldWeight(style.get('font-weight') ?? '');

  // A browser writes the computed style of the page onto the outermost elements it copies.
  if (style.has('-webkit-text-stroke-width')) return isBold === false ? marks.set('strong', false) : marks;

  const fontStyle = style.get('font-style') ?? '';
  const decoration = style.get('text-decoration-line') ?? style.get('text-decoration') ?? '';

  if (isBold !== null) marks.set('strong', isBold);
  if (/^(?:italic|oblique|normal)/.test(fontStyle)) marks.set('em', !fontStyle.startsWith('normal'));

  if (/\b(?:none|underline|line-through)\b/.test(decoration)) {
    marks.set('u', decoration.includes('underline'));
    marks.set('del', decoration.includes('line-through'));
  }

  return marks;
};

const canKeepMarkTag = (element: HTMLElement, mark: Mark) => {
  if (readStyleMarks(element).get(mark) === false || hasBlock(element)) return false;
  if (mark === 'u' || mark === 'del') return true;

  return queryAll(element, `[${INERT_STYLE_ATTRIBUTE}]`).every((child) => readStyleMarks(child).get(mark) !== false);
};

const dropMarkTag = (element: HTMLElement, renderer: EditorRenderer) => {
  const style = element.getAttribute(INERT_STYLE_ATTRIBUTE);

  if (!style || hasBlock(element)) return element.replaceWith(...element.childNodes);

  const span = renderer.createElement('span') as HTMLElement;

  renderer.setAttribute(span, INERT_STYLE_ATTRIBUTE, style);
  span.append(...element.childNodes);
  element.replaceWith(span);
};

const impliedMark = (element: Element): Mark | null => {
  if (element.matches(`th, ${HEADING_SELECTOR}`)) return 'strong';

  return element.matches('a[href]') ? 'u' : null;
};

const without = (marks: ReadonlySet<Mark>, dropped: ReadonlySet<Mark>) =>
  new Set([...marks].filter((mark) => !dropped.has(mark)));

/** Reads which marks each text shows, and drops the mark tags that a style or a block inside them contradicts. */
const readTextMarks = (root: HTMLElement, renderer: EditorRenderer) => {
  const texts = new Map<Node, TextMarks>();

  const visit = (parent: Node, scope: MarkScope) => {
    for (const child of [...parent.childNodes]) {
      if (child instanceof Text) {
        const missing = without(scope.wanted, scope.tagged);

        texts.set(child, { missing, shown: new Set([...scope.wanted, ...scope.tagged]) });
      }

      if (!isElement(child)) continue;

      const wanted = new Set(scope.wanted);
      const tagged = new Set(scope.tagged);
      const implied = new Set(scope.implied);
      const tagMark = MARK_OF_TAG[child.tagName];
      const isTagKept = !!tagMark && canKeepMarkTag(child, tagMark);
      const impliedHere = impliedMark(child);

      if (tagMark) wanted.add(tagMark);
      if (tagMark && isTagKept) tagged.add(tagMark);
      if (impliedHere) implied.add(impliedHere);

      for (const [mark, isOn] of readStyleMarks(child)) {
        if (isOn) wanted.add(mark);
        else if (mark === tagMark || mark === 'strong' || mark === 'em') wanted.delete(mark);
      }

      visit(child, { wanted: without(wanted, implied), tagged, implied });
      if (tagMark && !isTagKept) dropMarkTag(child, renderer);
    }
  };

  visit(root, { wanted: new Set(), tagged: new Set(), implied: new Set() });

  return texts;
};

const addMissingMark = (
  root: HTMLElement,
  options: { mark: Mark; texts: ReadonlyMap<Node, TextMarks>; renderer: EditorRenderer },
) => {
  const { mark, texts, renderer } = options;

  const textsOf = (node: Node): Node[] => (isElement(node) ? [...node.childNodes].flatMap(textsOf) : [node]);
  const isMissing = (node: Node) =>
    textsOf(node).some((text) => !isBlank(text.textContent) && !!texts.get(text)?.missing.has(mark));

  const canJoinRun = (node: Node) => {
    if (isElement(node) && (hasBlock(node) || node.matches('br, img') || queryAll(node, 'img').length > 0))
      return false;

    return textsOf(node).every((text) => !(text instanceof Text) || !!texts.get(text)?.shown.has(mark));
  };

  const wrap = (nodes: Node[]) => {
    const filled = nodes.filter((node) => !isBlank(node.textContent));
    const run = nodes.slice(nodes.indexOf(filled[0] as Node), nodes.indexOf(filled.at(-1) as Node) + 1);
    const [first] = run;

    if (!first || !run.some(isMissing)) return;

    const wrapper = renderer.createElement(mark) as HTMLElement;

    renderer.insertBefore(first.parentNode as Node, wrapper, first);
    wrapper.append(...run);

    for (const element of queryAll(wrapper, '*')) {
      if (MARK_OF_TAG[element.tagName] === mark) dropMarkTag(element, renderer);
    }
  };

  const visit = (parent: Node) => {
    let run: Node[] = [];

    for (const child of [...parent.childNodes]) {
      if (canJoinRun(child)) {
        run.push(child);

        continue;
      }

      wrap(run);
      run = [];
      if (isElement(child) && !child.matches(ATOM_SELECTOR)) visit(child);
    }

    wrap(run);
  };

  visit(root);
};

const isNumberedList = (list: HTMLElement): list is HTMLOListElement => list.tagName === 'OL';

const countItems = (list: HTMLElement) => [...list.children].filter((child) => child.tagName === 'LI').length;

const joinsOuterList = (list: HTMLElement, outer: HTMLElement) => {
  if (outer.tagName !== list.tagName || list.nextElementSibling?.matches('ul, ol')) return false;
  if (!isNumberedList(list) || !isNumberedList(outer)) return true;

  return countItems(outer) > 0 && list.start + countItems(list) === outer.start;
};

const nestStrayLists = (root: HTMLElement) => {
  for (const list of queryAll(root, ':is(ul, ol) > :is(ul, ol)')) {
    const previous = list.previousElementSibling;
    const outer = list.parentElement;

    if (previous?.tagName === 'LI') previous.append(list);
    if (previous || !outer) continue;

    if (joinsOuterList(list, outer)) {
      if (isNumberedList(list) && isNumberedList(outer)) outer.start = list.start;
      list.replaceWith(...list.childNodes);
    } else {
      outer.before(list);
      if (!outer.childElementCount) outer.remove();
    }
  }
};

const mergeStyles = (from: Element, options: { to: HTMLElement; renderer: EditorRenderer }) => {
  const { to, renderer } = options;
  const styles = [to, from].map((element) => element.getAttribute(INERT_STYLE_ATTRIBUTE)).filter((style) => !!style);

  if (styles.length) renderer.setAttribute(to, INERT_STYLE_ATTRIBUTE, styles.join(';'));
};

const unwrapItemParagraphs = (root: HTMLElement, renderer: EditorRenderer) => {
  for (const paragraph of queryAll(root, 'li > p:first-child')) {
    const item = paragraph.parentElement;
    const isOnlyLine = [...(item?.childNodes ?? [])].every(
      (node) => node === paragraph || (isElement(node) ? node.matches('ul, ol') : isBlank(node.textContent)),
    );

    if (!item || !isOnlyLine) continue;

    mergeStyles(paragraph, { to: item, renderer });
    paragraph.replaceWith(...paragraph.childNodes);
  }
};

const findWordMarker = (line: Element) =>
  queryAll(line, `[${INERT_STYLE_ATTRIBUTE}*="mso-list" i]`).find(
    (element) => readStyle(element).get('mso-list') === 'ignore',
  );

/** `null` for a letter past the first: whether `i` or `v` counts in Roman numerals is not known. */
const readMarkerNumber = (text: string) => {
  const digits = /(\d+)[.)]?$/.exec(text)?.[1];

  if (digits) return Number(digits);

  return /^\(?[ai][.):、]$/i.test(text) ? 1 : null;
};

const readWordListLine = (node: Node) => {
  if (!isElement(node) || !node.matches(LIST_LINE_SELECTOR) || queryAll(node, BLOCK_SELECTOR).length > 0) return null;

  const style = readStyle(node).get('mso-list') ?? '';
  const level = /\blevel(\d+)/.exec(style)?.[1];
  const marker = findWordMarker(node);

  if (!level && !marker) return null;

  const text = marker?.textContent?.trim() ?? '';
  const isNumbered = /\p{N}/u.test(text) || /^\(?\p{L}+[.):、]$/u.test(text);
  const tag: ListTag | null = marker ? (isNumbered ? 'ol' : 'ul') : null;

  return {
    line: node,
    marker,
    level: Number(level ?? 1),
    tag,
    listId: /\blfo\d+/.exec(style)?.[0],
    number: readMarkerNumber(text),
  };
};

const listTagOf = (list: Element): ListTag => (list.tagName === 'OL' ? 'ol' : 'ul');

type WordListLine = NonNullable<ReturnType<typeof readWordListLine>>;

type OpenWordList = { list: HTMLElement; item: HTMLElement; level: number; listId?: string; number: number };

const startsAgain = (read: WordListLine, open: OpenWordList) =>
  read.tag === 'ol' &&
  !!read.listId &&
  !!open.listId &&
  read.listId !== open.listId &&
  read.number !== null &&
  read.number !== open.number + 1;

const takeTextBelowBreak = (item: HTMLElement) => {
  for (const lineBreak of queryAll(item, 'br')) {
    const { before, after } = rangesAround(lineBreak, item);

    if (!hasContent(before) || !hasContent(after)) continue;

    const text = after.extractContents();

    lineBreak.remove();

    return text;
  }

  return null;
};

const nestWordLists = (root: HTMLElement, options: ShapeOptions) => {
  const { renderer, keepsItemBreaks } = options;
  const parents = new Set(
    queryAll(root, `[${INERT_STYLE_ATTRIBUTE}*="mso-list" i]`).map(
      // eslint-disable-next-line ethlete/no-dom-query -- a detached clipboard document, no component tree to query
      (element) => element.closest(LIST_LINE_SELECTOR)?.parentElement,
    ),
  );

  for (const parent of parents) {
    let open: OpenWordList[] = [];

    for (const node of [...(parent?.childNodes ?? [])]) {
      const read = readWordListLine(node);

      if (!read) {
        if (isElement(node) || !isBlank(node.textContent)) open = [];

        continue;
      }

      const { line, marker, level, listId } = read;

      while (open.length > 1 && (open.at(-1)?.level ?? 0) > level) open.pop();

      const current = open.at(-1);
      const isDeeper = !!current && current.level < level;
      const tag = read.tag ?? (isDeeper || !current ? 'ul' : listTagOf(current.list));
      const item = renderer.createElement('li') as HTMLElement;

      const number = read.number ?? (current && !isDeeper ? current.number + 1 : 1);

      if (current && !isDeeper && listTagOf(current.list) === tag && !startsAgain(read, current)) {
        current.list.append(item);
        Object.assign(current, { item, level, listId, number });
      } else {
        const list = renderer.createElement(tag) as HTMLElement;

        if (tag === 'ol' && (read.number ?? 1) !== 1) renderer.setAttribute(list, 'start', `${read.number}`);
        if (current && !isDeeper) open.pop();

        const outer = open.at(-1);

        if (outer) outer.item.append(list);
        else line.before(list);

        list.append(item);
        open.push({ list, item, level, listId, number });
      }

      marker?.remove();
      mergeStyles(line, { to: item, renderer });
      item.append(...line.childNodes);
      line.remove();

      const below = keepsItemBreaks ? null : takeTextBelowBreak(item);

      if (!below) continue;

      const paragraph = renderer.createElement('p') as HTMLElement;

      mergeStyles(line, { to: paragraph, renderer });
      paragraph.append(below);
      open[0]?.list.after(paragraph);
      open = [];
    }
  }
};

/** WebKit and Google Docs write this break behind the blocks of a copy, WebKit also before a text that starts a line. */
const removeFillerBreaks = (root: HTMLElement) => {
  for (const lineBreak of queryAll(root, 'br.Apple-interchange-newline')) {
    const { before, after } = rangesAround(lineBreak, root);

    if (hasContent(before) && !hasContent(after)) lineBreak.remove();
  }
};

/** The fields of a form replace its DOM properties, so the walks over the content could not trust them. */
const replaceForms = (root: HTMLElement, renderer: EditorRenderer) => {
  for (const form of queryAll(root, 'form')) {
    const section = renderer.createElement('section') as HTMLElement;

    section.append(...(Reflect.get(Node.prototype, 'childNodes', form) as NodeListOf<ChildNode>));
    Element.prototype.replaceWith.call(form, section);
  }
};

/**
 * Turns the marks and lists that other programs write as styles into tags, while the styles are still there.
 * The result is still untrusted: it has to go through the sanitizer.
 */
export const shapeForeignHtml = (root: HTMLElement, options: ShapeOptions) => {
  const { renderer } = options;

  replaceForms(root, renderer);
  removeFillerBreaks(root);
  nestWordLists(root, options);
  nestStrayLists(root);

  const texts = readTextMarks(root, renderer);

  unwrapItemParagraphs(root, renderer);
  for (const mark of MARKS) addMissingMark(root, { mark, texts, renderer });
};
