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
const LOOP_HEADER = /^\s*([A-Za-z_]\w*)\s+of\s+([\s\S]*?)\s*;\s*track\b/u;
const FIRST_LITERAL = /^\[\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?)\s*[,\]]/u;
const VOID_ELEMENTS = new Set(['area', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr']);
const INHERITED_PROPERTY = /^(?:color|font(?:-[\w-]+)?|line-height|letter-spacing|text-transform)$/u;
const CUSTOM_ELEMENT = /<[a-z]+-[\w-]*|\set-[\w-]+/u;

type Loop = { variable: string; defaultValue: string };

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

/** The `@for` blocks open at `end`, outermost first; null when one cannot be read. */
const enclosingLoopsOf = (html: string, end: number): Loop[] | null => {
  const stack: (Loop | 'block' | null)[] = [];
  let index = 0;

  while (index < end) {
    if (html.startsWith('{{', index)) {
      const close = html.indexOf('}}', index);
      index = close < 0 ? end : close + 2;
    } else if (html[index] === '<') {
      const close = closingIndexOf(html, index, '<', '>');
      index = close < 0 ? end : close + 1;
    } else if (html[index] === '@') {
      const keyword = /^@(\w+)(?:\s+if)?\s*/u.exec(html.slice(index));
      let next = index + (keyword?.[0].length ?? 1);
      let header: string | null = null;

      if (html[next] === '(') {
        const close = closingIndexOf(html, next, '(', ')');
        if (close < 0) return null;
        header = html.slice(next + 1, close);
        next = close + 1;
      }
      while (/\s/u.test(html[next] ?? '')) next++;
      if (keyword && html[next] === '{') {
        if (keyword[1] === 'for') {
          const loop = header === null ? null : LOOP_HEADER.exec(header);
          const literal = loop ? FIRST_LITERAL.exec(loop[2] ?? '') : null;
          stack.push(loop && literal ? { variable: loop[1] ?? '', defaultValue: literal[1] ?? '' } : null);
        } else stack.push('block');
        next++;
      }
      index = next;
    } else {
      if (html[index] === '}') stack.pop();
      index++;
    }
  }

  return stack.some((entry) => entry === null) ? null : stack.filter((entry): entry is Loop => entry !== 'block');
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

/** The first element whose class names the part: its full name first, then the last word of it. */
const pieceElementOf = (html: string, name: string) => {
  const candidates = [name, name.split('-').at(-1) ?? name];

  for (const candidate of candidates)
    for (const match of html.matchAll(OPENING_TAG)) {
      const classes = CLASS_ATTRIBUTE.exec(match[2] ?? '')?.[1]?.split(/\s+/u) ?? [];
      if (!classes.includes(candidate)) continue;

      const start = match.index;
      const end = elementEndOf(html, start, match[1] ?? '', match[3] === '/', start + match[0].length);

      return end < 0 ? null : { start, html: html.slice(start, end) };
    }

  return null;
};

const expressionsOf = (html: string) => [
  ...[...html.matchAll(INTERPOLATION)].map((match) => match[1] ?? ''),
  ...[...html.matchAll(BOUND_ATTRIBUTE)].map((match) => match[1] ?? ''),
];

const identifiersOf = (expression: string) =>
  [...expression.replace(STRING_LITERAL, "''").matchAll(IDENTIFIER)].map((match) => match[0]);

const STRING_OR_IDENTIFIER = new RegExp(`${STRING_LITERAL.source}|${IDENTIFIER.source}`, 'gu');

const callingSignals = (expression: string, inputs: Set<string>) =>
  expression.replace(STRING_OR_IDENTIFIER, (token) => (inputs.has(token) ? `${token}()` : token));

const withInputsCalled = (html: string, inputs: Set<string>) =>
  html
    .replace(INTERPOLATION, (_, expression: string) => `{{${callingSignals(expression, inputs)}}}`)
    .replace(BOUND_ATTRIBUTE, (attribute: string, expression: string) =>
      attribute.replace(`"${expression}"`, `"${callingSignals(expression, inputs)}"`),
    );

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

const withInputImported = (source: string) => {
  const core = /import\s*\{([^}]*)\}\s*from\s*'@angular\/core';/u.exec(source);

  if (!core) return `import { input } from '@angular/core';\n${source}`;
  if (/\binput\b/u.test(core[1] ?? '')) return source;

  const names = [...(core[1] ?? '').split(',').map((name) => name.trim()), 'input'].filter(Boolean);

  return source.replace(core[0], `import { ${names.join(', ')} } from '@angular/core';`);
};

/**
 * Adds the named export of a board-only part's own component beside its default-exported board, drawn from the
 * first element of the board whose class names the part. The board itself stays as it is. Returns null when the
 * part already has a named piece, or when its board holds no element the piece can be taken from as it is.
 */
export const namedPieceSourceOf = (source: string, product: string, part: string) => {
  const name = part.split('/').at(-1) ?? part;
  const className = pascalCaseOf(name);
  const board = DEFAULT_BOARD.exec(source);
  const decorator = board?.[0] ?? '';
  const template = TEMPLATE.exec(decorator)?.[1];

  if (!board || template === undefined || /\bexport\s+class\b/u.test(source)) return null;
  if (new RegExp(`\\b(?:class|const|function)\\s+${className}\\b`, 'u').test(source)) return null;

  const element = pieceElementOf(template, name);
  const loops = element && enclosingLoopsOf(template, element.start);

  if (!element || !loops || UNSUPPORTED_SYNTAX.test(element.html)) return null;

  const inputs = new Set(loops.map(({ variable }) => variable));
  const identifiers = expressionsOf(element.html).flatMap(identifiersOf);

  if (identifiers.some((identifier) => !inputs.has(identifier))) return null;

  const used = loops.filter(({ variable }) => identifiers.includes(variable));
  const column = template.slice(0, element.start).split('\n').at(-1)?.length ?? 0;
  const pieceHtml = dedented(withInputsCalled(element.html, new Set(used.map(({ variable }) => variable))), column);
  const imports = CUSTOM_ELEMENT.test(element.html) ? IMPORTS.exec(decorator)?.[1] : undefined;
  const styles = STYLES.exec(decorator)?.[1];
  const piece = [
    '@Component({',
    `  selector: 'et-${product}-${name}',`,
    `  template: \`\n    ${pieceHtml}\n  \`,`,
    ...(imports ? [`  imports: ${imports},`] : []),
    ...(styles === undefined ? [] : [`  styles: \`\n${pieceStylesOf(styles)}\n  \`,`]),
    '})',
    `export class ${className} {`,
    ...used.map(({ variable, defaultValue }) => `  readonly ${variable} = input(${defaultValue});`),
    '}',
    '',
    '',
  ].join('\n');
  const withPiece = source.slice(0, board.index) + piece + source.slice(board.index);

  return used.length ? withInputImported(withPiece) : withPiece;
};

/** Writes the named piece of a merged board-only part into its file once. Returns whether it wrote one. */
export const writeNamedPiece = (product: string, part: MergedPart) => {
  if (part.exports.some(({ isDefault }) => !isDefault)) return false;

  const source = namedPieceSourceOf(readFileSync(part.file, 'utf8'), product, part.part);

  if (source === null) return false;
  writeFileSync(part.file, source);

  return true;
};
