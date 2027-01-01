import {
  ASTWithSource,
  BindingType,
  Call,
  CombinedRecursiveAstVisitor,
  Conditional,
  ImplicitReceiver,
  Interpolation,
  LiteralArray,
  LiteralMap,
  LiteralPrimitive,
  PropertyRead,
  SafePropertyRead,
  TemplateLiteral,
  ThisReceiver,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstForLoopBlock,
  TmplAstIfBlock,
  Unary,
} from '@angular/compiler';
import ts from 'typescript';
import { classOf } from './split-class.mjs';
import { parsedOnce } from './parsed-once.mjs';

const FILE = 'baustein.html';
const escaped = (text) =>
  String(text).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('{', '&#123;');
const nodesOf = (html) => {
  const { nodes, errors } = parsedOnce(html, FILE, { preserveWhitespaces: true });

  return errors?.length ? null : nodes;
};

const inputCallOf = (name) => `${name.toLowerCase()}()`;

export const inputAliasesOf = (source) => {
  const file = ts.createSourceFile('baustein.ts', source, ts.ScriptTarget.Latest, true);
  const aliases = new Map();
  for (const { name, initializer } of classOf(file)?.members ?? []) {
    if (!name || !ts.isIdentifier(name) || !initializer || !ts.isCallExpression(initializer)) continue;
    const callee = initializer.expression.getText();
    if (callee !== 'input' && callee !== 'input.required') continue;
    const options = initializer.arguments[callee === 'input' ? 1 : 0];
    if (options && !ts.isObjectLiteralExpression(options)) continue;
    const properties = options?.properties ?? [];
    if (
      properties.some((one) => !ts.isPropertyAssignment(one) || !('text' in one.name) || one.name.text === 'transform')
    )
      continue;
    const alias = properties.find((one) => one.name.text === 'alias')?.initializer;
    if (alias && !ts.isStringLiteralLike(alias)) continue;
    aliases.set(alias?.text ?? name.text, inputCallOf(name.text));
  }

  return aliases;
};

export const placedInputScopeOf = ({ attributes, inputs }, aliases, scope) => {
  const values = new Map();
  for (const { name, value } of attributes) if (aliases.has(name)) values.set(aliases.get(name), { value });
  for (const { name, type, value } of inputs) {
    if (!aliases.has(name) || (type !== BindingType.Property && type !== BindingType.TwoWay)) continue;
    const found = valueOf(value, scope);
    if (found) values.set(aliases.get(name), found);
    else values.delete(aliases.get(name));
  }

  return values;
};

/** The only functions `valueOf` may call: any other one is a method of a value, which has no receiver here. */
const signalStarts = new WeakSet();
const isOwn = (receiver) => receiver instanceof ImplicitReceiver || receiver instanceof ThisReceiver;

/** What an expression is with the values in `scope`: `{ value }`, or null where it reads anything else. */
export const valueOf = (ast, scope = new Map()) => {
  if (ast instanceof ASTWithSource) return valueOf(ast.ast, scope);
  if (ast instanceof LiteralPrimitive) return { value: ast.value };
  if (ast instanceof Unary) {
    const of = valueOf(ast.expr, scope);

    return of && { value: ast.operator === '-' ? -of.value : +of.value };
  }
  if (ast instanceof Conditional) {
    const test = valueOf(ast.condition, scope);

    return test && valueOf(test.value ? ast.trueExp : ast.falseExp, scope);
  }
  if (ast instanceof TemplateLiteral || ast instanceof Interpolation) {
    const strings = ast instanceof TemplateLiteral ? ast.elements.map(({ text }) => text) : ast.strings;
    const values = ast.expressions.map((one) => valueOf(one, scope));

    return values.every(Boolean)
      ? { value: strings.map((text, index) => text + (values[index]?.value ?? '')).join('') }
      : null;
  }
  if (ast instanceof LiteralArray) {
    const items = ast.expressions.map((one) => valueOf(one, scope));

    return items.every(Boolean) ? { value: items.map(({ value }) => value) } : null;
  }
  if (ast instanceof LiteralMap) {
    const items = ast.values.map((one) => valueOf(one, scope));

    return items.every(Boolean)
      ? { value: Object.fromEntries(items.map(({ value }, index) => [ast.keys[index].key, value])) }
      : null;
  }
  if (ast instanceof Call && !ast.args.length && ast.receiver instanceof PropertyRead) {
    const { name, receiver } = ast.receiver;
    if (isOwn(receiver)) return scope.get(inputCallOf(name), ast.receiver) ?? null;
    const held = valueOf(ast.receiver, scope)?.value;

    return signalStarts.has(held) ? { value: held() } : null;
  }
  if (!(ast instanceof PropertyRead)) return null;
  if (isOwn(ast.receiver)) return scope.get(ast.name, ast) ?? null;
  const from = valueOf(ast.receiver, scope);

  return from ? { value: from.value?.[ast.name] } : null;
};

