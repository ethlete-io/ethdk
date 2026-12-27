import { isSafeLinkUrl, isSafeUrl } from './markdown';

const XHTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';

/** Unicode reserves this character as never being text, so removing it loses nothing. */
const INERT_MARK = '\u{FDD0}';
const INERT_MARK_RE = /\u{FDD0}/gu;
const STYLE_ATTRIBUTE_RE = /(?<=[\s"'/])(?<!<\/)style(?=\s*=)/gi;

/** The server parser does not know `<search>`; it places a `<section>` where a browser places a `<search>`.
 *  The slash ends the tag name but, unlike a space, not an unquoted attribute value that contains `<search>`. */
const SEARCH_TAG_RE = /<(\/?)(search)(?=[\s/>])/gi;
const SEARCH_STAND_IN_RE = /<(\/?)section\/\u{FDD0}(search)/giu;

const HEADING_TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

const BLOCK_TAGS = /* @__PURE__ */ (() =>
  new Set([
    ...['p', 'div', 'ul', 'ol', 'li', 'blockquote', 'pre', 'hr', 'table'],
    ...['dl', 'dt', 'dd'],
    ...HEADING_TAGS,
  ]))();

const INLINE_TAGS = /* @__PURE__ */ new Set([
  ...['strong', 'b', 'em', 'i', 'u', 's', 'del', 'strike', 'sub', 'sup', 'code'],
  ...['span', 'a', 'br', 'img'],
]);

const TABLE_PART_PARENTS: ReadonlyMap<string, readonly string[]> = /* @__PURE__ */ new Map([
  ['caption', ['table']],
  ['thead', ['table']],
  ['tbody', ['table']],
  ['tfoot', ['table']],
  ['tr', ['thead', 'tbody', 'tfoot']],
  ['th', ['tr']],
  ['td', ['tr']],
]);

const DROPPED_BLOCK_TAGS = /* @__PURE__ */ new Set([
  ...['address', 'article', 'aside', 'center', 'details', 'dialog', 'dir', 'fieldset', 'figcaption', 'figure'],
  ...['footer', 'form', 'header', 'hgroup', 'legend', 'listing', 'main', 'menu', 'nav', 'search', 'section'],
  ...['summary', 'xmp'],
]);

const VOID_TAGS = /* @__PURE__ */ new Set(['br', 'hr', 'img']);

const isBlockTag = (tag: string) => BLOCK_TAGS.has(tag) || TABLE_PART_PARENTS.has(tag);

const REMOVED_WITH_CONTENT_TAGS = /* @__PURE__ */ new Set([
  ...['script', 'style', 'template', 'noscript', 'title', 'textarea', 'select', 'xmp', 'plaintext'],
  ...['iframe', 'frame', 'frameset', 'noframes', 'noembed', 'object', 'embed', 'applet'],
  ...['audio', 'video', 'canvas', 'svg', 'math'],
]);

const PARAGRAPH_BOUNDARIES = ['table', 'caption', 'th', 'td'];
const LINK_BOUNDARIES = ['caption', 'th', 'td'];
const ITEM_BOUNDARIES = /* @__PURE__ */ (() => [
  'ul',
  'ol',
  'dl',
  'blockquote',
  'pre',
  ...PARAGRAPH_BOUNDARIES,
  ...HEADING_TAGS,
])();
const LIST_ITEM_BOUNDARIES = /* @__PURE__ */ (() => [...ITEM_BOUNDARIES, 'dt', 'dd'])();
const TERM_BOUNDARIES = /* @__PURE__ */ (() => [...ITEM_BOUNDARIES, 'li'])();

/** The parser of some browsers flattens deeper trees, which would change the result on a second run. */
const MAX_DEPTH = 100;

/** A table, its section, row and cell. Text in a table without all of them moves out on a second run. */
const TABLE_DEPTH = 4;

const SHOW_ELEMENTS_AND_TEXT = 0x1 | 0x4;

const TEXT_ALIGN_RE = /^(?:left|center|right|justify|start|end)$/i;
const ALIGN_CLASS_RE = /(?:^|\s)et-rte-align-(left|center|right|justify)(?=\s|$)/;
const COLOR_RE =
  /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|(?!none$)[a-z]{3,30}|(?:rgba?|hsla?|hwb|(?:ok)?(?:lab|lch))\((?:[\d.,%/\s+-]|deg|none){1,100}\))$/i;

const BORDER_PROPERTY_RE = /^border(?:-(?:top|right|bottom|left))?(?:-(width|style|color))?$/;
const BORDER_STYLE_RE = /^(?:none|hidden|dotted|dashed|solid|double|groove|ridge|inset|outset)$/i;
const BORDER_WIDTH_RE =
  /^(?:thin|medium|thick|0(?:[a-z]{2,3})?|(?:\d{1,2}(?:\.\d{1,6})?|\.\d{1,6})(?:px|pt)|(?:\d(?:\.\d{1,6})?|\.\d{1,6})(?:em|rem|mm))$/i;

const QUILL_LIST_RE = /data-list|ql-indent-/i;
const LIST_LEVEL_CLASS_RE = /(?:^|\s)ql-indent-([1-9])(?=\s|$)/;

const withoutMarks = (text: string) => text.replace(SEARCH_STAND_IN_RE, '<$1$2').replace(INERT_MARK_RE, '');

const escapeText = (text: string) =>
  withoutMarks(text)
    .replace(/\0/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/&/g, '&amp;')
    .replace(/\u00a0/g, '&nbsp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const attributeHtml = (name: string, value: string) => ` ${name}="${escapeText(value).replace(/"/g, '&quot;')}"`;

const readAttribute = (element: Element, name: string) => withoutMarks(element.getAttribute(name) ?? '');

const readUrl = (element: Element, name: string) =>
  readAttribute(element, name)
    // eslint-disable-next-line no-control-regex -- URL parsers ignore these characters inside schemes.
    .replace(/[\u0000-\u001f]/g, '')
    .trim();

const isImageUrl = (url: string) =>
  isSafeUrl(url) && (!/^[a-z][a-z\d+.-]*:/i.test(url) || /^(?:https?|data):/i.test(url));

const borderPartKind = (part: string) => {
  if (BORDER_STYLE_RE.test(part)) return 'style';
  if (BORDER_WIDTH_RE.test(part)) return 'width';

  return COLOR_RE.test(part) ? 'color' : null;
};

const borderValue = (value: string, onlyKind: string | undefined) => {
  if (value.length > 200) return null;

  const parts = value.split(/\s+(?![^(]*\))/);
  const kinds = parts.map(borderPartKind);

  const isValid = onlyKind
    ? kinds.length <= 4 && kinds.every((kind) => kind === onlyKind)
    : !kinds.includes(null) && new Set(kinds).size === kinds.length;

  return isValid ? parts.join(' ') : null;
};

const fontColor = (element: Element) => {
  const written = readAttribute(element, 'color').trim();
  const color = /^[\da-f]{6}$/i.test(written) ? `#${written}` : written;

  return COLOR_RE.test(color) ? color : null;
};

const styleHtml = (element: Element, tag: string) => {
  const kept = new Map<string, string>();
  const keep = (property: string, value: string) => {
    // A shorthand must come after the sides it overrides, also when it was there before them.
    kept.delete(property);
    kept.set(property, value);
  };
  const alignable = isBlockTag(tag) && !VOID_TAGS.has(tag);
  const alignedByClass = ALIGN_CLASS_RE.exec(readAttribute(element, 'class'))?.[1];

  if (alignable && alignedByClass) keep('text-align', alignedByClass);

  const colorOfFont = element.localName === 'font' ? fontColor(element) : null;

  if (colorOfFont) keep('color', colorOfFont);

  const style = readAttribute(element, `${INERT_MARK}style`) || readAttribute(element, 'style');

  for (const declaration of style.split(';')) {
    const colon = declaration.indexOf(':');
    const property = declaration.slice(0, Math.max(colon, 0)).trim().toLowerCase();
    const value = declaration
      .slice(colon + 1)
      .replace(/!\s*important\s*$/i, '')
      .trim();

    if (property === 'text-align') {
      if (alignable && TEXT_ALIGN_RE.test(value)) keep(property, value.toLowerCase());
    } else if (property === 'color') {
      if (COLOR_RE.test(value)) keep(property, value);
    } else if (property === 'background-color' || property === 'background') {
      if (COLOR_RE.test(value)) keep('background-color', value);
    } else if (property === 'border-collapse') {
      if (tag === 'table' && /^(?:collapse|separate)$/i.test(value)) keep(property, value.toLowerCase());
    } else {
      const border = BORDER_PROPERTY_RE.exec(property);
      const allowed = border && borderValue(value, border[1]);

      if (allowed) keep(property, allowed);
    }
  }

  if (kept.size === 0) return '';

  return attributeHtml('style', [...kept].map(([property, value]) => `${property}: ${value};`).join(' '));
};

const spanCountHtml = (element: Element, name: 'colspan' | 'rowspan') => {
  const value = readAttribute(element, name).trim();

  const isToGroupEnd = name === 'rowspan' && value === '0';

  return isToGroupEnd || (/^[1-9]\d{0,2}$/.test(value) && value !== '1') ? attributeHtml(name, value) : '';
};

const imageSizeHtml = (element: Element, name: 'width' | 'height') => {
  const size = /^([1-9]\d{0,3})(?:px)?$/i.exec(readAttribute(element, name).trim())?.[1];

  return size ? attributeHtml(name, size) : '';
};

/** The attributes of an allowed element, or `null` when the tag means nothing without the ones it lost. */
const attributesHtml = (element: Element, tag: string) => {
  if (tag === 'br' || tag === 'hr') return '';

  if (tag === 'img') {
    const src = readUrl(element, 'src');

    if (!src || !isImageUrl(src)) return null;

    const size = `${imageSizeHtml(element, 'width')}${imageSizeHtml(element, 'height')}`;

    return `${attributeHtml('src', src)}${attributeHtml('alt', readAttribute(element, 'alt'))}${size}${styleHtml(element, tag)}`;
  }

  const style = styleHtml(element, tag);

  if (tag === 'span') return style || null;

  if (tag === 'a') {
    const href = readUrl(element, 'href');

    if (!href || !isSafeLinkUrl(href)) return null;

    const newTab = readAttribute(element, 'target').trim().toLowerCase() === '_blank';

    return `${attributeHtml('href', href)}${newTab ? ' target="_blank" rel="noopener noreferrer"' : ''}${style}`;
  }

  if (tag === 'ol') {
    const start = readAttribute(element, 'start').trim();

    return `${/^-?\d{1,9}$/.test(start) && start !== '1' ? attributeHtml('start', start) : ''}${style}`;
  }

  if (tag === 'td' || tag === 'th') {
    return `${spanCountHtml(element, 'colspan')}${spanCountHtml(element, 'rowspan')}${style}`;
  }

  return style;
};

const isOpenWithin = (open: readonly string[], tag: string, boundaries: readonly string[]) => {
  const index = open.lastIndexOf(tag);

  return index >= 0 && !open.slice(index + 1).some((name) => boundaries.includes(name));
};

/** Whether the HTML parser keeps `tag` inside the `open` tags. Dropping a tag between two others can
 *  leave a nesting that the parser would take apart, for example a paragraph in a paragraph. */
const canNest = (tag: string, open: readonly string[]) => {
  const parent = open.at(-1) ?? '';
  const tablePartParents = TABLE_PART_PARENTS.get(tag);

  if (tablePartParents) return tablePartParents.includes(parent);
  if (BLOCK_TAGS.has(tag) && isOpenWithin(open, 'p', PARAGRAPH_BOUNDARIES)) return false;
  if (HEADING_TAGS.includes(tag)) return !HEADING_TAGS.includes(parent);
  if (tag === 'li') return !isOpenWithin(open, 'li', LIST_ITEM_BOUNDARIES);
  if (tag === 'dt' || tag === 'dd') return !['dt', 'dd'].some((term) => isOpenWithin(open, term, TERM_BOUNDARIES));
  if (tag === 'a') return !isOpenWithin(open, 'a', LINK_BOUNDARIES);

  return true;
};

/** Quill 2 saves all lists as flat `<ol>`s: `data-list` on an item holds its marker, a class its level.
 *  Nests such items in lists of their own and returns the tag that each of these lists stands for. */
const nestQuillLists = (body: HTMLElement) => {
  const tags = new Map<Element, 'ul' | 'ol'>();

  for (const source of Array.from(body.querySelectorAll('ul, ol'))) {
    const isQuillList = Array.from(source.children).some(
      (item) =>
        item.localName === 'li' &&
        (item.hasAttribute('data-list') || LIST_LEVEL_CLASS_RE.test(readAttribute(item, 'class'))),
    );

    if (!isQuillList) continue;

    const levels: { list: Element; tag: 'ul' | 'ol'; item: Element | null }[] = [];
    const numbers: number[] = [(Number.parseInt(readAttribute(source, 'start'), 10) || 1) - 1];

    const openList = (tag: 'ul' | 'ol', start: number) => {
      const list = source.cloneNode(false) as Element;
      const parent = levels.at(-1);

      list.setAttribute('start', `${start}`);
      tags.set(list, tag);

      if (parent) (parent.item ?? parent.list).appendChild(list);
      else source.before(list);

      levels.push({ list, tag, item: null });
    };

    for (const node of Array.from(source.childNodes)) {
      const item = node.nodeType === 1 && (node as Element).localName === 'li' ? (node as Element) : null;

      if (!item) {
        const list = levels.at(-1)?.list;

        if (list) list.appendChild(node);
        else source.before(node);

        continue;
      }

      const marker = readAttribute(item, 'data-list');
      const tag = marker ? (marker === 'ordered' ? 'ol' : 'ul') : (source.localName as 'ul' | 'ol');
      const level = Number(LIST_LEVEL_CLASS_RE.exec(readAttribute(item, 'class'))?.[1] ?? 0);

      levels.splice(level + 1);
      numbers.splice(level + 1);
      numbers[level] = (numbers[level] ?? 0) + (tag === 'ol' ? 1 : 0);

      if (levels[level] && levels[level].tag !== tag) levels.pop();

      while (levels.length <= level) openList(tag, levels.length === level ? (numbers[level] ?? 1) : 1);

      const current = levels[level];

      if (!current) continue;

      current.list.appendChild(item);
      current.item = item;
    }

    source.remove();
  }

  return tags;
};

type DominoImplementation = {
  mozHTMLParser?: (
    address: string,
    context: undefined,
    options: { scripting_enabled: boolean },
  ) => { parse: (html: string, isEnd: boolean) => void; document: () => Document };
};

const parseInert = (html: string, serverDocument: Document | undefined) => {
  // Chromium checks style-src-attr for every parsed style attribute, also in an inert document.
  const markup = html.replace(STYLE_ATTRIBUTE_RE, `${INERT_MARK}$&`);

  if (typeof DOMParser !== 'undefined') {
    const inert = new DOMParser().parseFromString(`<!doctype html><body>${markup}`, 'text/html');
    // Firefox and Safari let `<img name="body">` replace `inert.body`; the prototype still has the real one.
    const body = Reflect.get(Document.prototype, 'body', inert) as HTMLElement;

    return { body, walker: Document.prototype.createTreeWalker.call(inert, body, SHOW_ELEMENTS_AND_TEXT) };
  }

  if (!serverDocument) throw new Error('sanitizeRichTextHtml needs the `document` option where no DOMParser exists.');

  const serverMarkup = markup.replace(SEARCH_TAG_RE, `<$1section/${INERT_MARK}$2`);

  // Domino's `innerHTML` keeps HTML tags inside an SVG where a browser ends the SVG. Its document parser ends it too.
  const parser = (serverDocument.implementation as DominoImplementation).mozHTMLParser?.('', undefined, {
    scripting_enabled: false,
  });

  if (parser) parser.parse(`<!doctype html><body>${serverMarkup}`, true);

  const inert = parser?.document() ?? serverDocument.implementation.createHTMLDocument('');

  if (!parser) inert.body.innerHTML = serverMarkup;

  return { body: inert.body, walker: inert.createTreeWalker(inert.body, SHOW_ELEMENTS_AND_TEXT) };
};

/**
 * Reduces untrusted HTML to the formatting of rich text, so that the result is safe to write as HTML.
 * Any other tag is dropped and its text stays, on a line of its own if the tag was a block; scripts,
 * styles, frames, media, SVG and MathML go with their content. Pass Angular's `DOCUMENT` as `document`
 * to run it on the server.
 *
 * ```ts
 * sanitizeRichTextHtml('<p onclick="x()">Hi <label>there</label></p>'); // <p>Hi there</p>
 * ```
 */
export const sanitizeRichTextHtml = (html: string, options: { document?: Document } = {}) => {
  if (!html) return '';

  // A form exposes its fields as properties, so `form.nextSibling` can be an attacker's input. A TreeWalker cannot be fooled.
  const { body, walker } = parseInert(html, options.document);
  const listTags = QUILL_LIST_RE.test(html) ? nestQuillLists(body) : null;
  const written: string[] = [];
  const open: string[] = [];
  const entered: { isOpen: boolean; isDroppedBlock: boolean }[] = [];
  let lineHasContent = false;
  let breakIndex = -1;

  const startLine = () => {
    lineHasContent = false;
    breakIndex = -1;
  };

  const endLineOfDroppedBlock = () => {
    if (lineHasContent && breakIndex < 0) breakIndex = written.push('') - 1;
  };

  const breakLineIfDue = () => {
    if (breakIndex >= 0) written[breakIndex] = '<br>';

    breakIndex = -1;
  };

  const writeText = (data: string) => {
    const text = escapeText(data);
    const swallowsNewline = text.startsWith('\n') && /^<pre[ >]/.test(written.at(-1) ?? '');

    if (text) written.push(swallowsNewline ? `\n${text}` : text);

    if (/[^ \t\n\f]/.test(text)) {
      breakLineIfDue();
      lineHasContent = true;
    }
  };

  const writeOpenTag = (element: Element, tag: string) => {
    const isBlock = isBlockTag(tag);
    const depth = open.length + (tag === 'table' ? TABLE_DEPTH : VOID_TAGS.has(tag) ? 0 : 1);

    if (!(isBlock || INLINE_TAGS.has(tag)) || depth > MAX_DEPTH || !canNest(tag, open)) return false;

    const attributes = attributesHtml(element, tag);

    if (attributes === null) return false;

    written.push(`<${tag}${attributes}>`);

    if (isBlock) {
      startLine();
    } else if (VOID_TAGS.has(tag)) {
      breakLineIfDue();
      lineHasContent = tag !== 'br';
    }

    if (VOID_TAGS.has(tag)) return false;

    open.push(tag);

    return true;
  };

  const leave = () => {
    const left = entered.pop();

    if (left?.isDroppedBlock) endLineOfDroppedBlock();
    if (!left?.isOpen) return;

    const tag = open.pop() ?? '';

    written.push(`</${tag}>`);

    if (!INLINE_TAGS.has(tag)) startLine();
  };

  let hasNode = !!walker.firstChild();

  while (hasNode) {
    const node = walker.currentNode;
    let isOpen = false;
    let isDroppedBlock = false;
    let descend = false;

    if (node.nodeType === 3) {
      writeText((node as Text).data);
    } else {
      const element = node as Element;
      const name = element.localName;

      if (element.namespaceURI === XHTML_NAMESPACE) {
        const tag = name === 'font' ? 'span' : (listTags?.get(element) ?? name);

        descend = !REMOVED_WITH_CONTENT_TAGS.has(name);
        isOpen = descend && writeOpenTag(element, tag);
        isDroppedBlock = !isOpen && (isBlockTag(tag) || DROPPED_BLOCK_TAGS.has(name));

        if (isDroppedBlock) endLineOfDroppedBlock();
      }
    }

    entered.push({ isOpen, isDroppedBlock });

    if (descend && walker.firstChild()) continue;

    leave();

    while (!(hasNode = !!walker.nextSibling()) && entered.length > 0) {
      walker.parentNode();
      leave();
    }
  }

  return written.join('');
};
