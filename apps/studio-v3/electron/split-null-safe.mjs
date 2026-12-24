import {
  AST,
  ASTWithSource,
  Binary,
  BindingPipe,
  Call,
  Chain,
  CombinedRecursiveAstVisitor,
  Conditional,
  Interpolation,
  KeyedRead,
  LiteralArray,
  LiteralMap,
  NonNullAssert,
  ParenthesizedExpression,
  PropertyRead,
  SafeCall,
  SafeKeyedRead,
  SafePropertyRead,
  TemplateLiteral,
  TmplAstBoundAttribute,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstLetDeclaration,
  TmplAstReference,
  tmplAstVisitAll,
} from '@angular/compiler';
import ts from 'typescript';
import { boundOf, classOf, isOwnRead, nodesOf } from './section-contract.mjs';

const GONE = '$any(null)';
const CHAIN = [PropertyRead, SafePropertyRead, KeyedRead, SafeKeyedRead, Call, SafeCall];
const TWO_WAY = 5;
const SUMS = new Set(['+', '-', '*', '/', '%', '**']);
const RETURNING = new Set(['computed', 'linkedSignal']);

/** What of one class may be null: `plain` members, members whose call returns it (`called`), and per method the parameters that get it. */
export const nullsOf = () => ({ plain: new Set(), called: new Set(), params: new Map() });

const isChain = (ast) => CHAIN.some((kind) => ast instanceof kind);
const isAssignment = (ast) => ast instanceof Binary && /^(?:=|[^=!<>]+=)$/u.test(ast.operation);
const bare = (ast) => (ast instanceof ASTWithSource ? ast.ast : ast);
const sizeOf = ({ plain, called, params }) =>
  plain.size + called.size + [...params.values()].reduce((sum, { size }) => sum + size, 0);

const addParam = (nulls, method, index) => nulls.params.set(method, (nulls.params.get(method) ?? new Set()).add(index));

/** Applies `edits` (`{ from, to, text }`) to `text`; an edit inside a larger one is dropped. */
export const editedOf = (text, edits) => {
  const unique = [...new Map(edits.map((edit) => [`${edit.from}:${edit.to}:${edit.text}`, edit])).values()];
  const outer = unique.filter(
    (edit) =>
      !unique.some(
        (other) =>
          other !== edit &&
          other.from <= edit.from &&
          other.to >= edit.to &&
          other.to - other.from > edit.to - edit.from,
      ),
  );

  return outer
    .sort((one, other) => other.from - one.from || other.to - one.to)
    .reduce((result, { from, to, text: next }) => `${result.slice(0, from)}${next}${result.slice(to)}`, text);
};

/**
 * The edits that turn each calculation of `sums` (`{ from, to, leaves }`, an outer one first) into null while one of its
 * `leaves` is null, on top of `edits`: arithmetic on null shows a wrong number, NaN or "undefined".
 */
const withSums = (text, edits, sums) => {
  const all = [...edits];
  for (const { from, to, leaves } of [...sums].reverse()) {
    const guards = leaves.map((leaf) => {
      const inner = all
        .filter((edit) => edit.from >= leaf.from && edit.to <= leaf.to)
        .map((edit) => ({ ...edit, from: edit.from - leaf.from, to: edit.to - leaf.from }));
      const read = editedOf(text.slice(leaf.from, leaf.to), inner);

      return `${leaf.isLoose ? `(${read})` : read} == null`;
    });
    const start = `(${[...new Set(guards)].join(' || ')} ? null : `;
    all.push({ from, to: from, text: start }, { from: to, to, text: ')' });
  }

  return all;
};

/**
 * Reads a template in which `nulls` of its class may be null and the element `without` is gone. Returns the `edits` that keep it
 * from throwing, the elements that take a value that may be null (`given`: `{ element, input }`), and adds to `nulls` the
 * method parameters that take one. `uses` (`{ at, isEvent }`) are the places that read such a value or a member in `touched`,
 * a `@let` not counted. With `isTyped` a call or an assignment that takes such a value waits for it instead of getting it, so the types stay strict.
 */
