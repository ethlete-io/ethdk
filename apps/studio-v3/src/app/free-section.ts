export type FreeTag = (typeof FREE_TAGS)[number];

export type FreeNode =
  | { kind: 'text'; text: string }
  | {
      kind: 'element';
      tag: FreeTag;
      className: string;
      label: string;
      href?: string;
      datetime?: string;
      role?: string;
      only?: 'phone' | 'desktop';
      children: FreeNode[];
    }
  | { kind: 'role'; roleKey: string; tag: FreeTag; className: string; label: string; children: FreeNode[] }
  | { kind: 'part'; ref: string; className: string; only?: 'phone' | 'desktop'; children: FreeNode[] }
  | { kind: 'raw'; tag: string; namespace: 'svg' | 'math' | null; attributes: [string, string][]; children: FreeNode[] }
  | { kind: 'logo'; className: string; only?: 'phone' | 'desktop' }
  | { kind: 'icon'; name: string; className: string; only?: 'phone' | 'desktop' }
  | {
      kind: 'repeat';
      set: string;
      by?: string;
      className: string;
      only?: 'phone' | 'desktop';
      children: FreeNode[];
      rows?: number;
    }
  | { kind: 'row'; value: string; children: FreeNode[] }
  | { kind: 'field'; name: string }
  | {
      kind: 'media';
      media: 'image' | 'video';
      label: string;
      className: string;
      only?: 'phone' | 'desktop';
      asset?: string;
      field?: string;
      purpose?: string;
      aspect?: string;
      fit?: 'contain';
    };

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

const VOID_TAGS = new Set(['br', 'hr', 'studio-logo', 'studio-icon', 'studio-media', 'studio-field']);

const HINTS: Record<string, string> = {
  button: 'ein Button ist <studio-part ref="…">',
  template: 'eine Liste aus Serverdaten ist <studio-repeat set="…">',
  img: 'ein Bild ist <studio-media kind="image" asset="…" purpose="…" aspect="2:3" label="…">',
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

const YEAR = '\\d{4,}';
const MONTH = '(?:0[1-9]|1[0-2])';
const DAY = '(?:0[1-9]|[12]\\d|3[01])';
const DATE = `${YEAR}-${MONTH}-${DAY}`;
const TIME = '(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d+)?)?';
const ZONE = '(?:Z|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)';
const DATETIME_FORMS = [
  YEAR,
  `${YEAR}-${MONTH}`,
  `${MONTH}-${DAY}`,
  `${YEAR}-W(?:0[1-9]|[1-4]\\d|5[0-3])`,
  TIME,
  `${DATE}[T ]${TIME}${ZONE}?`,
  `${DATE}${ZONE}?`,
  'P(?=\\d|T\\d)(?:\\d+[WD])*(?:T(?=\\d)(?:\\d+H)?(?:\\d+M)?(?:\\d+(?:\\.\\d+)?S)?)?',
  '(?:\\d+(?:\\.\\d+)?[wdhms] ?)+',
];
const DATETIME = new RegExp(`^(?:${DATETIME_FORMS.join('|')})$`);

/** The attributes every plain element of `FREE_TAGS` takes. */
export const PLAIN_ATTRIBUTES = [
  'class',
  'aria-label',
  'aria-current',
  'data-page',
  'datetime',
  'href',
  'studio-role',
  'data-only',
];

/** The attributes each Studio element takes. */
export const ALLOWED_ATTRIBUTES: Record<string, string[]> = Object.fromEntries(
  Object.entries({
    'studio-part': ['ref', 'class', 'data-page', 'aria-current'],
    'studio-logo': ['class'],
    'studio-icon': ['name', 'class'],
    'studio-media': ['kind', 'label', 'class', 'asset', 'field', 'purpose', 'aspect', 'fit'],
    'studio-repeat': ['set', 'by', 'class'],
    'studio-field': ['name'],
  }).map(([tag, names]) => [tag, [...names, 'data-only']]),
);

const onlyOf = (open: Open): { only?: 'phone' | 'desktop' } => {
  const only = open.attributes.get('data-only');
  if (only === undefined) return {};
  if (only !== 'phone' && only !== 'desktop')
    throw new Error(`<${open.name}>: data-only "${only}" gibt es nicht: nur "phone" oder "desktop"`);

  return { only };
};

const required = (open: Open, name: string) => {
  const value = open.attributes.get(name)?.trim();
  if (!value) throw new Error(`<${open.name}> braucht "${name}"`);

  return value;
};

const ASSET_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

const ASPECT = /^([1-9]\d?):([1-9]\d?)$/u;

const imageSourceOf = (open: Open): { asset: string } | { field: string } => {
  if (!open.attributes.has('field')) {
    const asset = required(open, 'asset');
    if (!ASSET_ID.test(asset)) throw new Error(`<studio-media>: asset "${asset}" ist keine id (a-z, 0-9, -)`);

    return { asset };
  }
  if (open.attributes.has('asset')) throw new Error('<studio-media>: ein Bild hat "asset" oder "field", nicht beides');
  const field = required(open, 'field');
  if (!FIELD_NAME.test(field)) throw new Error(`<studio-media>: field "${field}" ist kein Feldname (a-z, A-Z, 0-9)`);

  return { field };
};

const imageAssetOf = (open: Open) => {
  const source = imageSourceOf(open);
  const purpose = required(open, 'purpose');
  const aspect = required(open, 'aspect');
  if (!ASPECT.test(aspect)) throw new Error(`<studio-media>: aspect "${aspect}" ist kein Seitenverhältnis wie 2:3`);
  const fit = open.attributes.get('fit')?.trim();
  if (fit === undefined || fit === 'cover') return { ...source, purpose, aspect };
  if (fit !== 'contain')
    throw new Error(
      `<studio-media>: fit "${fit}" gibt es nicht; "contain" zeigt ein Bild ganz (Titel-Art, Logo), ohne fit füllt es den Rahmen`,
    );

  return { ...source, purpose, aspect, fit: 'contain' as const };
};

/** Whether `value` can be the asset id of an image (a-z, 0-9, -). */
export const isAssetId = (value: string) => ASSET_ID.test(value);

/** The CSS `aspect-ratio` of an `aspect` such as `2:3`, null for none. */
export const aspectRatioOf = (aspect: string | undefined) => {
  const match = ASPECT.exec(aspect ?? '');

  return match ? `${match[1]} / ${match[2]}` : null;
};

/** The hue (0-359) Studio paints the placeholder of `id` in: the same id always gets the same hue. */
export const placeholderHueOf = (id: string) => {
  let hash = 0x811c9dc5;
  for (const char of id) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01000193);

  return Math.floor((((hash >>> 0) * 0.618033988749895) % 1) * 360);
};

