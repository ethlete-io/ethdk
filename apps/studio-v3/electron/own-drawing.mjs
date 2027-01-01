import {
  TmplAstBoundText,
  CombinedRecursiveAstVisitor,
  ImplicitReceiver,
  LiteralMap,
  parseTemplate,
  PropertyRead,
  TmplAstElement,
  TmplAstForLoopBlock,
  TmplAstForLoopBlockEmpty,
  TmplAstIfBlock,
  TmplAstIfBlockBranch,
  TmplAstLetDeclaration,
  TmplAstReference,
  TmplAstSwitchBlock,
  TmplAstSwitchBlockCaseGroup,
  TmplAstTemplate,
  TmplAstText,
} from '@angular/compiler';
import { valueOf } from './baustein-inputs.mjs';
import { onceByContent } from './by-content.mjs';
import { heldLetOf, openedAttributeOf, openedBlockOf, safeReadsOf, unmetLetOf } from './use-drawing.mjs';

/** What the page gives a place beside its values: where it stands, and the names other code finds it by. */
const PLACING = /^(?:class|style|id|ngClass|ngStyle|data-.*)$/u;
/** What Studio itself reads on the element of a section or of a component. */
const STUDIO_MARK = /^(?:studio-.*|data-(?:section|name|only|studio.*))$/u;
const PLAIN_TAG = /^[a-z][a-z0-9]*$/u;
const VOID_TAG = /^(?:br|hr|img|input|source|track|wbr|area|embed|col)$/u;
const LOADING_TAG = /^(?:img|picture|source|video|audio|track|iframe|embed|object|input|link|script|style)$/u;
const SHELL_TAG = /^(?!ng-)[a-z][a-z0-9]*(?:-[a-z0-9-]+)?$/u;
const SHELL_LOOK =
  /^(?:class|style|id|ngClass|ngStyle|data-.*|width|height|colspan|rowspan|span|hidden|open|popover|dir|type|size|cols|rows|viewBox|preserveAspectRatio)$/iu;
