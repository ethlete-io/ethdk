import {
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

const astOf = (expression) => {
  const at = new ParseLocation(new ParseSourceFile(expression, 'expression'), 0, 0, 0);
  const { ast, errors } = new Parser(new Lexer()).parseBinding(expression, new ParseSourceSpan(at, at), 0);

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
  if (!canCut || !found.length) return null;
  found.sort((a, b) => a.span.start - b.span.start);
  const ends = [0, ...found.map(({ span }) => span.end)];
  const starts = [...found.map(({ span }) => span.start), source.length];

  return {
    texts: starts.map((start, index) => source.slice(ends[index], start)),
    parts: found.map(({ span, names }) => ({ expression: source.slice(span.start, span.end), names })),
  };
};
