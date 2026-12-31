import {
  ASTWithSource,
  Binary,
  BindingType,
  BindingPipe,
  Call,
  Conditional,
  ImplicitReceiver,
  Interpolation,
  LiteralPrimitive,
  ParenthesizedExpression,
  PrefixNot,
  PropertyRead,
  RecursiveAstVisitor,
  SafePropertyRead,
  TemplateLiteral,
  ThisReceiver,
  TmplAstRecursiveVisitor,
  tmplAstVisitAll,
} from '@angular/compiler';
import { parsedOnce } from './parsed-once.mjs';

const COMPONENT = /^studio-component-(.+)$/u;
const FREE_CONDITION = 'string | number | boolean | object | null';
const COMPARISONS = new Set(['===', '!==', '==', '!=', '<', '>', '<=', '>=']);
const FALLBACKS = new Set(['&&', '||', '??']);
/** The inputs of Studio's own elements that take one of a few words. */
const STUDIO_WORDS = new Set(['fit', 'kind']);

/** The DOM properties of HTML elements that are on or off. */
const SWITCHES = new Set(
  'checked disabled hidden readOnly required multiple selected open inert autofocus controls loop muted noValidate'.split(
    ' ',
  ),
);

const newRead = () => ({ places: new Set(), types: new Set(), fields: new Map(), item: null });
const fieldOf = (read, name) => {
  if (!read.fields.has(name)) read.fields.set(name, newRead());

  return read.fields.get(name);
};

/** @returns {Map<string, object>} for each input that `html` reads, the places that read it, its fields and its rows. */
const readsIn = (html, names, childTypeOf) => {
  const reads = new Map([...names].map((name) => [name, newRead()]));
  const events = new Map();
  let scope = new Map();

  const targetOf = (ast) => {
    if (ast instanceof ASTWithSource) return targetOf(ast.ast);
    if (ast instanceof ParenthesizedExpression) return targetOf(ast.expression);
    if (ast instanceof Call && !ast.args.length && ast.receiver instanceof PropertyRead) {
      const { receiver, name } = ast.receiver;

      return receiver instanceof ImplicitReceiver && !scope.has(name) ? (reads.get(name) ?? null) : null;
    }
    if (!(ast instanceof PropertyRead || ast instanceof SafePropertyRead)) return null;
    if (ast.receiver instanceof ImplicitReceiver && !(ast.receiver instanceof ThisReceiver))
      return scope.get(ast.name) ?? null;
    const outer = targetOf(ast.receiver);

    return outer && fieldOf(outer, ast.name);
  };
  const other = new (class extends RecursiveAstVisitor {
    visit(ast) {
      read(ast, 'other');
    }
  })();
  const read = (ast, place, type) => {
    if (!ast) return;
    if (ast instanceof ASTWithSource) return void read(ast.ast, place, type);
    if (ast instanceof ParenthesizedExpression) return void read(ast.expression, place, type);
    const target = targetOf(ast);
    if (target) {
      target.places.add(place);
      if (type) target.types.add(type);

      return;
    }
    if (ast instanceof Interpolation || ast instanceof TemplateLiteral)
      return void ast.expressions.forEach((one) => read(one, 'text'));
    if (ast instanceof Conditional) {
      read(ast.condition, 'condition');
      read(ast.trueExp, place, type);

      return void read(ast.falseExp, place, type);
    }
    if (ast instanceof PrefixNot) return void read(ast.expression, 'condition');
    if (ast instanceof Binary && FALLBACKS.has(ast.operation)) {
      read(ast.left, ast.operation === '&&' ? 'condition' : place, type);

      return void read(ast.right, place, type);
    }
    if (ast instanceof Binary && ast.operation === '+') {
      const isText = [ast.left, ast.right].some(
        (one) => one instanceof LiteralPrimitive && typeof one.value === 'string',
      );
      read(ast.left, isText ? 'text' : 'other');

      return void read(ast.right, isText ? 'text' : 'other');
    }
    if (ast instanceof BindingPipe && ast.name === 'assetUrl') return void read(ast.exp, 'picture');
    ast.visit(
      Object.assign(Object.create(other), { visit: (one) => (one === ast ? one.visit(other) : read(one, 'other')) }),
    );
  };
  const within = (own, visit) => {
    const before = scope;
    scope = new Map([...scope, ...own]);
    visit();
    scope = before;
  };

  tmplAstVisitAll(
    new (class extends TmplAstRecursiveVisitor {
      visitElement(element) {
        const id = [...element.attributes, ...element.inputs]
          .map(({ name }) => COMPONENT.exec(name)?.[1])
          .find(Boolean);
        const isPlain = !element.name.includes('-') && !element.attributes.some(({ name }) => /^et[A-Z-]/u.test(name));
        for (const { name, type, value } of element.inputs) {
          const child = id && childTypeOf(id, name);
          if (child) {
            read(value, 'typed', child.type);
            if (child.isText) read(value, 'name');
          } else if (type === BindingType.Class) read(value, 'condition');
          else if (type !== BindingType.Property && type !== BindingType.TwoWay)
            read(value, type === BindingType.Attribute ? 'attribute' : 'text');
          else if (isPlain && SWITCHES.has(name)) read(value, 'switch');
          else if (name === 'src' && isPlain) read(value, 'picture');
          else if (element.name === 'studio-icon' && name === 'name') {
            read(value, 'attribute');
            read(value, 'name');
          } else if (element.name === 'studio-media' || element.name === 'studio-icon')
            read(value, name === 'asset' ? 'picture' : STUDIO_WORDS.has(name) ? 'word' : 'attribute');
          else read(value, isPlain ? 'attribute' : 'word');
        }
        for (const { name, handler } of element.outputs) {
          const { receiver, args = [] } = handler.ast ?? handler;
          if (receiver?.name === 'emit' && receiver.receiver?.name) {
            const isEvent = args.length === 1 && args[0].name === '$event' && !id;
            events.set(
              receiver.receiver.name,
              !args.length ? 'void' : isEvent && /^[a-z]+$/u.test(name) ? `HTMLElementEventMap['${name}']` : 'any',
            );
          }
          read(handler, 'other');
        }
        tmplAstVisitAll(this, element.children);
      }
      visitBoundText(text) {
        read(text.value, 'text');
      }
      visitIfBlockBranch(branch) {
        read(branch.expression, 'condition');
        const target = branch.expressionAlias && branch.expression && targetOf(branch.expression);
        within(target ? [[branch.expressionAlias.name, target]] : [], () => tmplAstVisitAll(this, branch.children));
      }
      visitSwitchBlock(block) {
        read(block.expression, 'other');
        super.visitSwitchBlock(block);
      }
      visitForLoopBlock(block) {
        const target = targetOf(block.expression);
        if (target) target.item ??= newRead();
        else read(block.expression, 'other');
        within([[block.item.name, target?.item ?? null]], () => {
          read(block.trackBy, 'text');
          tmplAstVisitAll(this, block.children);
        });
        if (block.empty) tmplAstVisitAll(this, block.empty.children);
      }
    })(),
    parsedOnce(html, 'baustein.html', { preserveWhitespaces: true }).nodes,
  );

  return { reads, events };
};

