import { isSafeLinkUrl, isSafeUrl } from './markdown';

const XHTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';

/** Unicode reserves this character as never being text, so removing it loses nothing. */
const INERT_MARK = '\u{FDD0}';
const INERT_MARK_RE = /\u{FDD0}/gu;
const STYLE_ATTRIBUTE_RE = /(?<=[\s"'/])(?<!<\/)style(?=\s*=)/gi;

const HEADING_TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

const BLOCK_TAGS = /* @__PURE__ */ new Set([
  ...['p', 'div', 'ul', 'ol', 'li', 'blockquote', 'pre', 'hr', 'table'],
  ...HEADING_TAGS,
]);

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

const VOID_TAGS = /* @__PURE__ */ new Set(['br', 'hr', 'img']);

const REMOVED_WITH_CONTENT_TAGS = /* @__PURE__ */ new Set([
  ...['script', 'style', 'template', 'noscript', 'title', 'textarea', 'select', 'xmp', 'plaintext'],
  ...['iframe', 'frame', 'frameset', 'noframes', 'noembed', 'object', 'embed', 'applet'],
  ...['audio', 'video', 'canvas', 'svg', 'math'],
]);

const PARAGRAPH_BOUNDARIES = ['table', 'caption', 'th', 'td'];
const LINK_BOUNDARIES = ['caption', 'th', 'td'];
const LIST_ITEM_BOUNDARIES = ['ul', 'ol', 'blockquote', 'pre', ...PARAGRAPH_BOUNDARIES, ...HEADING_TAGS];

/** The parser of some browsers flattens deeper trees, which would change the result on a second run. */
const MAX_DEPTH = 100;

const TEXT_ALIGN_RE = /^(?:left|center|right|justify|start|end)$/i;
const ALIGN_CLASS_RE = /(?:^|\s)et-rte-align-(left|center|right|justify)(?=\s|$)/;
const COLOR_RE =
  /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|(?!none$)[a-z]{3,30}|(?:rgba?|hsla?|hwb|(?:ok)?(?:lab|lch))\((?:[\d.,%/\s+-]|deg|none){1,100}\))$/i;

const escapeText = (text: string) =>
  text
    .replace(INERT_MARK_RE, '')
    .replace(/\0/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/&/g, '&amp;')
    .replace(/\u00a0/g, '&nbsp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const attributeHtml = (name: string, value: string) => ` ${name}="${escapeText(value).replace(/"/g, '&quot;')}"`;

const readAttribute = (element: Element, name: string) => (element.getAttribute(name) ?? '').replace(INERT_MARK_RE, '');

const readUrl = (element: Element, name: string) =>
  readAttribute(element, name)
    // eslint-disable-next-line no-control-regex -- URL parsers ignore these characters inside schemes.
    .replace(/[\u0000-\u001f]/g, '')
    .trim();

const styleHtml = (element: Element, tag: string) => {
  const kept = new Map<string, string>();
  const alignable = (BLOCK_TAGS.has(tag) || TABLE_PART_PARENTS.has(tag)) && !VOID_TAGS.has(tag);
  const alignedByClass = ALIGN_CLASS_RE.exec(readAttribute(element, 'class'))?.[1];

  if (alignable && alignedByClass) kept.set('text-align', alignedByClass);

  const style = readAttribute(element, `${INERT_MARK}style`) || readAttribute(element, 'style');

  for (const declaration of style.split(';')) {
    const colon = declaration.indexOf(':');
    const property = declaration.slice(0, Math.max(colon, 0)).trim().toLowerCase();
    const value = declaration
      .slice(colon + 1)
      .replace(/!\s*important\s*$/i, '')
      .trim();

    if (property === 'text-align') {
      if (alignable && TEXT_ALIGN_RE.test(value)) kept.set(property, value.toLowerCase());
    } else if (property === 'color') {
      if (COLOR_RE.test(value)) kept.set(property, value);
    } else if (property === 'background-color' || property === 'background') {
      if (COLOR_RE.test(value)) kept.set('background-color', value);
    }
  }

  if (kept.size === 0) return '';

  return attributeHtml('style', [...kept].map(([property, value]) => `${property}: ${value};`).join(' '));
};

const spanCountHtml = (element: Element, name: 'colspan' | 'rowspan') => {
  const value = readAttribute(element, name).trim();

  return /^[1-9]\d{0,2}$/.test(value) && value !== '1' ? attributeHtml(name, value) : '';
};

/** The attributes of an allowed element, or `null` when the tag means nothing without the ones it lost. */
const attributesHtml = (element: Element, tag: string) => {
  if (tag === 'br' || tag === 'hr') return '';

  if (tag === 'img') {
    const src = readUrl(element, 'src');

    return src && isSafeUrl(src)
      ? `${attributeHtml('src', src)}${attributeHtml('alt', readAttribute(element, 'alt'))}`
      : null;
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
  if (tag === 'a') return !isOpenWithin(open, 'a', LINK_BOUNDARIES);

  return true;
};

const parseInert = (html: string, serverDocument: Document | undefined) => {
  // Chromium checks style-src-attr for every parsed style attribute, also in an inert document.
  const markup = html.replace(STYLE_ATTRIBUTE_RE, `${INERT_MARK}$&`);

  if (typeof DOMParser !== 'undefined') {
    return new DOMParser().parseFromString(`<!doctype html><body>${markup}`, 'text/html');
  }

  if (!serverDocument) throw new Error('sanitizeRichTextHtml needs the `document` option where no DOMParser exists.');

  const inert = serverDocument.implementation.createHTMLDocument('');
  inert.body.innerHTML = markup;

  return inert;
};

/**
 * Reduces untrusted HTML to the formatting of rich text, so that the result is safe to write as HTML.
 * Any other tag is dropped and its text stays; scripts, styles, frames, media, SVG and MathML go with
 * their content. Pass Angular's `DOCUMENT` as `document` to run it on the server.
 *
 * ```ts
 * sanitizeRichTextHtml('<p onclick="x()">Hi <font>there</font></p>'); // <p>Hi there</p>
 * ```
 */
export const sanitizeRichTextHtml = (html: string, options: { document?: Document } = {}) => {
  if (!html) return '';

  const inert = parseInert(html, options.document);
  // A form exposes its fields as properties, so `form.nextSibling` can be an attacker's input. A TreeWalker cannot be fooled.
  const walker = inert.createTreeWalker(inert.body, 0x1 | 0x4);
  const written: string[] = [];
  const open: string[] = [];
  const entered: boolean[] = [];

  const writeText = (data: string) => {
    const text = escapeText(data);
    const swallowsNewline = text.startsWith('\n') && /^<pre[ >]/.test(written.at(-1) ?? '');

    if (text) written.push(swallowsNewline ? `\n${text}` : text);
  };

  const writeOpenTag = (element: Element, tag: string) => {
    const allowed = BLOCK_TAGS.has(tag) || INLINE_TAGS.has(tag) || TABLE_PART_PARENTS.has(tag);

    if (!allowed || open.length >= MAX_DEPTH || !canNest(tag, open)) return false;

    const attributes = attributesHtml(element, tag);

    if (attributes === null) return false;

    written.push(`<${tag}${attributes}>`);

    if (VOID_TAGS.has(tag)) return false;

    open.push(tag);

    return true;
  };

  const leave = () => {
    if (entered.pop()) written.push(`</${open.pop()}>`);
  };

  let hasNode = !!walker.firstChild();

  while (hasNode) {
    const node = walker.currentNode;
    let isOpen = false;
    let descend = false;

    if (node.nodeType === 3) {
      writeText((node as Text).data);
    } else {
      const element = node as Element;
      const tag = element.localName;

      if (element.namespaceURI === XHTML_NAMESPACE && !REMOVED_WITH_CONTENT_TAGS.has(tag)) {
        isOpen = writeOpenTag(element, tag);
        descend = true;
      }
    }

    entered.push(isOpen);

    if (descend && walker.firstChild()) continue;

    leave();

    while (!(hasNode = !!walker.nextSibling()) && entered.length > 0) {
      walker.parentNode();
      leave();
    }
  }

  return written.join('');
};
