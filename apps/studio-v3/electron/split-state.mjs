import {
  ArrowFunction,
  Binary,
  BindingType,
  Call,
  Chain,
  CombinedRecursiveAstVisitor,
  Conditional,
  ImplicitReceiver,
  KeyedRead,
  LiteralArray,
  LiteralMap,
  LiteralPrimitive,
  NonNullAssert,
  ParenthesizedExpression,
  ParsedEventType,
  parseTemplate,
  PropertyRead,
  R3TargetBinder,
  SafeCall,
  SafeKeyedRead,
  SafePropertyRead,
  SelectorMatcher,
  ThisReceiver,
  TmplAstLetDeclaration,
  tmplAstVisitAll,
  TmplAstReference,
} from '@angular/compiler';
import ts from 'typescript';
import { onceByContent } from './by-content.mjs';
import { classOf, readClass } from './split-class.mjs';

const MUTATORS = new Set('push pop shift unshift splice sort reverse fill copyWithin add delete clear'.split(' '));
/** Calls that return a new list; what is in it can still be shared. */
const COPIES = new Set('map filter slice concat flat flatMap toSorted toReversed toSpliced with split'.split(' '));
/** What stands behind these is the DOM, which no field of the page holds. */
const DOM_NAMES = new Set(['nativeElement', 'target', 'currentTarget', 'classList', 'style', 'dataset']);
const REACTIVE = new Set(['computed', 'linkedSignal', 'effect', 'afterRenderEffect']);

const isMutator = (name, count) => MUTATORS.has(name) || (name === 'set' && count === 2);

const isOwnRead = (ast) =>
  ast instanceof PropertyRead && (ast.receiver instanceof ImplicitReceiver || ast.receiver instanceof ThisReceiver);

/** The parts of a listener whose value nothing reads. */
const unreadIn = (ast) => {
  if (ast instanceof Chain) return ast.expressions.flatMap(unreadIn);
  if (ast instanceof ParenthesizedExpression) return unreadIn(ast.expression);
  if (ast instanceof Conditional) return [...unreadIn(ast.trueExp), ...unreadIn(ast.falseExp)];
  if (ast instanceof Binary && ['&&', '||', '??'].includes(ast.operation)) return unreadIn(ast.right);

  return [ast];
};

/**
 * What a template does with the members of its class: `reads` and `writes` of them, the names it binds `twoWay`, those it `shows`
 * outside a listener, `lets` with their value, `parts` as the names whose property it shows; `isFixed` when it changes a value in place or hands on `this`.
 */
