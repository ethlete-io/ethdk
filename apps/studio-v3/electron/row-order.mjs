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
import { drawingIdsOf, drawingsOfText } from './drawings-file.mjs';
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

const parsed = (text, path = 'rows.ts') => ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);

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

/** The rows an input of a part gets, if every place that draws the part hands it the same list, with every input on the way to it in `inputs`. */
const handedRowsOf = ({ file, name, read, templates, seen, given }) => {
  if (given) return given.has(name) ? rowsOf({ ...given.get(name), read, templates, seen }) : null;
  const lists = handedListsOf({ file, name, templates, read }).map(
    (one) => one && rowsOf({ ...one, read, templates, seen }),
  );
  const [first] = lists;
  const isSame = (one) => one && one.path === first.path && one.spans[0]?.from === first.spans[0]?.from;

  return first && lists.every(isSame)
    ? { ...first, inputs: [{ file, name }, ...lists.flatMap(({ inputs = [] }) => inputs)] }
    : null;
};

const classRowsOf = ({ html, ast, source, read, templates, seen, given }) => {
  const isSignal = ast instanceof Call && !ast.args.length;
  const property = isSignal ? ast.receiver : ast;
  if (!(property instanceof PropertyRead) || !(property.receiver instanceof ImplicitReceiver)) return null;
  if (isOfTemplate(html, property.name)) return null;

  return memberRowsOf({ name: property.name, isSignal, html, source, read, templates, seen, given });
};

