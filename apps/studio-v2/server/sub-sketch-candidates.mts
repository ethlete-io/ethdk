import {
  parseTemplate,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstForLoopBlock,
  type TmplAstNode,
  TmplAstText,
} from '@angular/compiler';
import { cssOf, templatesOf } from './source-css.mts';

type SubSketchCandidate = { count: number; inLoop: boolean; roots: Set<TmplAstNode | undefined> };

const NESTED_KEYS = ['children', 'branches', 'cases', 'empty', 'placeholder', 'loading', 'error'] as const;

export const nestedOf = (node: object): TmplAstNode[] =>
  NESTED_KEYS.flatMap((key) => {
    const value: unknown = (node as Record<string, unknown>)[key];
    const entries = Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : [];

    return entries.flatMap((entry: object) => ('visit' in entry ? [entry as TmplAstNode] : nestedOf(entry)));
  });

const isPlainBlock = (node: TmplAstNode): node is TmplAstElement =>
  node instanceof TmplAstElement &&
  !node.name.includes('-') &&
  !node.name.startsWith(':') &&
  node.children.filter((child) => child instanceof TmplAstElement).length >= 2;

export const attributeOf = (element: TmplAstElement, name: string) =>
  element.attributes.find((attribute) => attribute.name === name)?.value;

export const classOf = (element: TmplAstElement) => attributeOf(element, 'class')?.trim().split(/\s+/u)[0] || undefined;

const NAV_ROLES = /^(?:navigation|tablist|menubar|menu|toolbar)$/u;
const FOLDER_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

export const isNav = (element: TmplAstElement) =>
  element.name === 'nav' || NAV_ROLES.test(attributeOf(element, 'role') ?? '');

const collectionItemOf = (collection: string | undefined) =>
  collection
    ?.match(/([a-z][a-z0-9]*)\W*$/iu)?.[1]
    ?.replace(/ies$/u, 'y')
    .replace(/s$/u, '')
    .replace(/([a-z])([A-Z])/gu, '$1-$2')
    .toLowerCase();

const isStyledClass = (name: string, css: readonly string[]) =>
  new RegExp(`\\.${name}(?![\\w-])`, 'u').test(css.join('\n'));

const styledClassOf = (element: TmplAstElement, css: readonly string[]) => {
  const own = classOf(element);

  return own && FOLDER_NAME.test(own) && isStyledClass(own, css) ? own : undefined;
};

/**
 * The name of the sub-part that draws an element once, from a semantic source: `nav-item` in a nav, the first class
 * when the part's own CSS styles it, the looped collection in singular plus the role; undefined otherwise.
 */
export const semanticPartNameOf = (
  { element, inNav, collection, role }: { element: TmplAstElement; inNav?: boolean; collection?: string; role: string },
  css: readonly string[],
) => {
  const item = collectionItemOf(collection);

  if (inNav) return 'nav-item';

  return styledClassOf(element, css) ?? (item && FOLDER_NAME.test(`${item}-${role}`) ? `${item}-${role}` : undefined);
};

/**
 * Plain HTML blocks with children that repeat, by their first class: inside an `@for`, or twice or more in the
 * template. For non-page sketches, a class confined to one piece root stays part of that piece.
 */
