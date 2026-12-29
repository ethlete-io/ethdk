import {
  Call,
  ImplicitReceiver,
  LiteralArray,
  parseTemplate,
  PropertyRead,
  TmplAstRecursiveVisitor,
  tmplAstVisitAll,
} from '@angular/compiler';
import ts from 'typescript';
import { classOf } from './split-class.mjs';

const CHANGES = 'set|update|sort|reverse|push|pop|shift|unshift|splice|fill|copyWithin';

const isChanged = (text, name) =>
  new RegExp(
    String.raw`\b${name}\s*(?:\(\)\s*)?\.(?:${CHANGES})\b|\bthis\.${name}\s*(?:\[[^\]]*\]\s*)?=(?![=>])`,
    'u',
  ).test(text);
const isOfTemplate = (html, name) =>
  new RegExp(String.raw`(?:@for\s*\(\s*|@let\s+|\blet[\s-]+|\bas\s+|#)${name}\b`, 'u').test(html);

const valueOf = (node) => {
  let value = node;
  while (value && (ts.isAsExpression(value) || ts.isParenthesizedExpression(value) || ts.isSatisfiesExpression(value)))
    value = value.expression;

  return value;
};

const constantOf = (file, name) =>
  file.statements
    .filter((one) => ts.isVariableStatement(one) && one.declarationList.flags & ts.NodeFlags.Const)
    .flatMap((one) => [...one.declarationList.declarations])
    .find((one) => ts.isIdentifier(one.name) && one.name.text === name)?.initializer;

const importOf = (file, name) => {
  for (const { importClause, moduleSpecifier } of file.statements.filter(ts.isImportDeclaration)) {
    const bindings = importClause?.namedBindings;
    const found =
      bindings && ts.isNamedImports(bindings) && bindings.elements.find((element) => element.name.text === name);
    if (found && moduleSpecifier.text.startsWith('.'))
      return { from: moduleSpecifier.text, name: (found.propertyName ?? found.name).text };
  }

  return null;
};

const parsed = (text) => ts.createSourceFile('rows.ts', text, ts.ScriptTarget.Latest, true);

const spansOf = (text, elements) =>
  elements.map((one) => ({
    from: ts.getLeadingCommentRanges(text, one.getFullStart())?.[0]?.pos ?? one.getStart(),
    to: one.getEnd(),
  }));

const INPUT = /^input(?:\.required)?$/u;

const returnedOf = ({ body }) => {
  if (!body) return null;
  if (!ts.isBlock(body)) return valueOf(body);
  const [only, ...others] = body.statements;

  return only && !others.length && ts.isReturnStatement(only) ? valueOf(only.expression) : null;
};

const computedListOf = ({ arguments: [arrow] }) => (arrow && ts.isArrowFunction(arrow) ? returnedOf(arrow) : null);

/** The member of the own class that `value` reads, as `this.name` or `this.name()`. */
const ownMemberOf = (value) => {
  const isSignal = !!value && ts.isCallExpression(value) && !value.arguments.length;
  const property = isSignal ? value.expression : value;

  return property && ts.isPropertyAccessExpression(property) && property.expression.kind === ts.SyntaxKind.ThisKeyword
    ? { name: property.name.text, isSignal }
    : null;
};

/** The rows an input of a part gets, if every place that draws the part hands it the same list. */
const handedRowsOf = ({ file, name, read, templates, seen }) => {
  const lists = handedListsOf({ file, name, templates, read }).map(
    (one) => one && rowsOf({ ...one, read, templates, seen }),
  );
  const [first] = lists;
  const isSame = (one) => one && one.path === first.path && one.spans[0]?.from === first.spans[0]?.from;

  return first && lists.every(isSame) ? first : null;
};

const classRowsOf = ({ html, ast, source, read, templates, seen }) => {
  const isSignal = ast instanceof Call && !ast.args.length;
  const property = isSignal ? ast.receiver : ast;
  if (!(property instanceof PropertyRead) || !(property.receiver instanceof ImplicitReceiver)) return null;
  if (isOfTemplate(html, property.name)) return null;

  return memberRowsOf({ name: property.name, isSignal, html, source, read, templates, seen });
};