const memberRowsOf = ({ name, isSignal, html, source, read, templates, seen, given }) => {
  const text = read(source);
  if (text === null || isChanged(html, name) || isChanged(text, name)) return null;
  const file = parsed(text, source);
  const member = classOf(file)?.members.find(
    (one) => (ts.isPropertyDeclaration(one) || ts.isGetAccessorDeclaration(one)) && one.name.getText() === name,
  );
  let value = valueOf(member?.initializer);
  if (member && ts.isGetAccessorDeclaration(member)) {
    const key = `${source}:${name}`;
    if (isSignal || seen.includes(key)) return null;
    value = returnedOf(member);
    const own = ownMemberOf(value);
    if (own) return memberRowsOf({ ...own, html, source, read, templates, seen: [...seen, key], given });
  } else if (isSignal) {
    if (!value || !ts.isCallExpression(value)) return null;
    const made = value.expression.getText();
    const key = `${source}:${name}`;
    if (INPUT.test(made))
      return seen.includes(key) ? null : handedRowsOf({ file, name, read, templates, seen: [...seen, key], given });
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

const withoutAny = (ast) =>
  ast instanceof Call &&
  ast.args.length === 1 &&
  ast.receiver instanceof PropertyRead &&
  ast.receiver.name === '$any' &&
  ast.receiver.receiver instanceof ImplicitReceiver
    ? ast.args[0]
    : ast;

/** The list the loop over `ast` draws, where it is written; `given` holds what one place hands to the inputs of a part, without it every place counts. */
export const rowsOf = ({ html, template, source, ast: written, read, templates, seen = [], given }) => {
  const ast = withoutAny(written);

  return ast instanceof LiteralArray
    ? templateRowsOf({ html, ast, template })
    : classRowsOf({ html, ast, source, read, templates, seen, given });
};

const SORTS = new Set(['sort', 'toSorted']);

const calledOn = (node) =>
  node instanceof Call && node.receiver instanceof PropertyRead && !(node.receiver.receiver instanceof ImplicitReceiver)
    ? { on: node.receiver.receiver, isSort: SORTS.has(node.receiver.name) }
    : null;

const ownNameOf = (node) => {
  const property = node instanceof Call ? node.receiver : node;

  return property instanceof PropertyRead && property.receiver instanceof ImplicitReceiver ? property.name : null;
};

const selectorOf = (file) => /selector:\s*['"`][^'"`]*\[([\w-]+)\]/u.exec(file.text)?.[1];

/** What every element in `nodes` with the attribute `selector` hands to its input `name`, null where it hands nothing. */
const handedIn = (nodes, { selector, name }) => {
  const handed = [];
  const visitor = new (class extends TmplAstRecursiveVisitor {
    visitElement(element) {
      if (element.attributes.some((one) => one.name === selector))
        handed.push(element.inputs.find((one) => one.name === name)?.value.ast ?? null);
      super.visitElement(element);
    }
  })();
  tmplAstVisitAll(visitor, nodes);

  return handed;
};

const handedListsOf = ({ file, name, templates, read }) => {
  const selector = selectorOf(file);
  if (!selector) return [];
  const lists = [];
  for (const { template, source } of templates) {
    const html = read(template);
    if (!html?.includes(selector)) continue;
    const { nodes } = parseTemplate(html, template, { preserveWhitespaces: true });
    lists.push(...handedIn(nodes, { selector, name }).map((ast) => ast && { html, template, source, ast }));
  }

  return lists;
};

const returnsIn = (node) =>
  ts.isReturnStatement(node)
    ? [node]
    : ts.isFunctionLike(node)
      ? []
      : node.getChildren().flatMap((child) => returnsIn(child));

const isEmpty = (node) => {
  const value = valueOf(node);

  return (
    !value ||
    value.kind === ts.SyntaxKind.NullKeyword ||
    value.getText() === 'undefined' ||
    (ts.isArrayLiteralExpression(value) && !value.elements.length)
  );
};

const memberOrderOf = ({ name, source, read, templates, seen }) => {
  const key = `${source}:${name}`;
  const text = read(source);
  if (text === null || seen.includes(key)) return null;
  const file = parsed(text, source);
  const member = classOf(file)?.members.find((one) => one.name?.getText() === name);
  const next = { read, templates, seen: [...seen, key] };
  const sharedOrderOf = (ways) => {
    const orders = new Set(ways.filter((way) => !isEmpty(way)).map(orderOf));

    return orders.size === 1 ? [...orders][0] : null;
  };
  const orderOf = (node) => {
    const value = valueOf(node);
    if (!value) return null;
    if (ts.isConditionalExpression(value)) return sharedOrderOf([value.whenTrue, value.whenFalse]);
    if (ts.isBinaryExpression(value))
      return value.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
        ? orderOf(value.right)
        : sharedOrderOf([value.left, value.right]);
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

    return sharedOrderOf(returnsIn(made.body).map(({ expression }) => expression));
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
export const fixedOrderOf = ({ ast: written, source, read, templates, seen = [] }) => {
  const ast = withoutAny(written);
  const called = calledOn(ast);
  if (called) return called.isSort ? 'sort' : fixedOrderOf({ ast: called.on, source, read, templates, seen });
  const name = ownNameOf(ast);

  return (name && memberOrderOf({ name, source, read, templates, seen })) ?? null;
};

/** The lists written in the drawings of a part for its input `name`, each with the id of its drawing. */
const drawnListsOf = ({ file, name }, read) => {
  const template = file.fileName.replace(/\.component\.ts$/u, '.drawings.html');
  const selector = selectorOf(file);
  const html = read(template);
  if (html === null || !selector) return [];
  const { drawn } = drawingsOfText(html, template);
  const ids = drawingIdsOf(drawn.map((one) => one.name));

  return drawn.flatMap(({ node }, at) =>
    handedIn([node], { selector, name }).flatMap((written) => {
      const ast = written && withoutAny(written);
      const rows = ast instanceof LiteralArray && templateRowsOf({ html, ast, template });

      return rows ? [{ ...rows, drawing: ids[at], source: file.fileName }] : [];
    }),
  );
};

/** The property of a row that its loop tracks it by, or nothing where that is the row itself or its index. */
const trackedOf = ({ item, trackBy }) => {
  const { ast } = trackBy ?? {};

  return ast instanceof PropertyRead && ast.receiver instanceof PropertyRead && ast.receiver.name === item.name
    ? ast.name
    : null;
};

const keyOf = (entry, tracked) => {
  const [statement] = parsed(`(${entry})`).statements;
  const row = statement && ts.isExpressionStatement(statement) ? valueOf(statement.expression) : null;
  const value =
    row && tracked && ts.isObjectLiteralExpression(row)
      ? valueOf(row.properties.find((one) => ts.isPropertyAssignment(one) && one.name.text === tracked)?.initializer)
      : !tracked && row;
  if (!value) return null;

  return ts.isStringLiteralLike(value) ? JSON.stringify(value.text) : value.getText().replace(/\s+/gu, ' ');
};

const keysOf = ({ text, spans }, tracked) => spans.map(({ from, to }) => keyOf(text.slice(from, to), tracked));

const isSameOrder = (one, other) =>
  one.length === other.length && one.every((key, at) => key !== null && key === other[at]);

/** `order`, the places of the `pulled` keys in their new order, for a list with the same `keys`; null for one with others. */
const orderFor = (keys, { pulled, order }) => {
  if (isSameOrder(keys, pulled)) return order;
  const isSameSet = new Set(pulled).size === pulled.length && isSameOrder(keys.toSorted(), pulled.toSorted());

  return isSameSet ? order.map((at) => keys.indexOf(pulled[at])) : null;
};

const editOf = ({ path, text, spans }, order) => {
  const gaps = spans.slice(1).map((span, at) => text.slice(spans[at].to, span.from));
  if (gaps.some((gap) => !/^\s*,\s*$/u.test(gap))) return null;
  const list = order.map((one, at) => text.slice(spans[one].from, spans[one].to) + (gaps[at] ?? '')).join('');

  return { path, text, from: spans[0].from, to: spans.at(-1).to, list };
};

const editedFilesOf = (edits) => {
  const files = {};
  for (const { path, text, from, to, list } of edits.toSorted((one, other) => other.from - one.from)) {
    const now = files[path] ?? text;
    files[path] = now.slice(0, from) + list + now.slice(to);
  }

  return files;
};

/** The list the page hands to `loop`, the ones of the drawings on its way, and the `pulled` one of them; null where that is not clear. */
const pulledListsOf = ({ loop, count, drawing = null, ...where }) => {
  const page = rowsOf({ ast: loop.expression.ast, ...where });
  if (!page) return null;
  const { inputs = [] } = page;
  const tracked = trackedOf(loop);
  const lists = [page, ...inputs.flatMap((input) => drawnListsOf(input, where.read))].map((one) => ({
    ...one,
    keys: keysOf(one, tracked),
  }));
  const shown =
    drawing && inputs.length
      ? lists.filter((one) => one.source === where.source && one.drawing === drawing && one.spans.length === count)
      : lists.slice(0, 1);
  const [pulled] = shown;
  if (pulled?.spans.length !== count) return null;
  if (shown.some((one) => one !== pulled && !isSameOrder(one.keys, pulled.keys))) return null;
  return { lists, pulled };
};

/** The list whose order a pull in `loop` changes for the pages, or null where it changes none. */
export const pulledPageListOf = (request) => {
  const { lists: [page] = [], pulled } = pulledListsOf(request) ?? {};

  return page && orderFor(page.keys, { pulled: pulled.keys, order: [] }) ? page : null;
};

/** The files with the row `from` of the list of `loop` at the index `to`, or null. The list the page hands and those of the drawings on its way get one order where they hold the same entries; `drawing` is the id of the one it was pulled in. */
export const reorderedRowsOf = ({ from, to, ...request }) => {
  const found = pulledListsOf(request);
  if (!found) return null;
  const { lists, pulled } = found;
  const order = pulled.keys.map((_, at) => at);
  order.splice(to, 0, ...order.splice(from, 1));
  const edits = lists.flatMap((one) => {
    const own = one === pulled ? order : orderFor(one.keys, { pulled: pulled.keys, order });

    return own ? [editOf(one, own)] : [];
  });

  return edits.every(Boolean) ? editedFilesOf(edits) : null;
};