export const subSketchCandidatesOf = (
  source: string,
  { isPage, known }: { isPage: boolean; known: ReadonlySet<string> },
): string[] => {
  const found = new Map<string, SubSketchCandidate>();
  const parsed = templatesOf(source).flatMap((template) => {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');
    const roots = nodes.filter((node) => node instanceof TmplAstElement);

    const element = roots.length === 1 ? roots[0] : undefined;
    return errors?.length ? [] : [{ nodes, root: nodes.length === 1 ? nodes[0] : element, element }];
  });
  const owned = new Set(known);
  for (const { element } of parsed) {
    const name = element && classOf(element);
    if (name) owned.add(name);
  }

  const css = cssOf(source);
  const visit = (node: TmplAstNode, inLoop: boolean, piece?: TmplAstNode) => {
    const name = isPlainBlock(node) ? styledClassOf(node, css) : undefined;

    if (name && !owned.has(name)) {
      const entry = found.get(name) ?? { count: 0, inLoop: false, roots: new Set<TmplAstNode | undefined>() };
      entry.count++;
      entry.inLoop ||= inLoop;
      entry.roots.add(piece);
      found.set(name, entry);
    }

    const childrenInLoop = node instanceof TmplAstForLoopBlock || (inLoop && !(node instanceof TmplAstElement));
    for (const child of nestedOf(node)) visit(child, childrenInLoop, piece);
  };

  for (const { nodes, root } of parsed) for (const node of nodes) visit(node, false, node === root ? root : undefined);

  return [...found]
    .filter(
      ([, { count, inLoop, roots }]) => (inLoop || count >= 2) && (isPage || roots.has(undefined) || roots.size > 1),
    )
    .map(([name]) => name);
};

const INTERACTIVE = new Set(['a', 'button', 'input', 'select', 'textarea']);
const HEADING = /^h[1-6]$/u;
const HEADING_LIKE = new Set(['summary', 'legend']);
const MEDIA = new Set(['img', 'svg', 'picture', 'video']);
const ITEM_ROLE: Record<string, string> = { a: 'link', li: 'item', details: 'entry', article: 'card', div: 'item' };
const HAND_GROUP_MIN = 3;

type ItemSlot = 'heading' | 'media' | 'icon' | 'control' | 'part' | 'text';

export type RepeatedItem = {
  name: string;
  signature: string;
  slots: ItemSlot[];
  inLoop: boolean;
  rich: boolean;
};

const hasIcon = (element: TmplAstElement) =>
  [...element.attributes, ...element.inputs].some(({ name }) => name === 'etIcon');

const slotOf = (element: TmplAstElement): ItemSlot | null => {
  if (element.name.includes('-')) return 'part';
  if (HEADING.test(element.name) || HEADING_LIKE.has(element.name)) return 'heading';
  if (MEDIA.has(element.name)) return 'media';
  if (element.name === 'i' || hasIcon(element)) return 'icon';
  if (INTERACTIVE.has(element.name)) return 'control';

  return null;
};

const slotsOf = (nodes: readonly TmplAstNode[]): ItemSlot[] =>
  nodes.flatMap((node): ItemSlot[] => {
    if (node instanceof TmplAstBoundText) return ['text'];
    if (node instanceof TmplAstText) return node.value.trim() ? ['text'] : [];
    if (!(node instanceof TmplAstElement)) return slotsOf(nestedOf(node));

    const slot = slotOf(node);
    if (slot) return [slot];
    const inner = slotsOf(node.children);

    return inner.length || !textOf(node) ? inner : ['text'];
  });

const shapeOf = (node: TmplAstNode): string => {
  if (node instanceof TmplAstText) return node.value.trim() ? 't' : '';
  if (node instanceof TmplAstBoundText) return 't';
  const inner = nestedOf(node).map(shapeOf).filter(Boolean).join(',');
  const own = node instanceof TmplAstElement ? `${node.name}${hasIcon(node) ? '[icon]' : ''}` : '@';

  return inner ? `${own}(${inner})` : own;
};

const isItemElement = (node: TmplAstNode): node is TmplAstElement =>
  node instanceof TmplAstElement &&
  !node.name.includes('-') &&
  !node.attributes.some(({ name }) => name.startsWith('et-')) &&
  !subtreeOf(node).some((inner) => inner instanceof TmplAstForLoopBlock);

const isRich = (slots: readonly ItemSlot[]) => slots.length >= 2 && slots.some((slot) => slot !== 'text');

const LIST_TAGS = new Set(['ol', 'ul', 'dl']);