const readTemplate = (html) => {
  const { nodes, errors } = parseTemplate(html, 'page.html', { preserveWhitespaces: true });
  if (errors?.length) return null;
  const bound = new R3TargetBinder(new SelectorMatcher()).bind({ template: nodes });
  const read = {
    reads: [],
    writes: [],
    twoWay: new Set(),
    shows: new Set(),
    lets: new Map(),
    parts: new Set(),
    isFixed: false,
    hasIcu: false,
  };
  const skipped = new Set();
  const shorthands = new Set();
  const unread = new Set();
  /** The handlers of the outputs of a component, whose `$event` may be a value of the page. */
  const outputs = new Set();
  let isOutput = false;
  let isListener = false;
  let parameters = [];

  const isMember = (ast) =>
    isOwnRead(ast) &&
    !['$event', '$any'].includes(ast.name) &&
    !(ast.receiver instanceof ImplicitReceiver && parameters.includes(ast.name)) &&
    !bound.getExpressionTarget(ast);
  const isShared = (ast) => {
    if (ast instanceof ParenthesizedExpression || ast instanceof NonNullAssert) return isShared(ast.expression);
    if (ast instanceof Call || ast instanceof SafeCall) {
      if (isOwnRead(ast.receiver) && ast.receiver.name === '$any') return isShared(ast.args[0]);

      return !COPIES.has(ast.receiver.name) && isShared(ast.receiver);
    }
    if (isOwnRead(ast)) {
      const target = bound.getExpressionTarget(ast);
      if (target instanceof TmplAstLetDeclaration) return isShared(target.value.ast ?? target.value);

      return (ast.name !== '$event' || isOutput) && !(target instanceof TmplAstReference);
    }
    if (ast instanceof PropertyRead || ast instanceof SafePropertyRead)
      return !DOM_NAMES.has(ast.name) && isShared(ast.receiver);
    if (ast instanceof KeyedRead || ast instanceof SafeKeyedRead) return isShared(ast.receiver);

    return !(ast instanceof LiteralArray || ast instanceof LiteralMap || ast instanceof LiteralPrimitive);
  };

  class StateVisitor extends CombinedRecursiveAstVisitor {
    visitIcu(icu) {
      read.hasIcu = true;
      super.visitIcu(icu);
    }
    visitBoundAttribute(attribute) {
      const value = attribute.value.ast ?? attribute.value;
      if (attribute.type === BindingType.TwoWay && isMember(value)) {
        read.shows.add(value.name);
        skipped.add(value);
      }
      super.visitBoundAttribute(attribute);
    }
    visitElement(element) {
      if (element.attributes.some(({ name }) => name.startsWith('studio-component-')))
        for (const output of element.outputs) outputs.add(output);
      super.visitElement(element);
    }
    visitBoundEvent(event) {
      isOutput = outputs.has(event);
      const handler = event.handler.ast ?? event.handler;
      isListener = true;
      if (event.type !== ParsedEventType.TwoWay) for (const part of unreadIn(handler)) unread.add(part);
      else if (isMember(handler)) {
        read.twoWay.add(handler.name);
        skipped.add(handler);
      } else read.isFixed = true;
      super.visitBoundEvent(event);
      isListener = false;
      isOutput = false;
    }
    visitLetDeclaration(node) {
      read.lets.set(node.name, node.value.ast ?? node.value);
      super.visitLetDeclaration(node);
    }
    visitThisReceiver() {
      read.isFixed = true;
    }
    visitArrowFunction(ast, context) {
      const outer = parameters;
      parameters = [...outer, ...ast.parameters.map(({ name }) => name)];
      super.visitArrowFunction(ast, context);
      parameters = outer;
    }
    visitLiteralMap(ast, context) {
      for (const [index, key] of ast.keys.entries()) if (key.isShorthandInitialized) shorthands.add(ast.values[index]);
      super.visitLiteralMap(ast, context);
    }
    visitBinary(ast, context) {
      if (!Binary.isAssignmentOperation(ast.operation)) return super.visitBinary(ast, context);
      if (isMember(ast.left)) {
        skipped.add(ast.left);
        read.writes.push({
          name: ast.left.name,
          operation: ast.operation,
          from: ast.left.nameSpan.start,
          leftEnd: ast.left.nameSpan.end,
          right: ast.right.sourceSpan.start,
          to: ast.right.sourceSpan.end,
          isUnread: unread.has(ast) && !(ast.right instanceof ArrowFunction),
        });
      } else if (!isOwnRead(ast.left)) read.isFixed ||= isShared(ast.left);
      super.visitBinary(ast, context);
    }
    visitCall(ast, context) {
      if (isMutator(ast.receiver.name, ast.args.length) && !isOwnRead(ast.receiver) && ast.receiver.receiver)
        read.isFixed ||= isShared(ast.receiver.receiver);
      super.visitCall(ast, context);
    }
    visitSafePropertyRead(ast, context) {
      if (!isListener && isOwnRead(ast.receiver)) read.parts.add(ast.receiver.name);
      super.visitSafePropertyRead(ast, context);
    }
    visitPropertyRead(ast, context) {
      if (!isOwnRead(ast)) {
        if (!isListener && isOwnRead(ast.receiver)) read.parts.add(ast.receiver.name);

        return super.visitPropertyRead(ast, context);
      }
      if (!isMember(ast)) return undefined;
      if (!isListener) read.shows.add(ast.name);
      if (!skipped.has(ast))
        read.reads.push({
          name: ast.name,
          from: ast.nameSpan.start,
          to: ast.nameSpan.end,
          isShorthand: shorthands.has(ast),
        });

      return undefined;
    }
  }
  tmplAstVisitAll(new StateVisitor(), nodes);

  return read;
};

