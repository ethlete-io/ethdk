import { parseTemplate, TmplAstElement, TmplAstForLoopBlock, type TmplAstNode } from '@angular/compiler';
import { templatesOf } from './source-css.mts';

export type SubSketchCandidate = { name: string; count: number; inLoop: boolean };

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
 * template. Names in `known` (merged parts, listed blocks) and the root of a one-root template (a piece) are left out.
 */
export const subSketchCandidatesOf = (source: string, known: ReadonlySet<string>): SubSketchCandidate[] => {
  const found = new Map<string, SubSketchCandidate>();
  const visit = (nodes: TmplAstNode[], inLoop: boolean) => {
    for (const node of nodes) {
      const name = isPlainBlock(node) ? classOf(node) : undefined;

      if (name && !owned.has(name)) {
        const entry = found.get(name) ?? { name, count: 0, inLoop: false };
        found.set(name, { name, count: entry.count + 1, inLoop: entry.inLoop || inLoop });
      }

      visit(nestedOf(node), node instanceof TmplAstForLoopBlock || (inLoop && !(node instanceof TmplAstElement)));
    }
  };

  const parsed = templatesOf(source).flatMap((template) => {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');

    return errors?.length ? [] : [nodes];
  });
  const pieceRoots = parsed.flatMap((nodes) => {
    const roots = nodes.filter((node) => node instanceof TmplAstElement);

    return roots.length === 1 && roots[0] ? [classOf(roots[0])] : [];
  });
  const owned = new Set([...known, ...pieceRoots.filter((name) => name !== undefined)]);

  for (const nodes of parsed) visit(nodes, false);

  return [...found.values()].filter(({ count, inLoop }) => inLoop || count >= 2);
};