/** The inline style of a placeholder for `id`: a gradient in its own hue, so colour and material can be judged without the real file. */
export const placeholderStyleOf = (id: string): Record<string, string> => {
  const hue = placeholderHueOf(id);

  return {
    'background-image': `linear-gradient(145deg, oklch(0.74 0.15 ${hue}), oklch(0.46 0.16 ${(hue + 40) % 360}))`,
  };
};

const FIELD_NAME = /^[A-Za-z][A-Za-z0-9]*$/u;

const STUDIO_ROLE = /^[a-z][a-z-]*$/u;

/** The child nodes of `node`; empty for a node that holds none. */
export const childrenOf = (node: FreeNode): FreeNode[] =>
  node.kind === 'part' ||
  node.kind === 'element' ||
  node.kind === 'raw' ||
  node.kind === 'role' ||
  node.kind === 'repeat' ||
  node.kind === 'row'
    ? node.children
    : [];

type FreeLink = Extract<FreeNode, { kind: 'element' | 'raw' }>;

const isLink = (node: FreeNode): node is FreeLink =>
  (node.kind === 'element' || node.kind === 'raw') && node.tag === 'a';

const holdsLink = (node: FreeNode): boolean =>
  isLink(node) || (node.kind !== 'part' && childrenOf(node).some(holdsLink));

/** The `href` of a link node, `#` when it has none. */
export const linkHrefOf = (node: FreeNode) =>
  (node.kind === 'element'
    ? node.href
    : node.kind === 'raw'
      ? node.attributes.find(([name]) => name === 'href')?.[1]
      : undefined) ?? '#';

