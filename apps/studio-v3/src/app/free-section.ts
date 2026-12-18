export type FreeTag = (typeof FREE_TAGS)[number];

export type FreeNode =
  | { kind: 'text'; text: string }
  | { kind: 'element'; tag: FreeTag; className: string; label: string; children: FreeNode[] }
  | { kind: 'part'; ref: string; className: string; children: FreeNode[] }
  | { kind: 'logo'; className: string }
  | { kind: 'icon'; name: string; className: string }
  | { kind: 'media'; media: 'image' | 'video'; label: string; className: string };

export const FREE_TAGS = [
  'div',
  'section',
  'header',
  'footer',
  'nav',
  'main',
  'article',
  'aside',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'p',
  'span',
  'strong',
  'em',
  'small',
  'figure',
  'figcaption',
  'blockquote',
  'time',
  'a',
  'br',
  'hr',
] as const;

const VOID_TAGS = new Set(['br', 'hr', 'studio-logo', 'studio-icon', 'studio-media']);

const HINTS: Record<string, string> = {
  button: 'ein Button ist <studio-part ref="…">',
  img: 'ein Bild ist <studio-media kind="image" label="…">',
  video: 'ein Video ist <studio-media kind="video" label="…">',
  svg: 'ein Icon ist <studio-icon name="…">',
  style: 'CSS gehört in "css"',
};

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

const decoded = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? whole;
    const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);

    return Number.isSafeInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/y;

type Open = { name: string; attributes: Map<string, string>; children: FreeNode[] };

const attributesOf = (source: string, tag: string) => {
  const attributes = new Map<string, string>();
  let at = 0;
  for (;;) {
    while (at < source.length && /[\s/]/.test(source[at] ?? '')) at++;
    if (at >= source.length) return attributes;
    ATTRIBUTE.lastIndex = at;
    const match = ATTRIBUTE.exec(source);
    if (!match) throw new Error(`<${tag}>: Attribut nicht lesbar`);
    const name = (match[1] ?? '').toLowerCase();
    const value = decoded(match[2] ?? match[3] ?? match[4] ?? '');
    if (name.startsWith('on')) throw new Error(`<${tag}>: Ereignis-Attribut "${name}" ist nicht erlaubt`);
    if (name === 'style') throw new Error(`<${tag}>: "style" ist nicht erlaubt, CSS gehört in "css"`);
    if (['src', 'srcset', 'href', 'action', 'formaction', 'poster', 'xlink:href', 'data'].includes(name)) {
      if (!(name === 'href' && tag === 'a' && value === '#')) {
        throw new Error(`<${tag}>: Adresse "${name}" ist nicht erlaubt, Bilder und Videos kommen über <studio-media>`);
      }
    }
    attributes.set(name, value);
    at = ATTRIBUTE.lastIndex;
  }
};

const ALLOWED_ATTRIBUTES: Record<string, string[]> = {
  'studio-part': ['ref', 'class'],
  'studio-logo': ['class'],
  'studio-icon': ['name', 'class'],
  'studio-media': ['kind', 'label', 'class'],
};

const required = (open: Open, name: string) => {
  const value = open.attributes.get(name)?.trim();
  if (!value) throw new Error(`<${open.name}> braucht "${name}"`);

  return value;
};

const nodeOf = (open: Open): FreeNode => {
  const allowed = ALLOWED_ATTRIBUTES[open.name] ?? ['class', 'aria-label', 'datetime', 'href'];
  for (const name of open.attributes.keys()) {
    if (!allowed.includes(name)) throw new Error(`<${open.name}>: Attribut "${name}" ist nicht erlaubt`);
  }
  const className = open.attributes.get('class')?.trim() ?? '';
  if (open.name === 'studio-part') {
    return { kind: 'part', ref: required(open, 'ref'), className, children: open.children };
  }
  if (open.name === 'studio-logo') return { kind: 'logo', className };
  if (open.name === 'studio-icon') return { kind: 'icon', name: required(open, 'name'), className };
  if (open.name === 'studio-media') {
    const media = required(open, 'kind');
    if (media !== 'image' && media !== 'video') throw new Error('<studio-media>: "kind" ist image oder video');

    return { kind: 'media', media, label: open.attributes.get('label')?.trim() ?? '', className };
  }

  return {
    kind: 'element',
    tag: open.name as FreeTag,
    className,
    label: open.attributes.get('aria-label') ?? '',
    children: open.children,
  };
};