export function nullSafeTemplateOf(html, nulls, { without = null, touched = new Set(), isTyped = false } = {}) {
  const nodes = nodesOf(html);
  const bound = boundOf(nodes);
  const span = without && [without.sourceSpan.start.offset, without.sourceSpan.end.offset];
  const isOut = (from) => Boolean(span) && from >= span[0] && from < span[1];
  const lets = new Set();
  const elements = new Set();
  const statements = new Set();
  const wholes = new Set();
  const isGoneRoot = (ast) => {
    const target = isOwnRead(ast) ? bound.getExpressionTarget(ast) : null;

    return target instanceof TmplAstReference && isOut(target.sourceSpan.start.offset);
  };
  const rootOf = (ast) => {
    let root = ast;
    while (isChain(root) || root instanceof NonNullAssert || root instanceof ParenthesizedExpression) {
      if (isOwnRead(root)) return root;
      root = root.receiver ?? root.expression;
    }

    return root;
  };
  const isGone = (ast) => isGoneRoot(rootOf(bare(ast)));
  const leavesOf = (ast) => {
    if (ast instanceof ParenthesizedExpression) return leavesOf(ast.expression);
    if (ast instanceof TemplateLiteral) return ast.expressions.flatMap((one) => leavesOf(one) ?? [one]);
    if (!(ast instanceof Binary) || !SUMS.has(ast.operation)) return null;

    return [ast.left, ast.right].flatMap((one) => leavesOf(one) ?? [one]);
  };
  const takesNull = (wrapped) => {
    const ast = bare(wrapped);
    if (ast instanceof LiteralArray) return ast.expressions.some(takesNull);
    if (ast instanceof LiteralMap) return ast.values.some(takesNull);

    return isNull(ast);
  };
  /** Whether the chain `ast` has to wait for a value: one of its calls takes one that may be null. */
  const isWaiting = (ast) => {
    if (!isTyped) return false;
    if (isAssignment(ast)) return takesNull(ast.right);
    for (let link = ast; isChain(link); link = link.receiver)
      if (
        (link instanceof Call || link instanceof SafeCall) &&
        link.receiver.name !== '$any' &&
        link.args.some(takesNull)
      )
        return true;

    return false;
  };
  const waitedFor = (ast) => {
    const names = new Map();
    ast.visit(
      new (class extends CombinedRecursiveAstVisitor {
        visit(node, context) {
          if (isOwnRead(node) && isNull(node))
            names.set(textOf(node), nulls.called.has(node.name) || elements.has(bound.getExpressionTarget(node)));

          return super.visit(node, context);
        }
      })(),
    );

    return [...names];
  };
  /** An element is there or not; every other value can be empty on its own and only `undefined` says that its element is missing. */
  const waitingOf = (ast) => {
    const test = waitedFor(ast)
      .map(([name, isElement]) => (isElement ? name : `${name} !== undefined`))
      .join(' && ');
    if (statements.has(ast)) return `${test} && ${isAssignment(ast) ? `(${textOf(ast)})` : textOf(ast)}`;
    const text = `${test} ? ${textOf(ast)} : undefined`;

    return wholes.has(ast) ? text : `(${text})`;
  };
  const isNull = (wrapped) => {
    const ast = bare(wrapped);
    if (isGone(ast)) return true;
    if (isWaiting(ast)) return true;
    if (isOwnRead(ast)) {
      const target = bound.getExpressionTarget(ast);

      return target ? lets.has(target) : nulls.plain.has(ast.name);
    }
    if (ast instanceof Call && isOwnRead(ast.receiver) && !bound.getExpressionTarget(ast.receiver)) {
      if (ast.receiver.name === '$any') return isNull(ast.args[0]);

      return nulls.called.has(ast.receiver.name) || nulls.plain.has(ast.receiver.name);
    }
    if (isChain(ast)) return isNull(ast.receiver);
    if (ast instanceof NonNullAssert || ast instanceof ParenthesizedExpression) return isNull(ast.expression);
    if (ast instanceof BindingPipe) return isNull(ast.exp);
    if (ast instanceof Conditional) return isNull(ast.trueExp) || isNull(ast.falseExp);
    if (ast instanceof Binary || ast instanceof TemplateLiteral) {
      const leaves = leavesOf(ast);
      if (leaves) return leaves.some(isNull);
    }
    if (!(ast instanceof Binary)) return false;

    return (
      (['&&', '||', '??'].includes(ast.operation) && isNull(ast.right)) || (ast.operation === '&&' && isNull(ast.left))
    );
  };
  const isLink = (ast) => isChain(ast) && !isOwnRead(ast) && !(ast instanceof Call && isOwnRead(ast.receiver));
  const optionalAt = (ast) => {
    const at = ast.receiver.sourceSpan.end;
    if (ast instanceof PropertyRead) return { at: html.indexOf('.', at), text: '?' };

    return { at: html.indexOf(ast instanceof Call ? '(' : '[', at), text: '?.' };
  };
  const needsOptional = (ast) => {
    if (ast instanceof Call && isOwnRead(ast.receiver)) return isNull(ast.receiver);
    if (!isLink(ast) || !isNull(ast.receiver)) return false;
    let receiver = ast.receiver;
    while (receiver instanceof NonNullAssert) receiver = receiver.expression;

    return !isLink(receiver);
  };
  const textOf = ({ sourceSpan: { start, end } }) => html.slice(start, end);
  const edits = [];
  const given = [];
  const uses = [];
  const sums = [];
  const handled = new Set();
  const lookAtSum = (ast) => {
    const leaves = handled.has(ast) ? null : leavesOf(ast);
    if (!leaves) return;
    const mark = (part) => {
      if (!leavesOf(part)) return;
      handled.add(part);
      for (const one of part.expressions ?? [part.expression, part.left, part.right]) if (one) mark(one);
    };
    mark(ast);
    const empty = leaves.filter(isNull);
    const { start: from, end: to } = ast.sourceSpan;
    if (empty.some(isGone)) edits.push({ from, to, text: GONE });
    else if (empty.length) {
      const spans = empty.map((leaf) => ({
        from: leaf.sourceSpan.start,
        to: leaf.sourceSpan.end,
        isLoose: leaf instanceof Binary || leaf instanceof Conditional,
      }));
      sums.push({ from, to, leaves: spans });
    }
  };
  let isEvent = false;
  let isLet = false;
  const look = (ast) => {
    const { start, end } = ast.sourceSpan;
    if (isOut(start)) return;
    if (ast instanceof Call && !isOwnRead(ast.receiver)) for (const argument of ast.args) handled.add(argument);
    lookAtSum(ast);
    const isTouched = isOwnRead(ast) && !bound.getExpressionTarget(ast) && touched.has(ast.name);
    if (!isLet && (isTouched || (isOwnRead(ast) && isNull(ast)))) uses.push({ at: start, isEvent });
    if (isWaiting(ast)) {
      const { start: from, end: to } = ast.sourceSpan;
      edits.push({ from, to, text: waitingOf(ast) });

      return;
    }
    if (isAssignment(ast)) {
      let left = ast.left;
      while (isLink(left) && isLink(left.receiver)) left = left.receiver;
      if (isGone(ast.left)) edits.push({ from: start, to: end, text: GONE });
      else if (isLink(ast.left) && isNull(ast.left.receiver)) {
        edits.push({ from: start, to: end, text: `${textOf(left.receiver)} && (${textOf(ast)})` });
      }

      return;
    }
    if ((isChain(ast) || ast instanceof NonNullAssert) && isGone(ast)) {
      edits.push({ from: start, to: end, text: GONE });

      return;
    }
    if (ast instanceof Call && isOwnRead(ast.receiver) && !bound.getExpressionTarget(ast.receiver)) {
      for (const [index, argument] of ast.args.entries())
        if (isNull(argument)) addParam(nulls, ast.receiver.name, index);
    }
    if ((ast instanceof PropertyRead || ast instanceof KeyedRead || ast instanceof Call) && needsOptional(ast)) {
      const { at, text } = optionalAt(ast);
      edits.push({ from: at, to: at, text });
    }
  };
  const addWhole = (value) => {
    const ast = bare(value);
    for (const one of ast instanceof Interpolation ? ast.expressions : [ast]) wholes.add(one);
  };
  const read = () => {
    tmplAstVisitAll(
      new (class extends CombinedRecursiveAstVisitor {
        visit(node, context) {
          if (node instanceof TmplAstBoundAttribute || node instanceof TmplAstLetDeclaration) addWhole(node.value);
          if (node instanceof TmplAstBoundText) addWhole(node.value);
          if (node instanceof AST) look(node);
          if (node instanceof TmplAstLetDeclaration && isNull(node.value)) {
            lets.add(node);
            const value = bare(node.value);
            if (value instanceof Call && nulls.called.has(value.receiver.name) && isOwnRead(value.receiver))
              elements.add(node);
          }
          if (node instanceof TmplAstElement && !isOut(node.sourceSpan.start.offset)) {
            for (const input of node.inputs) if (isNull(input.value)) given.push({ element: node, input });
          }
          if (node instanceof TmplAstBoundAttribute && node.type === TWO_WAY && isNull(node.value)) {
            const { start, end } = node.sourceSpan;
            const ast = bare(node.value);
            if (!isOut(start.offset) && (isGone(ast) || isLink(ast))) {
              const value = isGone(ast) ? GONE : editedOf(textOf(ast), optionalsIn(ast));
              edits.push({ from: start.offset, to: end.offset, text: `[${node.name}]="${value}"` });
            }
          }

          return super.visit(node, context);
        }
        visitBoundEvent(event) {
          isEvent = true;
          const handler = bare(event.handler);
          for (const one of handler instanceof Chain ? handler.expressions : [handler]) statements.add(one);
          super.visitBoundEvent(event);
          isEvent = false;
        }
        visitLetDeclaration(declaration) {
          isLet = true;
          super.visitLetDeclaration(declaration);
          isLet = false;
        }
      })(),
      nodes,
    );
  };
  const optionalsIn = (ast) => {
    const found = [];
    for (let link = ast; isLink(link); link = link.receiver) {
      if (!needsOptional(link)) continue;
      const { at, text } = optionalAt(link);
      found.push({ from: at - ast.sourceSpan.start, to: at - ast.sourceSpan.start, text });
    }

    return found;
  };
  for (let known = -1; known !== lets.size;) {
    known = lets.size;
    edits.length = 0;
    given.length = 0;
    uses.length = 0;
    sums.length = 0;
    handled.clear();
    read();
  }

  return { edits: withSums(html, edits, sums), given, uses };
}

