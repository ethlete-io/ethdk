import { readFileSync, writeFileSync } from 'node:fs';
import type { MergedPart } from './merged-parts.mts';

const DEFAULT_BOARD = /@Component\(\{[\s\S]*?\}\)\s*export\s+default\s+class\b/u;
const TEMPLATE = /\btemplate\s*:\s*`([^`]*)`/u;
const STYLES = /\bstyles\s*:\s*`([^`]*)`/u;
const IMPORTS = /\bimports\s*:\s*(\[[^\]]*\])/u;
const OPENING_TAG = /<([a-z][\w-]*)\b([^>]*?)(\/?)>/giu;
const CLASS_ATTRIBUTE = /\sclass\s*=\s*"([^"]*)"/u;
const BOUND_ATTRIBUTE = /\s[[(][^\s=]*\s*=\s*"([^"]*)"/gu;
const INTERPOLATION = /\{\{([\s\S]*?)\}\}/gu;
const UNSUPPORTED_SYNTAX = /@(?:for|if|switch|defer|let)\b|\s[*#][\w-]+|\$\{/u;
const STRING_LITERAL = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/gu;
const IDENTIFIER = /(?<![.\w$])[A-Za-z_$][\w$]*/gu;
const VOID_ELEMENTS = new Set(['area', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr']);
const INHERITED_PROPERTY = /^(?:color|font(?:-[\w-]+)?|line-height|letter-spacing|text-transform)$/u;
const CUSTOM_ELEMENT = /<[a-z]+-[\w-]*|\set-[\w-]+/u;

const pascalCaseOf = (name: string) =>
  name
    .split(/[^a-z0-9]+/iu)
    .filter(Boolean)
    .map((word) => word[0]?.toUpperCase() + word.slice(1))
    .join('');

const closingIndexOf = (text: string, start: number, open: string, close: string) => {
  let depth = 0;

  for (let index = start; index < text.length; index++) {
    const char = text[index];

    if (char === "'" || char === '"') {
      const end = text.indexOf(char, index + 1);
      index = end < 0 ? text.length : end;
    } else if (char === open) depth++;
    else if (char === close && --depth === 0) return index;
  }

  return -1;
};

const elementEndOf = (html: string, start: number, tag: string, selfClosing: boolean, openingEnd: number) => {
  if (selfClosing || VOID_ELEMENTS.has(tag.toLowerCase())) return openingEnd;

  const tags = new RegExp(`<(/?)${tag}\\b[^>]*?(/?)>`, 'giu');
  let depth = 0;

  tags.lastIndex = start;
  for (let match = tags.exec(html); match; match = tags.exec(html)) {
    if (match[1]) depth--;
    else if (!match[2]) depth++;
    if (depth === 0) return match.index + match[0].length;
  }

  return -1;
};

/** The elements whose class names the part, in template order: its full name first, then the last word of it. */
const pieceElementsOf = (html: string, name: string) => {
  const candidates = [name, name.split('-').at(-1) ?? name];
  const found: { start: number; html: string }[] = [];

  for (const candidate of candidates)
    for (const match of html.matchAll(OPENING_TAG)) {
      const classes = CLASS_ATTRIBUTE.exec(match[2] ?? '')?.[1]?.split(/\s+/u) ?? [];
      if (!classes.includes(candidate)) continue;

      const start = match.index;
      const end = elementEndOf(html, start, match[1] ?? '', match[3] === '/', start + match[0].length);

      if (end >= 0) found.push({ start, html: html.slice(start, end) });
    }

  return found;
};

type Element = { start: number; end: number; tag: string; attributes: string };

const elementAt = (html: string, match: RegExpExecArray): Element | null => {
  const end = elementEndOf(html, match.index, match[1] ?? '', match[3] === '/', match.index + match[0].length);

  return end >= 0 ? { start: match.index, end, tag: (match[1] ?? '').toLowerCase(), attributes: match[2] ?? '' } : null;
};

const childElementsOf = (html: string, element: Element) => {
  const opening = new RegExp(OPENING_TAG.source, 'iu').exec(html.slice(element.start, element.end));
  const children: Element[] = [];
  const tags = new RegExp(OPENING_TAG.source, 'giu');
  const scope = html.slice(0, element.end);

  tags.lastIndex = element.start + (opening?.[0].length ?? 0);
  for (let match = tags.exec(scope); match; match = tags.exec(scope)) {
    const child = elementAt(html, match);
    if (!child) break;
    children.push(child);
    tags.lastIndex = child.end;
  }

  return children;
};

const unlabelledChildrenOf = (html: string, element: Element) =>
  childElementsOf(html, element).filter(
    ({ attributes }) => !(CLASS_ATTRIBUTE.exec(attributes)?.[1]?.split(/\s+/u) ?? []).includes('label'),
  );

const mainElementOf = (html: string) => {
  const rootMatch = new RegExp(OPENING_TAG.source, 'iu').exec(html);
  const root = rootMatch ? elementAt(html, rootMatch) : null;
  if (!root || html.slice(0, root.start).trim() || html.slice(root.end).trim()) return [];

  const children = childElementsOf(html, root);
  const first = children.find(({ tag }) => tag === 'section') ?? children[0];
  let element = first ? (unlabelledChildrenOf(html, first)[0] ?? first) : root;

  for (;;) {
    const only = unlabelledChildrenOf(html, element);
    const child = only.length === 1 ? only[0] : undefined;
    if (!child || child.tag === 'svg') break;
    element = child;
  }

  return [{ start: element.start, html: html.slice(element.start, element.end) }];
};

const expressionsOf = (html: string) => [
  ...[...html.matchAll(INTERPOLATION)].map((match) => match[1] ?? ''),
  ...[...html.matchAll(BOUND_ATTRIBUTE)].map((match) => match[1] ?? ''),
];

const identifiersOf = (expression: string) =>
  [...expression.replace(STRING_LITERAL, "''").matchAll(IDENTIFIER)].map((match) => match[0]);

const dedented = (html: string, column: number) =>
  html
    .split('\n')
    .map((line, index) =>
      index === 0 ? line : `    ${line.slice(Math.min(column, line.length - line.trimStart().length))}`,
    )
    .join('\n');

const topLevelRulesOf = (css: string) => {
  const rules: { selector: string; body: string; text: string }[] = [];
  let index = 0;

  while (index < css.length) {
    const open = css.indexOf('{', index);
    if (open < 0) break;
    const close = closingIndexOf(css, open, '{', '}');
    if (close < 0) break;
    rules.push({
      selector: css.slice(index, open).trim(),
      body: css.slice(open + 1, close),
      text: css.slice(index, close + 1).trim(),
    });
    index = close + 1;
  }

  return rules;
};

/** The board's styles for the piece: its rules without `:host`, and the host's inherited declarations. */
const pieceStylesOf = (css: string) => {
  const rules = topLevelRulesOf(css);
  const inherited = rules
    .filter(({ selector }) => selector === ':host')
    .flatMap(({ body }) => body.split(';').map((declaration) => declaration.trim()))
    .filter((declaration) => INHERITED_PROPERTY.test(declaration.split(':')[0]?.trim() ?? ''));
  const host = [':host {', '  display: contents;', ...inherited.map((declaration) => `  ${declaration};`), '}'];

  return [host.join('\n'), ...rules.filter(({ selector }) => !selector.includes(':host')).map(({ text }) => text)]
    .join('\n\n')
    .split('\n')
    .map((line) => (line ? `    ${line.replace(/^ {4}/u, '')}` : line))
    .join('\n');
};

/**
 * Adds the named export of a board-only part's own component beside its default-exported board, drawn from the
 * first element of the board whose class names the part and that can be taken as it is. The board itself stays as it is. Returns null when the
 * part already has a named piece, or when its board holds no element the piece can be taken from as it is: one
 * that binds no name, so a board whose part element binds only its own `@for` variable gets none.
 */
export const namedPieceSourceOf = (source: string, product: string, part: string) => {
  const name = part.split('/').at(-1) ?? part;
  const className = pascalCaseOf(name);
  const board = DEFAULT_BOARD.exec(source);
  const decorator = board?.[0] ?? '';
  const template = TEMPLATE.exec(decorator)?.[1];

  if (!board || template === undefined || /\bexport\s+class\b/u.test(source)) return null;
  if (new RegExp(`\\b(?:class|const|function)\\s+${className}\\b`, 'u').test(source)) return null;

  const isTakenAsItIs = ({ html }: { html: string }) =>
    !expressionsOf(html).some((expression) => identifiersOf(expression).length) && !UNSUPPORTED_SYNTAX.test(html);
  const element = [...pieceElementsOf(template, name), ...mainElementOf(template)].find(isTakenAsItIs);

  if (!element) return null;

  const column = template.slice(0, element.start).split('\n').at(-1)?.length ?? 0;
  const pieceHtml = dedented(element.html, column);
  const imports = CUSTOM_ELEMENT.test(element.html) ? IMPORTS.exec(decorator)?.[1] : undefined;
  const styles = STYLES.exec(decorator)?.[1];
  const piece = [
    '@Component({',
    `  selector: 'et-${product}-${name}',`,
    `  template: \`\n    ${pieceHtml}\n  \`,`,
    ...(imports ? [`  imports: ${imports},`] : []),
    ...(styles === undefined ? [] : [`  styles: \`\n${pieceStylesOf(styles)}\n  \`,`]),
    '})',
    `export class ${className} {}`,
    '',
    '',
  ].join('\n');

  return source.slice(0, board.index) + piece + source.slice(board.index);
};

const TEMPLATE_KEYWORDS = new Set(['true', 'false', 'null', 'undefined', 'this', 'typeof']);

/**
 * Names the component state field that keeps a board-only part from getting a named piece: the first identifier of
 * the part element's bindings that no `@for` or `@let` of the template declares. Returns undefined when none is found.
 */
export const boundStateOf = (source: string, part: string) => {
  const name = part.split('/').at(-1) ?? part;
  const template = TEMPLATE.exec(DEFAULT_BOARD.exec(source)?.[0] ?? '')?.[1];

  if (template === undefined) return undefined;

  const declared = new Set(
    [...template.matchAll(/@for\s*\(\s*([A-Za-z_$][\w$]*)|@let\s+([A-Za-z_$][\w$]*)/gu)].map(
      (match) => match[1] ?? match[2],
    ),
  );
  const element = [...pieceElementsOf(template, name), ...mainElementOf(template)][0];
  const identifiers = element ? expressionsOf(element.html).flatMap(identifiersOf) : [];

  return identifiers.find((identifier) => !declared.has(identifier) && !TEMPLATE_KEYWORDS.has(identifier));
};

/** Writes the named piece of a merged board-only part into its file once. Returns whether it wrote one. */
export const writeNamedPiece = (product: string, part: MergedPart) => {
  if (part.exports.some(({ isDefault }) => !isDefault)) return false;

  const source = namedPieceSourceOf(readFileSync(part.file, 'utf8'), product, part.part);

  if (source === null) return false;
  writeFileSync(part.file, source);

  return true;
};