const itemNameOf = (
  item: TmplAstElement,
  parent: TmplAstElement | undefined,
  css: readonly string[],
  collection?: string,
) => {
  const role = item.name === 'th' ? 'header' : (ITEM_ROLE[item.name] ?? item.name);
  const semantic = semanticPartNameOf({ element: item, inNav: !!parent && isNav(parent), collection, role }, css);
  if (semantic) return semantic;
  const base = (parent && (styledClassOf(parent, css) ?? parent.name)) ?? 'list';

  return `${base.replace(/-(list|grid)$/u, '')}-${role}`;
};

/**
 * Elements a template repeats as items: each element directly inside an `@for`, and three or more same-shaped
 * siblings written by hand. An item is rich when it holds two or more content slots, one of them no plain text.
 */
export const repeatedItemsOf = (source: string): RepeatedItem[] => {
  const items = new Map<string, RepeatedItem>();
  const css = cssOf(source);
  const add = (element: TmplAstElement, parent: TmplAstElement | undefined, collection?: string) => {
    const inLoop = collection !== undefined;
    const slots = slotsOf(element.children);
    const name = itemNameOf(element, parent, css, collection);
    const signature = `${parent?.name ?? ''}>${element.name}[${slots.join(',')}]`;
    if (!items.has(name)) items.set(name, { name, signature, slots, inLoop, rich: isRich(slots) });
  };

  const visit = (node: TmplAstNode, parent: TmplAstElement | undefined) => {
    const children = nestedOf(node);
    const ownParent = node instanceof TmplAstElement ? node : parent;

    if (node instanceof TmplAstForLoopBlock) {
      for (const child of node.children) if (isItemElement(child)) add(child, parent, node.expression.source ?? '');
    } else {
      const groups = new Map<string, TmplAstElement[]>();
      for (const child of children.filter(isItemElement)) {
        const key = `${child.name}.${classOf(child) ?? ''}`;
        groups.set(key, [...(groups.get(key) ?? []), child]);
      }
      for (const group of groups.values()) {
        const [first] = group;
        if (first && group.length >= HAND_GROUP_MIN && new Set(group.map(shapeOf)).size === 1) {
          add(first, ownParent);
        }
      }
    }
    for (const child of children) visit(child, ownParent);
  };

  for (const template of templatesOf(source)) {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');
    if (errors?.length) continue;
    for (const node of nodes) visit(node, undefined);
  }

  return [...items.values()];
};

const isPartTag = (node: TmplAstNode) => node instanceof TmplAstElement && node.name.includes('-');

const subtreeOf = (node: TmplAstNode): TmplAstNode[] => [node, ...nestedOf(node).flatMap(subtreeOf)];

const textOf = (node: TmplAstNode): string =>
  subtreeOf(node)
    .map((inner) => (inner instanceof TmplAstText ? inner.value : inner instanceof TmplAstBoundText ? '{{…}}' : ''))
    .join(' ')
    .replace(/\s+/gu, ' ')
    .trim();

const contentOf = (block: TmplAstElement): string[] => {
  const inner = subtreeOf(block).filter((node): node is TmplAstElement => node instanceof TmplAstElement);
  const headings = inner.filter(({ name }) => HEADING.test(name)).map((node) => `${node.name} „${textOf(node)}“`);
  const controls = inner.filter(({ name }) => INTERACTIVE.has(name)).map((node) => `${node.name} „${textOf(node)}“`);

  return [...headings, ...controls];
};

/**
 * Plain HTML blocks of a page template that already uses parts, holding own text or a control but no part: each
 * outermost one with its headings and controls, by its first class or tag.
 */
export const ownSectionsOf = (source: string, known: ReadonlySet<string>): { name: string; content: string[] }[] => {
  const css = cssOf(source);
  const sections: { name: string; content: string[] }[] = [];

  for (const template of templatesOf(source)) {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');
    if (errors?.length || !nodes.flatMap(subtreeOf).some(isPartTag)) continue;

    const visit = (node: TmplAstNode) => {
      if (node instanceof TmplAstForLoopBlock) return;
      const tree = subtreeOf(node);
      if (isPlainBlock(node) && !tree.some(isPartTag)) {
        const name = styledClassOf(node, css) ?? node.name;
        const content = contentOf(node);
        if (!known.has(name) && (content.length || textOf(node))) sections.push({ name, content });

        return;
      }
      for (const child of nestedOf(node)) visit(child);
    };
    for (const node of nodes) visit(node);
  }

  return sections;
};

