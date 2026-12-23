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

const unescapedOf = (expression) => expression.replaceAll('&quot;', '"').replaceAll('&amp;', '&');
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
  const source = unescapedOf(expression);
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

const EVENT = '$event';

/** What a handler reads: `inner`, the reads of a name of `isInner` or of its `$event`, and `outer`, the other names; null where it cannot be read. */
const handlerReadsOf = (source, isInner) => {
  const ast = astOf(source, 'parseAction');
  if (!ast) return null;
  const inner = [];
  const outer = new Set();
  const shorthands = new Set();
  let parameters = [];
  new (class extends RecursiveAstVisitor {
    visitPropertyRead(read, context) {
      const { name, receiver, sourceSpan } = read;
      if (receiver instanceof ImplicitReceiver && !parameters.includes(name)) {
        if (name === EVENT || isInner(name))
          inner.push({ name, start: sourceSpan.start, isShorthand: shorthands.has(read) });
        else if (name !== ANY) outer.add(name);
      }
      super.visitPropertyRead(read, context);
    }
    visitLiteralMap(map, context) {
      map.keys.forEach((key, index) => key.isShorthandInitialized && shorthands.add(map.values[index]));
      super.visitLiteralMap(map, context);
    }
    visitArrowFunction(ast, context) {
      const outer = parameters;
      parameters = [...outer, ...ast.parameters.map(({ name }) => name)];
      super.visitArrowFunction(ast, context);
      parameters = outer;
    }
  })().visit(ast);

  return inner.every(({ name, start }) => source.startsWith(name, start))
    ? { inner: inner.sort((a, b) => a.start - b.start), outer }
    : null;
};
const keyIn = (names, name) => {
  const bare = name.replace(/^\$/u, '');

  return bare !== name && (!bare || names.includes(bare)) ? name : bare;
};

/** The names that `handlers` of one component need from inside it, which its output has to send; null where one cannot be read. */
export const sentNamesOf = (handlers, isInner) => {
  const reads = handlers.map((handler) => handlerReadsOf(unescapedOf(handler), isInner));
  if (reads.some((own) => !own)) return null;
  const names = [...new Set(reads.flatMap(({ inner }) => inner.map(({ name }) => name)))];

  return names.length ? names : [EVENT];
};

/** What an output emits for `names`: the value of one, or an object that holds them. */
export const sentTextOf = (names) =>
  names.length === 1
    ? names[0]
    : `{ ${names.map((name) => (keyIn(names, name) === name ? name : `${keyIn(names, name)}: ${name}`)).join(', ')} }`;

/** The output and the names it sends in a handler that only emits (`sentTextOf`), or null. */
export const emitIn = (handler) => {
  const [, output, one, several] = /^([\w$]+)\.emit\((?:([\w$]+)|\{ ([\w$:, ]+) \})\)$/u.exec(handler) ?? [];

  return output ? { output, names: one ? [one] : several.split(', ').map((own) => own.split(': ').at(-1)) } : null;
};

/** `value`, a handler inside a component, as the page around it writes it, with `names` read from what the output sends; null where it needs another one. */
export const handlerAroundOf = ({ expression }, names, isInner) => {
  const source = unescapedOf(expression);
  const { inner, outer } = handlerReadsOf(source, isInner) ?? {};
  if (!inner || inner.some(({ name }) => !names.includes(name))) return null;
  let text = '';
  let end = 0;
  for (const { name, start, isShorthand } of inner) {
    const sent = names.length === 1 ? EVENT : `${EVENT}.${keyIn(names, name)}`;
    text += `${source.slice(end, start)}${isShorthand ? `${name}: ` : ''}${sent}`;
    end = start + name.length;
  }
  return {
    expression: text + source.slice(end),
    names: new Set([...outer, ...(inner.length ? [EVENT] : [])]),
    event: true,
  };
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