const memberRowsOf = ({ name, isSignal, html, source, read, templates, seen }) => {
  const text = read(source);
  if (text === null || isChanged(html, name) || isChanged(text, name)) return null;
  const file = parsed(text);
  const member = classOf(file)?.members.find(
    (one) => (ts.isPropertyDeclaration(one) || ts.isGetAccessorDeclaration(one)) && one.name.getText() === name,
  );
  let value = valueOf(member?.initializer);
  if (member && ts.isGetAccessorDeclaration(member)) {
    const key = `${source}:${name}`;
    if (isSignal || seen.includes(key)) return null;
    value = returnedOf(member);
    const own = ownMemberOf(value);
    if (own) return memberRowsOf({ ...own, html, source, read, templates, seen: [...seen, key] });
  } else if (isSignal) {
    if (!value || !ts.isCallExpression(value)) return null;
    const made = value.expression.getText();
    const key = `${source}:${name}`;
    if (INPUT.test(made))
      return seen.includes(key) ? null : handedRowsOf({ file, name, read, templates, seen: [...seen, key] });
    if (made !== 'signal' && made !== 'computed') return null;
    value = made === 'signal' ? valueOf(value.arguments[0]) : computedListOf(value);
  }
  let at = { path: source, text };
  if (value && ts.isIdentifier(value)) {
    const imported = importOf(file, value.text);
    const path = imported && `${ts.resolvePath(`/${source}`, '..', imported.from).slice(1)}.ts`;
    at = path ? { path, text: read(path) } : at;
    const constant = imported?.name ?? value.text;
    if (at.text === null || isChanged(at.text, constant) || isChanged(text, value.text)) return null;
    value = valueOf(constantOf(path ? parsed(at.text) : file, constant));
  }
  if (!value || !ts.isArrayLiteralExpression(value)) return null;
  if (value.elements.some((one) => ts.isSpreadElement(one) || ts.isOmittedExpression(one))) return null;

  return { ...at, spans: spansOf(at.text, value.elements) };
};

const templateRowsOf = ({ html, ast, template }) => {
  const { start, end } = ast.sourceSpan;
  const written = html.slice(start, end).trim();
  if (!written.startsWith('[') || !written.endsWith(']')) return null;

  return {
    path: template,
    text: html,
    spans: ast.expressions.map(({ sourceSpan: { start: from, end: to } }) => ({
      from,
      to: from + html.slice(from, to).trimEnd().length,
    })),
  };
};

const rowsOf = ({ html, template, source, ast, read, templates, seen = [] }) =>
  ast instanceof LiteralArray
    ? templateRowsOf({ html, ast, template })
    : classRowsOf({ html, ast, source, read, templates, seen });

const SORTS = new Set(['sort', 'toSorted']);

const calledOn = (node) =>
  node instanceof Call && node.receiver instanceof PropertyRead && !(node.receiver.receiver instanceof ImplicitReceiver)
    ? { on: node.receiver.receiver, isSort: SORTS.has(node.receiver.name) }
    : null;

const ownNameOf = (node) => {
  const property = node instanceof Call ? node.receiver : node;

  return property instanceof PropertyRead && property.receiver instanceof ImplicitReceiver ? property.name : null;
};