const SLOT_LABEL: Record<ItemSlot, string> = {
  heading: 'Überschrift',
  media: 'Bild',
  icon: 'Icon',
  control: 'Bedienelement',
  part: 'Teil',
  text: 'Text',
};

const isSharable = (item: RepeatedItem) => item.rich || item.signature.split('>')[1]?.startsWith('a[');

/**
 * Ready hints for items a component or page repeats: a rich item as a candidate for its own part, and an item the
 * same shape in another merged part as a candidate for one shared part.
 */
export const repeatedItemHintsOf = (
  directions: readonly { key: string; source: string }[],
  {
    known,
    createSub,
    others,
  }: { known: ReadonlySet<string>; createSub: string; others: readonly { part: string; source: string }[] },
): string[] => {
  const otherItems = others.flatMap(({ part, source }) =>
    repeatedItemsOf(source)
      .filter(isSharable)
      .map((item) => ({ part, item })),
  );
  const found = new Map<string, { keys: string[]; item: RepeatedItem; sharedWith: string[] }>();

  for (const { key, source } of directions) {
    for (const item of repeatedItemsOf(source)) {
      if (known.has(item.name) || !isSharable(item)) continue;
      const sharedWith = [
        ...new Set(otherItems.filter((other) => other.item.signature === item.signature).map(({ part }) => part)),
      ];
      if (!item.rich && !sharedWith.length) continue;
      const entry = found.get(item.name) ?? { keys: [], item, sharedWith };
      if (!entry.keys.includes(key)) entry.keys.push(key);
      found.set(item.name, entry);
    }
  }

  const items = [...found].map(([name, { keys, item, sharedWith }]) => {
    const content = [...new Set(item.slots.map((slot) => SLOT_LABEL[slot]))].join(', ');
    const where = `${keys.join(', ')}: ${item.inLoop ? 'in @for' : 'von Hand wiederholt'}; ${content}`;

    return sharedWith.length
      ? `Gleicher Eintrag in mehreren Teilen: ${name} (${where}; auch in ${sharedWith.join(', ')}) - Kandidat für ein ` +
          `gemeinsames Teil: ${createSub.replace(/ --parent \S+/u, '')} --name ${name}; alle diese Teile nutzen es dann.`
      : `Wiederholter Eintrag mit eigenem Inhalt: ${name} (${where}) - Kandidat für ein eigenes Teil: ${createSub} ` +
          `--name ${name}; dieses Teil nutzt es dann für jeden Eintrag.`;
  });

  return [...items, ...partBlockHintsOf(directions, { known, createSub, others })];
};

type BlockKind = 'head' | 'notice' | 'buttons' | 'collection';

type PartBlock = { kind: BlockKind; name: string; own?: string; label?: string; content: string[] };

const BLOCK_KIND_MIN = 3;
const EYEBROW_MAX = 40;
const SECTION_HEADING = /^h[2-4]$/u;
const NOTE_ROLES = new Set(['note', 'alert', 'status']);
const KIND_LABEL: Record<BlockKind, string> = {
  head: 'Abschnittskopf',
  notice: 'Hinweisbox',
  buttons: 'Knopfzeile',
  collection: 'Raster/Liste',
};
const GENERIC_NAME: Record<Exclude<BlockKind, 'collection'>, string> = {
  head: 'section-head',
  notice: 'notice',
  buttons: 'button-row',
};

const elementsOf = (nodes: readonly TmplAstNode[]) =>
  nodes.filter((node): node is TmplAstElement => node instanceof TmplAstElement);

const hasLoop = (node: TmplAstNode) => subtreeOf(node).some((inner) => inner instanceof TmplAstForLoopBlock);

const quoted = (text: string) => `„${text.length > EYEBROW_MAX ? `${text.slice(0, EYEBROW_MAX)}…` : text}“`;

