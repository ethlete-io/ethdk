import { parseTemplate, TmplAstBoundText, TmplAstElement, type TmplAstNode, TmplAstText } from '@angular/compiler';
import { withoutComments } from './css-source.mts';
import { cssOf, templatesOf } from './source-css.mts';
import { nestedOf } from './sub-sketch-candidates.mts';

export type OwnWidthCopy = { line: number; label: string | undefined; width: number | undefined };

export type OwnWidthFrames = { tag: string; copies: OwnWidthCopy[] };

const WIDTH_LABEL = /^(?:desktop|mobil|mobile|phone|handy|smartphone|tablet|laptop)\b|\b\d{3,4}\s*px\b/iu;
const LABEL_LENGTH_LIMIT = 24;
const FRAME_DEPTH = 3;
const PIXELS = /^(\d+(?:\.\d+)?)px$/u;
const WIDTH_PROPERTIES = new Set(['width', 'inline-size']);
const MAX_WIDTH_PROPERTIES = new Set(['max-width', 'max-inline-size']);

type Declaration = { property: string; value: string };
type ClassRule = { classes: string[]; declarations: Declaration[] };
type Placed = { element: TmplAstElement; path: TmplAstNode[]; siblings: TmplAstNode[][] };

const boardOf = (source: string) =>
  source
    .split(/(?=@Component\()/u)
    .filter((chunk) => chunk.startsWith('@Component('))
    .find((chunk) => /\bexport\s+default\s+class\b/u.test(chunk));

const declarationsOf = (body: string): Declaration[] =>
  body.split(';').flatMap((entry) => {
    const colon = entry.indexOf(':');

    return colon > 0
      ? [{ property: entry.slice(0, colon).trim().toLowerCase(), value: entry.slice(colon + 1).trim() }]
      : [];
  });

const classRulesOf = (board: string): ClassRule[] =>
  cssOf(board).flatMap((css) =>
    [...withoutComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/gu)].flatMap(([, selectors = '', body = '']) =>
      selectors
        .split(',')
        .map((selector) => selector.trim())
        .filter((selector) => /^(?:\.[\w-]+)+$/u.test(selector))
        .map((selector) => ({ classes: selector.slice(1).split('.'), declarations: declarationsOf(body) })),
    ),
  );

const attributeOf = (element: TmplAstElement, name: string) =>
  element.attributes.find((attribute) => attribute.name === name)?.value;

const pixelsOf = (value: string) => {
  const match = PIXELS.exec(value.replace(/\s*!important$/u, '').trim());

  return match ? Number(match[1]) : undefined;
};

const boundWidthsOf = (element: TmplAstElement): Declaration[] =>
  element.inputs.flatMap(({ name, value }) => {
    const binding = /^style\.([\w-]+?)(?:\.px)?$/u.exec(name);
    const literal = ((value as { source?: string | null }).source ?? '').trim().replace(/^['"]|['"]$/gu, '');

    return binding?.[1] ? [{ property: binding[1], value: /^\d+$/u.test(literal) ? `${literal}px` : literal }] : [];
  });

const widthOf = (element: TmplAstElement, rules: readonly ClassRule[]) => {
  const classes = new Set((attributeOf(element, 'class') ?? '').split(/\s+/u).filter(Boolean));
  const declarations = [
    ...rules.filter((rule) => rule.classes.every((name) => classes.has(name))).flatMap((rule) => rule.declarations),
    ...declarationsOf(attributeOf(element, 'style') ?? ''),
    ...boundWidthsOf(element),
  ];
  const last = (properties: ReadonlySet<string>) =>
    declarations.filter(({ property }) => properties.has(property)).at(-1)?.value;

  return pixelsOf(last(WIDTH_PROPERTIES) ?? '') ?? pixelsOf(last(MAX_WIDTH_PROPERTIES) ?? '');
};

const textOf = (node: TmplAstNode): string => {
  if (node instanceof TmplAstText) return node.value;
  if (node instanceof TmplAstBoundText) return (node.value as { source?: string | null }).source ?? '';

  return nestedOf(node).map(textOf).join(' ');
};

const widthLabelOf = (node: TmplAstNode | undefined) => {
  const text = node ? textOf(node).replace(/\s+/gu, ' ').trim() : '';

  return text.length <= LABEL_LENGTH_LIMIT && WIDTH_LABEL.test(text) ? text : undefined;
};

const previousOf = (siblings: TmplAstNode[], node: TmplAstNode) =>
  siblings
    .slice(0, siblings.indexOf(node))
    .filter((sibling) => !(sibling instanceof TmplAstText) || sibling.value.trim())
    .at(-1);

const placedOf = (nodes: TmplAstNode[]): Placed[] => {
  const placed: Placed[] = [];
  const visit = (children: TmplAstNode[], path: TmplAstNode[], siblings: TmplAstNode[][]) => {
    for (const node of children) {
      const nodePath = [...path, node];
      const nodeSiblings = [...siblings, children];

      if (node instanceof TmplAstElement && node.name.includes('-'))
        placed.push({ element: node, path: nodePath, siblings: nodeSiblings });
      visit(nestedOf(node), nodePath, nodeSiblings);
    }
  };

  visit(nodes, [], []);

  return placed;
};

const copyOf = ({ element, path, siblings }: Placed, rules: readonly ClassRule[], offset: number): OwnWidthCopy => {
  let label: string | undefined;
  let width: number | undefined;

  for (let level = path.length - 1; level >= Math.max(0, path.length - FRAME_DEPTH); level--) {
    const node = path[level] as TmplAstNode;
    const frame = node instanceof TmplAstElement ? node : undefined;

    label ??= widthLabelOf(previousOf(siblings[level] ?? [], node));
    if (frame && frame !== element)
      label ??= frame.children
        .filter((child) => child !== path[level + 1])
        .map(widthLabelOf)
        .find(Boolean);
    width ??= frame ? widthOf(frame, rules) : undefined;
  }

  return { line: offset + element.sourceSpan.start.line + 1, label, width };
};

/**
 * Pieces the board renders two or more times in frames of their own that differ by a width-like label ("Desktop",
 * "Mobil", "390px") or by a fixed px width: the direction draws the part's widths itself instead of once.
 */
export const ownWidthFramesOf = (source: string): OwnWidthFrames[] => {
  const board = boardOf(source);

  if (!board) return [];

  const rules = classRulesOf(board);

  return templatesOf(board).flatMap((template) => {
    const { nodes, errors } = parseTemplate(template, 'direction.component.ts');
    const at = source.indexOf(template);

    if (errors?.length || at < 0) return [];

    const offset = source.slice(0, at).split('\n').length - 1;
    const byTag = new Map<string, OwnWidthCopy[]>();
    for (const placed of placedOf(nodes)) {
      const copies = byTag.get(placed.element.name) ?? [];
      copies.push(copyOf(placed, rules, offset));
      byTag.set(placed.element.name, copies);
    }

    return [...byTag].flatMap(([tag, copies]) => {
      const labels = new Set(copies.flatMap(({ label }) => (label ? [label.toLowerCase()] : [])));
      const widths = new Set(copies.map(({ width }) => width));
      const framed = labels.size >= 2 || (widths.size >= 2 && copies.some(({ width }) => width !== undefined));

      return copies.length >= 2 && framed ? [{ tag, copies }] : [];
    });
  });
};