const isText = (value) => typeof value === 'string' && !value.includes('\uE000');
const isBoolean = (value) => typeof value === 'boolean';
const isComparison = ({ expression } = {}) => {
  if (!expression) return false;
  const [node] = parsedOnce(`@if (${expression}) {}`, 'wert.html').nodes ?? [];
  const ast = node?.branches?.[0].expression?.ast;

  return ast instanceof PrefixNot || (ast instanceof Binary && COMPARISONS.has(ast.operation));
};
const wordsOf = (words) =>
  [...new Set(words)]
    .map((word) => `'${word.replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll('\n', '\\n')}'`)
    .join(' | ');

/** The type of what is read as `read`, where the places give `values` (none known: `null`). */
const typeOf = (read, values, options = []) => {
  const given = values?.filter((value) => value !== undefined) ?? [];
  const { places, types, fields, item } = read;
  if (item) {
    const rows = given.length && given.every((value) => value?.rows) ? given.flatMap((value) => value.rows) : null;
    const type = typeOf(item, rows);

    return `${/ \| /u.test(type) && !type.startsWith('{') ? `(${type})` : type}[]`;
  }
  const isWhole = given.length > 0 && given.length === values.length;
  if (given.length && given.every(isBoolean)) return 'boolean';
  if (fields.size && !places.has('other')) {
    const members = [...fields].map(([name, own]) => {
      const all = values?.map((row) => row?.[name]) ?? null;
      const isOptional = all ? all.includes(undefined) : own.places.has('condition');

      return `${name}${isOptional ? '?' : ''}: ${typeOf(own, all)}`;
    });

    return `{ ${members.join('; ')} }`;
  }
  const isStatic = given.length > 0 && given.every(isText);
  if (places.has('word') && (isStatic || options.length)) return wordsOf([...options, ...given.filter(isText)]);
  if (places.has('switch')) return 'boolean';
  if (isWhole && given.every(isComparison)) return 'boolean';
  if (types.size) return types.size === 1 ? [...types][0] : 'any';
  if (isStatic) return 'string';
  if (places.has('picture') || places.has('attribute')) return 'string';
  if (places.has('other') || places.has('word')) return 'any';
  if (places.has('text')) return 'string | number';
  if (places.has('condition')) return FREE_CONDITION;

  return isStatic ? 'string' : 'any';
};

/**
 * What each input and output of a component takes, by its name: `{ type, isPicture, isText, options }`. `type` is the TypeScript type that follows from
 * where `html` reads it; `isText` is set where an input without a value is an empty text, as its reader takes no `undefined`; `options` are the words an input of a few words had at the places so far. `slots` are those of
 * `splitComponentsOf`, `componentOf` gives the `{ html, slots }` of a component placed inside.
 */
export const componentTypesOf = ({ html, slots }, componentOf = () => null) => {
  const inside = new Map();
  const childTypeOf = (id, name) => {
    if (!inside.has(id)) {
      const child = componentOf(id);
      inside.set(id, child ? componentTypesOf(child, componentOf) : new Map());
    }

    return inside.get(id).get(name);
  };
  const { reads, events } = readsIn(html, new Set(slots.map(({ name }) => name)), childTypeOf);

  return new Map(
    slots.map(({ name, type, values, options }) => {
      const read = reads.get(name);
      if (type === 'event') return [name, { type: events.get(name) ?? 'any', isPicture: false }];
      if (type === 'model') return [name, { type: 'any', isPicture: false }];
      if (type === 'flag') return [name, { type: 'boolean', isPicture: false }];
      if (type === 'class') return [name, { type: 'string', isPicture: false }];
      const words = read.places.has('word') ? [...new Set([...(options ?? []), ...(values ?? []).filter(isText)])] : [];

      const own = typeOf(read, values ?? null, options);

      return [
        name,
        {
          type: own,
          isText: own === 'string' && ((type !== 'attribute' && type !== 'value') || read.places.has('name')),
          isPicture: read.places.has('picture'),
          ...(words.length ? { options: words } : {}),
        },
      ];
    }),
  );
};