/** A trigger part's children split into the label of its button (text, icons) and its links, each `<a>` one entry, also inside a `studio-repeat` or a list. */
export const triggerChildrenOf = (children: readonly FreeNode[]): { label: FreeNode[]; links: FreeLink[] } => {
  const label: FreeNode[] = [];
  const links: FreeLink[] = [];
  const walk = (list: readonly FreeNode[], top: boolean) => {
    for (const child of list) {
      if (isLink(child)) links.push(child);
      else if (holdsLink(child)) walk(childrenOf(child), false);
      else if (top && !(child.kind === 'text' && !child.text.trim())) label.push(child);
    }
  };
  walk(children, true);

  return { label, links };
};

/** The errors of every trigger part of `nodes` that holds no link to open; `kindOf` gives the kind of a ref that is a trigger part, else `undefined`. */
export const partChildErrorsOf = (nodes: readonly FreeNode[], kindOf: (ref: string) => string | undefined): string[] =>
  nodes.flatMap((node) => {
    const kind = node.kind === 'part' ? kindOf(node.ref) : undefined;
    const own =
      node.kind === 'part' && kind && !triggerChildrenOf(node.children).links.length
        ? [
            `Teil "${node.ref}": ${kind} öffnet seine Links, braucht also mindestens einen Link <a href="…"> als Kind (auch in einem <studio-repeat>); der übrige Inhalt ist die Beschriftung des Knopfs`,
          ]
        : [];

    return [...own, ...partChildErrorsOf(childrenOf(node), kindOf)];
  });

const fieldsIn = (nodes: readonly FreeNode[]): string[] =>
  nodes.flatMap((node) => (node.kind === 'field' ? [node.name] : fieldsIn(childrenOf(node))));

