import {
  ASTWithSource,
  Call,
  CombinedRecursiveAstVisitor,
  ImplicitReceiver,
  KeyedRead,
  LiteralPrimitive,
  NonNullAssert,
  ParenthesizedExpression,
  parseTemplate,
  PropertyRead,
  SafeCall,
  SafeKeyedRead,
  SafePropertyRead,
  ThisReceiver,
  tmplAstVisitAll,
  type AST,
  type TmplAstForLoopBlock,
} from '@angular/compiler';
import ts from 'typescript';

type HtmlRead = PropertyRead | SafePropertyRead | KeyedRead | SafeKeyedRead;
type RuntimeError = { code: string; line: number; column: number; html: string; message: string; isThrower: boolean };

/** Where a runtime error is in the html: every line that holds the expression, and the part of it that was missing. */
export type RuntimeErrorPlace = { lines: number[]; expression: string; missing: string | null };

const COMPONENT = 'component';
const VIEW = 'view';

const unwrapped = (ast: AST): AST => {
  if (ast instanceof ASTWithSource) return unwrapped(ast.ast);
  if (ast instanceof ParenthesizedExpression || ast instanceof NonNullAssert) return unwrapped(ast.expression);
  if (ast instanceof Call && ast.receiver instanceof PropertyRead && ast.receiver.name === '$any' && ast.args[0]) {
    return unwrapped(ast.args[0]);
  }

  return ast;
};

const isMember = (ast: AST) => ast instanceof PropertyRead || ast instanceof SafePropertyRead;

/** The name an expression starts with; null for anything read off another value. */
const rootNameOf = (ast: AST) =>
  ast instanceof PropertyRead && (ast.receiver instanceof ImplicitReceiver || ast.receiver instanceof ThisReceiver)
    ? ast.name
    : null;

const isViewContext = (name: string) => name === 'ctx' || /^ctx_r\d+$/u.test(name);

const contextOf = (node: ts.Expression) => {
  if (ts.isIdentifier(node) && isViewContext(node.text)) {
    const template = ts.findAncestor(node, (parent) => ts.isFunctionLike(parent));
    const isRoot = node.text === 'ctx' && !!template?.parent && ts.isPropertyAssignment(template.parent);

    return isRoot ? COMPONENT : VIEW;
  }

  return ts.isCallExpression(node) && node.expression.getText().endsWith('.ɵɵnextContext') ? VIEW : null;
};

const isGenerated = (node: ts.Expression): boolean =>
  (ts.isIdentifier(node) && /^(?:i\d+|_c\d+|tmp_.*|arrowFn\d+)$/u.test(node.text)) ||
  (ts.isPropertyAccessExpression(node) && node.name.text.startsWith('ɵ')) ||
  (ts.isCallExpression(node) && isGenerated(node.expression));

const namesOf = (compiled: string) => {
  const name = compiled.replace(/_r\d+$/u, '');

  return [compiled, name, name.replace(/_stored_*$/u, '')];
};

/** Whether compiled `node` can come from `written`; a value only the compiler knows fits anything. */
const isFrom = (node: ts.Expression, written: AST): boolean => {
  if (ts.isParenthesizedExpression(node)) return isFrom(node.expression, written);
  const html = unwrapped(written);
  const root = rootNameOf(html);
  if (contextOf(node)) return root !== null;
  if (isGenerated(node)) return true;
  if (ts.isIdentifier(node)) return root !== null && (node.text === '$item' || namesOf(node.text).includes(root));
  if (ts.isPropertyAccessExpression(node)) {
    const { name, expression } = node;
    const context = contextOf(expression);
    if (context && name.text === '$implicit') return root !== null;
    if (context && root !== null) return root === name.text;
    if (context === COMPONENT) return false;

    return isMember(html) && html.name === name.text && isFrom(expression, html.receiver);
  }
  if (ts.isElementAccessExpression(node)) {
    return (
      (html instanceof KeyedRead || html instanceof SafeKeyedRead) &&
      isFrom(node.argumentExpression, html.key) &&
      isFrom(node.expression, html.receiver)
    );
  }
  if (ts.isCallExpression(node)) {
    return (
      (html instanceof Call || html instanceof SafeCall) &&
      html.args.length === node.arguments.length &&
      isFrom(node.expression, html.receiver) &&
      html.args.every((arg, index) => isFrom(node.arguments[index] as ts.Expression, arg))
    );
  }
  if (ts.isStringLiteral(node) || ts.isNumericLiteral(node)) {
    return html instanceof LiteralPrimitive && String(html.value) === node.text;
  }

  return true;
};

