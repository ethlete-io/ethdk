import ts from 'typescript';
import { onceByContent } from './by-content.mjs';
import { classOf } from './split-class.mjs';

const nameTextOf = (name) => (name && (ts.isIdentifier(name) || ts.isStringLiteralLike(name)) ? name.text : null);

const decoratorIn = (node, name) =>
  (ts.getDecorators(node) ?? [])
    .map(({ expression }) => expression)
    .find((one) => ts.isCallExpression(one) && one.expression.getText() === name);

/** What `node` stands for: itself, or the value of the constant it names at the top of its file. */
const valueOf = (node, depth = 0) => {
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node))
    return valueOf(node.expression, depth);
  if (!ts.isIdentifier(node) || depth > 9) return node;
  const declared = node
    .getSourceFile()
    .statements.filter(ts.isVariableStatement)
    .flatMap(({ declarationList }) => [...declarationList.declarations])
    .find(({ name }) => nameTextOf(name) === node.text);

  return declared?.initializer ? valueOf(declared.initializer, depth + 1) : node;
};

const textOf = (written) => {
  const node = valueOf(written);
  if (ts.isStringLiteralLike(node)) return node.text;
  const parts = ts.isTemplateExpression(node)
    ? [node.head.text, ...node.templateSpans.flatMap(({ expression, literal }) => [textOf(expression), literal.text])]
    : ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken
      ? [textOf(node.left), textOf(node.right)]
      : [null];

  return parts.includes(null) ? null : parts.join('');
};

const propertyIn = (object, name) =>
  object?.properties.find((one) => ts.isPropertyAssignment(one) && nameTextOf(one.name) === name)?.initializer;

/** The classes a component gives its own tag in its decorator, in the order written, as `{ isBound, text, code }`: `text` is null when only running its `code` tells it, and what `isBound` is an expression. */
export const hostClassesOf = onceByContent((source) => {
  if (!/\bhost\b/u.test(source ?? '')) return [];
  const declared = classOf(ts.createSourceFile('component.ts', source, ts.ScriptTarget.Latest, true));
  const [options] = (declared && decoratorIn(declared, 'Component')?.arguments) ?? [];
  const written = options && ts.isObjectLiteralExpression(options) && propertyIn(options, 'host');
  const host = written && valueOf(written);
  if (!host || !ts.isObjectLiteralExpression(host)) return [];

  return host.properties.flatMap((one) => {
    const name = nameTextOf(one.name);
    if (!ts.isPropertyAssignment(one) || (name !== 'class' && name !== '[class]')) return [];
    const text = textOf(one.initializer);

    return [
      {
        isBound: name === '[class]',
        text: text === null ? null : text.replace(/\s+/gu, ' ').trim(),
        code: one.initializer.getText(),
      },
    ];
  });
});

export const hostLookOf = (source) =>
  JSON.stringify(hostClassesOf(source).map(({ isBound, text, code }) => [isBound, text ?? code, text === null]));

/** `text` as a string in code; with a quote it does not hold, so that Tailwind reads its class names as they are. */
const quotedOf = (text, quotes) => {
  const free = quotes.find((quote) => !text.includes(quote) && !(quote === '`' && text.includes('${')));

  return free && !text.includes('\\') ? `${free}${text}${free}` : JSON.stringify(text);
};

/** One class of `hostClassesOf` as an entry of a `host`. */
export const hostClassEntryOf = ({ isBound, text, code }) => {
  const value = text === null ? code : quotedOf(text, isBound ? ['`', '"', "'"] : ['"', "'", '`']);

  return `${isBound ? "'[class]'" : 'class'}: ${value}`;
};

/** Whether the class `declared` binds the classes of its own tag in a member. */
export const bindsOwnClass = (declared) =>
  declared.members.some((member) => {
    const bound = decoratorIn(member, 'HostBinding');
    const [name] = bound?.arguments ?? [];

    return bound && (name ? nameTextOf(name) : nameTextOf(member.name)) === 'class';
  });
