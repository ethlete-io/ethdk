import {
  Binary,
  Call,
  ImplicitReceiver,
  KeyedRead,
  Lexer,
  ParseLocation,
  Parser,
  ParseSourceFile,
  ParseSourceSpan,
  PropertyRead,
  RecursiveAstVisitor,
  SafeCall,
  SafeKeyedRead,
  SafePropertyRead,
  ThisReceiver,
} from '@angular/compiler';

const READS = [PropertyRead, SafePropertyRead, KeyedRead, SafeKeyedRead, Call, SafeCall];
const ANY = '$any';
const isOwnMember = (ast) => ast instanceof ImplicitReceiver || ast instanceof ThisReceiver;

/** The names of the class or the template that `ast` reads. */
export const namesOf = (ast) => {
  const names = new Set();
  new (class extends RecursiveAstVisitor {
    visitPropertyRead(read, context) {
      if (isOwnMember(read.receiver) && read.name !== ANY) names.add(read.name);
      super.visitPropertyRead(read, context);
    }
  })().visit(ast);

  return names;
};

const astOf = (expression, parse = 'parseBinding') => {
  const at = new ParseLocation(new ParseSourceFile(expression, 'expression'), 0, 0, 0);
  const { ast, errors } = new Parser(new Lexer())[parse](expression, new ParseSourceSpan(at, at), 0);

  return errors.length ? null : ast;
};

/**
 * `expression` cut around the largest reads in it that ask for no name of `isInner`: `texts` are what stays, `parts` the reads
 * between them as `{ expression, names }`. Null where there is none, or where one cannot stand alone, such as a method of the
 * page that takes an inner value.
 */
export const outerPartsOf = (expression, isInner) => {
  const source = expression.replaceAll('&quot;', '"').replaceAll('&amp;', '&');
  const ast = astOf(source);
  if (!ast) return null;
  const found = [];
  let canCut = true;
  const callOf = (visitor, { receiver, args }) => {
    if (receiver instanceof PropertyRead || receiver instanceof SafePropertyRead) {
      if (isOwnMember(receiver.receiver)) canCut &&= receiver.name === ANY || isInner(receiver.name);
      else visitor.visit(receiver.receiver);
    } else visitor.visit(receiver);
    visitor.visitAll(args);
  };
  new (class extends RecursiveAstVisitor {
    visit(node, context) {
      const names = READS.some((kind) => node instanceof kind) ? namesOf(node) : new Set();
      if (names.size && ![...names].some(isInner)) found.push({ span: node.sourceSpan, names });
      else node.visit(this, context);
    }
    visitCall(call) {
      callOf(this, call);
    }
    visitSafeCall(call) {
      callOf(this, call);
    }
    visitLiteralMap(map, context) {
      canCut &&= !map.keys.some(({ isShorthandInitialized }) => isShorthandInitialized);
      super.visitLiteralMap(map, context);
    }
    visitArrowFunction() {
      canCut = false;
    }
  })().visit(ast);

  return canCut ? cutAt(source, found) : null;
};

/**
 * As `outerPartsOf`, for a handler: the parts are the bare outer names, so that it reads and writes them when it runs, not when
 * the page is drawn. Null too where it assigns to an outer name itself or calls one that may be a method, which would lose its
 * `this`. `isPart` tells by their text the reads that are inputs already.
 */
export const handlerPartsOf = (expression, isInner, isPart = null) => {
  const source = expression.replaceAll('&quot;', '"').replaceAll('&amp;', '&');
  const ast = astOf(source, 'parseAction');
  if (!ast) return null;
  const found = [];
  const called = new Set();
  const signals = new Set();
  let canCut = true;
  const isOuterName = (node) =>
    node instanceof PropertyRead && isOwnMember(node.receiver) && node.name !== ANY && !isInner(node.name);
  const readCall = ({ receiver, args }) => {
    if (!isPart && isOuterName(receiver)) {
      called.add(receiver.name);
      canCut &&= !args.length;
    }
  };
  new (class extends RecursiveAstVisitor {
    visit(node, context) {
      const isFound = isPart
        ? READS.some((kind) => node instanceof kind) && isPart(source.slice(node.sourceSpan.start, node.sourceSpan.end))
        : isOuterName(node);
      if (isFound) found.push({ span: node.sourceSpan, names: namesOf(node) });
      else node.visit(this, context);
    }
    visitPropertyRead(read, context) {
      if (isOuterName(read.receiver)) signals.add(read.receiver.name);
      super.visitPropertyRead(read, context);
    }
    visitCall(call, context) {
      readCall(call);
      super.visitCall(call, context);
    }
    visitSafeCall(call, context) {
      readCall(call);
      super.visitSafeCall(call, context);
    }
    visitBinary(binary, context) {
      canCut &&= !(Binary.isAssignmentOperation(binary.operation) && isOuterName(binary.left));
      super.visitBinary(binary, context);
    }
    visitLiteralMap(map, context) {
      canCut &&= !map.keys.some(({ isShorthandInitialized }) => isShorthandInitialized);
      super.visitLiteralMap(map, context);
    }
    visitArrowFunction() {
      canCut = false;
    }
  })().visit(ast);

  // Only a function that also has members of its own, such as `open.set`, is safe to call without its class: a signal.
  return canCut && [...called].every((name) => signals.has(name)) ? cutAt(source, found) : null;
};

const cutAt = (source, found) => {
  if (!found.length) return null;
  found.sort((a, b) => a.span.start - b.span.start);
  const ends = [0, ...found.map(({ span }) => span.end)];
  const starts = [...found.map(({ span }) => span.start), source.length];

  return {
    texts: starts.map((start, index) => source.slice(ends[index], start)),
    parts: found.map(({ span, names }) => ({ expression: source.slice(span.start, span.end), names })),
  };
};
