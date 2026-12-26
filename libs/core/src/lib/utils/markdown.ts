const escapeHtml = (str: string) =>
  str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Escapes HTML-special characters but leaves existing entity references intact - for input that
 *  may already contain entities (e.g. Markdown serialized from the editor's DOM, where `&` is
 *  stored as `&amp;`), where plain escaping would double-escape them. */
const escapeHtmlPreservingEntities = (str: string) =>
  str
    .replace(/&(?![a-z]+;|#\d+;|#x[0-9a-f]+;)/gi, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Attribute that makes `htmlToMarkdown` write an element's text verbatim, without Markdown escaping:
 *  `<span data-markdown-verbatim>{{user:_x}}</span>` becomes `{{user:_x}}`. The element must hold
 *  text only. */
export const MARKDOWN_VERBATIM_ATTR = 'data-markdown-verbatim';

const VERBATIM_RE = /* @__PURE__ */ (() =>
  new RegExp(`<span\\b[^>]*\\b${MARKDOWN_VERBATIM_ATTR}\\b[^>]*>([^<]*)<\\/span>`, 'gi'))();

const codePointToString = (codePoint: number) => (codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : '\ufffd');

const decodeUrlCharacterReferences = (url: string) =>
  url
    .replace(/&#(\d+);?/g, (_, value: string) => codePointToString(Number(value)))
    .replace(/&#x([0-9a-f]+);?/gi, (_, value: string) => codePointToString(Number.parseInt(value, 16)))
    .replace(/&(colon|tab|newline);/gi, (_, entity: string) =>
      entity.toLowerCase() === 'colon' ? ':' : entity.toLowerCase() === 'tab' ? '\t' : '\n',
    );

/** Whether `url` may be embedded as an image `src`: everything except `javascript:` and `vbscript:`
 *  URLs and non-image `data:` URLs, however they are cased, spaced or entity-encoded. */
export const isSafeUrl = (url: string) => {
  // eslint-disable-next-line no-control-regex -- URL parsers ignore these characters inside schemes.
  const normalized = decodeUrlCharacterReferences(url).replace(/[\s\u0000-\u001f]/g, '');

  return (
    !/^(javascript|vbscript):/i.test(normalized) && !/^data:(?!image\/(?:avif|gif|jpeg|png|webp);)/i.test(normalized)
  );
};

/** Whether `url` may become a link: `http:`, `https:`, `mailto:` and `tel:` URLs, relative paths and
 *  fragments pass; any other scheme (`javascript:`, `data:`, `vbscript:`, ...) is refused, however
 *  it is cased, spaced or entity-encoded. */
export const isSafeLinkUrl = (url: string) => {
  // eslint-disable-next-line no-control-regex -- URL parsers ignore these characters inside schemes.
  const normalized = decodeUrlCharacterReferences(url).replace(/[\s\u0000-\u001f]/g, '');

  return !/^[a-z][a-z0-9+.-]*:/i.test(normalized) || /^(?:https?|mailto|tel):/i.test(normalized);
};

const unescapeHtml = (str: string) =>
  str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');

const CODE_ENTITIES: Record<string, string> = {
  '&amp;': '\u{E007}',
  '&lt;': '\u{E005}',
  '&gt;': '\u{E006}',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
};

/** The text of a code element with `<`, `>` and `&` masked, or later passes would read it as markup.
 *  `unmaskCode` must run after all of them. */
const maskedCodeText = (html: string) =>
  stripTags(html).replace(/&(?:amp|lt|gt|quot|#39|nbsp);|&/g, (match) => CODE_ENTITIES[match] ?? '\u{E007}');

const maskedCodeBlock = (html: string) =>
  maskedCodeText(html)
    .trim()
    .replace(/\n(?=\n)/g, '\n\u{E008}');

const fencedInlineCode = (code: string) => {
  const longestRun = (code.match(/`+/g) ?? []).reduce((longest, run) => Math.max(longest, run.length), 0);
  const fence = '`'.repeat(longestRun + 1);

  return `${fence} ${code} ${fence}`;
};

const unmaskCode = (md: string) =>
  md
    .replace(/\u{E005}/gu, '<')
    .replace(/\u{E006}/gu, '>')
    .replace(/\u{E007}/gu, '&')
    .replace(/\u{E008}/gu, '');

const BALANCED_URL = '(?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))+';
const LINK_TARGET_RE = /* @__PURE__ */ (() => new RegExp(`\\]\\((${BALANCED_URL})\\)`, 'g'))();
const BALANCED_URL_RE = /* @__PURE__ */ (() => new RegExp(`^${BALANCED_URL}$`))();

const escapeUnbalancedParens = (url: string) => (BALANCED_URL_RE.test(url) ? url : url.replace(/[()]/g, '\\$&'));

const stripTags = (str: string) => str.replace(/<[^>]+>/g, '');

const parseTableRow = (line: string): string[] =>
  line
    .split(/(?<!\\)\|/)
    .slice(1, -1)
    .map((cell) => cell.trim().replace(/\\\|/g, '|'));

const isTableSeparatorLine = (line: string) => /^\|?(\s*:?-+:?\s*\|)+\s*$/.test(line);

type TableAlign = 'left' | 'center' | 'right' | null;

/** Column alignments from a GFM separator line: `:---` left, `:---:` center, `---:` right. */
const parseSeparatorAligns = (line: string): TableAlign[] =>
  parseTableRow(line).map((cell) => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');

    return left && right ? 'center' : right ? 'right' : left ? 'left' : null;
  });

/** The GFM separator token for a column alignment. */
const separatorFor = (align: TableAlign) =>
  align === 'center' ? ':---:' : align === 'right' ? '---:' : align === 'left' ? ':---' : '---';

const alignClass = (align: string | null) => (align ? ` class="et-rte-align-${align}"` : '');

const alignOf = (attrs: string) =>
  (
    /\bclass\s*=\s*["'][^"']*\bet-rte-align-([a-z]+)/i.exec(attrs)?.[1] ??
    /\bstyle\s*=\s*["'][^"']*text-align:\s*(?:-[a-z]+-)?([a-z]+)/i.exec(attrs)?.[1]
  )?.toLowerCase() ?? null;

const BLOCK_ALIGNS = /* @__PURE__ */ new Set(['center', 'right', 'justify']);

const blockAlignOf = (attrs: string) => {
  const align = alignOf(attrs);

  return align && BLOCK_ALIGNS.has(align) ? align : null;
};

const isBlankHtml = (html: string) => !/<img\b/i.test(html) && !stripTags(html.replace(/&nbsp;/gi, ' ')).trim();

/** Wraps `content` in an emphasis `marker`, hoisting boundary whitespace outside the delimiters -
 *  CommonMark emphasis must not face whitespace on the inside (`** fett**` doesn't parse), and
 *  `&nbsp;` counts as whitespace there too. Whitespace-only content stays unwrapped. */
const emphasize = (marker: string, content: string) => {
  const lead = /^(?:\s|&nbsp;)+/i.exec(content)?.[0] ?? '';
  const rest = content.slice(lead.length);
  const trail = /(?:\s|&nbsp;)+$/i.exec(rest)?.[0] ?? '';
  const core = rest.slice(0, rest.length - trail.length);

  return core ? `${lead}${marker}${core}${marker}${trail}` : content;
};

const makePlaceholder = (kind: string, idx: number) => `\u{E000}${kind}${idx}\u{E001}`;
const placeholderRe = (kind: string) => new RegExp(`\u{E000}${kind}(\\d+)\u{E001}`, 'gu');
const isPlaceholder = (kind: string, str: string) => new RegExp(`^\u{E000}${kind}\\d+\u{E001}$`, 'u').test(str);

/** Tags allowed to survive inside an aligned block's raw-HTML passthrough. */
const SAFE_INLINE_TAGS = /* @__PURE__ */ new Set(['strong', 'em', 'b', 'i', 'del', 's', 'u', 'code', 'br']);

/** Reduces raw inline HTML to the editor's own vocabulary: allowed tags lose all their attributes
 *  (`<a>` keeps a safe `href`), everything else - including any event-handler attribute - is
 *  dropped, and the remaining text is escaped. */
const sanitizeInlineHtml = (html: string) => {
  const kept: string[] = [];

  const stashed = html.replace(/<\s*(\/?)\s*([a-z][a-z0-9]*)\b[^>]*>/gi, (full, closing: string, tag: string) => {
    const name = tag.toLowerCase();

    if (name === 'a') {
      const href = closing ? null : /\bhref\s*=\s*"([^"]*)"/i.exec(full)?.[1];
      const anchor = closing ? '</a>' : href && isSafeLinkUrl(href) ? `<a href="${href}">` : '<a>';

      return makePlaceholder('TAG', kept.push(anchor) - 1);
    }

    if (!SAFE_INLINE_TAGS.has(name)) return '';

    return makePlaceholder('TAG', kept.push(closing ? `</${name}>` : `<${name}>`) - 1);
  });

  return escapeHtmlPreservingEntities(stashed).replace(placeholderRe('TAG'), (_, i) => kept[+i] ?? '');
};

const HARD_BREAK = '\u{E004}';
const HARD_BREAK_END_RE = /(?: {2,}|(?<!\\)((?:\\\\)*)\\)$/;

const trimLineEnd = (line: string) => line.replace(HARD_BREAK_END_RE, '$1').trimEnd();

/** The text between `***` and `***` may hold complete `*x*` or `**x**` runs, but not the end of only
 *  one of the two: `***a* b** c ***d***` is two runs, not one. */
const BOLD_ITALIC_RE =
  /\*\*\*(?=[^\s*])((?:[^*\n]|(?<=\s)\*{1,2}(?!\*)|(?<!\*)\*[^\s*](?:[^*\n]*[^\s*])?\*(?!\*)|(?<!\*)\*\*[^\s*](?:[^*\n]*[^\s*])?\*\*(?!\*))*)(?<=[^\s*])\*\*\*/g;

const BOLD_ITALIC_WITH_LITERAL_STARS_RE = /(?<!\*)\*\*\*([^\s*][^*\n]*)(\*{1,2})([^*\n]*[^\s*])\*\*\*(?!\*)/g;
const BOLD_STARTING_ITALIC_RE = /(?<!\*)\*\*\*([^\s*](?:[^*\n]*[^\s*])?)\*(?!\*)([^*\n]*[^\s*])\*\*(?!\*)/g;

const ESCAPE_OR_BACKTICKS_RE = /\\([!-/:-@[-`{-~])|`+/g;

const trimCodePadding = (code: string) =>
  code.startsWith(' ') && code.endsWith(' ') && code.trim() ? code.slice(1, -1) : code;

/** Replaces inline code and backslash escapes in one pass. Two or more backticks end at the next run of the
 *  same length, single ones at the next backtick, so that adjacent codes (`` `a``b` ``) stay two. */
const replaceCodeAndEscapes = (
  text: string,
  replaceEscape: (character: string) => string,
  replaceCode: (code: string) => string,
) => {
  const runStarts = new Map<number, number[]>();

  for (const run of [...text.matchAll(/`+/g)].reverse()) {
    const starts = runStarts.get(run[0].length);

    if (starts) starts.push(run.index);
    else runStarts.set(run[0].length, [run.index]);
  }

  const findFenceEnd = (length: number, from: number) => {
    if (length === 1) return text.indexOf('`', from);

    const starts = runStarts.get(length);

    while (starts && (starts.at(-1) ?? from) < from) starts.pop();

    return starts?.at(-1) ?? -1;
  };

  const token = new RegExp(ESCAPE_OR_BACKTICKS_RE);
  let result = '';
  let position = 0;
  let match: RegExpExecArray | null;

  while ((match = token.exec(text))) {
    result += text.slice(position, match.index);
    position = token.lastIndex;

    if (match[1] !== undefined) {
      result += replaceEscape(match[1]);
      continue;
    }

    const run = match[0];
    let length = run.length;
    let end = findFenceEnd(length, position);

    while (end < 0 && length > 1) end = findFenceEnd(--length, position);

    if (end < 0) {
      result += run;
      continue;
    }

    const code = text.slice(position, end);

    result += run.slice(length) + replaceCode(length > 1 ? trimCodePadding(code) : code);
    position = end + length;
    token.lastIndex = position;
  }

  return result + text.slice(position);
};

const processInline = (text: string): string => {
  const inlineCodes: string[] = [];
  const escapes: string[] = [];
  text = replaceCodeAndEscapes(
    text,
    (character) => makePlaceholder('ESC', escapes.push(escapeHtml(character)) - 1),
    (code) => makePlaceholder('IC', inlineCodes.push(`<code>${escapeHtml(code)}</code>`) - 1),
  );

  const withoutEscapes = (url: string) => url.replace(placeholderRe('ESC'), (_, i) => escapes[+i] ?? ':');

  // "Open in new tab" links round-trip as raw HTML because Markdown has no `target` syntax. Extract
  // them before the raw-HTML escape below, keeping only a safe href, `target="_blank"` and a forced
  // `rel="noopener noreferrer"` (any other attribute - including event handlers - is dropped); their
  // inner markup is processed recursively. Anything else that looks like raw HTML is still escaped.
  const newTabLinks: string[] = [];
  text = text.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (full, attrs: string, inner: string) => {
    const href = /\bhref\s*=\s*"([^"]*)"/i.exec(attrs)?.[1];
    const newTab = /\btarget\s*=\s*"_blank"/i.test(attrs);

    if (!newTab || !href) return full;

    const anchor = isSafeLinkUrl(withoutEscapes(href))
      ? `<a href="${href}" target="_blank" rel="noopener noreferrer">${processInline(inner)}</a>`
      : processInline(inner);

    return makePlaceholder('NTLINK', newTabLinks.push(anchor) - 1);
  });

  // Raw HTML in Markdown text is escaped, not rendered - the editor writes this HTML straight
  // into the DOM via innerHTML, so anything else would let a crafted value inject markup. `<u>`
  // is the one deliberate exception: underline has no Markdown form and round-trips as raw <u>.
  text = escapeHtmlPreservingEntities(text).replace(/&lt;(\/?)u&gt;/gi, '<$1u>');

  // Before the emphasis passes, or `__` and `*` inside a URL would put tags into its attribute.
  const urls: string[] = [];
  text = text.replace(LINK_TARGET_RE, (match, url: string) =>
    isSafeLinkUrl(withoutEscapes(url)) ? `](${makePlaceholder('URL', urls.push(url) - 1)})` : match,
  );

  // Before the emphasis passes, or they would put tags into the `alt` attribute.
  const images: string[] = [];
  text = text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (match, alt: string, src: string) =>
    isSafeUrl(withoutEscapes(src)) ? makePlaceholder('IMG', images.push(`<img src="${src}" alt="${alt}">`) - 1) : match,
  );

  // Bold + italic - *** before ** before *. A delimiter flanking whitespace doesn't open/close a
  // run (CommonMark's flanking rule), so literal asterisks as in `2 * 3 * 4` stay text.
  text = text.replace(BOLD_ITALIC_RE, '<strong><em>$1</em></strong>');
  text = text.replace(
    BOLD_ITALIC_WITH_LITERAL_STARS_RE,
    (_, before: string, stars: string, after: string) =>
      `<strong><em>${before}${makePlaceholder('ESC', escapes.push(stars) - 1)}${after}</em></strong>`,
  );
  text = text.replace(BOLD_STARTING_ITALIC_RE, '<strong><em>$1</em>$2</strong>');
  text = text.replace(/\*\*([^\s*](?:.*?[^\s*])??)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/__([^\s_](?:.*?[^\s_])??)__/g, '<strong>$1</strong>');
  text = text.replace(/\*([^\s*](?:.*?[^\s*])??)\*/g, '<em>$1</em>');
  // Single-underscore emphasis must not fire inside a word (snake_case identifiers).
  text = text.replace(/(?<![\w*_])_([^\s_](?:.*?[^\s_])??)_(?![\w_])/g, '<em>$1</em>');
  text = text.replace(/~~([^\s~](?:.*?[^\s~])??)~~/g, '<del>$1</del>');
  // Not inside a word or a bare URL and not before a slash, so `10~20 or 30~40` and `~/a:~/b` stay text.
  text = text.replace(
    /(?<![\p{L}\p{N}_~]|(?:https?:\/\/|www\.)(?:[^\s<\]]|\](?!\())*)~([^\s~/](?:[^~]*[^\s~])?)~(?![\p{L}\p{N}_~])/gu,
    '<del>$1</del>',
  );

  text = text.replace(/(?<!!)\[([^\]]+)\]\(([^)]+)\)/g, (_match, label: string, href: string) =>
    isSafeLinkUrl(withoutEscapes(href)) ? `<a href="${href}">${label}</a>` : label,
  );

  // New-tab links first: their inner markup still holds this call's code and escape placeholders.
  return text
    .replace(placeholderRe('NTLINK'), (_, i) => newTabLinks[+i] ?? '')
    .replace(placeholderRe('IMG'), (match, i) => images[+i] ?? match)
    .replace(placeholderRe('URL'), (match, i) => urls[+i] ?? match)
    .replace(placeholderRe('IC'), (match, i) => inlineCodes[+i] ?? match)
    .replace(placeholderRe('ESC'), (match, i) => escapes[+i] ?? match);
};

const parseStartNumber = (openTag: string) => {
  const value = /\bstart\s*=\s*["']?(-?\d+)/i.exec(openTag)?.[1];

  return value === undefined ? 1 : Number(value);
};

/** The first top-level `<ul>`/`<ol>` in `html`, matched with balanced nesting. */
const findList = (
  html: string,
): { start: number; end: number; ordered: boolean; startNumber: number; inner: string } | null => {
  const open = /<(ul|ol)\b[^>]*>/i.exec(html);

  if (!open) return null;

  const openTagName = open[1] ?? '';
  const innerStart = open.index + open[0].length;
  const tag = /<(\/?)(?:ul|ol)\b[^>]*>/gi;
  tag.lastIndex = innerStart;

  let depth = 1;
  let match: RegExpExecArray | null;

  while ((match = tag.exec(html))) {
    depth += match[1] ? -1 : 1;

    if (depth === 0) {
      return {
        start: open.index,
        end: tag.lastIndex,
        ordered: openTagName.toLowerCase() === 'ol',
        startNumber: parseStartNumber(open[0]),
        inner: html.slice(innerStart, match.index),
      };
    }
  }

  return null;
};

/** The inner HTML of each direct `<li>` child of a list's inner HTML (balanced over nested lists). */
const findListItems = (inner: string): string[] => {
  const items: string[] = [];
  const tag = /<(\/?)li\b[^>]*>/gi;

  let depth = 0;
  let start = -1;
  let match: RegExpExecArray | null;

  while ((match = tag.exec(inner))) {
    if (match[1]) {
      depth--;
      if (depth === 0 && start >= 0) {
        items.push(inner.slice(start, match.index));
        start = -1;
      }
    } else {
      if (depth === 0) start = match.index + match[0].length;
      depth++;
    }
  }

  return items;
};

/** The first top-level `<blockquote>` in `html`, matched with balanced nesting. */
const findBlockquote = (html: string): { start: number; end: number; inner: string } | null => {
  const open = /<blockquote\b[^>]*>/i.exec(html);

  if (!open) return null;

  const innerStart = open.index + open[0].length;
  const tag = /<(\/?)blockquote\b[^>]*>/gi;
  tag.lastIndex = innerStart;

  let depth = 1;
  let match: RegExpExecArray | null;

  while ((match = tag.exec(html))) {
    depth += match[1] ? -1 : 1;

    if (depth === 0) {
      return { start: open.index, end: tag.lastIndex, inner: html.slice(innerStart, match.index) };
    }
  }

  return null;
};

const processLines = (lines: string[]) =>
  lines.map((line, i) => processInline(i < lines.length - 1 ? trimLineEnd(line) : line)).join('<br>');

const trimBreaks = (text: string) => text.replace(/^[\s\u{E004}]+|[\s\u{E004}]+$/gu, '');

const INLINE_TAG_FORMATS: Record<string, string> = {
  strong: 'strong',
  b: 'strong',
  em: 'em',
  i: 'em',
  del: 'del',
  s: 'del',
  strike: 'del',
  code: 'code',
  u: 'u',
  a: 'a',
};
const SINGLE_LINE_TAG_NAME_RE = /^(?:h[1-6]|li|t[hd])$/;
const BLOCK_TAG_NAME_RE = /^(?:p|div|blockquote|pre|hr|ul|ol|li|h[1-6]|table|t(?:head|body|foot|r|h|d))$/;
const EMPTY_INLINE_TAG_RE = /<(strong|em|del|code|u|a)\b[^>]*><\/\1>/gi;
const ADJACENT_EMPHASIS_RE = /<\/(strong|em|del)><\1>/g;
const LEADING_EMPHASIS_SPACE_RE = /((?:<(?:strong|em|del)>)+)((?:\s|&nbsp;)+)/gi;
const TRAILING_EMPHASIS_SPACE_RE = /(?<!\s|&nbsp;)((?:\s|&nbsp;)+)((?:<\/(?:strong|em|del)>)+)/gi;

/** Reduces inline markup to what Markdown can hold: one tag name per format, no format inside itself or
 *  directly next to itself, no spaces at the inner edge of emphasis, no tag without a Markdown form.
 *  Closes the inline tags around each `<br>` and opens them again after it, because Markdown emphasis,
 *  code and links end with their line. In a heading, list item or table cell, which has one line in
 *  Markdown, the `<br>` becomes a space. */
const normalizeInlineTags = (html: string) => {
  let open: { name: string; tag: string; nested: boolean }[] = [];
  let singleLineDepth = 0;

  let split = html
    .replace(/<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi, (tag, closing: string, tagName: string) => {
      const name = tagName.toLowerCase();

      if (name === 'br') {
        if (singleLineDepth > 0) return HARD_BREAK;

        const reopened = open.filter((element) => !element.nested);
        const closeTags = reopened.map((element) => `</${element.name}>`).reverse();

        return `${closeTags.join('')}<br>${reopened.map((element) => element.tag).join('')}`;
      }

      if (SINGLE_LINE_TAG_NAME_RE.test(name)) singleLineDepth = Math.max(0, singleLineDepth + (closing ? -1 : 1));

      if (BLOCK_TAG_NAME_RE.test(name)) {
        open = [];

        return tag;
      }

      const format = INLINE_TAG_FORMATS[name];

      if (!format) return name === 'img' ? tag : '';

      if (!closing) {
        const nested = open.some((element) => element.name === format);
        const openTag = format === 'a' ? tag : `<${format}>`;

        open.push({ name: format, tag: openTag, nested });

        return nested ? '' : openTag;
      }

      const closed = open.at(-1)?.name === format ? open.pop() : undefined;

      if (!closed) open = [];

      return closed?.nested ? '' : `</${format}>`;
    })
    .replace(/(?:[ \t\n]*\u{E004})+[ \t\n]*/gu, ' ');

  for (let previous = ''; previous !== split;) {
    previous = split;
    split = split
      .replace(LEADING_EMPHASIS_SPACE_RE, '$2$1')
      .replace(TRAILING_EMPHASIS_SPACE_RE, '$2$1')
      .replace(EMPTY_INLINE_TAG_RE, '')
      .replace(ADJACENT_EMPHASIS_RE, '');
  }

  return split;
};

/** Writes each marked break as two trailing spaces, or as a plain newline next to a blank line, where
 *  trailing spaces would be no break. */
const writeHardBreaks = (md: string) => {
  const lines = md.split('\n');
  const isBlank = (line = '') => /^[\s>\u{E004}]*$/u.test(line);

  return lines
    .map((line, i) => {
      if (!line.endsWith(HARD_BREAK)) return line;

      const text = line.slice(0, -1);

      return isBlank(text) || isBlank(lines[i + 1]) ? text : `${text.trimEnd()}  `;
    })
    .join('\n');
};

/** The lines of quoted text in a blockquote's own (non-nested) HTML, each with its `> ` prefix.
 *  `<br>` and paragraph boundaries are the line breaks - the tag-strip would swallow them. */
const quotedLines = (html: string, prefix: string): string[] => {
  const text = trimBreaks(stripTags(html.replace(/<br\s*\/?>/gi, `${HARD_BREAK}\n`).replace(/<\/p\s*>/gi, '\n')));

  return text ? text.split('\n').map((line) => `${prefix}${line.trim()}`) : [];
};

/** Serializes a blockquote's inner HTML to Markdown, one `>` per nesting level. */
const blockquoteToMarkdown = (inner: string, depth: number): string => {
  const prefix = '> '.repeat(depth + 1);
  const lines: string[] = [];
  let rest = inner;

  for (let nested = findBlockquote(rest); nested; nested = findBlockquote(rest)) {
    lines.push(...quotedLines(rest.slice(0, nested.start), prefix));
    lines.push(blockquoteToMarkdown(nested.inner, depth + 1));
    rest = rest.slice(nested.end);
  }

  lines.push(...quotedLines(rest, prefix));

  // An empty quote still needs its marker, or it would vanish from the value entirely.
  return lines.length > 0 ? lines.join('\n') : prefix.trim();
};

/** Builds a `<blockquote>` from `> `-prefixed lines, recursing into runs of deeper (`>>`) lines. */
const buildBlockquoteHtml = (lines: string[]): string => {
  let html = '';
  let run: string[] = [];

  const flushRun = () => {
    if (run.length > 0) html += processLines(run);
    run = [];
  };

  for (let i = 0; i < lines.length;) {
    const stripped = (lines[i] ?? '').replace(/^>[ \t]?/, '');

    if (!stripped.startsWith('>')) {
      run.push(stripped);
      i++;
      continue;
    }

    flushRun();

    const nested: string[] = [];

    while (i < lines.length) {
      const line = (lines[i] ?? '').replace(/^>[ \t]?/, '');

      if (!line.startsWith('>')) break;

      nested.push(line);
      i++;
    }

    html += buildBlockquoteHtml(nested);
  }

  flushRun();

  // `<br>` so an empty quote has a line box the caret can sit in (the editor writes this HTML live)
  return `<blockquote>${html || '<br>'}</blockquote>`;
};

/** Serializes a list's inner HTML to Markdown, indenting nested lists by the width of the parent marker. */
const listToMarkdown = (inner: string, ordered: boolean, startNumber: number, indent: string): string => {
  let n = startNumber;

  return findListItems(inner)
    .flatMap((itemInner) => {
      const marker = ordered ? `${n}. ` : '- ';
      const nestedIndent = indent + ' '.repeat(marker.length);
      let content = itemInner;
      let nestedMarkdown = '';

      for (let nested = findList(content); nested; nested = findList(content)) {
        const nestedItems = listToMarkdown(nested.inner, nested.ordered, nested.startNumber, nestedIndent);

        if (nestedItems) nestedMarkdown += `\n${nestedItems}`;
        content = `${content.slice(0, nested.start)} ${content.slice(nested.end)}`;
      }

      if (!nestedMarkdown && isBlankHtml(content)) return [];

      n++;

      // list items are single-line in this serializer, so a block boundary degrades to a space
      const text = stripTags(content.replace(/(?:[ \t\n]*<\/?(?:p|div)\b[^>]*>)+[ \t\n]*/gi, ' ')).trim();

      return [`${indent}${marker}${text}${nestedMarkdown}`];
    })
    .join('\n');
};

type ParsedListItem = { level: number; ordered: boolean; number: number; text: string };

const LIST_ITEM_RE = /^(\s*)([-*+]|\d+\.)\s+(.*)$/;
const BLANK_LINES_RE = /\n(?:[ \t]*\n)+/;
const RAW_HTML_BLOCK_RE = /^<(p|h[1-6]|div)\b([^>]*)>([\s\S]*)<\/\1>$/i;
const RULE_IN_LIST_RE = /^((?:---|\*\*\*|___)[ \t]*)$/m;

const SETEXT_UNDERLINE_RE = /^ {0,3}(?:={3,}|-{3,})[ \t]*$/;
const NOT_A_SETEXT_TITLE_RE =
  /^\s*(?:$|>|(?:#{1,6}|[-*+]|\d+\.)\s|\u{E000}CODE|<(?:p|h[1-6]|div)\b|(?:---|\*\*\*|___)[ \t]*$)/iu;

const isTable = (lines: string[]) =>
  lines.length >= 2 && /\|/.test(lines[0] ?? '') && isTableSeparatorLine(lines[1] ?? '');

/** Splits a block at its setext headings (text underlined with `===` or `---`), each rewritten as a `#` line. */
const isolateSetextHeadings = (block: string): string[] => {
  const lines = block.trim().split('\n');

  if (isTable(lines) || !lines.some((line) => SETEXT_UNDERLINE_RE.test(line))) return [block];

  const blocks: string[] = [];
  let open: string[] = [];

  for (const line of lines) {
    if (SETEXT_UNDERLINE_RE.test(line) && open.length > 0 && !open.some((title) => NOT_A_SETEXT_TITLE_RE.test(title))) {
      const title = open
        .map((titleLine, i) => (i < open.length - 1 ? trimLineEnd(titleLine) : titleLine).trim())
        .join(' ');

      blocks.push(`${line.includes('=') ? '#' : '##'} ${title}`);
      open = [];
    } else {
      open.push(line);
    }
  }

  return [...blocks, open.join('\n')];
};

const isEmptyListMarker = (line: string, items: ParsedListItem[]) => {
  const marker = /^([-*+]|(\d+)\.)$/.exec(line);

  if (!marker) return false;

  const number = Number(marker[2] ?? 1);

  return number === 1 || items.some((item) => item.number === number - 1);
};

/** Nesting starts at two spaces under every marker, also under `1. `: older versions stored nested lists
 *  that way, so requiring the marker's width would flatten them. */
const parseListItems = (lines: string[]): ParsedListItem[] => {
  const items: ParsedListItem[] = [];
  const indents: number[] = [];

  for (const line of lines) {
    const match = LIST_ITEM_RE.exec(line);

    if (!match) {
      const item = items.at(-1);
      const text = line.trim();

      if (item && text && !isEmptyListMarker(text, items)) {
        item.text = `${trimLineEnd(item.text)} ${text}`.trimStart();
      }

      continue;
    }

    const indent = (match[1] ?? '').length;

    while (indents.length > 1 && indent < (indents.at(-1) ?? 0)) indents.pop();

    if (indents.length === 0 || indent >= (indents.at(-1) ?? 0) + 2) indents.push(indent);

    items.push({
      level: indents.length - 1,
      ordered: /\d/.test(match[2] ?? ''),
      number: Number.parseInt(match[2] ?? '', 10),
      text: match[3] ?? '',
    });
  }

  return items;
};

/** Builds nested `<ul>`/`<ol>` HTML from parsed list items starting at `start`, for one level. */
const buildListHtml = (list: ParsedListItem[], start: number, level: number): { html: string; next: number } => {
  const ordered = list[start]?.ordered ?? false;
  let items = '';
  let i = start;

  for (let line = list[i]; line?.level === level; line = list[i]) {
    let item = processInline(line.text);
    i++;

    const nested = list[i];

    if (nested && nested.level > level) {
      const built = buildListHtml(list, i, nested.level);
      item += built.html;
      i = built.next;
    }

    items += `<li>${item}</li>`;
  }

  const tag = ordered ? 'ol' : 'ul';

  const startNumber = ordered ? (list[start]?.number ?? 1) : 1;
  const startAttr = startNumber === 1 ? '' : ` start="${startNumber}"`;

  return { html: `<${tag}${startAttr}>${items}</${tag}>`, next: i };
};

const escapeMarkdownText = (text: string) =>
  text
    .replace(/[\\`[\]]/g, '\\$&')
    .replace(/(?<!\s)\*|\*(?!\s)/g, '\\*')
    .replace(/_+/g, (run, offset: number, whole: string) =>
      run.length === 1 && /[a-z0-9]/i.test(whole[offset - 1] ?? '') && /[a-z0-9]/i.test(whole[offset + 1] ?? '')
        ? run
        : run.replace(/_/g, '\\_'),
    )
    .replace(/(?<!\s)~|~(?!\s)/g, '\\~')
    .replace(/&lt;(?=\/?(?:u|a|p|h[1-6]|div)\b)/gi, '\\&lt;')
    .replace(/(^|\n)((?:[ \t]|&nbsp;)*)(?=[-+*#|:=]|&gt;|\d+\.)/g, '$1$2\u{E002}');

const escapeMarkdownAlt = (alt: string) => alt.replace(/[\\[\]]/g, '\\$&');

const escapeTextNodes = (html: string) => {
  let codeDepth = 0;

  return html.replace(/(<[^>]*>)|([^<]+)/g, (_, tag: string | undefined, text: string | undefined) => {
    if (tag) {
      const code = /^<(\/?)(?:pre|code)\b/i.exec(tag);

      if (code) codeDepth = Math.max(0, codeDepth + (code[1] ? -1 : 1));

      return tag;
    }

    return codeDepth > 0 ? (text ?? '') : escapeMarkdownText(text ?? '');
  });
};

const escapeLineStarts = (md: string) =>
  md
    .replace(
      /^([ \t]*(?:>[ \t]?)*)\u{E002}(?:([-+*])(?=[ \t]|$|--+[ \t]*$)|(=)(?===+[ \t]*$)|(#{1,6})(?=[ \t]|$)|([>|])|(\d+)\.(?=[ \t]|$)|(?=[-:| \t]*\|[-:| \t]*$)(?=.*-))/gmu,
      (_, prefix: string, bullet?: string, underline?: string, hashes?: string, marker?: string, digits?: string) =>
        digits !== undefined ? `${prefix}${digits}\\.` : `${prefix}\\${bullet ?? underline ?? hashes ?? marker ?? ''}`,
    )
    .replace(/\u{E002}/gu, '');

/**
 * Converts a markdown string to HTML.
 * Covers headings, bold, italic, strikethrough, inline code, fenced code blocks,
 * links, images, block quotes, unordered/ordered (and nested) lists, tables, horizontal rules, and paragraphs.
 * A backslash before a punctuation character keeps that character literal.
 * Text matching `options.verbatim` is emitted as plain text, untouched by any Markdown syntax:
 * `markdownToHtml('{{field:__x__}}', { verbatim: /\{\{[^}]+\}\}/ })` returns `<p>{{field:__x__}}</p>`.
 */
export const markdownToHtml = (markdown: string, options: { verbatim?: RegExp } = {}) => {
  if (!markdown) return '';

  let text = markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  const verbatims: string[] = [];
  const { verbatim } = options;

  if (verbatim) {
    const pattern = new RegExp(verbatim.source, verbatim.flags.includes('g') ? verbatim.flags : `${verbatim.flags}g`);

    text = text.replace(pattern, (match) =>
      match ? makePlaceholder('VERB', verbatims.push(escapeHtmlPreservingEntities(match)) - 1) : match,
    );
  }

  // Extract fenced code blocks before any other processing
  const codeBlocks: string[] = [];
  text = text.replace(/```(\w*)\n(?<!```[^\n]*```\w*\n)([\s\S]*?)```/g, (_, lang: string, code: string) => {
    const langAttr = lang ? ` class="language-${lang}"` : '';
    const idx = codeBlocks.push(`<pre><code${langAttr}>${escapeHtml(code.trim())}</code></pre>`) - 1;
    return makePlaceholder('CODE', idx);
  });

  // Markdown headings don't require blank lines around them, but blocks are
  // split on blank lines below. Isolate each heading line into its own block so
  // a heading directly followed by a list/paragraph isn't swallowed into it.
  text = text.replace(/^(#{1,6}\s+.+)$/gm, '\n\n$1\n\n');

  const html = text
    .split(/\n\n+/)
    .flatMap((block) => {
      const trimmed = block.trim();

      if (LIST_ITEM_RE.test(trimmed.split('\n', 1)[0] ?? '')) return block.split(RULE_IN_LIST_RE);

      return RAW_HTML_BLOCK_RE.test(trimmed) ? block : block.split(BLANK_LINES_RE);
    })
    .flatMap(isolateSetextHeadings)
    .map((block) => {
      const trimmed = block.trim();
      if (!trimmed) return '';

      if (isPlaceholder('CODE', trimmed)) return trimmed;

      // Aligned block: text-align has no Markdown form, so it round-trips as raw native HTML.
      // Rebuild it instead of passing it through verbatim: only the alignment survives on the tag
      // (no other attributes, e.g. event handlers) and the inner markup is reduced to the editor's
      // own inline vocabulary.
      const aligned = RAW_HTML_BLOCK_RE.exec(trimmed);
      const align = aligned ? alignOf(aligned[2] ?? '') : null;

      if (aligned && align) {
        const tag = (aligned[1] ?? 'p').toLowerCase();

        return `<${tag}${alignClass(BLOCK_ALIGNS.has(align) ? align : null)}>${sanitizeInlineHtml(aligned[3] ?? '')}</${tag}>`;
      }

      // Heading
      const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
      if (headingMatch?.[1] && headingMatch?.[2]) {
        const level = headingMatch[1].length;

        return `<h${level}>${processInline(headingMatch[2].trim())}</h${level}>`;
      }

      // Horizontal rule
      if (/^(---|\*\*\*|___)\s*$/.test(trimmed)) return '<hr>';

      // Table (GFM) - column alignment from the separator line lands as text-align on every cell
      const tableLines = trimmed.split('\n');
      if (isTable(tableLines)) {
        const aligns = parseSeparatorAligns(tableLines[1] ?? '');
        const headers = parseTableRow(tableLines[0] ?? '');
        const thead = `<thead><tr>${headers
          .map((h, i) => `<th${alignClass(aligns[i] ?? null)}>${processInline(h)}</th>`)
          .join('')}</tr></thead>`;
        const bodyRows = tableLines.slice(2);
        const tbody =
          bodyRows.length > 0
            ? `<tbody>${bodyRows
                .map(
                  (row) =>
                    `<tr>${parseTableRow(row)
                      .map((cell, i) => `<td${alignClass(aligns[i] ?? null)}>${processInline(cell)}</td>`)
                      .join('')}</tr>`,
                )
                .join('')}</tbody>`
            : '';

        return `<table>${thead}${tbody}</table>`;
      }

      // Blockquote - each line runs through the inline pass on its own (processInline escapes raw
      // HTML, so joining first would escape the <br> separators too), and a `>>` run nests
      if (/^>/.test(trimmed)) return buildBlockquoteHtml(trimmed.split('\n'));

      // List (unordered/ordered, with indentation-based nesting)
      if (/^([-*+]|\d+\.)\s/.test(trimmed)) {
        const items = parseListItems(trimmed.split('\n'));

        if (items.length > 0) return buildListHtml(items, 0, 0).html;
      }

      // Paragraph - every newline within a block becomes <br>, with or without a hard break's marker
      return `<p>${processLines(trimmed.split('\n'))}</p>`;
    })
    .filter(Boolean)
    .join('\n');

  return html
    .replace(placeholderRe('CODE'), (_, i) => codeBlocks[+i] ?? '')
    .replace(placeholderRe('VERB'), (match, i) => verbatims[+i] ?? match);
};

/**
 * Converts an HTML string to markdown.
 * Covers headings, bold, italic, strikethrough, inline code, fenced code blocks,
 * links, images, block quotes, unordered/ordered lists, tables, horizontal rules, and paragraphs.
 * Text that would read as Markdown is backslash-escaped (code and {@link MARKDOWN_VERBATIM_ATTR}
 * elements are left as is), and a link whose URL
 * fails {@link isSafeLinkUrl} keeps only its text.
 */
export const htmlToMarkdown = (html: string) => {
  if (!html) return '';

  const verbatims: string[] = [];
  let md = html.replace(VERBATIM_RE, (_, text: string) =>
    makePlaceholder('VERB', verbatims.push(unescapeHtml(text)) - 1),
  );

  // Aligned blocks: text-align has no Markdown form, so preserve them as HTML (their inner markup
  // stays HTML) and round-trip via a placeholder - extracted before the block passes below rewrite
  // them, restored after the final tag-strip.
  const alignedBlocks: string[] = [];
  md = md.replace(
    /<(p|h[1-6]|div)\b([^>]*\b(?:style="[^"]*text-align|class="[^"]*\bet-rte-align-)[^>]*)>([\s\S]*?)<\/\1>/gi,
    (block: string, tag: string, attrs: string, inner: string) => {
      const align = blockAlignOf(attrs);

      if (!align) return block.replace(/^<[a-z0-9]+\b[^>]*>/i, `<${tag}>`);

      const name = tag.toLowerCase();

      return makePlaceholder('ALIGN', alignedBlocks.push(`<${name}${alignClass(align)}>${inner}</${name}>`) - 1);
    },
  );

  md = escapeTextNodes(md);
  md = md.replace(/<(t[hd])\b[^>]*>[\s\S]*?<\/\1>/gi, (cell) => cell.replace(/\|/g, '\u{E003}'));

  // Code blocks - process before inline code
  md = md.replace(/<pre\b[^>]*>[\s\S]*?<\/pre>/gi, (block) => block.replace(/<br\b[^>]*>/gi, '\n'));
  md = md.replace(
    /<pre\b[^>]*><code\b[^>]*class="language-([^"]+)"[^>]*>([\s\S]*?)<\/code><\/pre>/gi,
    (_, lang: string, code: string) => `\n\`\`\`${lang}\n${maskedCodeBlock(code)}\n\`\`\`\n`,
  );
  md = md.replace(
    /<pre\b[^>]*><code\b[^>]*>([\s\S]*?)<\/code><\/pre>/gi,
    (_, code: string) => `\n\`\`\`\n${maskedCodeBlock(code)}\n\`\`\`\n`,
  );
  md = md.replace(
    /<pre\b[^>]*>([\s\S]*?)<\/pre>/gi,
    (_, code: string) => `\n\`\`\`\n${maskedCodeBlock(code)}\n\`\`\`\n`,
  );

  md = normalizeInlineTags(md);

  // Before the emphasis passes, or they would put `**` into the code
  md = md.replace(/(?:<code\b[^>]*>[\s\S]*?<\/code>)+/gi, (adjacent) => {
    const code = maskedCodeText(adjacent);

    if (code.includes('`')) return fencedInlineCode(code);

    return adjacent.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_, html: string) => {
      const single = maskedCodeText(html);

      return single && `\`${single}\``;
    });
  });

  // Headings - keep the inner markup so the inline passes below turn any nested
  // bold/italic/link/code into markdown; leftover tags are stripped at the end.
  for (let i = 6; i >= 1; i--) {
    md = md.replace(new RegExp(`<h${i}\\b[^>]*>([\\s\\S]*?)<\\/h${i}>`, 'gi'), (_, content: string) =>
      isBlankHtml(content) ? '\n' : `\n${'#'.repeat(i)} ${content.trim()}\n`,
    );
  }

  // Bold + italic (combined before individual). Boundary whitespace is hoisted out of the
  // delimiters (emphasize) - `<strong> x</strong>` must become ` **x**`, not the invalid `** x**`.
  md = md.replace(/<strong\b[^>]*><em\b[^>]*>((?:(?!<\/em>)[\s\S])*)<\/em><\/strong>/gi, (_, c: string) =>
    emphasize('***', c),
  );
  md = md.replace(/<em\b[^>]*><strong\b[^>]*>((?:(?!<\/strong>)[\s\S])*)<\/strong><\/em>/gi, (_, c: string) =>
    emphasize('***', c),
  );
  md = md.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _tag, c: string) => emphasize('**', c));
  md = md.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _tag, c: string) => emphasize('*', c));
  md = md.replace(/<(del|s|strike)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _tag, c: string) => emphasize('~~', c));

  // Links and images. A link with `target="_blank"` has no Markdown form, so it round-trips as raw
  // HTML (keeping only href + target + rel) via a placeholder - like underline below; ordinary links
  // become `[text](url)`.
  const newTabLinks: string[] = [];
  md = md.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_, attrs: string, inner: string) => {
    const href = /\bhref\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? '';

    if (!isSafeLinkUrl(href)) return inner;

    if (/\btarget\s*=\s*"_blank"/i.test(attrs) && href) {
      const anchor = `<a href="${href}" target="_blank" rel="noopener noreferrer">${inner}</a>`;

      return makePlaceholder('NTLINK', newTabLinks.push(anchor) - 1);
    }

    return href ? `[${inner}](${escapeUnbalancedParens(href)})` : inner;
  });
  md = md.replace(
    /<img\b[^>]+src="([^"]*)"[^>]*alt="([^"]*)"[^>]*\/?>/gi,
    (_, src: string, alt: string) => `![${escapeMarkdownAlt(alt)}](${escapeUnbalancedParens(src)})`,
  );
  md = md.replace(
    /<img\b[^>]+alt="([^"]*)"[^>]*src="([^"]*)"[^>]*\/?>/gi,
    (_, alt: string, src: string) => `![${escapeMarkdownAlt(alt)}](${escapeUnbalancedParens(src)})`,
  );
  md = md.replace(/<img\b[^>]+src="([^"]*)"[^>]*\/?>/gi, (_, src: string) => `![](${escapeUnbalancedParens(src)})`);

  // Underline has no Markdown form - preserve it as raw <u> so it round-trips. Extract it now (its
  // inner markup is already converted above) so the block passes below don't strip the tag; the
  // placeholder is restored after the final tag-strip.
  const underlines: string[] = [];
  md = md.replace(/<u\b[^>]*>([\s\S]*?)<\/u>/gi, (_, inner: string) =>
    makePlaceholder('U', underlines.push(inner) - 1),
  );

  // Block quotes - replace each top-level <blockquote> with its recursively-serialized Markdown, so
  // a quote inside a quote becomes `>>` (regex alone can't match balanced nesting).
  for (let quote = findBlockquote(md); quote; quote = findBlockquote(md)) {
    md = `${md.slice(0, quote.start)}\n${blockquoteToMarkdown(quote.inner, 0)}\n${md.slice(quote.end)}`;
  }

  // Lists - replace each top-level list with its recursively-serialized Markdown (handles nesting).
  for (let list = findList(md); list; list = findList(md)) {
    md = `${md.slice(0, list.start)}\n${listToMarkdown(list.inner, list.ordered, list.startNumber, '')}\n${md.slice(list.end)}`;
  }

  // Tables
  md = md.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_, tableContent: string) => {
    const extractCells = (row: string) =>
      [...row.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((m) => stripTags(m[1] ?? '').trim());

    // GFM alignment is per column, read from the header cells' text-align styles
    const extractAligns = (row: string): TableAlign[] =>
      [...row.matchAll(/<t[hd]\b([^>]*)>/gi)].map((m) => {
        const align = alignOf(m[1] ?? '');

        return align === 'left' || align === 'center' || align === 'right' ? align : null;
      });

    const theadMatch = tableContent.match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i);
    const firstTrMatch = tableContent.match(/<tr\b[^>]*>([\s\S]*?)<\/tr>/i);
    const headerRow = theadMatch?.[1] ?? firstTrMatch?.[1] ?? '';
    const headerCells = headerRow ? extractCells(headerRow) : [];

    if (headerCells.length === 0) return '';

    const aligns = extractAligns(headerRow);
    const separator = headerCells.map((_cell, i) => separatorFor(aligns[i] ?? null)).join(' | ');
    const bodySource = theadMatch
      ? tableContent.replace(theadMatch[0], '')
      : tableContent.replace(firstTrMatch?.[0] ?? '', '');

    const bodyRows = [...bodySource.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) =>
      extractCells(m[1] ?? '').join(' | '),
    );

    const lines = [`| ${headerCells.join(' | ')} |`, `| ${separator} |`, ...bodyRows.map((r) => `| ${r} |`)];
    return `\n${lines.join('\n')}\n`;
  });

  // Block elements - mark a <br> before the tag-strip removes it, so it round-trips
  md = md.replace(
    /<p\b[^>]*>([\s\S]*?)<\/p>/gi,
    (_, content: string) => `\n${trimBreaks(stripTags(content.replace(/<br\s*\/?>/gi, `${HARD_BREAK}\n`)))}\n`,
  );
  // A <div> boundary acts as a paragraph boundary - clipboard HTML commonly uses divs as
  // paragraphs, and silently stripping them would merge adjacent blocks into one.
  md = md.replace(/<\/div\s*>/gi, '\n\n').replace(/<div\b[^>]*>/gi, '\n\n');
  md = md.replace(/<br\s*\/?>/gi, `${HARD_BREAK}\n`);
  md = md.replace(/<hr\s*\/?>/gi, '\n\n---\n\n');

  md = unescapeHtml(stripTags(md)).replace(placeholderRe('U'), (_, i) => `<u>${underlines[+i] ?? ''}</u>`);
  // new-tab links survive the tag-strip as raw HTML (restored after it, like underline)
  md = md.replace(placeholderRe('NTLINK'), (_, i) => newTabLinks[+i] ?? '');
  // aligned blocks are block-level, so pad with blank lines before collapsing so they survive as
  // their own Markdown block
  md = md.replace(placeholderRe('ALIGN'), (_, i) => `\n\n${alignedBlocks[+i] ?? ''}\n\n`);

  return unmaskCode(
    escapeLineStarts(
      writeHardBreaks(md)
        .replace(/\n{3,}/g, '\n\n')
        .trim(),
    ),
  )
    .replace(/\u{E003}/gu, '\\|')
    .replace(placeholderRe('VERB'), (_, i) => verbatims[+i] ?? '');
};