const isEyebrow = (element: TmplAstElement) =>
  !element.name.includes('-') &&
  !HEADING.test(element.name) &&
  !INTERACTIVE.has(element.name) &&
  !subtreeOf(element).some((inner) => inner instanceof TmplAstElement && inner !== element && !MEDIA.has(inner.name)) &&
  textOf(element).length > 0 &&
  textOf(element).length <= EYEBROW_MAX;

/** The section heading of a block and the short text right before it: an eyebrow over an h2 to h4. */
const eyebrowHeadingOf = (block: TmplAstElement) => {
  const children = elementsOf(block.children);
  const index = children.findIndex(({ name }) => SECTION_HEADING.test(name));
  const heading = children[index];
  const eyebrow = children[index - 1];

  return heading && eyebrow && isEyebrow(eyebrow) ? { eyebrow, heading } : undefined;
};

const isLeadLabel = (element: TmplAstElement | undefined) =>
  !!element && ['strong', 'b'].includes(element.name) && textOf(element).endsWith(':');

const isBoxed = (element: TmplAstElement) =>
  element.name === 'aside' ||
  [...element.attributes, ...element.inputs].some(({ name }) => name === 'etProvideSurface') ||
  NOTE_ROLES.has(element.attributes.find(({ name }) => name === 'role')?.value ?? '') ||
  isLeadLabel(elementsOf(element.children)[0]);

const blockOf = (node: TmplAstNode): PartBlock | undefined => {
  if (node instanceof TmplAstForLoopBlock) {
    const item = elementsOf(node.children)[0];
    const name = item && classOf(item);

    return {
      kind: 'collection',
      name: `${name ?? 'item'}-list`,
      own: name,
      label: name && `.${name} in @for`,
      content: [],
    };
  }
  if (!(node instanceof TmplAstElement) || node.name.includes('-')) return undefined;
  const own = classOf(node);
  const label = own && `.${own}`;
  if (hasLoop(node)) return { kind: 'collection', name: own ?? `${node.name}-list`, own, label, content: [] };
  const inner = elementsOf(subtreeOf(node));
  const headings = inner.filter(({ name }) => HEADING.test(name));
  if (headings.length && !HEADING.test(node.name)) {
    const head = eyebrowHeadingOf(node) ?? elementsOf(node.children).map(eyebrowHeadingOf).find(Boolean);
    const content = head ? [quoted(textOf(head.eyebrow)), quoted(textOf(head.heading))] : [];

    return {
      kind: 'head',
      name: GENERIC_NAME.head,
      own,
      label,
      content: content.length ? content : headings.map((h) => quoted(textOf(h))),
    };
  }
  const controls = inner.filter(({ name }) => INTERACTIVE.has(name));
  const children = elementsOf(node.children);
  if (controls.length >= 2 && children.every(({ name }) => INTERACTIVE.has(name))) {
    return { kind: 'buttons', name: GENERIC_NAME.buttons, own, label, content: controls.map((c) => quoted(textOf(c))) };
  }
  if (!controls.length && textOf(node) && isBoxed(node)) {
    return { kind: 'notice', name: GENERIC_NAME.notice, own, label, content: [quoted(textOf(node))] };
  }

  return undefined;
};

const blockLevelOf = (nodes: readonly TmplAstNode[]): readonly TmplAstNode[] => {
  const meaningful = nodes.filter((node) => !(node instanceof TmplAstText) || node.value.trim());
  const [only] = meaningful;

  return meaningful.length === 1 && only instanceof TmplAstElement && !only.name.includes('-')
    ? blockLevelOf(only.children)
    : meaningful;
};

/**
 * The independent blocks a part template bundles side by side under its root wrappers: a section head, a boxed
 * notice, a button row and a looped collection. Empty unless three or more different kinds stand together.
 */
export const partBlocksOf = (source: string): PartBlock[] =>
  templatesOf(source).flatMap((template) => {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');
    if (errors?.length) return [];
    const blocks = blockLevelOf(nodes).flatMap((node) => blockOf(node) ?? []);

    return new Set(blocks.map(({ kind }) => kind)).size >= BLOCK_KIND_MIN ? blocks : [];
  });

