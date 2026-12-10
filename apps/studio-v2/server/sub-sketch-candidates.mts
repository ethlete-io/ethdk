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
