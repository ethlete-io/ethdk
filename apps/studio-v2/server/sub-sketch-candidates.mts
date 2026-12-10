import { parseTemplate, TmplAstElement, TmplAstForLoopBlock, type TmplAstNode } from '@angular/compiler';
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
