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

const computedListOf = (value) => {
  const arrow = value.arguments[0];
  if (!arrow || !ts.isArrowFunction(arrow)) return null;
  if (!ts.isBlock(arrow.body)) return valueOf(arrow.body);
  const [only, ...others] = arrow.body.statements;

  return only && !others.length && ts.isReturnStatement(only) ? valueOf(only.expression) : null;
};

/** The rows an input of a part gets, if every place that draws the part hands it the same list. */
const handedRowsOf = ({ file, name, read, templates, seen }) => {
  const selector = /selector:\s*['"`][^'"`]*\[([\w-]+)\]/u.exec(file.text)?.[1];
  if (!selector) return null;
  const lists = [];
  for (const { template, source } of templates) {
    const html = read(template);
    if (!html?.includes(selector)) continue;
    const visitor = new (class extends TmplAstRecursiveVisitor {
      visitElement(element) {
        if (element.attributes.some((one) => one.name === selector)) {
          const ast = element.inputs.find((one) => one.name === name)?.value.ast;
          lists.push(ast ? rowsOf({ html, template, source, ast, read, templates, seen }) : null);
        }
        super.visitElement(element);
      }
    })();
    tmplAstVisitAll(visitor, parseTemplate(html, template, { preserveWhitespaces: true }).nodes);
  }
  const [first] = lists;
  const isSame = (one) => one && one.path === first.path && one.spans[0]?.from === first.spans[0]?.from;

  return first && lists.every(isSame) ? first : null;
};

const classRowsOf = ({ html, ast, source, read, templates, seen }) => {
  const isSignal = ast instanceof Call && !ast.args.length;
  const property = isSignal ? ast.receiver : ast;
  if (!(property instanceof PropertyRead) || !(property.receiver instanceof ImplicitReceiver)) return null;
  const { name } = property;
  const text = read(source);
  if (text === null || isOfTemplate(html, name) || isChanged(html, name) || isChanged(text, name)) return null;
  const file = parsed(text);
  const member = classOf(file)?.members.find((one) => ts.isPropertyDeclaration(one) && one.name.getText() === name);
  let value = valueOf(member?.initializer);
  if (isSignal) {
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