const handedListsOf = ({ file, name, templates, read }) => {
  const selector = /selector:\s*['"`][^'"`]*\[([\w-]+)\]/u.exec(file.text)?.[1];
  if (!selector) return [];
  const lists = [];
  for (const { template, source } of templates) {
    const html = read(template);
    if (!html?.includes(selector)) continue;
    const visitor = new (class extends TmplAstRecursiveVisitor {
      visitElement(element) {
        if (element.attributes.some((one) => one.name === selector)) {
          const ast = element.inputs.find((one) => one.name === name)?.value.ast;
          lists.push(ast ? { html, template, source, ast } : null);
        }
        super.visitElement(element);
      }
    })();
    tmplAstVisitAll(visitor, parseTemplate(html, template, { preserveWhitespaces: true }).nodes);
  }

  return lists;
};

const memberOrderOf = ({ name, source, read, templates, seen }) => {
  const key = `${source}:${name}`;
  const text = read(source);
  if (text === null || seen.includes(key)) return null;
  const file = parsed(text);
  const member = classOf(file)?.members.find((one) => one.name?.getText() === name);
  const next = { read, templates, seen: [...seen, key] };
  const orderOf = (node) => {
    const value = valueOf(node);
    if (!value) return null;
    if (ts.isConditionalExpression(value)) return orderOf(value.whenTrue) ?? orderOf(value.whenFalse);
    if (ts.isBinaryExpression(value)) return orderOf(value.left) ?? orderOf(value.right);
    if (ts.isArrayLiteralExpression(value))
      return value.elements.map((one) => (ts.isSpreadElement(one) ? orderOf(one.expression) : null)).find(Boolean);
    if (ts.isPropertyAccessExpression(value))
      return value.expression.kind === ts.SyntaxKind.ThisKeyword
        ? memberOrderOf({ name: value.name.text, source, ...next })
        : orderOf(value.expression);
    if (ts.isIdentifier(value)) return orderOf(localOf(value));
    if (!ts.isCallExpression(value)) return null;
    const called = value.expression;
    if (ts.isPropertyAccessExpression(called)) return SORTS.has(called.name.text) ? 'sort' : orderOf(called);
    if (called.getText() === 'injectStudioRows') return 'server';

    return called.getText() === 'computed' ? bodyOrderOf(value.arguments[0]) : null;
  };
  const localOf = (name) => {
    for (let at = name.parent; at; at = at.parent) {
      if (!ts.isBlock(at)) continue;
      const found = at.statements
        .filter(ts.isVariableStatement)
        .flatMap((one) => [...one.declarationList.declarations])
        .find((one) => one.name.getText() === name.text);
      if (found) return found.initializer;
    }

    return null;
  };
  const bodyOrderOf = (made) => {
    if (!made?.body) return null;
    if (!ts.isBlock(made.body)) return orderOf(made.body);

    return made.body.statements
      .filter(ts.isReturnStatement)
      .map((one) => orderOf(one.expression))
      .find(Boolean);
  };
  if (!member) return null;
  if (ts.isMethodDeclaration(member) || ts.isGetAccessorDeclaration(member)) return bodyOrderOf(member);
  const value = valueOf(member.initializer);
  if (value && ts.isCallExpression(value) && INPUT.test(value.expression.getText())) {
    const orders = handedListsOf({ file, name, templates, read }).map(
      (one) => one && fixedOrderOf({ ...one, ...next }),
    );

    return orders.every(Boolean) ? orders[0] : null;
  }

  return orderOf(value);
};

/** What sets the order of the rows of `ast` while the page runs: a `server`, a `sort`, or nothing (null). */
export const fixedOrderOf = ({ ast, source, read, templates, seen = [] }) => {
  const called = calledOn(ast);
  if (called) return called.isSort ? 'sort' : fixedOrderOf({ ast: called.on, source, read, templates, seen });
  const name = ownNameOf(ast);

  return (name && memberOrderOf({ name, source, read, templates, seen })) ?? null;
};

export const reorderedRowsOf = ({ expression: { ast }, count, from, to, ...where }) => {
  const rows = rowsOf({ ast, ...where });
  if (!rows || rows.spans.length !== count) return null;
  const { path, text, spans } = rows;
  const gaps = spans.slice(1).map((span, at) => text.slice(spans[at].to, span.from));
  if (gaps.some((gap) => !/^\s*,\s*$/u.test(gap))) return null;
  const entries = spans.map((span) => text.slice(span.from, span.to));
  const [moved] = entries.splice(from, 1);
  entries.splice(to, 0, moved);
  const list = entries.map((entry, at) => entry + (gaps[at] ?? '')).join('');

  return { path, text: text.slice(0, spans[0].from) + list + text.slice(spans.at(-1).to) };
};
