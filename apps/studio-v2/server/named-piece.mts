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
const UNSUPPORTED_WITH_MEMBERS = /@defer\b|\s[*#][\w-]+|\$\{/u;
const DECLARED_NAME = /@for\s*\(\s*([A-Za-z_$][\w$]*)|@let\s+([A-Za-z_$][\w$]*)|\blet\s+([A-Za-z_$][\w$]*)\s*=/gu;
const IMPLICIT_NAME = /^\$(?:index|first|last|even|odd|count|event|implicit)$/u;
const FIELD =
  /^(?:(?:public|protected|private|readonly|static|override)\s+)*([A-Za-z_$][\w$]*)\s*[!?]?\s*(?::[^=]*)?=(?!=)/u;
const LEADING_COMMENT = /^\s*(?:\/\*[\s\S]*?\*\/|\/\/[^\n]*)\s*/u;
const THIS_MEMBER = /\bthis\.([A-Za-z_$][\w$]*)/gu;
const BLOCK_HEADER = /@(?:for|if|else\s+if|switch|case)\s*\(/gu;
const LET_VALUE = /@let\s+[A-Za-z_$][\w$]*\s*=\s*([^;]*)/gu;
const BLOCK_KEYWORD = /^(?:of|track|let|as)$/u;
const STRING_LITERAL = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/gu;
const IDENTIFIER = /(?<![.\w$])[A-Za-z_$][\w$]*/gu;
const TEMPLATE_KEYWORDS = new Set(['true', 'false', 'null', 'undefined', 'this', 'typeof']);
const VOID_ELEMENTS = new Set(['area', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr']);
const INHERITED_PROPERTY = /^(?:color|font(?:-[\w-]+)?|line-height|letter-spacing|text-transform)$/u;
const CUSTOM_ELEMENT = /<[a-z]+-[\w-]*|\set-[\w-]+/u;

export const pascalCaseOf = (name: string) =>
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

const declaredNamesOf = (html: string) =>
  new Set([...html.matchAll(DECLARED_NAME)].map((match) => match[1] ?? match[2] ?? match[3]));

const blockExpressionsOf = (html: string) => [
  ...[...html.matchAll(BLOCK_HEADER)].map((match) => {
    const open = match.index + match[0].length - 1;
    return html.slice(open + 1, closingIndexOf(html, open, '(', ')'));
  }),
  ...[...html.matchAll(LET_VALUE)].map((match) => match[1] ?? ''),
];

const freeNamesOf = (html: string) => {
  const declared = declaredNamesOf(html);
  const names = [...expressionsOf(html), ...blockExpressionsOf(html)].flatMap(identifiersOf);

  return [
    ...new Set(
      names.filter(
        (name) =>
          !declared.has(name) && !TEMPLATE_KEYWORDS.has(name) && !BLOCK_KEYWORD.test(name) && !IMPLICIT_NAME.test(name),
      ),
    ),
  ];
};

const hasBalancedBlocks = (html: string) => {
  let depth = 0;

  for (const char of html.replace(INTERPOLATION, '').replace(STRING_LITERAL, "''")) {
    if (char === '{') depth++;
    else if (char === '}' && --depth < 0) return false;
  }

  return depth === 0;
};

/** The top-level statements of a class body, split at semicolons outside brackets, strings and templates. */
const statementsOf = (body: string) => {
  const statements: string[] = [];
  let depth = 0;
  let start = 0;

  for (let index = 0; index < body.length; index++) {
    const char = body[index];

    if (char === "'" || char === '"' || char === '`') {
      for (index++; index < body.length && body[index] !== char; index++) if (body[index] === '\\') index++;
    } else if (char === '(' || char === '[' || char === '{') depth++;
    else if (char === ')' || char === ']' || char === '}') depth--;
    else if (char === ';' && depth === 0) {
      statements.push(body.slice(start, index));
      start = index + 1;
    }
  }

  return [...statements, body.slice(start)]
    .map((statement) => {
      let text = statement;
      while (LEADING_COMMENT.test(text) && text.trim()) text = text.replace(LEADING_COMMENT, '');
      return text.trim();
    })
    .filter(Boolean);
};

/** The fields of the board class by name, or null when its body holds anything but field declarations. */
const boardFieldsOf = (source: string, boardEnd: number) => {
  const open = source.indexOf('{', boardEnd);
  const close = open < 0 ? -1 : closingIndexOf(source, open, '{', '}');
  if (close < 0) return null;

  const fields = new Map<string, string>();

  for (const statement of statementsOf(source.slice(open + 1, close))) {
    const name = FIELD.exec(statement)?.[1];
    if (!name) return null;
    fields.set(name, statement);
  }

  return fields;
};

/** The field declarations a piece needs for the names it binds, in board order, or null when one is no field. */
const fieldsForNames = (fields: Map<string, string>, names: string[]) => {
  const wanted = new Set<string>();
  const pending = [...names];

  for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
    if (wanted.has(name)) continue;
    const statement = fields.get(name);
    if (statement === undefined) return null;
    wanted.add(name);
    pending.push(...[...statement.matchAll(THIS_MEMBER)].map((match) => match[1] ?? ''));
  }

  return [...fields].filter(([name]) => wanted.has(name)).map(([, statement]) => statement);
};

/** The elements enclosing `position`, innermost first, up to the first one that holds a section or a board label. */
const enclosingElementsOf = (html: string, position: number) => {
  const enclosing: Element[] = [];

  for (const match of html.matchAll(new RegExp(OPENING_TAG.source, 'giu'))) {
    if (match.index >= position) break;
    const element = elementAt(html, match as RegExpExecArray);
    if (element && element.end > position) enclosing.unshift(element);
  }

  const isBoardFrame = (element: Element) =>
    element.tag === 'section' ||
    childElementsOf(html, element).some(({ attributes }) =>
      (CLASS_ATTRIBUTE.exec(attributes)?.[1]?.split(/\s+/u) ?? []).includes('label'),
    );
  const frame = enclosing.findIndex(isBoardFrame);

  return (frame < 0 ? enclosing : enclosing.slice(0, frame)).map(({ start, end }) => ({
    start,
    html: html.slice(start, end),
  }));
};

const FOR_HEADER = /@for\s*\(\s*([A-Za-z_$][\w$]*)\s+of\s+([^;)]+)/gu;
const SIGNAL_FIELD =
  /^(?:(?:public|protected|private|readonly)\s+)*[A-Za-z_$][\w$]*\s*=\s*signal(<[^>]*>)?\(([\s\S]*)\)$/u;
const ANGULAR_CORE_IMPORT = /import\s*\{([^}]*)\}\s*from\s*'@angular\/core';/u;
const EXPRESSION_TOKEN = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|(?<![.\w$])[A-Za-z_$][\w$]*/gu;

/** The item variables of the `@for` blocks enclosing `position`, with the expression each iterates. */
const enclosingLoopsOf = (html: string, position: number) => {
  const loops = new Map<string, string>();

  for (const match of html.matchAll(FOR_HEADER)) {
    if (match.index >= position) break;
    const headerEnd = closingIndexOf(html, match.index + match[0].indexOf('('), '(', ')');
    const blockOpen = headerEnd < 0 ? -1 : html.indexOf('{', headerEnd);
    if (blockOpen >= 0 && closingIndexOf(html, blockOpen, '{', '}') > position)
      loops.set(match[1] ?? '', (match[2] ?? '').trim());
  }

  return loops;
};

const topLevelItemsOf = (text: string) => {
  const items: string[] = [];
  let depth = 0;
  let start = 0;

  for (let index = 0; index < text.length; index++) {
    const char = text[index];

    if (char === "'" || char === '"') {
      for (index++; index < text.length && text[index] !== char; index++) if (text[index] === '\\') index++;
    } else if (char === '(' || char === '[' || char === '{') depth++;
    else if (char === ')' || char === ']' || char === '}') depth--;
    else if (char === ',' && depth === 0) {
      items.push(text.slice(start, index));
      start = index + 1;
    }
  }

  return [...items, text.slice(start)].map((item) => item.trim()).filter(Boolean);
};

const literalTypeOf = (value: string): string | null => {
  if (/^(?:'[^']*'|"[^"]*")$/u.test(value)) return 'string';
  if (/^-?\d[\d_.]*$/u.test(value)) return 'number';
  if (/^(?:true|false)$/u.test(value)) return 'boolean';
  if (!value.startsWith('{') || closingIndexOf(value, 0, '{', '}') !== value.length - 1) return null;

  const members = topLevelItemsOf(value.slice(1, -1)).map((member) => {
    const [, key, memberValue] = /^([A-Za-z_$][\w$]*)\s*:\s*([\s\S]+)$/u.exec(member) ?? [];
    const type = memberValue === undefined ? null : literalTypeOf(memberValue.trim());
    return key && type ? `${key}: ${type}` : null;
  });

  return members.length && members.every(Boolean) ? `{ ${members.join('; ')} }` : null;
};

/** The type of one item of the array literal a board field holds, or null when its first item is no plain literal. */
const itemTypeOf = (statement: string | undefined) => {
  const value = statement?.slice(FIELD.exec(statement)?.[0].length ?? statement.length).trim() ?? '';
  if (!value.startsWith('[') || closingIndexOf(value, 0, '[', ']') !== value.length - 1) return null;

  const first = topLevelItemsOf(value.slice(1, -1))[0];
  return first === undefined ? null : literalTypeOf(first);
};

/** The first item and its type of an inline array literal of plain literals, or null. */
const inlineItemOf = (expression: string) => {
  const value = expression.trim();
  if (!value.startsWith('[') || closingIndexOf(value, 0, '[', ']') !== value.length - 1) return null;

  const first = topLevelItemsOf(value.slice(1, -1))[0];
  const type = first === undefined ? null : literalTypeOf(first);

  return first !== undefined && type && !first.startsWith('{') ? { first, type } : null;
};

const withCalledNames = (html: string, names: Set<string>) => {
  const called = (expression: string) =>
    expression.replace(EXPRESSION_TOKEN, (token) => (names.has(token) ? `${token}()` : token));

  return html
    .replace(INTERPOLATION, (_, expression: string) => `{{${called(expression)}}}`)
    .replace(
      BOUND_ATTRIBUTE,
      (whole, expression: string) => `${whole.slice(0, whole.length - expression.length - 1)}${called(expression)}"`,
    );
};

/**
 * A part element as a piece whose free names become its inputs: an enclosing `@for` item over an array field with
 * plain literal items becomes a required input, a `signal` field of the board a `model`. Null when a name fits neither.
 */
const pieceWithInputsOf = (
  template: string,
  element: { start: number; html: string },
  fields: Map<string, string> | null,
) => {
  if (!fields || UNSUPPORTED_SYNTAX.test(element.html)) return null;

  const loops = enclosingLoopsOf(template, element.start);
  const items = new Set<string>();
  const declarations: string[] = [];
  const models: string[] = [];
  let hasInlineItem = false;

  for (const name of freeNamesOf(element.html)) {
    const iterated = loops.get(name);
    const type = iterated === undefined ? null : itemTypeOf(fields.get(iterated));
    const inline = iterated === undefined || type ? null : inlineItemOf(iterated);
    const state = SIGNAL_FIELD.exec(fields.get(name) ?? '');

    if (inline) {
      hasInlineItem = true;
      items.add(name);
      declarations.push(`readonly ${name} = input<${inline.type}>(${inline.first})`);
    } else if (type) {
      items.add(name);
      declarations.push(`readonly ${name} = input.required<${type}>()`);
    } else if (iterated === undefined && state && !state[0].includes('this.')) {
      models.push(`readonly ${name} = model${state[1] ?? ''}(${state[2]})`);
    } else return null;
  }

  if (!items.size || (hasInlineItem && models.length)) return null;

  return {
    html: withCalledNames(element.html, items),
    fields: [...declarations, ...models],
    coreNames: models.length ? ['input', 'model'] : ['input'],
  };
};

const withAngularCoreNames = (source: string, names: string[]) => {
  const match = ANGULAR_CORE_IMPORT.exec(source);
  if (!match) return null;

  const imported = new Set(
    (match[1] ?? '')
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean),
  );
  const all = [...new Set([...imported, ...names])].sort((a, b) => a.localeCompare(b));

  return source.replace(ANGULAR_CORE_IMPORT, `import { ${all.join(', ')} } from '@angular/core';`);
};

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
 * first element of the board whose class names the part and that can be taken as it is: one that binds no name.
 * Without one, it takes a part element whose names are an enclosing `@for` item and signal fields of the board as
 * inputs; failing that, the first part element or enclosing element whose names are all its own `@for`/`@let`
 * variables or fields of the board, with those fields copied into the piece. The board itself stays as it is.
 * Returns null when the part already has a named piece or no element qualifies.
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
  const partElements = pieceElementsOf(template, name);
  const mainElements = mainElementOf(template);
  const fields = boardFieldsOf(source, board.index + board[0].length);
  const fieldsOf = ({ html }: { html: string }) =>
    fields && !UNSUPPORTED_WITH_MEMBERS.test(html) && hasBalancedBlocks(html)
      ? fieldsForNames(fields, freeNamesOf(html))
      : null;
  const firstInLoop = partElements[0] && enclosingLoopsOf(template, partElements[0].start).size > 0;
  const firstWithInputs = firstInLoop
    ? { element: partElements[0], piece: pieceWithInputsOf(template, partElements[0], fields) }
    : undefined;
  const asItIs = firstWithInputs?.piece ? undefined : [...partElements, ...mainElements].find(isTakenAsItIs);
  const withInputs = firstWithInputs?.piece
    ? firstWithInputs
    : asItIs
      ? undefined
      : partElements
          .map((element) => ({ element, piece: pieceWithInputsOf(template, element, fields) }))
          .find((candidate) => candidate.piece !== null);
  const withFields =
    asItIs || withInputs
      ? undefined
      : [
          ...partElements.flatMap((element) => [element, ...enclosingElementsOf(template, element.start)]),
          ...mainElements,
        ]
          .map((element) => ({ element, fields: fieldsOf(element) }))
          .find((candidate) => candidate.fields !== null);
  const element = asItIs ?? withInputs?.element ?? withFields?.element;
  const head = withInputs ? withAngularCoreNames(source, withInputs.piece?.coreNames ?? []) : source;

  if (!element || head === null) return null;

  const column = template.slice(0, element.start).split('\n').at(-1)?.length ?? 0;
  const pieceHtml = dedented(withInputs?.piece?.html ?? element.html, column);
  const pieceFields = withInputs?.piece?.fields ?? withFields?.fields ?? [];
  const boardAt = board.index + head.length - source.length;
  const imports = CUSTOM_ELEMENT.test(element.html) ? IMPORTS.exec(decorator)?.[1] : undefined;
  const styles = STYLES.exec(decorator)?.[1];
  const piece = [
    '@Component({',
    `  selector: 'et-${product}-${name}',`,
    `  template: \`\n    ${pieceHtml}\n  \`,`,
    ...(imports ? [`  imports: ${imports},`] : []),
    ...(styles === undefined ? [] : [`  styles: \`\n${pieceStylesOf(styles)}\n  \`,`]),
    '})',
    ...(pieceFields.length
      ? [`export class ${className} {`, ...pieceFields.map((field) => `  ${field};`), '}']
      : [`export class ${className} {}`]),
    '',
    '',
  ].join('\n');

  return head.slice(0, boardAt) + piece + head.slice(boardAt);
};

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