const isThis = (node, name = null) =>
  ts.isPropertyAccessExpression(node) &&
  node.expression.kind === ts.SyntaxKind.ThisKeyword &&
  (name === null || node.name.text === name);
const isWrapper = (node) =>
  ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node) || ts.isAsExpression(node);
const isAccess = (node) =>
  !isThis(node) &&
  (ts.isPropertyAccessExpression(node) ||
    ts.isElementAccessExpression(node) ||
    (ts.isCallExpression(node) && !isThis(node.expression)));
const isAssigned = (node) =>
  (ts.isBinaryExpression(node.parent) &&
    node.parent.left === node &&
    node.parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
    node.parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment) ||
  ((ts.isPrefixUnaryExpression(node.parent) || ts.isPostfixUnaryExpression(node.parent)) &&
    [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(node.parent.operator));

const sumLeavesOf = (node) => {
  if (ts.isParenthesizedExpression(node)) return sumLeavesOf(node.expression);
  if (ts.isTemplateExpression(node))
    return node.templateSpans.flatMap(({ expression }) => sumLeavesOf(expression) ?? [expression]);
  if (!ts.isBinaryExpression(node) || !SUMS.has(node.operatorToken.getText())) return null;

  return [node.left, node.right].flatMap((one) => sumLeavesOf(one) ?? [one]);
};
/** A call that is not followed keeps the number it gets: null could make it throw where NaN did not. */
const isForeignArgument = (node) =>
  ts.isCallExpression(node.parent) && node.parent.arguments.includes(node) && !isThis(node.parent.expression);

const functionOf = (member) => {
  if (ts.isMethodDeclaration(member) || ts.isGetAccessorDeclaration(member)) return member;
  const { initializer } = member;
  if (!initializer) return null;
  if (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer)) return initializer;
  const [first] = ts.isCallExpression(initializer) ? initializer.arguments : [];
  const isReturning = ts.isCallExpression(initializer) && RETURNING.has(initializer.expression.getText());

  return isReturning && first && (ts.isArrowFunction(first) || ts.isFunctionExpression(first)) ? first : null;
};

