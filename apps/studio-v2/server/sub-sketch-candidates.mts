import {
  parseTemplate,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstForLoopBlock,
  type TmplAstNode,
  TmplAstText,
} from '@angular/compiler';
import { templatesOf } from './source-css.mts';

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

export const classOf = (element: TmplAstElement) =>
  element.attributes
    .find(({ name }) => name === 'class')
    ?.value.trim()
    .split(/\s+/u)[0] || undefined;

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

  const visit = (node: TmplAstNode, inLoop: boolean, piece?: TmplAstNode) => {
    const name = isPlainBlock(node) ? classOf(node) : undefined;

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

const singularOf = (collection: string | undefined) =>
  collection
    ?.match(/(\w+)\W*$/u)?.[1]
    ?.replace(/ies$/u, 'y')
    .replace(/s$/u, '');

const itemNameOf = (item: TmplAstElement, parent: TmplAstElement | undefined, collection?: string) => {
  const own = classOf(item);
  if (own) return own;
  const listBase = parent && LIST_TAGS.has(parent.name) ? singularOf(collection) : undefined;
  const base = (parent && (classOf(parent) ?? listBase ?? parent.name)) ?? 'list';

  return `${base.replace(/-(list|grid)$/u, '')}-${ITEM_ROLE[item.name] ?? item.name}`;
};

/**
 * Elements a template repeats as items: each element directly inside an `@for`, and three or more same-shaped
 * siblings written by hand. An item is rich when it holds two or more content slots, one of them no plain text.
 */
export const repeatedItemsOf = (source: string): RepeatedItem[] => {
  const items = new Map<string, RepeatedItem>();
  const add = (element: TmplAstElement, parent: TmplAstElement | undefined, collection?: string) => {
    const inLoop = collection !== undefined;
    const slots = slotsOf(element.children);
    const name = itemNameOf(element, parent, collection);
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
  const sections: { name: string; content: string[] }[] = [];

  for (const template of templatesOf(source)) {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');
    if (errors?.length || !nodes.flatMap(subtreeOf).some(isPartTag)) continue;

    const visit = (node: TmplAstNode) => {
      if (node instanceof TmplAstForLoopBlock) return;
      const tree = subtreeOf(node);
      if (isPlainBlock(node) && !tree.some(isPartTag)) {
        const name = classOf(node) ?? node.name;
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

  return [...found].map(([name, { keys, item, sharedWith }]) => {
    const content = [...new Set(item.slots.map((slot) => SLOT_LABEL[slot]))].join(', ');
    const where = `${keys.join(', ')}: ${item.inLoop ? 'in @for' : 'von Hand wiederholt'}; ${content}`;

    return sharedWith.length
      ? `Gleicher Eintrag in mehreren Teilen: ${name} (${where}; auch in ${sharedWith.join(', ')}) - Kandidat für ein ` +
          `gemeinsames Teil: ${createSub.replace(/ --parent \S+/u, '')} --name ${name}; alle diese Teile nutzen es dann.`
      : `Wiederholter Eintrag mit eigenem Inhalt: ${name} (${where}) - Kandidat für ein eigenes Teil: ${createSub} ` +
          `--name ${name}; dieses Teil nutzt es dann für jeden Eintrag.`;
  });
};
