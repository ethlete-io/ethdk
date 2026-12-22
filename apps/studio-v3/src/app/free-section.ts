import { aspectRatioOf, isAssetId } from './studio-image.ts';

export type FreeNode =
  | { kind: 'text'; text: string }
  | {
      kind: 'element';
      tag: string;
      className: string;
      label: string;
      href?: string;
      datetime?: string;
      role?: string;
      only?: 'phone' | 'desktop';
      children: FreeNode[];
    }
  | { kind: 'role'; roleKey: string; tag: string; className: string; label: string; children: FreeNode[] }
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
  | { kind: 'loop'; member: string; item: string; children: FreeNode[] }
  | { kind: 'field'; name: string }
  | {
      kind: 'media';
      media: 'image' | 'video';
      label: string;
      className: string;
      only?: 'phone' | 'desktop';
      asset?: string;
      field?: string;
      bound?: { asset?: RowField; label?: RowField };
      purpose?: string;
      aspect?: string;
      fit?: 'contain';
    };

/** A field of a loop's row, as `item.field` reads it. */
type RowField = { item: string; field: string };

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

/** The attributes a plain element takes. */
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
    'studio-media': ['kind', 'label', '[label]', 'class', 'asset', '[asset]', 'field', 'purpose', 'aspect', 'fit'],
    'studio-repeat': ['set', 'by', 'label', 'class'],
    'studio-field': ['name'],
  }).map(([tag, names]) => [tag, [...names, 'data-only', '[attr.data-row]']]),
);

type Open = { name: string; attributes: Map<string, string>; children: FreeNode[] };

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

const ROW_FIELD = /^\s*([\w$]+)\??\.([\w$]+)\s*$/u;

const rowFieldOf = (open: Open, name: string): RowField | undefined => {
  const [, item, field] = ROW_FIELD.exec(open.attributes.get(`[${name}]`) ?? '') ?? [];

  return item && field ? { item, field } : undefined;
};

const boundOf = (open: Open) => {
  const asset = rowFieldOf(open, 'asset');
  const label = rowFieldOf(open, 'label');

  return asset || label ? { bound: { ...(asset ? { asset } : {}), ...(label ? { label } : {}) } } : {};
};

const imageSourceOf = (open: Open): { asset?: string; field?: string } => {
  if (open.attributes.has('[asset]')) return {};
  if (!open.attributes.has('field')) {
    const asset = required(open, 'asset');
    if (!isAssetId(asset)) throw new Error(`<studio-media>: asset "${asset}" ist keine id (a-z, 0-9, -)`);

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
  if (!aspectRatioOf(aspect)) throw new Error(`<studio-media>: aspect "${aspect}" ist kein Seitenverhältnis wie 4:3`);
  const fit = open.attributes.get('fit')?.trim();
  if (fit === undefined || fit === 'cover') return { ...source, purpose, aspect };
  if (fit !== 'contain')
    throw new Error(
      `<studio-media>: fit "${fit}" gibt es nicht; "contain" zeigt ein Bild ganz (Logo, Schriftzug, Freisteller), ohne fit füllt es den Rahmen`,
    );

  return { ...source, purpose, aspect, fit: 'contain' as const };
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
  node.kind === 'row' ||
  node.kind === 'loop'
    ? node.children
    : [];

type FreeLink = Extract<FreeNode, { kind: 'element' | 'raw' }>;

const isLink = (node: FreeNode): node is FreeLink =>
  (node.kind === 'element' || node.kind === 'raw') && node.tag === 'a';

const holdsLink = (node: FreeNode): boolean =>
  isLink(node) || (node.kind !== 'part' && childrenOf(node).some(holdsLink));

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

/** The node of a `studio-*` element; throws the reason when Studio cannot show it. */
export const studioNodeOf = (open: Open): FreeNode => {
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
    if (!isAssetId(set)) throw new Error(`<studio-repeat>: set "${set}" ist keine id (a-z, 0-9, -)`);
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
      for (const name of ['asset', '[asset]', 'field', 'fit']) {
        if (open.attributes.has(name)) throw new Error(`<studio-media>: "${name}" gibt es nur bei kind="image"`);
      }

      const aspect = open.attributes.get('aspect')?.trim();
      if (aspect === undefined) return { kind: 'media', media, label, className, ...only };
      if (!aspectRatioOf(aspect))
        throw new Error(`<studio-media>: aspect "${aspect}" ist kein Seitenverhältnis wie 16:9`);

      return { kind: 'media', media, label, className, ...only, aspect };
    }
    if (!['asset', '[asset]', 'field'].some((name) => open.attributes.has(name))) {
      throw new Error(
        '<studio-media>: ein Bild braucht "asset", "purpose" und "aspect", z. B. asset="bild-1" purpose="<Zweck>" aspect="4:3"; in einem <studio-repeat> field="<Bildfeld>" statt "asset"',
      );
    }

    return { kind: 'media', media, label, className, ...only, ...boundOf(open), ...imageAssetOf(open) };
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
    tag: open.name,
    className,
    label: open.attributes.get('aria-label') ?? '',
    ...only,
    ...(href === undefined ? {} : { href }),
    ...(datetime === undefined ? {} : { datetime: datetime.trim() }),
    ...(role === undefined ? {} : { role }),
    children: open.children,
  };
};