const filled = (html, nodes, scope, from, to) => {
  let out = '';
  let at = from;
  const put = (start, end, text) => {
    out += html.slice(at, start) + text;
    at = end;
  };
  const without = (...names) => new Map([...scope].filter(([name]) => !names.includes(name)));
  /** A block that nothing decides keeps its head; what is known in `list` is written in. */
  const fill = (list, inner) => {
    if (list.length) put(list[0].sourceSpan.start.offset, list.at(-1).sourceSpan.end.offset, inside(list, inner));
  };
  const inside = (list, inner = scope) =>
    list.length ? filled(html, list, inner, list[0].sourceSpan.start.offset, list.at(-1).sourceSpan.end.offset) : '';
  for (const node of nodes) {
    const { start, end } = node.sourceSpan;
    if (node instanceof TmplAstElement) {
      for (const input of node.inputs) {
        const { start: first, end: last } = input.sourceSpan;
        const [, binding] = /^\[([\w-]+)\]/u.exec(html.slice(first.offset, last.offset)) ?? [];
        const name = binding ?? (input.name === 'class' && input.value.ast instanceof Interpolation ? 'class' : null);
        const found = name && valueOf(input.value, scope);
        if (!found) continue;
        const { value } = found;
        const isText = typeof value === 'string';
        const text = isText ? `${name}="${escaped(value)}"` : `[${name}]="${escaped(JSON.stringify(value ?? null))}"`;
        put(first.offset, last.offset, text);
      }
      if (node.children.length) {
        const [first] = node.children;
        put(first.sourceSpan.start.offset, node.children.at(-1).sourceSpan.end.offset, inside(node.children));
      }
    } else if (node instanceof TmplAstBoundText) {
      const { strings, expressions } = node.value.ast;
      const values = expressions.map((one) => valueOf(one, scope));
      if (values.every(Boolean))
        put(
          start.offset,
          end.offset,
          strings.map((text, index) => escaped(text + (values[index]?.value ?? ''))).join(''),
        );
    } else if (node instanceof TmplAstForLoopBlock) {
      const rows = valueOf(node.expression, scope)?.value;
      if (Array.isArray(rows))
        put(
          start.offset,
          end.offset,
          rows.length
            ? rows.map((value) => inside(node.children, new Map([...scope, [node.item.name, { value }]]))).join('')
            : inside(node.empty?.children ?? []),
        );
      else {
        fill(node.children, without(node.item.name, ...node.contextVariables.map(({ name }) => name)));
        fill(node.empty?.children ?? [], scope);
      }
    } else if (node instanceof TmplAstIfBlock) {
      const tests = node.branches.map(({ expression }) => (expression ? valueOf(expression, scope) : { value: true }));
      if (tests.every(Boolean)) {
        const index = tests.findIndex(({ value }) => value);
        const { children = [], expressionAlias } = node.branches[index] ?? {};
        put(
          start.offset,
          end.offset,
          inside(children, expressionAlias ? new Map([...scope, [expressionAlias.name, tests[index]]]) : scope),
        );
      } else for (const { children, expressionAlias } of node.branches) fill(children, without(expressionAlias?.name));
    }
  }

  return out + html.slice(at, to);
};

const expressionOf = (text) => {
  const [element] = nodesOf(`<i [x]="${text.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"></i>`) ?? [];

  return element?.inputs?.[0]?.value;
};

/** What an expression written in a class or an attribute is, where it reads nothing: `{ value }`, or null. */
const literalOf = (text) => {
  const expression = expressionOf(text);

  return expression ? valueOf(expression, new Map()) : null;
};

/** Each `signal` of a class as a function of its start value, which JSON writes as that value. */
const signalsOf = (members) =>
  members.flatMap(({ name, initializer }) => {
    if (!initializer || !ts.isCallExpression(initializer) || initializer.expression.getText() !== 'signal') return [];
    const found = literalOf(initializer.arguments[0]?.getText() ?? '');
    if (!found) return [];
    const start = () => found.value;
    start.toJSON = start;
    signalStarts.add(start);

    return [[name.getText(), { value: start }]];
  });

/** As `valueOf`, but an object keeps the fields that are known and leaves out the others. */
const rowsValueOf = (ast, scope) => {
  if (ast instanceof ASTWithSource) return rowsValueOf(ast.ast, scope);
  if (ast instanceof LiteralArray) {
    const items = ast.expressions.map((one) => rowsValueOf(one, scope));

    return items.every(Boolean) ? { value: items.map(({ value }) => value) } : null;
  }
  if (!(ast instanceof LiteralMap)) return valueOf(ast, scope);
  const fields = ast.values.flatMap((one, index) => {
    const found = rowsValueOf(one, scope);

    return found ? [[ast.keys[index].key, found.value]] : [];
  });

  return { value: Object.fromEntries(fields) };
};