const isThis = (node) => node.kind === ts.SyntaxKind.ThisKeyword;
const isField = (node) => ts.isPropertyAccessExpression(node) && isThis(node.expression);
const isStep = (node) =>
  (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
  [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(node.operator);
const calleeOf = (node) => (node && ts.isCallExpression(node) ? node.expression.getText().split('.')[0] : null);
const bare = (node) => {
  let inner = node;
  while (
    ts.isParenthesizedExpression(inner) ||
    ts.isAsExpression(inner) ||
    ts.isNonNullExpression(inner) ||
    ts.isAwaitExpression(inner)
  )
    inner = inner.expression;

  return inner;
};

const isUnread = (node) => {
  const { parent } = node;
  if (ts.isExpressionStatement(parent) || ts.isVoidExpression(parent)) return true;
  if (ts.isArrowFunction(parent)) return parent.body === node;
  if (ts.isForStatement(parent)) return parent.incrementor === node || parent.initializer === node;
  if (ts.isParenthesizedExpression(parent)) return isUnread(parent);
  if (ts.isConditionalExpression(parent)) return parent.condition !== node && isUnread(parent);

  return (
    ts.isBinaryExpression(parent) &&
    parent.right === node &&
    [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(
      parent.operatorToken.kind,
    ) &&
    isUnread(parent)
  );
};

/**
 * What a class does with its own fields: `reads` and `writes` of them, the `fields` it declares, `renders` as the members that a computed
 * or an effect runs, `uses` as the members each member goes to; `isFixed` when it changes a value in place or hands on `this`.
 */
const readSource = (source) => {
  const file = ts.createSourceFile('page.component.ts', source ?? '', ts.ScriptTarget.Latest, true);
  const declared = classOf(file);
  const read = { fields: new Map(), reads: [], writes: [], renders: new Set(), uses: new Map(), isFixed: false };
  if (!declared) return read;

  const locals = new Map();
  const collect = (node) => {
    if (
      (ts.isVariableDeclaration(node) || ts.isParameter(node)) &&
      !ts.isParameterPropertyDeclaration(node, node.parent)
    ) {
      const add = (name) => {
        if (ts.isIdentifier(name)) locals.set(name.text, [...(locals.get(name.text) ?? []), node]);
        else for (const element of name.elements) if (!ts.isOmittedExpression(element)) add(element.name);
      };
      add(node.name);
    }
    ts.forEachChild(node, collect);
  };
  collect(file);

  const isSharedLocal = (node, isDeep, open) => {
    if (open.includes(node)) return false;
    const inside = [...open, node];
    if (ts.isParameter(node)) {
      if (/Event|Element/u.test(node.type?.getText() ?? '')) return false;
      const call = node.parent.parent;
      const isSum = ts.isCallExpression(call) && call.expression.name?.text === 'reduce';

      return (
        !(isSum && node.parent.parameters[0] === node && call.arguments[1]) ||
        isShared(call.arguments[1], isDeep, inside)
      );
    }
    if (ts.isForOfStatement(node.parent.parent)) return isShared(node.parent.parent.expression, true, inside);

    return !node.initializer || isShared(node.initializer, isDeep || !ts.isIdentifier(node.name), inside);
  };
  const isShared = (expression, isDeep = false, open = []) => {
    const node = bare(expression);
    if (isThis(node)) return true;
    if (ts.isIdentifier(node)) return (locals.get(node.text) ?? []).some((local) => isSharedLocal(local, isDeep, open));
    if (ts.isPropertyAccessExpression(node))
      return !DOM_NAMES.has(node.name.text) && isShared(node.expression, true, open);
    if (ts.isElementAccessExpression(node)) return isShared(node.expression, true, open);
    if (ts.isConditionalExpression(node))
      return isShared(node.whenTrue, isDeep, open) || isShared(node.whenFalse, isDeep, open);
    if (ts.isBinaryExpression(node)) return isShared(node.left, isDeep, open) || isShared(node.right, isDeep, open);
    if (ts.isSpreadElement(node) || ts.isSpreadAssignment(node)) return isShared(node.expression, true, open);
    if (ts.isArrayLiteralExpression(node)) return isDeep && node.elements.some((one) => isShared(one, true, open));
    if (ts.isObjectLiteralExpression(node))
      return (
        isDeep && node.properties.some((one) => isShared(one.initializer ?? one.expression ?? one.name, true, open))
      );
    if (ts.isCallExpression(node)) {
      const { expression: callee } = node;
      if (!ts.isPropertyAccessExpression(callee)) return false;

      return (isDeep || !COPIES.has(callee.name.text)) && isShared(callee.expression, true, open);
    }

    return false;
  };

  for (const node of declared.members) {
    const name = node.name?.getText();
    if (ts.isPropertyDeclaration(node) && !(ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Static))
      read.fields.set(name, {
        node,
        isPlain:
          !node.modifiers?.length ||
          node.modifiers.every(({ kind }) => /Private|Public|Protected|Readonly/u.test(ts.SyntaxKind[kind])),
      });
    const value = node.initializer && bare(node.initializer);
    const isCode =
      !ts.isPropertyDeclaration(node) || (value && (ts.isArrowFunction(value) || REACTIVE.has(calleeOf(value))));
    if (isCode && name) read.uses.set(name, { to: new Set(), isWriting: false });
  }
  if (declared.heritageClauses?.some(({ token }) => token === ts.SyntaxKind.ExtendsKeyword)) read.isFixed = true;

  let member = null;
  let isReactive = false;
  const write = (target, node, rest) => {
    const inner = bare(target);
    if (isField(inner)) {
      read.writes.push({
        name: inner.name.text,
        target: inner,
        node,
        isUnread: isUnread(node) && target === inner,
        ...rest,
      });
      if (member) member.isWriting = true;
    } else if (ts.isIdentifier(inner))
      read.isFixed ||= (locals.get(inner.text) ?? []).some(
        (local) => ts.isVariableDeclaration(local) && local.parent.parent.parent === file,
      );
    else if (ts.isArrayLiteralExpression(inner) || ts.isObjectLiteralExpression(inner))
      read.isFixed ||= /\bthis\b/u.test(inner.getText());
    else read.isFixed ||= isShared(inner);
  };
  const written = new Set();
  const visit = (node) => {
    if (ts.isBinaryExpression(node) && ts.isAssignmentOperator(node.operatorToken.kind)) {
      write(node.left, node, { operation: node.operatorToken.getText(), right: node.right });
      written.add(node.left);
    } else if (isStep(node)) {
      write(node.operand, node, { step: node.operator === ts.SyntaxKind.PlusPlusToken ? '+' : '-' });
      written.add(node.operand);
    } else if (ts.isDeleteExpression(node)) read.isFixed ||= isShared(node.expression);
    else if (ts.isForOfStatement(node) || ts.isForInStatement(node))
      read.isFixed ||= /\bthis\b/u.test(node.initializer.getText());
    else if (ts.isCallExpression(node)) {
      const { expression: callee, arguments: values } = node;
      if (/^(?:Object\.(?:assign|defineProperty)|Reflect\.set)$/u.test(callee.getText()) && values[0])
        read.isFixed ||= isShared(values[0]);
      if (
        ts.isPropertyAccessExpression(callee) &&
        !isThis(callee.expression) &&
        isMutator(callee.name.text, values.length)
      )
        read.isFixed ||= isShared(callee.expression);
    }
    if (isThis(node) && !isField(node.parent)) read.isFixed = true;
    if ((ts.isFunctionExpression(node) || ts.isClassExpression(node)) && /\bthis\b/u.test(node.getText()))
      read.isFixed = true;
    if (isField(node)) {
      member?.to.add(node.name.text);
      if (isReactive) read.renders.add(node.name.text);
      if (!written.has(node)) read.reads.push({ name: node.name.text, to: node.name.end });
    }
    const outer = isReactive;
    if (REACTIVE.has(calleeOf(node))) {
      isReactive = true;
      if (/\bthis\.#?\w+\s*(?:[-+*/%&|?]*=[^=>]|\+\+|--)|(?:\+\+|--)\s*this\./u.test(node.getText()))
        read.isFixed = true;
    }
    ts.forEachChild(node, visit);
    isReactive = outer;
  };
  for (const node of declared.members) {
    member = read.uses.get(node.name?.getText()) ?? null;
    visit(node);
  }

  return read;
};

/** True when showing the page runs a member that writes a field: a signal must not be set there. */
const isWrittenWhileShown = ({ renders, uses }, shows) => {
  const reached = new Set([...renders, ...shows]);
  // A Set also visits what is added while it is walked.
  for (const name of reached) for (const next of uses.get(name)?.to ?? []) reached.add(next);

  return [...reached].some((name) => uses.get(name)?.isWriting);
};

const plainWritesOf = (source, own, template) => {
  const { members } = readClass(source);

  return new Set(
    [...own.writes, ...template.writes, ...[...template.twoWay].map((name) => ({ name }))]
      .map(({ name }) => name)
      .filter((name) => own.fields.has(name) && members.get(name)?.kind !== 'signal'),
  );
};

const editedOf = (text, edits) => {
  let result = '';
  let at = 0;
  for (const { from, to, text: next } of edits.sort((a, b) => a.from - b.from || a.to - b.to)) {
    result += text.slice(at, from) + next;
    at = to;
  }

  return result + text.slice(at);
};

const setOf = (name, operation) =>
  operation === '=' ? ['.set(', ')'] : [`.set(${name}() ${operation.slice(0, -1)} (`, '))'];

/** The edits of one write, the closing one apart: it goes behind what is inserted at the end of the value. */
const writeEditsOf = (name, { operation, from, right, to }) => {
  const [open, close] = setOf(name, operation);

  return [
    { from, to: right, text: open },
    { from: to, to, text: close },
  ];
};

const fieldEditsOf = ({ node }) => {
  const { initializer, type } = node;
  const value = initializer && bare(initializer);
  const isEmptyList = value && ts.isArrayLiteralExpression(value) && !value.elements.length;
  const own =
    type?.getText() ?? (!value || value.kind === ts.SyntaxKind.NullKeyword ? 'any' : isEmptyList ? 'any[]' : null);
  const isOpen = !initializer && !node.exclamationToken && own !== 'any';
  const typed = own ? `<${isOpen ? `${own.includes('=>') ? `(${own})` : own} | undefined` : own}>` : '';
  if (!initializer)
    return [
      {
        from: node.name.end,
        to: (type ?? node.exclamationToken ?? node.questionToken ?? node.name).end,
        text: ` = signal${typed}(undefined${node.exclamationToken ? '!' : ''})`,
      },
    ];

  return [
    { from: node.name.end, to: initializer.getStart(), text: ` = signal${typed}(` },
    { from: initializer.end, to: initializer.end, text: ')' },
  ];
};

/**
 * The page `{ html, css, source }` with every field that is written as a signal, so a section shows what another one changes. One
 * case that no signal can carry (a list changed in place, `this` handed on) leaves the whole page as it is.
 */
export function signalStateOf(page) {
  const { html, source } = page;
  if (!source) return page;
  const template = readTemplate(html);
  const own = readSource(source);
  if (!template || template.isFixed || template.hasIcu || own.isFixed) return page;
  const names = plainWritesOf(source, own, template);
  if (!names.size || isWrittenWhileShown(own, template.shows)) return page;

  const ofState = ({ name }) => names.has(name);
  const writes = own.writes.filter(ofState);
  const templateWrites = template.writes.filter(ofState);
  const { members } = readClass(source);
  const isSignalLike = (name) =>
    members.get(name)?.kind === 'unknown' &&
    new RegExp(`\\b${name}(?:\\(|\\.(?:set|update|asReadonly)\\b)`, 'u').test(`${html}\n${source}`);
  const isRefused =
    [...names].some((name) => !own.fields.get(name).isPlain || isSignalLike(name)) ||
    [...writes, ...templateWrites].some((write) => !write.isUnread) ||
    template.reads.filter(ofState).some(({ name, from, to }) => html.slice(from, to) !== name) ||
    templateWrites.some(
      ({ name, operation, from, leftEnd, right }) =>
        html.slice(from, leftEnd) !== name || html.slice(leftEnd, right).trim() !== operation,
    );
  if (isRefused) return page;

  const reads = own.reads.filter(ofState).map(({ to }) => ({ from: to, to, text: '()' }));
  const steps = writes
    .filter(({ step }) => step)
    .map(({ node, target, step }) => ({
      from: node.getStart(),
      to: node.end,
      text: `${target.getText()}.update((value) => value ${step} 1)`,
    }));
  const sets = writes
    .filter(({ step }) => !step)
    .flatMap(({ target, operation, right }) =>
      writeEditsOf(target.getText(), { operation, from: target.end, right: right.getStart(), to: right.end }),
    );
  const nextHtml = editedOf(html, [
    ...template.reads
      .filter(ofState)
      .map(({ name, to, isShorthand }) => ({ from: to, to, text: isShorthand ? `: ${name}()` : '()' })),
    ...templateWrites.flatMap((write) => writeEditsOf(write.name, { ...write, from: write.leftEnd })),
  ]);
  if (!readTemplate(nextHtml)) return page;

  return {
    ...page,
    html: nextHtml,
    source: editedOf(source, [
      ...reads,
      ...steps,
      ...sets,
      ...[...names].flatMap((name) => fieldEditsOf(own.fields.get(name))),
    ]),
  };
}

/** `name` when the `@let` that `value` belongs to takes it from the element of another section (see `connectNames`). */
const isFromSection = (name, value) =>
  value instanceof Call &&
  value.receiver instanceof PropertyRead &&
  value.receiver.name === name &&
  isOwnRead(value.receiver.receiver) &&
  /Element_*$/u.test(value.receiver.receiver.name);

const isInput = (name, value) =>
  value instanceof Call && isOwnRead(value.receiver) && value.receiver.name === `${name}In`;

/** Of one file: `isPlain` when it holds such state itself, the names it has as `given` from its section and those `taken` as inputs. */
const plainStateIn = onceByContent((html, source) => {
  const template = readTemplate(html);
  if (!template) return { isPlain: true, given: [], taken: [] };
  const own = readSource(source);

  return {
    isPlain: template.isFixed || own.isFixed || plainWritesOf(source ?? '', own, template).size > 0,
    given: [...template.lets].filter(([name, value]) => isFromSection(name, value)).map(([name]) => name),
    taken: [...template.parts].filter((name) => isInput(name, template.lets.get(name))),
  };
});

/**
 * True when the `files` (`{ html, source }`) of a split page, its own and those of its Bausteine, hold state that is no signal, so a
 * Baustein only shows a change when it is checked with the page around it. That is also a `#ref` whose property another section shows.
 */
export function hasPlainState(files) {
  const read = files.map(({ html, source }) => plainStateIn(html, source));
  const given = new Set(read.flatMap((one) => one.given));

  return read.some(({ isPlain, taken }) => isPlain || taken.some((name) => given.has(name)));
}