const checkedTag = (name: string) => {
  if ((FREE_TAGS as readonly string[]).includes(name) || name in ALLOWED_ATTRIBUTES) return name;
  const hint = HINTS[name];
  throw new Error(`<${name}> ist nicht erlaubt${hint ? `: ${hint}` : ''}`);
};

const textNodeOf = (raw: string): FreeNode | null => {
  if (raw.trim() === '' && raw.includes('\n')) return null;
  const text = decoded(raw.replace(/\s+/g, ' '));

  return text === '' ? null : { kind: 'text', text };
};

/** Parses a free section's markup into the tree Studio renders; throws on a refused tag, attribute or address. */
export const freeTreeOf = (html: string): FreeNode[] => {
  const root: Open = { name: '#root', attributes: new Map(), children: [] };
  const stack: Open[] = [root];
  const top = () => stack[stack.length - 1] as Open;
  let at = 0;
  while (at < html.length) {
    const lt = html.indexOf('<', at);
    if (lt === -1 || lt > at) {
      const text = textNodeOf(html.slice(at, lt === -1 ? html.length : lt));
      if (text) top().children.push(text);
      if (lt === -1) break;
    }
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      if (end === -1) throw new Error('Kommentar ohne Ende');
      at = end + 3;
      continue;
    }
    const gt = html.indexOf('>', lt);
    if (gt === -1) throw new Error('Tag ohne ">"');
    const inner = html.slice(lt + 1, gt);
    at = gt + 1;
    if (inner.startsWith('/')) {
      const name = inner.slice(1).trim().toLowerCase();
      if (VOID_TAGS.has(name)) continue;
      const open = top();
      if (open.name !== name) throw new Error(`</${name}> schließt nichts, offen ist <${open.name}>`);
      stack.pop();
      top().children.push(nodeOf(open));
      continue;
    }
    const nameMatch = /^([a-zA-Z][a-zA-Z0-9-]*)/.exec(inner);
    if (!nameMatch) throw new Error(`"<${inner.slice(0, 20)}" ist kein erlaubtes Tag`);
    const name = checkedTag((nameMatch[1] ?? '').toLowerCase());
    const open: Open = { name, attributes: attributesOf(inner.slice(name.length), name), children: [] };
    if (VOID_TAGS.has(name) || inner.trimEnd().endsWith('/')) top().children.push(nodeOf(open));
    else stack.push(open);
  }
  if (stack.length > 1) throw new Error(`<${top().name}> ist nicht geschlossen`);

  return root.children;
};

/** The part refs (one count per rendered occurrence, nested parts counted on their own) and icon names a tree uses. */
export const freeRefsOf = (nodes: readonly FreeNode[]) => {
  const parts: Record<string, number> = {};
  const icons: string[] = [];
  const visit = (node: FreeNode) => {
    if (node.kind === 'part') parts[node.ref] = (parts[node.ref] ?? 0) + 1;
    if (node.kind === 'icon' && !icons.includes(node.name)) icons.push(node.name);
    if (node.kind === 'part' || node.kind === 'element') node.children.forEach(visit);
  };
  nodes.forEach(visit);

  return { parts, icons };
};

const ALLOWED_AT_RULES = ['media', 'container', 'supports'];

/** The section CSS nested under `scope`, so it styles only that section instance; throws on a refused at-rule, address or unbalanced brace. */
export const scopedCssOf = (css: string, scope: string) => {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  if (source.includes('\\')) throw new Error('CSS: "\\" ist nicht erlaubt');
  if (/url\s*\(|image-set\s*\(|expression\s*\(|javascript:|-moz-binding|behavior\s*:/i.test(source)) {
    throw new Error('CSS: Adressen (url, image-set) sind nicht erlaubt, Medien kommen über <studio-media>');
  }
  for (const [, name] of source.matchAll(/@([a-z-]+)/gi)) {
    if (!ALLOWED_AT_RULES.includes((name ?? '').toLowerCase())) {
      throw new Error(
        `CSS: @${name} ist nicht erlaubt, erlaubt sind ${ALLOWED_AT_RULES.map((n) => `@${n}`).join(', ')}`,
      );
    }
  }
  let depth = 0;
  let quote: string | null = null;
  for (const char of source) {
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '{') depth++;
    else if (char === '}' && --depth < 0) throw new Error('CSS: "}" ohne öffnende Klammer');
  }
  if (quote || depth !== 0) throw new Error('CSS: Klammern oder Anführungszeichen sind nicht geschlossen');

  return `${scope} {\n${source}\n}`;
};