/** The `edits` that keep the class `className` in `source` from throwing where `nulls` may be null; adds to `nulls` the members and parameters that then may be null too. */
export function nullSafeClassOf(source, className, nulls) {
  const declaration = classOf(source, className);
  if (!declaration) return [];
  const edits = [];
  const sums = [];
  const read = () => {
    edits.length = 0;
    sums.length = 0;
    for (const member of declaration.members) {
      const name = member.name?.getText() ?? '';
      const locals = new Set();
      const isNull = (node) => {
        if (ts.isIdentifier(node)) return locals.has(node.text);
        if (isThis(node)) return nulls.plain.has(node.name.text);
        if (ts.isCallExpression(node) && isThis(node.expression))
          return nulls.called.has(node.expression.name.text) || nulls.plain.has(node.expression.name.text);
        if (isWrapper(node) || isAccess(node)) return isNull(node.expression);
        if (ts.isConditionalExpression(node)) return isNull(node.whenTrue) || isNull(node.whenFalse);
        const leaves = sumLeavesOf(node);
        if (leaves) return leaves.some(isNull);
        if (!ts.isBinaryExpression(node)) return false;
        const operator = node.operatorToken.getText();

        return (
          (['&&', '||', '??'].includes(operator) && isNull(node.right)) || (operator === '&&' && isNull(node.left))
        );
      };
      const fallback = (node, text) =>
        edits.push(
          { from: node.getStart(), to: node.getStart(), text: '(' },
          { from: node.end, to: node.end, text: ` ?? ${text})` },
        );
      const own = functionOf(member);
      for (const [index, parameter] of (own?.parameters ?? []).entries()) {
        if (!nulls.params.get(name)?.has(index)) continue;
        if (ts.isIdentifier(parameter.name)) locals.add(parameter.name.text);
      }
      const returns = (node) => {
        if (!own || !isNull(node)) return;
        (ts.isGetAccessorDeclaration(member) ? nulls.plain : nulls.called).add(name);
      };
      const lookAtSum = (node) => {
        const leaves = isForeignArgument(node) ? null : sumLeavesOf(node);
        const isInner = ts.isTemplateSpan(node.parent) || sumLeavesOf(node.parent);
        const empty = leaves && !isInner ? leaves.filter(isNull) : [];
        if (!empty.length) return;
        const spans = empty.map((leaf) => ({
          from: leaf.getStart(),
          to: leaf.end,
          isLoose: ts.isBinaryExpression(leaf) || ts.isConditionalExpression(leaf) || ts.isAsExpression(leaf),
        }));
        sums.push({ from: node.getStart(), to: node.end, leaves: spans });
      };
      const visit = (node) => {
        lookAtSum(node);
        if (ts.isVariableDeclaration(node) && node.initializer && isNull(node.initializer)) {
          if (ts.isIdentifier(node.name)) locals.add(node.name.text);
          else fallback(node.initializer, ts.isObjectBindingPattern(node.name) ? '({} as any)' : '([] as any[])');
        }
        if ((ts.isSpreadElement(node) || ts.isForOfStatement(node)) && isNull(node.expression))
          fallback(node.expression, '[]');
        if (ts.isReturnStatement(node) && node.expression) {
          const holder = ts.findAncestor(node, (one) => ts.isFunctionLike(one));
          if (holder === own) returns(node.expression);
        }
        if (ts.isCallExpression(node) && isThis(node.expression)) {
          for (const [index, argument] of node.arguments.entries())
            if (isNull(argument)) addParam(nulls, node.expression.name.text, index);
        }
        if (isAccess(node) && !node.questionDotToken && isNull(node.expression)) {
          let receiver = node.expression;
          while (ts.isNonNullExpression(receiver)) receiver = receiver.expression;
          if (isAssigned(node)) {
            const whole = node.parent;
            const root = node.expression.getText();
            if (ts.isExpressionStatement(whole.parent))
              edits.push({ from: whole.getStart(), to: whole.getStart(), text: `if (${root}) ` });
          } else if (!isAccess(receiver)) {
            const isProperty = ts.isPropertyAccessExpression(node);
            const at = isProperty ? node.name.getStart() : node.expression.end;
            const from = isProperty ? node.getSourceFile().text.lastIndexOf('.', at) : at;
            edits.push({ from, to: from, text: isProperty ? '?' : '?.' });
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(member);
      if (own && ts.isArrowFunction(own) && !ts.isBlock(own.body)) returns(own.body);
      if (!own && ts.isPropertyDeclaration(member) && member.initializer && isNull(member.initializer))
        nulls.plain.add(name);
    }
  };
  for (let known = -1; known !== sizeOf(nulls);) {
    known = sizeOf(nulls);
    read();
  }

  return withSums(source, edits, sums);
}

/** Repeats `task` until it adds nothing more to `nulls`, and returns its last result. */
export const settledOn = (nulls, task) => {
  for (;;) {
    const known = sizeOf(nulls);
    const result = task();
    if (sizeOf(nulls) === known) return result;
  }
};