const nodeOf = (open: Open): FreeNode => {
  const allowed = ALLOWED_ATTRIBUTES[open.name] ?? PLAIN_ATTRIBUTES;
  for (const name of open.attributes.keys()) {
    if (!allowed.includes(name)) throw new Error(`<${open.name}>: Attribut "${name}" ist nicht erlaubt`);
  }
  const className = open.attributes.get('class')?.trim() ?? '';
  if (open.name === 'studio-part') {
    return { kind: 'part', ref: required(open, 'ref'), className, ...onlyOf(open), children: open.children };
  }
  if (open.name === 'studio-logo') return { kind: 'logo', className, ...onlyOf(open) };
  if (open.name === 'studio-icon') return { kind: 'icon', name: required(open, 'name'), className, ...onlyOf(open) };
  if (open.name === 'studio-repeat') {
    const set = required(open, 'set');
    if (!ASSET_ID.test(set)) throw new Error(`<studio-repeat>: set "${set}" ist keine id (a-z, 0-9, -)`);
    if (!fieldsIn(open.children).length)
      throw new Error(`<studio-repeat set="${set}"> braucht mindestens ein <studio-field>`);

    const by = open.attributes.get('by')?.trim();
    if (by !== undefined && !FIELD_NAME.test(by))
      throw new Error(`<studio-repeat>: by "${by}" ist kein Feldname (a-z, A-Z, 0-9)`);

    return { kind: 'repeat', set, ...(by ? { by } : {}), className, ...onlyOf(open), children: open.children };
  }
  if (open.name === 'studio-field') {
    const name = required(open, 'name');
    if (!FIELD_NAME.test(name)) throw new Error(`<studio-field>: name "${name}" ist kein Feldname (a-z, A-Z, 0-9)`);

    onlyOf(open);

    return { kind: 'field', name };
  }
  if (open.name === 'studio-media') {
    const media = required(open, 'kind');
    if (media !== 'image' && media !== 'video') throw new Error('<studio-media>: "kind" ist image oder video');

    const label = open.attributes.get('label')?.trim() ?? '';
    const only = onlyOf(open);
    if (media === 'video') {
      for (const name of ['asset', 'field', 'fit']) {
        if (open.attributes.has(name)) throw new Error(`<studio-media>: "${name}" gibt es nur bei kind="image"`);
      }

      const aspect = open.attributes.get('aspect')?.trim();
      if (aspect === undefined) return { kind: 'media', media, label, className, ...only };
      if (!ASPECT.test(aspect))
        throw new Error(`<studio-media>: aspect "${aspect}" ist kein Seitenverhältnis wie 16:9`);

      return { kind: 'media', media, label, className, ...only, aspect };
    }
    if (!open.attributes.has('asset') && !open.attributes.has('field')) {
      throw new Error(
        '<studio-media>: ein Bild braucht "asset", "purpose" und "aspect", z. B. asset="poster-a" purpose="Poster" aspect="2:3"; in einem <studio-repeat> field="<Bildfeld>" statt "asset"',
      );
    }

    return { kind: 'media', media, label, className, ...only, ...imageAssetOf(open) };
  }

  const only = onlyOf(open);
  const href = open.attributes.get('href');
  const datetime = open.attributes.get('datetime');
  const role = open.attributes.get('studio-role')?.trim();
  if (role !== undefined && !STUDIO_ROLE.test(role))
    throw new Error(`<${open.name}>: studio-role "${role}" ist kein Rollenname (a-z, -)`);
  if (datetime !== undefined && open.name !== 'time') throw new Error(`<${open.name}>: "datetime" gehört an <time>`);
  if (datetime !== undefined && !DATETIME.test(datetime.trim())) {
    throw new Error(
      `<time>: datetime "${datetime}" ist kein Datum oder keine Uhrzeit (2026-01-10 oder 2026-01-10T18:30)`,
    );
  }

  return {
    kind: 'element',
    tag: open.name as FreeTag,
    className,
    label: open.attributes.get('aria-label') ?? '',
    ...only,
    ...(href === undefined ? {} : { href }),
    ...(datetime === undefined ? {} : { datetime: datetime.trim() }),
    ...(role === undefined ? {} : { role }),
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
  checkedRepeats(root.children, false);
  checkedRoles(root.children, false);

  return root.children;
};

const checkedRoles = (nodes: readonly FreeNode[], inPart: boolean) => {
  for (const node of nodes) {
    if (node.kind === 'element' && node.role && !inPart) {
      throw new Error(`<${node.tag} studio-role="${node.role}"> steht nur in einem <studio-part>`);
    }
    checkedRoles(childrenOf(node), inPart || node.kind === 'part');
  }
};

const checkedRepeats = (nodes: readonly FreeNode[], inRepeat: boolean) => {
  for (const node of nodes) {
    if (node.kind === 'field' && !inRepeat) {
      throw new Error(`<studio-field name="${node.name}"> steht nur in einem <studio-repeat>`);
    }
    if (node.kind === 'media' && node.field && !inRepeat) {
      throw new Error(`<studio-media field="${node.field}"> steht nur in einem <studio-repeat>`);
    }
    if (node.kind === 'repeat' && inRepeat)
      throw new Error('<studio-repeat> darf nicht in einem <studio-repeat> stehen');
    checkedRepeats(childrenOf(node), inRepeat || node.kind === 'repeat');
  }
};

/** The row count of a data set as text: `1 Zeile`, `4 Zeilen`. */
export const rowCountLabelOf = (count: number) => `${count} ${count === 1 ? 'Zeile' : 'Zeilen'}`;

export type FreeDataUse = { set: string; fields: string[]; imageFields: string[] };

const imageFieldsIn = (nodes: readonly FreeNode[]): string[] =>
  nodes.flatMap((node) => (node.kind === 'media' && node.field ? [node.field] : imageFieldsIn(childrenOf(node))));

/** The data sets a tree repeats over, in document order, one entry per `studio-repeat` with the field names it reads; `imageFields` are those a `studio-media field` reads as a row's image id. */
export const freeDataUsesOf = (nodes: readonly FreeNode[]): FreeDataUse[] =>
  nodes.flatMap((node): FreeDataUse[] => {
    if (node.kind !== 'repeat') return freeDataUsesOf(childrenOf(node));
    const imageFields = [...new Set(imageFieldsIn(node.children))];

    return [
      {
        set: node.set,
        fields: [...new Set([...fieldsIn(node.children), ...(node.by ? [node.by] : []), ...imageFields])],
        imageFields,
      },
    ];
  });

export type FreeDataRows = Readonly<Record<string, readonly Readonly<Record<string, string>>[]>>;

/** `nodes` with each `studio-repeat` holding its children once per row of its data set, every `studio-field` replaced by the row's text and every `studio-media field` given the row's image id as `asset`; a set without rows repeats nothing. A repeat with `by` wraps each row in a `row` node carrying that field's text. */
export const withDataRowsOf = (nodes: readonly FreeNode[], data: FreeDataRows): FreeNode[] => {
  const filled = (children: readonly FreeNode[], row: Readonly<Record<string, string>>): FreeNode[] =>
    children.map((node): FreeNode => {
      if (node.kind === 'field') return { kind: 'text', text: row[node.name] ?? '' };
      if (node.kind === 'media' && node.field) {
        const { field, ...media } = node;
        const asset = row[field]?.trim() ?? '';

        return ASSET_ID.test(asset) ? { ...media, asset } : media;
      }
      if (node.kind === 'part' || node.kind === 'element' || node.kind === 'raw')
        return { ...node, children: filled(node.children, row) };

      return node;
    });
  const rowOf = (node: Extract<FreeNode, { kind: 'repeat' }>, row: Readonly<Record<string, string>>): FreeNode[] => {
    const children = filled(node.children, row);

    return node.by ? [{ kind: 'row', value: row[node.by] ?? '', children }] : children;
  };
  const walk = (node: FreeNode): FreeNode => {
    if (node.kind === 'repeat') {
      const rows = Object.hasOwn(data, node.set) ? (data[node.set] ?? []) : [];

      return { ...node, rows: rows.length, children: rows.flatMap((row) => rowOf(node, row)) };
    }
    if (node.kind === 'part' || node.kind === 'element' || node.kind === 'raw')
      return { ...node, children: node.children.map(walk) };

    return node;
  };

  return nodes.map(walk);
};

/** The part refs (one count per rendered occurrence, nested parts counted on their own) and icon names a tree uses. With `data`, a `studio-repeat` counts once per row of its set; without it, or for a set it lacks, once. */
export const freeRefsOf = (nodes: readonly FreeNode[], data?: FreeDataRows) => {
  const parts = new Map<string, number>();
  const icons: string[] = [];
  const visit = (node: FreeNode, times: number) => {
    if (node.kind === 'part') parts.set(node.ref, (parts.get(node.ref) ?? 0) + times);
    if (node.kind === 'icon' && !icons.includes(node.name)) icons.push(node.name);
    const inner = node.kind === 'repeat' ? times * (data?.[node.set]?.length ?? 1) : times;
    childrenOf(node).forEach((child) => visit(child, inner));
  };
  nodes.forEach((node) => visit(node, 1));

  return { parts: Object.fromEntries(parts), icons };
};

export type FreeImage = { asset: string; purpose: string; aspect: string; label: string; fit?: 'contain' };

/** The images with an `asset` id a tree uses, in document order, one entry per use; a `studio-media field` has its id only once `withDataRowsOf` filled in its rows. */
export const freeImagesOf = (nodes: readonly FreeNode[]): FreeImage[] =>
  nodes.flatMap((node): FreeImage[] => {
    if (node.kind === 'media' && node.asset && node.purpose && node.aspect) {
      return [
        {
          asset: node.asset,
          purpose: node.purpose,
          aspect: node.aspect,
          label: node.label,
          ...(node.fit ? { fit: node.fit } : {}),
        },
      ];
    }

    return freeImagesOf(childrenOf(node));
  });

/** The first `studio-part` node with `ref` in document order, nested parts included; null when there is none. */
export const firstPartOf = (nodes: readonly FreeNode[], ref: string): Extract<FreeNode, { kind: 'part' }> | null => {
  for (const node of nodes) {
    if (node.kind === 'part' && node.ref === ref) return node;
    const found = firstPartOf(childrenOf(node), ref);
    if (found) return found;
  }

  return null;
};

/** The CSS at-rules a section may use. */
export const ALLOWED_AT_RULES = ['media', 'container', 'supports'];

export type FreeHeading = { font: string | null; weight: number | null };

const SAFE_FONT_STACK = /^[\w\s"',.-]+$/;

const headingRuleOf = ({ font, weight }: FreeHeading) => {
  const declarations = [
    font && SAFE_FONT_STACK.test(font) ? `font-family: ${font};` : '',
    weight !== null && Number.isFinite(weight) ? `font-weight: ${weight};` : '',
  ].filter(Boolean);

  return declarations.length ? `:where(h1, h2, h3, h4) { ${declarations.join(' ')} }\n` : '';
};

const OUTWARD_SELECTOR =
  'CSS: ein Selektor darf nicht mit + oder ~ beginnen und kein & enthalten, er würde den Abschnitt verlassen';

const checkedPrelude = (prelude: string) => {
  const selectors: string[] = [];
  let parens = 0;
  let brackets = 0;
  let quote: string | null = null;
  let from = 0;
  let nesting = false;
  for (let at = 0; at < prelude.length; at++) {
    const char = prelude[at];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '[') brackets++;
    else if (char === ']') brackets--;
    else if (brackets > 0) continue;
    else if (char === '(') parens++;
    else if (char === ')') parens--;
    else if (char === '&') nesting = true;
    else if (char === ',' && parens === 0) {
      selectors.push(prelude.slice(from, at));
      from = at + 1;
    }
  }
  selectors.push(prelude.slice(from));
  if (nesting || selectors.some((selector) => /^[+~]/.test(selector.trim()))) throw new Error(OUTWARD_SELECTOR);
};

/** The section CSS nested under `scope`, so it styles only that section instance; throws on a refused at-rule, address, outward selector or unbalanced brace. `heading` sets the product heading font on h1 to h4 below the section's own rules. */
export const scopedCssOf = (css: string, { scope, heading }: { scope: string; heading?: FreeHeading }) => {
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
  const scopes: boolean[] = [true];
  let quote: string | null = null;
  let preludeFrom = 0;
  for (let at = 0; at < source.length; at++) {
    const char = source[at] as string;
    if (quote) {
      if (char === quote || char === '\n' || char === '\r' || char === '\f') quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '{') {
      const prelude = source.slice(preludeFrom, at).trim();
      const isAtRule = prelude.startsWith('@');
      const inScope = scopes[scopes.length - 1] === true;
      if (inScope && !isAtRule) checkedPrelude(prelude);
      scopes.push(inScope && isAtRule);
      preludeFrom = at + 1;
    } else if (char === '}') {
      scopes.pop();
      if (scopes.length === 0) throw new Error('CSS: "}" ohne öffnende Klammer');
      preludeFrom = at + 1;
    } else if (char === ';') preludeFrom = at + 1;
  }
  if (quote || scopes.length !== 1) throw new Error('CSS: Klammern oder Anführungszeichen sind nicht geschlossen');

  return `${scope} {\n${headingRuleOf(heading ?? { font: null, weight: null })}${source}\n}`;
};

const PART_STYLE = /^--et-[a-z0-9-]+$/u;

/** The `--et-*` entries of a part's appearance: the SDK variables its host gets as inline style. */
export const partStyleOf = (appearance: Record<string, string>) =>
  Object.fromEntries(Object.entries(appearance).filter(([key]) => PART_STYLE.test(key)));

/** `nodes` with the icons inside each part swapped for the part's `icon` appearance (`none` drops them); nested parts follow their own record. */
export const withPartIconsOf = (
  nodes: readonly FreeNode[],
  iconOf: (ref: string) => string | undefined,
): FreeNode[] => {
  const swap = (children: readonly FreeNode[], icon: string): FreeNode[] =>
    children.flatMap((node): FreeNode[] => {
      if (node.kind === 'icon') return icon === 'none' ? [] : [{ ...node, name: icon }];
      if (node.kind === 'element' || node.kind === 'raw' || node.kind === 'repeat' || node.kind === 'row')
        return [{ ...node, children: swap(node.children, icon) }];

      return [walk(node)];
    });
  const walk = (node: FreeNode): FreeNode => {
    if (node.kind === 'element' || node.kind === 'raw' || node.kind === 'repeat' || node.kind === 'row')
      return { ...node, children: node.children.map(walk) };
    if (node.kind !== 'part') return node;
    const icon = iconOf(node.ref);

    return { ...node, children: icon ? swap(node.children, icon) : node.children.map(walk) };
  };

  return nodes.map(walk);
};

type HeadlessRoles = {
  readonly roles: Readonly<
    Record<
      string,
      {
        readonly place: 'host' | 'anywhere';
        readonly required?: boolean;
        readonly tag?: string;
        readonly about?: string;
      }
    >
  >;
};

/** The errors of the `studio-role` elements under every part of `nodes`; `partOf` gives a ref's kind and tier. */
export const headlessRoleErrorsOf = (
  nodes: readonly FreeNode[],
  partOf: (ref: string) => { kind: string; headless?: HeadlessRoles } | undefined,
): string[] => {
  const errors: string[] = [];
  const rolesUnder = (children: readonly FreeNode[], depth: number): { role: string; tag: string; depth: number }[] =>
    children.flatMap((child) => {
      if (child.kind === 'part') return [];
      const own = child.kind === 'element' && child.role ? [{ role: child.role, tag: child.tag, depth }] : [];

      return [...own, ...rolesUnder(childrenOf(child), depth + 1)];
    });
  const walk = (list: readonly FreeNode[]) => {
    for (const node of list) {
      if (node.kind === 'part') {
        const part = partOf(node.ref);
        const found = rolesUnder(node.children, 0);
        const headless = part?.headless;
        if (part && !headless && found.length) {
          errors.push(
            `Teil "${node.ref}": studio-role "${found[0]?.role}" gibt es nur in einem Teil mit "tier": "headless"`,
          );
        }
        if (part && headless) {
          const names = Object.keys(headless.roles);
          const notes = Object.entries(headless.roles)
            .filter(([, row]) => row.about)
            .map(
              ([name, row]) =>
                `${name}: ${row.about} (${[row.tag, row.place === 'host' ? 'direkt im Teil' : 'irgendwo im Teil', row.required ? 'genau einmal' : ''].filter(Boolean).join(', ')})`,
            );
          const list = `Rollen von ${part.kind}: ${names.join(', ')}${notes.length ? ` (${notes.join('; ')})` : ''}`;
          for (const { role, depth } of found) {
            const row = headless.roles[role];
            if (!row) errors.push(`Teil "${node.ref}": studio-role "${role}" gibt es nicht; ${list}`);
            else if (row.place === 'host' && depth > 0) {
              errors.push(`Teil "${node.ref}": studio-role "${role}" steht direkt im <studio-part>; ${list}`);
            }
          }
          for (const [name, row] of Object.entries(headless.roles)) {
            const count = found.filter(({ role }) => role === name).length;
            if (row.required && count !== 1) {
              errors.push(
                `Teil "${node.ref}": studio-role "${name}" steht genau einmal im Teil, nicht ${count}; ${list}`,
              );
            }
          }
        }
      }
      walk(childrenOf(node));
    }
  };
  walk(nodes);

  return errors;
};

const DROPPED_TAGS = new Set([
  'script',
  'style',
  'link',
  'meta',
  'base',
  'title',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'noscript',
  'template',
  'slot',
  'portal',
]);
const NAMESPACES: Readonly<Record<string, 'svg' | 'math'>> = {
  'http://www.w3.org/2000/svg': 'svg',
  'http://www.w3.org/1998/Math/MathML': 'math',
};
const SCRIPT_URL = /^\s*(?:javascript|vbscript|data\s*:\s*text\/html)/iu;

const keptAttributesOf = (element: Element): [string, string][] =>
  [...element.attributes]
    .filter(({ name, value }) => !/^on/iu.test(name) && name !== 'srcdoc' && !SCRIPT_URL.test(value))
    .map(({ name, value }) => [name, value]);

const pageNodeOf = (node: Node, errors: string[]): FreeNode[] => {
  if (node.nodeType === 3) return [{ kind: 'text', text: node.nodeValue ?? '' }];
  if (node.nodeType !== 1) return [];
  const element = node as Element;
  const tag = element.localName;
  if (DROPPED_TAGS.has(tag)) return [];
  const children = [...element.childNodes].flatMap((child) => pageNodeOf(child, errors));
  if (tag.startsWith('studio-')) {
    try {
      return [nodeOf({ name: tag, attributes: new Map(keptAttributesOf(element)), children })];
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));

      return children;
    }
  }

  return [
    {
      kind: 'raw',
      tag,
      namespace: NAMESPACES[element.namespaceURI ?? ''] ?? null,
      attributes: keptAttributesOf(element),
      children,
    },
  ];
};

/** The tree the canvas renders a free page's parsed `<body>` as: each element as itself, `studio-*` elements as in a free section, scripts, styles, frames and event-handler attributes dropped. A `studio-*` element Studio cannot show is skipped (its children stay) and its error goes to `onError`. */
export const freePageNodesOf = (body: Element, onError?: (message: string) => void): FreeNode[] => {
  const errors: string[] = [];
  const nodes = [...body.childNodes].flatMap((child) => pageNodeOf(child, errors));
  for (const message of errors) onError?.(message);

  return nodes;
};

/** The errors of every `studio-*` element of a free page's parsed `<body>` that Studio cannot show: the ones the canvas skips. */
export const freePageErrorsOf = (body: Element): string[] => {
  const errors: string[] = [];
  freePageNodesOf(body, (message) => errors.push(message));

  return errors;
};
