import {
  BindingType,
  createCssSelectorFromNode,
  Conditional,
  Interpolation,
  Lexer,
  LiteralPrimitive,
  Parser,
  parseTemplate,
  TemplateLiteral,
  ParsedEventType,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstForLoopBlock,
  TmplAstIfBlock,
  TmplAstSwitchBlock,
  TmplAstTemplate,
  TmplAstText,
} from '@angular/compiler';
import { isSdkHost, sdkHoldsContent, sdkHostOf, sdkMatcher, sdkRowsOf, sdkStyles } from './sdk-hosts.mjs';
import { drawingsOf } from './split-drawings.mjs';
import { namesOf } from './split-mixed.mjs';
import { elementsOf } from './tailwind-css.mjs';
import { isTagName } from './tag-name.mjs';

const FILE = 'page.html';
const ALIKE = 0.5;
const ALIKE_IN_CLASS = 0.3;
const COMPONENT_MARK = 'data-component';
export const VOID_TAGS = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));

/** A difference no input can carry: the places stay as they are. */
export class Refused extends Error {}
export const classesOf = (value) => (value ?? '').split(/\s+/u).filter(Boolean);
export const isStatic = (value) => typeof value === 'string';

const isInForeign = (node) => Boolean(node && (node.isForeign || isInForeign(node.parent)));

/** All SDK components and directives on a node: Angular creates them from the template alone, so a binding never adds or removes one. */
const sdkClassNamesOn = (node) => {
  const names = new Set();
  sdkMatcher().match(createCssSelectorFromNode(node), (_, { name }) => names.add(name));

  return [...names].sort().join(' ');
};