/**
 * The section heads a template writes by hand outside any loop: an eyebrow over an h2 to h4, with the class of a
 * block that holds nothing else.
 */
export const sectionHeadsOf = (source: string): { name: string | undefined }[] =>
  templatesOf(source).flatMap((template) => {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');
    if (errors?.length) return [];
    const heads: { name: string | undefined }[] = [];
    const visit = (node: TmplAstNode) => {
      if (node instanceof TmplAstForLoopBlock) return;
      if (node instanceof TmplAstElement && eyebrowHeadingOf(node)) {
        heads.push({ name: hasLoop(node) || !isHeadOnly(node) ? undefined : classOf(node) });
      }
      for (const child of nestedOf(node)) visit(child);
    };
    for (const node of nodes) visit(node);

    return heads;
  });

const isHeadOnly = (block: TmplAstElement) =>
  elementsOf(block.children).every(
    (child) => slotOf(child) !== 'part' && !LIST_TAGS.has(child.name) && !hasLoop(child),
  );

const commonNameOf = (names: readonly (string | undefined)[]) => {
  const counts = new Map<string, number>();
  for (const name of names) if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  const [top] = [...counts].sort(([, a], [, b]) => b - a);

  return top && top[1] >= 2 ? top[0] : GENERIC_NAME.head;
};

/**
 * Ready hints for a part that bundles several independent blocks, each a candidate for its own generic part, and
 * for a section head (eyebrow over a heading) the part writes by hand like other merged parts, as one shared part.
 */
export const partBlockHintsOf = (
  directions: readonly { key: string; source: string }[],
  {
    known,
    createSub,
    others,
  }: { known: ReadonlySet<string>; createSub: string; others: readonly { part: string; source: string }[] },
): string[] => {
  const blocks = new Map<string, { keys: string[]; block: PartBlock }>();
  for (const { key, source } of directions) {
    for (const block of partBlocksOf(source)) {
      if (known.has(block.name) || (block.own && known.has(block.own))) continue;
      const entry = blocks.get(block.name) ?? { keys: [], block };
      if (!entry.keys.includes(key)) entry.keys.push(key);
      blocks.set(block.name, entry);
    }
  }
  const ownHeads = directions.flatMap(({ key, source }) => sectionHeadsOf(source).map((head) => ({ key, ...head })));
  const otherHeads = others.flatMap(({ part, source }) => sectionHeadsOf(source).map((head) => ({ part, ...head })));
  const shared = commonNameOf([...ownHeads, ...otherHeads].map((head) => head.name));
  const isShared = ownHeads.length > 0 && otherHeads.length > 0 && !known.has(shared);
  if (isShared) for (const [name, { block }] of blocks) if (block.kind === 'head') blocks.delete(name);

  const bundled = [...blocks].map(([name, { keys, block }]) => {
    const what = [block.label, KIND_LABEL[block.kind], block.content.join(', ')].filter(Boolean).join(' ');

    return (
      `Teil bündelt eigenständige Blöcke: ${name} (${keys.join(', ')}: ${what}) - Kandidat für ein eigenes, ` +
      `generisches Teil: ${createSub} --name ${name}; dieses Teil setzt die Blöcke dann nur noch zusammen.`
    );
  });
  if (!isShared) return bundled;
  const keys = [...new Set(ownHeads.map(({ key }) => key))];
  const parts = [...new Set(otherHeads.map(({ part }) => part))];

  return [
    `Gleicher Abschnittskopf von Hand in mehreren Teilen: ${shared} (${keys.join(', ')}: Eyebrow über Überschrift; ` +
      `auch in ${parts.join(', ')}) - Kandidat für ein gemeinsames Teil: ${createSub.replace(/ --parent \S+/u, '')} ` +
      `--name ${shared}; alle diese Teile nutzen es dann.`,
    ...bundled,
  ];
};