const AROUND = 'data-drawing-around';
const SHELL = 'data-drawing-shell';
const unmetMarkOf = (name) => (name ? [`[attr.data-drawing-unmet]="${name} ? '' : null"`] : []);
const STRUCTURAL = /\s(\*[\w-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)/u;

/** Takes the room, not the look, from the elements around the use: what it inherits, the rules that name them and their ground stay. A column, never a grid: in a grid a height of the use in % resolves against its own content. */
export const AROUND_CSS = `
[${AROUND}] {
  position: static !important;
  display: flex !important;
  flex: none !important;
  flex-flow: column nowrap !important;
  align-items: stretch !important;
  float: none !important;
  inline-size: auto !important;
  min-inline-size: 0 !important;
  max-inline-size: none !important;
  block-size: auto !important;
  min-block-size: 0 !important;
  max-block-size: none !important;
  aspect-ratio: auto !important;
  margin: 0 !important;
  border: 0 !important;
  border-radius: 0 !important;
  padding: 0 !important;
  overflow: visible !important;
  opacity: 1 !important;
  transform: none !important;
  translate: none !important;
  rotate: none !important;
  scale: none !important;
  clip-path: none !important;
  box-shadow: none !important;
  animation: none !important;
}
[${AROUND}]::before,
[${AROUND}]::after,
[${AROUND}]::marker {
  content: none !important;
}
`;

const isOwnRead = (ast) => ast instanceof PropertyRead && ast.receiver instanceof ImplicitReceiver;

/** The nodes around the element that starts at `offset`, from the outermost to the element itself. */
export const wayTo = (nodes, offset) => {
  const open = [];
  let way = null;
  const visitor = new (class extends CombinedRecursiveAstVisitor {
    visit(node) {
      if (way) return;
      open.push(node);
      if (node instanceof TmplAstElement && node.sourceSpan.start.offset === offset) way = [...open];
      else super.visit(node);
      open.pop();
    }
    // Angular calls this one past `visit`.
    visitForLoopBlockEmpty(block) {
      if (way) return;
      open.push(block);
      super.visitForLoopBlockEmpty(block);
      open.pop();
    }
  })();
  for (const node of nodes) visitor.visit(node);

  return way;
};

/** The element that starts at `offset` of a template. */
export const elementAt = (nodes, offset) => wayTo(nodes, offset)?.at(-1);

/** The names `nodes` read from the scope around them, and the ones they declare themselves. */
const namesIn = (nodes) => {
  const read = new Set();
  const declared = new Set();
  const visitor = new (class extends CombinedRecursiveAstVisitor {
    visitPropertyRead(ast, context) {
      if (isOwnRead(ast)) read.add(ast.name);
      super.visitPropertyRead(ast, context);
    }
    visitVariable({ name }) {
      declared.add(name);
    }
    visitReference({ name }) {
      declared.add(name);
    }
    visitLetDeclaration(one) {
      declared.add(one.name);
      super.visitLetDeclaration(one);
    }
  })();
  for (const node of nodes) visitor.visit(node);

  return { read, declared };
};

const referencesIn = (nodes) => {
  const names = [];
  const visitor = new (class extends CombinedRecursiveAstVisitor {
    visit(node) {
      if (node instanceof TmplAstReference) names.push(node.name);
      super.visit(node);
    }
  })();
  for (const node of nodes) visitor.visit(node);

  return names;
};

/** The elements among `nodes` that carry a reference and do not hold what stands at `offset`, as they are written but unseen; those in a block belong to the block. */
const unseenIn = (nodes, { offset, markup }) =>
  nodes.flatMap((node) => {
    if (!(node instanceof TmplAstElement)) return [];
    const { start, end } = node.sourceSpan;
    const holds = start.offset <= offset && offset < end.offset;
    if (holds || !node.references.length) return unseenIn(node.children, { offset, markup });
    const text = `<div style="display: none">${markup.slice(start.offset, end.offset)}</div>\n`;

    return [{ names: node.references.map(({ name }) => name), text }];
  });

const HOST = /:host(?:-context)?(?:\(((?:[^()]|\([^()]*\))*)\))?([^\s>+~,{]*)/gu;
const HOST_NAME = /(?:\.|#|\[\s*)(?:[\w\u0080-\uffff-]|\\.)+/gu;

/** The classes (`.a`), ids (`#a`) and attributes (`[a`) by which the `css` of a component asks for its own tag: they belong to its look, though the page writes them. */
export const hostNamesOf = (css) =>
  new Set(
    [...css.matchAll(HOST)]
      .flatMap(([, inside = '', after]) => `${inside}${after}`.match(HOST_NAME) ?? [])
      .map((name) => name.replace(/[\s\\]/gu, '')),
  );

/** The attributes (`[data-a`) and classes (`.a`) that utilities in `source`, the markup and code of a component, ask of its tag: `data-[a=b]:`, `group-data-[a=b]:`, `[&.a]:`. */
export const variantNamesOf = (source) =>
  new Set(
    [
      ...source.matchAll(
        /(?<![\w-])(?:[\w-]+?-)??(data-\[?[\w-]+|\[[^\]\s]*(?:\[[^\]\s]*\][^\]\s]*)*\])[^\s"'`:]*:(?=\S)/gu,
      ),
    ].flatMap(([, asked]) =>
      asked.startsWith('data-')
        ? [`[${asked.replace('[', '')}`]
        : (asked.slice(1).match(/\[data-[\w-]+|\.[\w-]+/gu) ?? []),
    ),
  );

/** The classes, ids and attributes whose rules in `css` set a custom property: the use passes that value by them. */
export const variableNamesOf = (css) => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//gu, '');
  const names = new Set();
  const open = [];
  let start = 0;
  for (const { 0: sign, index } of plain.matchAll(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[{};]/gu)) {
    if (sign.length > 1) continue;
    const text = plain.slice(start, index).trim();
    if (sign === '{') open.push(text);
    else if (/^--[^\s:]+\s*:/u.test(text))
      for (const name of open.join(' ').match(HOST_NAME) ?? []) names.add(name.replace(/[\s\\]/gu, ''));
    if (sign === '}') open.pop();
    start = index + 1;
  }

  return names;
};

/** The custom properties `source` names in quotes, as the keys of an object for `[style]`. */
export const quotedVariablesOf = (source) => [
  ...new Set([...source.matchAll(/(['"`])(--[^\s'"`:;$]+)\1/gu)].map(([, , name]) => name)),
];

const isVariable = (text) => /^\s*--/u.test(text);
/** One declaration of a `style` as it is written, with what may hold a `;` of its own. */
const DECLARATION = /(?:&#?\w+;|\{\{.*?\}\}|\((?:[^()]|\([^()]*\))*\)|"[^"]*"|'[^']*'|[^;])+/gsu;
/** A class that sets a custom property, as `md:[--room:4px]`. */
const VARIABLE_CLASS = /(?:^|:)!?\[--/u;

/** The custom properties a `style`, `[style]` or `ngStyle` of the use sets: the declarations of its own `style`, and the bindings of an object. An object from the code gives those of `variables` it has. */
const variablesOf = ({ name, value, valueSpan, sourceSpan }, { markup, variables }) => {
  const text = sourceSpan.toString();
  const quote = text.endsWith("'") ? "'" : '"';
  if (name === 'style' && !text.startsWith('['))
    return { quote, declarations: (valueSpan?.toString().match(DECLARATION) ?? []).filter(isVariable), bindings: [] };
  const map = value?.ast;
  const textAt = ({ start, end }) => markup.slice(start, end);
  const inner = quote === '"' ? "'" : '"';
  const bindings =
    map instanceof LiteralMap && map.keys.every(({ key }) => key)
      ? map.keys.flatMap(({ key }, index) => {
          const own = textAt(map.values[index].sourceSpan);

          return isVariable(key) ? [`[style.${key}]=${quote}${own}${quote}`] : [];
        })
      : map
        ? variables.map(
            (one) => `[style.${one}]=${quote}$any(${textAt(map.sourceSpan)})?.[${inner}${one}${inner}]${quote}`,
          )
        : [];

  return { quote, declarations: [], bindings };
};

/** What stays of an attribute that places the element: the values it passes as custom properties, and what its component asks for by `hostNames`; null for nothing. */
const askedOf = ({ name, value, sourceSpan }, hostNames) => {
  const text = sourceSpan.toString();
  if (/^\[class\./u.test(text)) return hostNames.has(`.${name}`) ? text : null;
  if (/^\[style\./u.test(text)) return isVariable(name) ? text : null;
  if (name === 'id') return typeof value !== 'string' || hostNames.has(`#${value}`) ? text : null;
  if (name.startsWith('data-')) return hostNames.has(`[${name}`) ? text : null;
  if (typeof value !== 'string')
    return text.includes('[--') || [...hostNames].some((one) => one.startsWith('.') && text.includes(one.slice(1)))
      ? text
      : null;
  const classes = value.split(/\s+/u).filter((one) => hostNames.has(`.${one}`) || VARIABLE_CLASS.test(one));

  return classes.length ? `class="${classes.join(' ')}"` : null;
};

/** The element's tag without what places it but `width` px wide and, when given, `height` px high, and all it holds. */
const useOf = (markup, element, { width, height, hostNames, variables }) => {
  const unbound = variables.filter(
    (one) => !element.inputs.some(({ sourceSpan }) => /^\[style\.([^\].]+)/u.exec(sourceSpan.toString())?.[1] === one),
  );
  const cuts = [...element.attributes, ...element.inputs]
    .filter(({ name, sourceSpan }) => PLACING.test(name) || /^\[(?:class|style)\./u.test(sourceSpan.toString()))
    .sort((a, b) => b.sourceSpan.start.offset - a.sourceSpan.start.offset);
  let text = markup.slice(element.startSourceSpan.start.offset, element.startSourceSpan.end.offset);
  let own = { quote: '"', declarations: [] };
  for (const cut of cuts) {
    const { name, sourceSpan } = cut;
    const at = sourceSpan.start.offset - element.startSourceSpan.start.offset;
    const isWholeStyle = /^(?:style|ngStyle)$/u.test(name) && !/^\[style\./u.test(sourceSpan.toString());
    const passed = isWholeStyle ? variablesOf(cut, { markup, variables: unbound }) : null;
    if (passed?.declarations.length) own = passed;
    const asked = passed ? passed.bindings.join(' ') : askedOf(cut, hostNames);
    text = `${text.slice(0, at).trimEnd()}${asked ? ` ${asked}` : ''}${text.slice(at + sourceSpan.end.offset - sourceSpan.start.offset)}`;
  }
  const inside = markup.slice(element.startSourceSpan.end.offset, element.sourceSpan.end.offset);

  const style = [
    `box-sizing: border-box; flex: none; width: ${width}px; min-width: 0; max-width: none; margin: 0${height ? `; height: ${height}px` : ''}`,
    ...own.declarations.map((one) => one.trim()),
  ].join('; ');

  return (
    text.replace(
      /\s*(\/?>)$/u,
      () => ` data-drawing style=${own.quote}${style}${own.quote}${text.match(/\/?>$/u)[0]}`,
    ) + inside
  );
};

const wholeUseOf = (markup, element, unmet) => {
  const { start, end } = element.startSourceSpan;
  const inside = markup.slice(end.offset, element.sourceSpan.end.offset);

  const marks = ['data-drawing', ...unmetMarkOf(unmet)].join(' ');

  return markup.slice(start.offset, end.offset).replace(/\s*(\/?>)$/u, ` ${marks}$1`) + inside;
};

/** What styles find `element` by, or set on it, without what reads a name of `gone`. */
const lookOf = (element, gone) =>
  [...element.attributes, ...element.inputs]
    .filter(({ name, sourceSpan }) => PLACING.test(name) || /^\[(?:class|style)\./u.test(sourceSpan.toString()))
    .filter(({ name }) => !STUDIO_MARK.test(name))
    .filter((one) => ![...namesIn([one]).read].some((name) => gone.has(name)))
    .map(({ sourceSpan }) => sourceSpan.toString());

export const groundTemplateOf = ({ nodes, offset }, { place = '', inside }) => {
  const way = wayTo(nodes, offset).filter((node) => node instanceof TmplAstElement);
  if (!place) way.pop();

  return way.reduceRight((html, element, index) => {
    const tag = element.name;
    if (!SHELL_TAG.test(tag)) return html;
    const attributes = [
      place && index === way.length - 1 ? place : '',
      AROUND,
      ...[...element.attributes, ...element.inputs]
        .filter(
          ({ name, sourceSpan }) =>
            !STUDIO_MARK.test(name) &&
            (PLACING.test(name) ||
              /^(?:etProvideSurface|etProvideColor|dir)$/u.test(name) ||
              /^\[(?:class|style)\./u.test(sourceSpan.toString())),
        )
        .filter((attribute) => element.attributes.includes(attribute) || valueOf(attribute.value))
        .map(({ sourceSpan }) => sourceSpan.toString()),
    ].filter(Boolean);

    return `<${tag} ${attributes.join(' ')}>${html}</${tag}>\n`;
  }, inside);
};

/** The references of `element` that mean the same on the tag that stands for it: none that asks for a directive the tag does not carry. */
const keptReferencesOf = (element, isLevel = false) =>
  PLAIN_TAG.test(element.name) && (isLevel || !element.attributes.some(({ name }) => /^(?:et|studio)-/u.test(name)))
    ? element.references.filter(({ value }) => !value)
    : [];

/** The block `node` opens around `next` on the way to the use, as it is written; elements open none. */
const blockOf = (node, next, markup) => {
  if (node instanceof TmplAstForLoopBlock) {
    const header = node.startSourceSpan.toString();

    return next instanceof TmplAstForLoopBlockEmpty ? [`${header}\n} @empty {\n`, '}\n'] : [`${header}\n`, '}\n'];
  }
  if (node instanceof TmplAstIfBlock) {
    const branches = node.branches.slice(0, node.branches.indexOf(next) + 1);

    return [`${branches.map((branch) => branch.startSourceSpan.toString()).join('\n} ')}\n`, '}\n'];
  }
  if (node instanceof TmplAstSwitchBlock) {
    const groups = node.groups.slice(0, node.groups.indexOf(next) + 1);
    const others = node.groups.slice(groups.length);
    const isDefault = next.cases.some(({ expression }) => !expression);
    const empty = (group) => `${group.cases.map((one) => one.startSourceSpan.toString()).join('\n')}\n}\n`;
    const own = next.cases.map((one) => one.startSourceSpan.toString()).join('\n');
    const before = [...groups.slice(0, -1), ...(isDefault ? others : [])].map(empty).join('');

    return [`${node.startSourceSpan.toString()}\n${before}${own}\n`, '}\n}\n'];
  }
  if (node instanceof TmplAstTemplate) {
    const structural = STRUCTURAL.exec(
      markup.slice(node.startSourceSpan.start.offset, node.startSourceSpan.end.offset),
    );

    return structural ? [`<ng-container ${structural[1]}>\n`, '</ng-container>\n'] : null;
  }

  return null;
};

const namesOfTemplate = onceByContent((html) => namesIn(parseTemplate(html, '', { preserveWhitespaces: true }).nodes));

/** The template of `head`, `place` and `tail` without the `@let` and the unseen elements that nothing reads, and the names it reads and declares. */
const readTemplateOf = ({ head, place, tail }) => {
  const textOf = (parts) => parts.map(({ text }) => text).join('');
  const html = `${textOf(head)}${place}\n${textOf(tail)}`;
  const names = namesOfTemplate(html);
  const isRead = (part) => !part.names || part.names.some((name) => names.read.has(name));
  const used = { head: head.filter(isRead), place, tail: tail.filter(isRead) };

  return used.head.length + used.tail.length < head.length + tail.length ? readTemplateOf(used) : { html, ...names };
};

const isPlain = (node) =>
  node instanceof TmplAstText ||
  node instanceof TmplAstBoundText ||
  (node instanceof TmplAstElement &&
    PLAIN_TAG.test(node.name) &&
    !LOADING_TAG.test(node.name) &&
    !node.references.length &&
    !node.outputs.length &&
    !node.attributes.some(({ name }) => STUDIO_MARK.test(name)) &&
    node.children.every(isPlain));

const unreadableIn = (nodes, { offset, gone }) => {
  const all = new Set(gone);
  const visitor = new (class extends CombinedRecursiveAstVisitor {
    visitLetDeclaration(one) {
      if (one.sourceSpan.start.offset > offset || [...namesIn([one]).read].some((name) => all.has(name)))
        all.add(one.name);
    }
  })();
  for (const node of nodes) visitor.visit(node);

  return all;
};

/** Mounts and loads nothing. Text stays only in an element of nothing but text, where it can give a column its width; blocks stay as written, so each row and branch counts. */
const shellOf = (node, { markup, gone }) => {
  const readsGone = (one) => {
    const { read, declared } = namesIn([one]);

    return [...read].some((name) => gone.has(name) && !declared.has(name));
  };
  const shellsOf = (nodes) => {
    const lets = nodes.filter((one) => one instanceof TmplAstLetDeclaration).map(({ name }) => name);

    return nodes.map((one) => shellOf(one, { markup, gone: new Set([...gone, ...lets]) })).join('');
  };
  if (node instanceof TmplAstElement) {
    if (node.name === 'ng-container') return shellsOf(node.children);
    const name = node.name.replace(/^:(svg|math):\1$/u, '$1');
    if (!SHELL_TAG.test(name)) return '';
    const tag = PLAIN_TAG.test(name) ? name : 'div';
    const look = [...node.attributes, ...node.inputs]
      .filter(({ name, sourceSpan }) => SHELL_LOOK.test(name) || /^\[(?:class|style)\./u.test(sourceSpan.toString()))
      .filter(({ name }) => name === 'data-only' || !STUDIO_MARK.test(name))
      .filter((one) => !readsGone(one))
      .map(({ sourceSpan }) => sourceSpan.toString());
    const inside =
      isPlain(node) && !readsGone(node)
        ? markup.slice(node.startSourceSpan.end.offset, node.endSourceSpan?.start.offset ?? node.sourceSpan.end.offset)
        : '';

    return `<${[tag, SHELL, 'inert', ...look].join(' ')}>${VOID_TAG.test(tag) ? '' : `${inside}</${tag}>`}\n`;
  }
  if (node instanceof TmplAstForLoopBlock) {
    if (readsGone(node.expression)) return '';
    const empty = node.empty ? `} @empty {\n${shellsOf(node.empty.children)}` : '';

    return `${node.startSourceSpan.toString()}\n${shellsOf(node.children)}${empty}}\n`;
  }
  if (node instanceof TmplAstIfBlock) {
    if (node.branches.some(({ expression }) => expression && readsGone(expression))) return '';

    return `${node.branches.map((one) => `${one.startSourceSpan.toString()}\n${shellsOf(one.children)}`).join('} ')}}\n`;
  }
  if (node instanceof TmplAstSwitchBlock) {
    const cases = node.groups.flatMap((group) => group.cases);
    if ([node, ...cases].some(({ expression }) => expression && readsGone(expression))) return '';
    const groups = node.groups.map(
      (group) =>
        `${group.cases.map((one) => one.startSourceSpan.toString()).join('\n')}\n${shellsOf(group.children)}}\n`,
    );

    return `${node.startSourceSpan.toString()}\n${groups.join('')}}\n`;
  }
  if (node instanceof TmplAstTemplate) {
    const structural = STRUCTURAL.exec(node.startSourceSpan.toString());
    if (!structural || node.templateAttrs.some(readsGone)) return '';

    return `<ng-container ${structural[1]}>${shellsOf(node.children)}</ng-container>\n`;
  }

  return '';
};

const besideOf = (siblings, { offset, markup, gone }) => {
  const sides = { before: '', after: '' };
  for (const one of siblings) {
    const { start, end } = one.sourceSpan;
    if (start.offset <= offset && offset < end.offset) continue;
    sides[start.offset < offset ? 'before' : 'after'] += shellOf(one, { markup, gone });
  }

  return sides;
};

const childrenOf = (node) =>
  node instanceof TmplAstIfBlock || node instanceof TmplAstSwitchBlock ? [] : (node.children ?? []);

/**
 * The templates that draw one use of a component on its own, from the page to the use. `levels` lead there: each the
 * `markup` and `nodes` of a template and the `offset` of the element in it that places the next one. The loops,
 * conditions and each `@let` the use needs stay as written, the elements around it only with their look (`AROUND_CSS`). `placeOf` names the attribute that
 * places the level after a depth, `width` is that of the use in px, `height` its height where something in it has none without that, `css` the styles of the component, `source` its markup and code, `placeCss` those around the use, `placeSource` the code there. Without a `width` nothing measured the use: it keeps its tag, every block around it is taken, and `standIns` give what the page does not have now. `lost` holds the names the use reads from what went; `null` without the use.
 */
export const ownDrawingOf = (levels, { placeOf, width, height, css, source = '', placeCss, placeSource, standIns }) => {
  const hostNames = new Set([...hostNamesOf(css), ...variantNamesOf(source), ...variableNamesOf(placeCss)]);
  const variables = quotedVariablesOf(placeSource);
  const isMeasured = width !== undefined;
  const templates = [];
  const lost = new Set();
  let isInLoop = false;

  for (const [depth, { markup, nodes, offset }] of levels.entries()) {
    const way = wayTo(nodes, offset);
    if (!way) return null;
    const element = way.at(-1);
    const isUse = depth === levels.length - 1;
    const kept = way
      .filter((node) => node instanceof TmplAstElement)
      .flatMap((node) => (isMeasured || (node === element && isUse) ? [] : keptReferencesOf(node, node === element)));
    const gone = new Set(referencesIn(nodes).filter((name) => !kept.some((one) => one.name === name)));
    const referencesOf = (node) =>
      node.references.filter((one) => kept.includes(one)).map(({ sourceSpan }) => sourceSpan.toString());
    const head = [];
    const tail = [];
    let unmet = '';
    const open = (siblings) => {
      for (const one of siblings) {
        if (!(one instanceof TmplAstLetDeclaration) || one.sourceSpan.start.offset > offset) continue;
        head.push({ names: [one.name], text: `${one.sourceSpan.toString().replace(/;?$/u, ';')}\n` });
      }
    };
    const openView = (inside) => {
      tail.unshift(...unseenIn(inside, { offset, markup }));
      open(inside);
    };
    const openBeside = (siblings) => {
      if (isMeasured) return;
      const { before, after } = besideOf(siblings, {
        offset,
        markup,
        gone: unreadableIn(nodes, { offset, gone }),
      });
      head.push({ text: before });
      tail.unshift({ text: after });
    };
    openView(nodes);
    openBeside(nodes);
    for (const [at, node] of way.entries()) {
      if (node === element) break;
      const block = isMeasured
        ? blockOf(node, way[at + 1], markup)
        : openedBlockOf(node, way[at + 1], markup, standIns.isEmpty);
      const unmetLet = isInLoop && !isMeasured ? unmetLetOf(node, way[at + 1], { markup, before: unmet }) : null;
      if (unmetLet) {
        unmet = unmetLet.name;
        head.push({ names: [unmet], text: unmetLet.text });
      }
      if (node instanceof TmplAstForLoopBlock && !(way[at + 1] instanceof TmplAstForLoopBlockEmpty)) isInLoop = true;
      if (block) {
        head.push({ text: block[0] });
        tail.unshift({ text: block[1] });
      } else if (node instanceof TmplAstTemplate) for (const { name } of node.variables) gone.add(name);
      else if (node instanceof TmplAstElement && PLAIN_TAG.test(node.name)) {
        const opened = isMeasured ? [] : openedAttributeOf(node.name);
        head.push({
          text: `<${[node.name, AROUND, ...opened, ...referencesOf(node), ...lookOf(node, gone)].join(' ')}>\n`,
        });
        tail.unshift({ text: `</${node.name}>\n` });
      } else if (!isMeasured && node instanceof TmplAstElement && !node.name.startsWith('ng-')) {
        head.push({ text: `<div ${AROUND} style="display: flex; align-items: flex-start">\n` });
        tail.unshift({ text: '</div>\n' });
      }
      if (!(node instanceof TmplAstIfBlockBranch) && !(node instanceof TmplAstSwitchBlockCaseGroup))
        open(childrenOf(node));
      else openView(node.children);
      if (node instanceof TmplAstForLoopBlock || node instanceof TmplAstForLoopBlockEmpty)
        tail.unshift(...unseenIn(node.children, { offset, markup }));
      openBeside(childrenOf(node));
    }
    const inputs = element.inputs.filter(({ name }) => !PLACING.test(name));
    const tag = PLAIN_TAG.test(element.name) ? element.name : 'div';
    const place = isUse
      ? isMeasured
        ? useOf(markup, element, { width, height, hostNames, variables })
        : wholeUseOf(markup, element, unmet)
      : `<${tag} ${[
          placeOf(depth),
          AROUND,
          ...unmetMarkOf(unmet),
          ...referencesOf(element),
          ...lookOf(element, gone),
          ...[...element.attributes, ...inputs]
            .filter(({ name }) => !PLACING.test(name) && !name.startsWith('studio-'))
            .map(({ sourceSpan }) => sourceSpan.toString()),
        ].join(' ')}></${tag}>`;
    const { html, read, declared } = readTemplateOf({ head, place, tail });
    const missing = [...read].filter((name) => gone.has(name) && !declared.has(name));
    if (isMeasured) {
      for (const name of missing) lost.add(name);
      templates.push(html);
    } else templates.push(standIns.fill(safeReadsOf(missing.map((name) => heldLetOf(name)).join('') + html)));
  }

  return { templates, lost: [...lost] };
};