const isTemplateCode = (node: ts.Node) =>
  !!ts.findAncestor(
    node,
    (parent) =>
      (ts.isFunctionLike(parent) &&
        !!parent.name &&
        ts.isIdentifier(parent.name) &&
        /_(?:Template|listener)$/u.test(parent.name.text)) ||
      (ts.isVariableDeclaration(parent) &&
        ts.isIdentifier(parent.name) &&
        /^(?:arrowFn|_forTrack)\d+$/u.test(parent.name.text)),
  );

/** The read in the compiled `code` at the 1-based `line` and `column` of a stack; null outside the template's own code. */
const compiledReadAt = ({ code, line, column }: RuntimeError) => {
  const source = ts.createSourceFile('page.js', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const start = source.getLineStarts()[line - 1];
  if (start === undefined) return null;
  const at = start + column - 1;
  const find = (node: ts.Node): ts.PropertyAccessExpression | ts.ElementAccessExpression | null => {
    if (at < node.pos || at >= node.end) return null;
    // V8 names the property, but after a computed read its dot, and for a computed read the bracket.
    const isAt = (key: ts.Node) => at >= key.getStart() - 1 && at <= key.getStart();
    if (ts.isPropertyAccessExpression(node) && isAt(node.name)) return node;
    if (ts.isElementAccessExpression(node) && isAt(node.argumentExpression)) return node;

    return ts.forEachChild(node, find) ?? null;
  };
  const read = find(source);

  return read && !isGenerated(read) && isTemplateCode(read) ? read : null;
};

const readsOf = (html: string) => {
  const { nodes, errors } = parseTemplate(html, 'page.html', { preserveWhitespaces: true });
  const reads: HtmlRead[] = [];
  if (errors?.length) return reads;
  tmplAstVisitAll(
    new (class extends CombinedRecursiveAstVisitor {
      override visitForLoopBlock(block: TmplAstForLoopBlock) {
        block.trackBy?.visit(this);
        super.visitForLoopBlock(block);
      }
      override visitPropertyRead(read: PropertyRead, context: unknown) {
        reads.push(read);
        super.visitPropertyRead(read, context);
      }
      override visitSafePropertyRead(read: SafePropertyRead, context: unknown) {
        reads.push(read);
        super.visitSafePropertyRead(read, context);
      }
      override visitKeyedRead(read: KeyedRead, context: unknown) {
        reads.push(read);
        super.visitKeyedRead(read, context);
      }
      override visitSafeKeyedRead(read: SafeKeyedRead, context: unknown) {
        reads.push(read);
        super.visitSafeKeyedRead(read, context);
      }
    })(),
    nodes,
  );

  return reads;
};

const MISSING_READ = /^Cannot (?:read|set) properties of (?:undefined|null) \((?:reading|setting) '(.*)'\)/u;

/** The place in `html` of an error that `code`, the compiled html, threw; null when it is not certain. */
export const runtimeErrorPlaceOf = (error: RuntimeError): RuntimeErrorPlace | null => {
  const { html, message, isThrower } = error;
  const compiled = compiledReadAt(error);
  if (!compiled) return null;
  const property = ts.isPropertyAccessExpression(compiled) ? compiled.name.text : null;
  const missingRead = isThrower ? (MISSING_READ.exec(message)?.[1] ?? null) : null;
  // The code can be newer than the error: then another read stands at its position.
  if (missingRead !== null && property !== null && missingRead !== property) return null;

  const textOf = ({ sourceSpan }: AST) => html.slice(sourceSpan.start, sourceSpan.end).trim();
  const places = readsOf(html)
    .filter((read) => isFrom(compiled, read))
    .map((read) => {
      const { start, end } = isMember(read) ? read.nameSpan : read.key.sourceSpan;
      const isInPlace = !isMember(read) || html.slice(start, end) === read.name;
      const missing = missingRead === null ? null : textOf(read.receiver);

      return { isInPlace, line: html.slice(0, start).split('\n').length, expression: textOf(read), missing };
    });
  const [first] = places;
  // Angular counts an HTML entity in an attribute as one character, so a read after one is not where its span says.
  if (!first || places.some(({ isInPlace, expression }) => !isInPlace || expression !== first.expression)) return null;

  return {
    lines: [...new Set(places.map(({ line }) => line))].sort((a, b) => a - b),
    expression: first.expression,
    missing: first.missing || null,
  };
};