/** The members of a class that are a literal, or a getter of one or of a value in `scope`, as `[name, { value }]`. */
export const classValuesOf = (source, scope) => {
  const file = ts.createSourceFile('baustein.ts', source, ts.ScriptTarget.Latest, true);
  const members = classOf(file)?.members ?? [];
  const own = new Map([...scope, ...signalsOf(members)]);

  return members.flatMap((member) => {
    const [only] = (ts.isGetAccessorDeclaration(member) && member.body?.statements) || [];
    const written = ts.isPropertyDeclaration(member)
      ? member.initializer
      : only && ts.isReturnStatement(only) && only.expression;
    const plain =
      written && (ts.isAsExpression(written) || ts.isSatisfiesExpression(written)) ? written.expression : written;
    const expression = plain && expressionOf(plain.getText());
    const found = expression && rowsValueOf(expression, own);

    return found ? [[member.name.getText(), found]] : [];
  });
};

/** The name a plain property read such as `one.name` starts from, or null for any other expression. */
const rootOf = (text) => {
  let ast = expressionOf(text)?.ast;
  while (ast instanceof PropertyRead || ast instanceof SafePropertyRead) {
    if (ast.receiver instanceof ImplicitReceiver) return ast.name;
    ast = ast.receiver;
  }

  return null;
};

/** `html` with each call of an input in `reads` replaced by the property read its place hands to it. */
const withReads = (html, nodes, reads) => {
  if (!reads.size) return html;
  const found = [];
  const loopItems = [];
  const visitor = new (class extends CombinedRecursiveAstVisitor {
    visitForLoopBlock(block) {
      loopItems.push(block.item.name);
      super.visitForLoopBlock(block);
      loopItems.pop();
    }
    visitCall(call, context) {
      const { receiver, args } = call;
      const own = !args.length && receiver instanceof PropertyRead && receiver.receiver instanceof ImplicitReceiver;
      const read = own && reads.get(receiver.name.toLowerCase());
      if (read && !loopItems.includes(read.root)) found.push({ ...call.sourceSpan, text: read.text });
      super.visitCall(call, context);
    }
  })();
  for (const node of nodes) visitor.visit(node);

  return found
    .sort((a, b) => b.start - a.start)
    .reduce((out, { start, end, text }) => out.slice(0, start) + text + out.slice(end), html);
};

/** The inputs of a component's class with the literal each has by itself, as `[name, { value }]`. */
const defaultsOf = (source) => {
  const file = ts.createSourceFile('baustein.ts', source, ts.ScriptTarget.Latest, true);
  const members = file.statements.filter(ts.isClassDeclaration).flatMap(({ members: own }) => [...own]);

  return members.flatMap(({ name, initializer }) => {
    if (!initializer || !ts.isCallExpression(initializer) || initializer.expression.getText() !== 'input') return [];
    const [first] = initializer.arguments;
    const found = first ? literalOf(first.getText()) : { value: undefined };

    return found ? [[name.getText(), found]] : [];
  });
};

/** What the class of a component declares, as `slotsOfClass` takes it; null when a member is more than an input or output, or has a default that is no text, flag or empty list. */
export const declaredIn = (source) => {
  const file = ts.createSourceFile('baustein.ts', source, ts.ScriptTarget.Latest, true);
  const declared = (classOf(file)?.members ?? []).map(({ name, initializer }) => {
    if (!name || !initializer || !ts.isCallExpression(initializer)) return null;
    const callee = initializer.expression.getText();
    const type = initializer.typeArguments?.[0]?.getText();
    if (callee === 'output') return { name: name.getText(), isOutput: true };
    const isModel = callee === 'model';
    if ((callee !== 'input' && !isModel) || initializer.arguments.length > 1) return null;
    const [first] = initializer.arguments;
    const found = first ? literalOf(first.getText()) : { value: undefined };
    const isPlain =
      found &&
      (['undefined', 'string', 'boolean'].includes(typeof found.value) ||
        (Array.isArray(found.value) && !found.value.length));

    return isPlain ? { name: name.getText(), ...(isModel ? { isModel } : {}), type, value: found.value } : null;
  });

  return declared.includes(null) ? null : declared;
};

/**
 * The markup of a Baustein with the inputs its place gives (`[name, value]` of the tag's attributes) written in: texts,
 * attributes, `@if` and `@for` over them, and a property read such as `[image]="one.photo"` in place of each call of
 * that input. With `source`, the class of the Baustein, an input the place does not give is its default. What reads
 * anything else stays as written.
 */
export function filledTemplateOf(html, attributes, source = '') {
  const nodes = nodesOf(html);
  if (!nodes) return html;
  const scope = new Map(defaultsOf(source).map(([name, found]) => [inputCallOf(name), found]));
  const reads = new Map();
  for (const [name, value] of attributes) {
    const [, bound] = /^\[([\w-]+)\]$/u.exec(name) ?? [];
    const input = (bound ?? name).toLowerCase();
    const found = bound ? literalOf(value) : { value };
    if (found) scope.set(inputCallOf(input), found);
    else {
      scope.delete(inputCallOf(input));
      const root = rootOf(value);
      if (root) reads.set(input, { root, text: value });
    }
  }
  const read = withReads(html, nodes, reads);

  return filled(read, read === html ? nodes : nodesOf(read), scope, 0, read.length);
}