export const treeOf = (html) => {
  const { nodes, errors } = parseTemplate(html, FILE, { preserveWhitespaces: true });
  if (errors?.length) throw new Error(errors.map(String).join('\n'));
  const textAt = (span) => html.slice(span.start.offset ?? span.start, span.end.offset ?? span.end);
  const decodedLengthOf = (entity) => parseTemplate(entity, FILE, { preserveWhitespaces: true }).nodes[0].value.length;
  // Angular counts offsets in the decoded text of a value: an entity or a CRLF is longer in `html`.
  const rawOffsetOf = (start, offset) => {
    const token = /&#?\w+;|\r\n|[\s\S]/gy;
    token.lastIndex = start;
    for (let left = offset; left > 0;) {
      const [text] = token.exec(html);
      left -= text.startsWith('&') && text.length > 1 ? decodedLengthOf(text) : 1;
    }

    return token.lastIndex || start;
  };
  const expressionOf = (ast, whole = ast) => {
    const { start } = whole.sourceSpan;
    const isAsWritten = html.startsWith(whole.source, start);
    const at = (offset) => (isAsWritten ? offset : rawOffsetOf(start, offset - start));

    return { expression: html.slice(at(ast.sourceSpan.start), at(ast.sourceSpan.end)).trim(), names: namesOf(ast) };
  };
  // Angular counts an entity of the text around the values as written and one inside a value as decoded.
  const decodedOf = (value, span) =>
    value?.ast instanceof Interpolation && !html.startsWith(value.source, value.sourceSpan.start)
      ? new Parser(new Lexer()).parseInterpolation(value.source, span, value.sourceSpan.start)
      : value;
  const textAroundOf = (value) => ({
    strings: value.ast.strings,
    parts: value.ast.expressions.map((part) => expressionOf(part, value)),
  });
  const classStateOf = (whole) => {
    const ast = whole?.ast;
    if (!(ast instanceof Interpolation) || ast.expressions.length !== 1 || ast.strings.some(Boolean)) return;
    const literalOf = (one) => {
      if (one instanceof TemplateLiteral && !one.expressions.length) return one.elements[0].text;
      if (one instanceof LiteralPrimitive && typeof one.value === 'string') return one.value;
    };
    const choices = [];
    let tail = ast.expressions[0];
    while (tail instanceof Conditional) {
      const value = literalOf(tail.trueExp);
      if (value === undefined) return;
      choices.push({ read: expressionOf(tail.condition, whole).expression, value });
      tail = tail.falseExp;
    }
    const otherwise = literalOf(tail);
    if (choices.length && otherwise !== undefined) return { choices, otherwise };
  };
  const childrenOf = (list, parent, repeated) =>
    list
      .map((node) => read(node, parent, repeated))
      .filter((node) => node && !(node.kind === 'text' && node.parts.length === 1 && !node.parts[0].trim()));
  const read = (node, parent, repeated) => {
    const base = { parent, repeated };
    const text = (parts) => ({ ...base, kind: 'text', parts });
    if (node instanceof TmplAstText) return text([node.value.replace(/[ \t\n\r\f]+/gu, ' ')]);
    if (node instanceof TmplAstBoundText) {
      const value = decodedOf(node.value, node.sourceSpan);
      const { strings, expressions } = value.ast;

      return text(
        strings.flatMap((string, at) => [
          string.replace(/[ \t\n\r\f]+/gu, ' '),
          ...(expressions[at] ? [expressionOf(expressions[at], value)] : []),
        ]),
      );
    }
    const isTemplate = node instanceof TmplAstTemplate && node.tagName === 'ng-template' && !node.templateAttrs.length;
    if (node instanceof TmplAstElement || isTemplate) {
      const tag = isTemplate ? node.tagName : node.name.replace(/^:\w+:/u, '');
      const names = isTemplate ? node.variables.map(({ name }) => name) : [];
      const isRows = isTemplate && Boolean(sdkRowsOf(node));
      const attributes = [
        ...node.attributes.map((one) => ({ name: one.name, source: textAt(one.sourceSpan), value: one.value })),
        ...[...node.inputs, ...node.outputs.filter(({ type }) => type !== ParsedEventType.TwoWay)].map((one) => {
          const source = textAt(one.sourceSpan);
          const name = /^[^=]+/u.exec(source)[0].trim();

          const given = decodedOf(one.value, one.sourceSpan);

          return {
            name,
            source,
            classState: name === 'class' ? classStateOf(given) : undefined,
            value: {
              ...expressionOf(one.value ?? one.handler),
              expression: /=\s*(["'])([\s\S]*)\1\s*$/u.exec(source)?.[2] ?? '',
              ...(one.value && one.type === BindingType.TwoWay ? { isTwoWay: true } : {}),
              ...(one.value?.ast instanceof Interpolation ? { textAround: textAroundOf(given) } : {}),
            },
            event: !one.value,
          };
        }),
        ...node.references.map((one) => ({ name: `#${one.name}`, source: textAt(one.sourceSpan), value: '' })),
        ...(isTemplate ? node.variables : []).map((one) => ({
          name: `let-${one.name}`,
          source: textAt(one.sourceSpan),
          value: one.value,
        })),
      ].filter(({ name, source }) => source && name !== COMPONENT_MARK);
      const classes = classesOf(node.attributes.find(({ name }) => name === 'class')?.value);
      const mark = node.attributes.find(({ name }) => name === COMPONENT_MARK)?.value.trim();
      const isNamed = Boolean(mark) && !isTagName(mark);
      const element = {
        ...base,
        kind: 'element',
        tag,
        names,
        isTemplate,
        isRows,
        attributes,
        classes,
        own: classes,
        mark: isNamed ? mark : undefined,
        isMarkedOnly: Boolean(mark) && !isNamed,
        isForeign: !isTemplate && node.name.startsWith(':'),
        isHost: isSdkHost(node),
        holdsContent: sdkHoldsContent(node),
        isSdkPart: !isTemplate && sdkStyles(node),
        sdkClasses: sdkClassNamesOn(node),
        defaults: sdkHostOf(node)?.defaults,
        staticAttributes: sdkHostOf(node)?.staticAttributes,
        isSection: node.attributes.some(({ name }) => name === 'data-section'),
        isVoid: !node.endSourceSpan || VOID_TAGS.has(tag),
        at: node.startSourceSpan.start.offset + 1 + tag.length,
      };
      element.isDrawing = element.isForeign && !isInForeign(parent);
      element.children = childrenOf(node.children, element, repeated || isRows);

      return element;
    }
    const isRows = node instanceof TmplAstTemplate && Boolean(sdkRowsOf(node));
    const block = { ...base, kind: 'block', source: textAt(node.sourceSpan), isRows };
    if (node instanceof TmplAstForLoopBlock) {
      const { item, contextVariables, trackBy, expression, empty } = node;
      block.loop = {
        item: item.name,
        list: expressionOf(expression),
        track: expressionOf(trackBy),
        lets: contextVariables
          .filter(({ name, value }) => name !== value)
          .map(({ name, value }) => `${name} = ${value}`),
        names: [item, ...contextVariables].map(({ name }) => name),
      };
      block.branches = [
        { names: block.loop.names, children: childrenOf(node.children, block, true) },
        ...(empty ? [{ names: [], children: childrenOf(empty.children, block, repeated) }] : []),
      ];
    } else if (node instanceof TmplAstIfBlock)
      block.branches = node.branches.map(({ expression, expressionAlias, children }) => ({
        test: expression && expressionOf(expression),
        alias: expressionAlias?.name,
        names: expressionAlias ? [expressionAlias.name] : [],
        children: childrenOf(children, block, repeated),
      }));
    else if (node instanceof TmplAstSwitchBlock) {
      block.subject = expressionOf(node.expression);
      block.branches = node.groups.map(({ cases, children }) => ({
        cases: cases.map((one) => one.expression && expressionOf(one.expression)),
        names: [],
        children: childrenOf(children, block, repeated),
      }));
    }
    const kind = block.loop ? 'for' : block.subject ? 'switch' : 'if';
    block.shape = block.branches
      ? `${kind} ${JSON.stringify(block.branches.map(({ test, cases }) => cases?.map(Boolean) ?? Boolean(test)))}`
      : block.source;
    block.children =
      block.branches?.flatMap(({ children }) => children) ?? childrenOf(node.children ?? [], block, repeated || isRows);
    block.drawings = drawingsOf(block);

    return block.source.startsWith('<!--') ? null : block;
  };

  return childrenOf(nodes, null, false);
};

export const walk = (nodes, visit) => {
  for (const node of nodes) {
    visit(node);
    walk(node.children ?? [], visit);
  }
};
/** Gives each element of `tree` the class names that `names` holds for it, in document order; without a list for each the written ones stay. */
export const nameElements = (tree, html, names) => {
  const elements = elementsOf(html);
  if (names?.length !== elements.length) return;
  const namesAt = new Map(elements.map(({ at }, index) => [at, names[index]]));
  walk(tree, (node) => {
    if (node.kind === 'element') node.own = node.classes = namesAt.get(node.at) ?? node.classes;
  });
};
/** The names of the `#ref`s that stand inside `nodes`: nothing outside can give their value. */
export const refsIn = (nodes) => {
  const names = [];
  walk(nodes, ({ attributes = [] }) => {
    for (const { name } of attributes) if (name.startsWith('#')) names.push(name.slice(1));
  });

  return names;
};
export const isInside = (node, outer) => {
  for (let up = node.parent; up; up = up.parent) if (up === outer) return true;

  return false;
};
export const isInLoopOf = (node, outer) => {
  for (let up = node.parent; up && up !== outer; up = up.parent) if (up.loop || up.isRows) return true;

  return false;
};
const pathOf = (node) => {
  let up = node.parent;
  let path = node.tag;
  while (up && (up.kind !== 'element' || !up.own[0])) {
    if (up.kind === 'element' && !up.isTemplate) path = `${up.tag}>${path}`;
    up = up.parent;
  }

  return up ? `.${up.own[0]}>${path}` : path;
};
export const keyOf = (node) => (node.own[0] ? `${node.tag}.${node.own[0]}` : pathOf(node));
export const kindOfNode = (node) =>
  node.component
    ? `component ${node.component.id}`
    : node.kind === 'element'
      ? `${keyOf(node)} ${node.sdkClasses}`
      : node.kind;

const isWholeDrawing = (node) => Boolean(node.isDrawing || node.drawings);

export const leavesOf = (node) => {
  if (isWholeDrawing(node)) return 1;
  if (node.kind === 'text') return 1;
  if (node.kind === 'run') return 1;
  const inner = node.children.reduce((sum, child) => sum + leavesOf(child), 0);

  return inner || 1;
};

const scoreOf = (a, b) => {
  if ((a.drawings && b.isDrawing) || (a.isDrawing && b.drawings)) return 2;
  if (a.kind !== b.kind || a.of !== b.of) return 0;
  if (a.kind !== 'element') return a.kind === 'block' && a.shape !== b.shape ? 0 : 2;
  if (a.component || b.component) return a.component?.id === b.component?.id ? 4 : 0;
  if (a.tag !== b.tag || a.sdkClasses !== b.sdkClasses) return 0;
  const shared = a.classes.filter((name) => b.classes.includes(name)).length;
  const all = new Set([...a.classes, ...b.classes]).size;

  return all && !shared ? 0.5 : 2 + (all ? shared / all : 0);
};

/** Pairs the children of several places in order; each column holds one node or `undefined` per place. */
export const columnsOf = (lists) => {
  let columns = lists[0].map((node) => [node]);
  lists.slice(1).forEach((list, index) => {
    const scores = columns.map((column) => list.map((node) => scoreOf(column.find(Boolean), node)));
    const best = Array.from({ length: columns.length + 1 }, () => new Array(list.length + 1).fill(0));
    for (let a = columns.length - 1; a >= 0; a--)
      for (let b = list.length - 1; b >= 0; b--)
        best[a][b] = Math.max(best[a + 1][b], best[a][b + 1], scores[a][b] ? scores[a][b] + best[a + 1][b + 1] : 0);
    const next = [];
    let a = 0;
    let b = 0;
    while (a < columns.length || b < list.length) {
      if (a < columns.length && b < list.length && scores[a][b] && best[a][b] === scores[a][b] + best[a + 1][b + 1])
        next.push([...columns[a++], list[b++]]);
      else if (a < columns.length && best[a][b] === best[a + 1][b]) next.push([...columns[a++], undefined]);
      else next.push([...new Array(index + 1).fill(undefined), list[b++]]);
    }
    columns = next;
  });

  return columns;
};
export const matchedOf = (a, b) => {
  if (isWholeDrawing(a) && isWholeDrawing(b)) return 1;
  if (a.kind === 'text' || !a.children.length || !b.children?.length)
    return a.children?.length || b.children?.length ? 0 : 1;

  return columnsOf([a.children, b.children]).reduce(
    (sum, [one, two]) => sum + (one && two ? matchedOf(one, two) : 0),
    0,
  );
};
export const isAlike = (a, b) =>
  matchedOf(a, b) / Math.max(leavesOf(a), leavesOf(b)) >=
  (a.own.length && String(a.own) === String(b.own) ? ALIKE_IN_CLASS : ALIKE);

/**
 * Leaves in `own` the classes that name a node: a class that a node built alike at the same path does without, while it has
 * all the others, is a state of this place. A path starts at a class that names, so the levels go from the outside in.
 */
export const nameByOwnClasses = (tree) => {
  for (let level = tree; level.length; level = level.flatMap(({ children }) => children ?? [])) {
    const mates = Map.groupBy(
      level.filter((node) => node.kind === 'element' && (leavesOf(node) > 1 || isLink(node))),
      pathOf,
    );
    for (const nodes of mates.values())
      for (const node of nodes) {
        const plain = nodes
          .filter(
            ({ classes }) =>
              classes.length < node.classes.length && classes.every((name) => node.classes.includes(name)),
          )
          .sort((a, b) => a.classes.length - b.classes.length)
          .find((one) => isAlike(one, node));
        if (plain) node.own = plain.classes;
      }
  }
};

/** Rows of one kind next to each other become one `run` where the places differ in their number. */
export const withRuns = (lists) => {
  const countOf = (list, kind) => list.filter((node) => kindOfNode(node) === kind).length;
  const kinds = new Set(
    lists
      .flat()
      .filter((node) => node.kind === 'element')
      .map(kindOfNode),
  );
  const rows = new Set(lists.flat().flatMap((node) => (node.rows ? [node.of] : [])));
  const varying = [...kinds].filter((kind) => {
    if (rows.has(kind)) return true;
    const counts = lists.map((list) => countOf(list, kind));

    return Math.max(...counts) > 1 && (new Set(counts).size > 1 || (kind.startsWith('component') && counts[0] > 2));
  });

  return lists.map((list) =>
    list.reduce((out, node) => {
      const kind = kindOfNode(node);
      const last = out.at(-1);
      if (!varying.includes(kind)) return [...out, node];
      if (last?.kind === 'run' && last.of === kind) last.items.push(node);
      else out.push({ kind: 'run', of: kind, items: [node] });

      return out;
    }, []),
  );
};
export const hasInside = (node, matches) => {
  let found = false;
  walk(node.children ?? [], (child) => (found ||= Boolean(matches(child))));

  return found;
};

export const isLink = (node) =>
  node.tag === 'a' &&
  node.attributes.some(({ name }) => ['href', '[href]', '[attr.href]', 'routerLink', '[routerLink]'].includes(name));