type FreeDataUse = { set: string; fields: string[]; imageFields: string[] };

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

type FreeDataRows = Readonly<Record<string, readonly Readonly<Record<string, string>>[]>>;

/** The class member that holds the rows of data set `id`: `film-liste` is `filmListe`. */
export const dataMemberOf = (id: string) => id.replace(/-([a-z0-9])/gu, (_, letter: string) => letter.toUpperCase());

const loopRowsOf = (member: string, data: FreeDataRows) =>
  data[Object.keys(data).find((id) => dataMemberOf(id) === member) ?? ''];

type LoopRow = { item: string; row: Readonly<Record<string, string>> };

const withLoopRowOf = (node: FreeNode, at: LoopRow): FreeNode => {
  const { item, row } = at;
  if (node.kind === 'media' && node.bound) {
    const { bound, ...media } = node;
    const valueOf = (read?: RowField) => (read?.item === item ? row[read.field]?.trim() : undefined);
    const asset = valueOf(bound.asset);
    const label = valueOf(bound.label);

    return { ...media, bound, ...(asset && isAssetId(asset) ? { asset } : {}), ...(label ? { label } : {}) };
  }

  return 'children' in node ? { ...node, children: node.children.map((child) => withLoopRowOf(child, at)) } : node;
};

/** `nodes` with each `studio-repeat` holding its children once per row of its data set, every `studio-field` replaced by the row's text and every `studio-media field` given the row's image id as `asset`; a set without rows repeats nothing. A repeat with `by` wraps each row in a `row` node carrying that field's text. A `@for` over a data set holds its children once per row, the pictures that read the row with its image id and label. */
export const withDataRowsOf = (nodes: readonly FreeNode[], data: FreeDataRows): FreeNode[] => {
  const filled = (children: readonly FreeNode[], row: Readonly<Record<string, string>>): FreeNode[] =>
    children.map((node): FreeNode => {
      if (node.kind === 'field') return { kind: 'text', text: row[node.name] ?? '' };
      if (node.kind === 'media' && node.field) {
        const { field, ...media } = node;
        const asset = row[field]?.trim() ?? '';

        return isAssetId(asset) ? { ...media, asset } : media;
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
    if (node.kind === 'loop') {
      const rows = loopRowsOf(node.member, data);
      const children = rows
        ? rows.flatMap((row) => node.children.map((child) => withLoopRowOf(child, { item: node.item, row })))
        : node.children;

      return { ...node, children: children.map(walk) };
    }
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

/** The part refs (one count per rendered occurrence, nested parts counted on their own) and icon names a tree uses. With `data`, a `studio-repeat` or a `@for` over a set counts once per row of its set; without it, or for a set it lacks, once. */
export const freeRefsOf = (nodes: readonly FreeNode[], data?: FreeDataRows) => {
  const parts = new Map<string, number>();
  const icons: string[] = [];
  const visit = (node: FreeNode, times: number) => {
    if (node.kind === 'part') parts.set(node.ref, (parts.get(node.ref) ?? 0) + times);
    if (node.kind === 'icon' && !icons.includes(node.name)) icons.push(node.name);
    const rows =
      node.kind === 'repeat'
        ? data?.[node.set]
        : node.kind === 'loop'
          ? data && loopRowsOf(node.member, data)
          : undefined;
    const inner = times * (rows?.length ?? 1);
    childrenOf(node).forEach((child) => visit(child, inner));
  };
  nodes.forEach((node) => visit(node, 1));

  return { parts: Object.fromEntries(parts), icons };
};

type FreeImage = { asset: string; purpose: string; aspect: string; label: string; fit?: 'contain' };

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

const PART_STYLE = /^--et-[a-z0-9-]+$/u;

/** The `--et-*` entries of a part's appearance: the SDK variables its host gets as inline style. */
export const partStyleOf = (appearance: Record<string, string>) =>
  Object.fromEntries(Object.entries(appearance).filter(([key]) => PART_STYLE.test(key)));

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
/** Whether the canvas drops elements of `tag` with all they hold. */
export const isDroppedTag = (tag: string) => DROPPED_TAGS.has(tag);

const SCRIPT_URL = /^\s*(?:javascript|vbscript|data\s*:\s*text\/html)/iu;

/** `attributes` without event handlers, `srcdoc` and script addresses. */
export const keptAttributesOf = (attributes: readonly [string, string][]) =>
  attributes.filter(([name, value]) => !/^on/iu.test(name) && name !== 'srcdoc' && !SCRIPT_URL.test(value));
