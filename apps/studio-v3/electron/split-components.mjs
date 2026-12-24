import { componentTypesOf } from './component-types.mjs';
import {
  Conditional,
  Interpolation,
  LiteralPrimitive,
  parseTemplate,
  TemplateLiteral,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstForLoopBlock,
  TmplAstIfBlock,
  TmplAstSwitchBlock,
  TmplAstTemplate,
  TmplAstText,
} from '@angular/compiler';
import postcss from 'postcss';
import { isSdkHost, sdkHostOf, sdkRowsOf, UNSET } from './sdk-hosts.mjs';
import { flaggedOf, packedSplitOf, readsMoreOf } from './named-states.mjs';
import { commonCoreOf, isFixedRows } from './split-core.mjs';
import { emitIn, handlerAroundOf, namesOf, outerPartsOf, sentNamesOf, sentTextOf } from './split-mixed.mjs';
import { PLACE, splitSectionsOf } from './split-page.mjs';
import { boxPaintOf, elementsOf } from './tailwind-css.mjs';

const FILE = 'page.html';
const ALIKE = 0.5;
const ALIKE_IN_CLASS = 0.3;
const SECTION_SHARE = 0.8;
/** Of the smaller of two components that an agent calls one, the share that has to stand in the other too. */
const ONE_THING = 0.5;
const COMPONENT_MARK = 'data-component';
const PROPERTIES = new Set(['src', 'alt', 'href', 'title', 'id', 'value', 'name', 'type', 'placeholder']);
const RESERVED = new Set(
  'break case catch class const default delete do else enum export extends false finally for function if import in instanceof new null return static super switch this throw true try typeof var void while with let yield'.split(
    ' ',
  ),
);
// Angular writes a static input on its host too, so one named like an HTML attribute would style or change the host.
const HTML_ATTRIBUTES = new Set(
  'abbr accept accesskey action align allow alt as async autocapitalize autocomplete autofocus autoplay background bgcolor border capture char charset checked cite class clear color cols colspan content contenteditable controls coords data datetime decoding default defer dir dirname disabled download draggable enctype face fetchpriority for form frame headers height hidden high href hreflang hspace icon id inert inputmode is itemid itemprop itemref itemscope itemtype kind label lang link list loading loop low max maxlength media method min minlength multiple muted name nonce novalidate nowrap open optimum part pattern ping placeholder playsinline popover poster preload readonly rel required reversed role rows rowspan rules sandbox scope scrolling selected shape size sizes slot span spellcheck src srcdoc srclang srcset start step style summary tabindex target title translate type usemap valign value vspace width wrap'.split(
    ' ',
  ),
);
const FREE_NAMES = {
  id: 'kennung',
  label: 'beschriftung',
  name: 'bezeichnung',
  size: 'groesse',
  style: 'stil',
  title: 'titel',
  type: 'sorte',
};
const VOID_TAGS = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));
const INLINE_TEXT_TAGS = new Set(
  'abbr b bdi bdo cite code del em i ins kbd mark q s samp small span strong sub sup time u var'.split(' '),
);
const TAG_NAMES = {
  h1: 'titel',
  h2: 'titel',
  h3: 'titel',
  h4: 'titel',
  h5: 'titel',
  h6: 'titel',
  strong: 'titel',
  img: 'bild',
};
const STUDIO_INPUTS = {
  'studio-media': {
    asset: 'bild',
    label: 'alternativtext',
    aspect: 'seitenverhaeltnis',
    purpose: 'zweck',
    fit: 'einpassung',
    kind: 'medium',
  },
  'studio-icon': { name: 'symbol' },
};
/** What a Studio element does without the attribute, where an empty value does something else. */
const STUDIO_DEFAULTS = { fit: 'cover' };
const ATTRIBUTE_NAMES = { src: 'bild', href: 'ziel', alt: 'alternativtext', title: 'hinweis' };

const COMPONENT_KEY = /^components\//u;

/** A difference no input can carry: the places stay as they are. */
class Refused extends Error {}
class DifferentLooks extends Refused {}

const wordOf = (text) =>
  text
    .toLowerCase()
    .replaceAll('ß', 'ss')
    .replace(/[äöü]/gu, (char) => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[char])
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '');
const inputNameOf = (text) => wordOf(text).replaceAll('-', '').replace(/^\d+/u, '') || 'wert';
const classesOf = (value) => (value ?? '').split(/\s+/u).filter(Boolean);
const escaped = (text) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('{', '&#123;');
const quoted = (text) => `'${text.replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll('\n', '\\n')}'`;
const classLiteral = (text) =>
  '`' + text.replaceAll('\\', '\\\\').replaceAll('`', '\\`').replaceAll('${', '\\${') + '`';
const classExpressionOf = (choices, otherwise) =>
  choices.reduceRight((rest, { read, value }) => `${read} ? ${classLiteral(value)} : ${rest}`, classLiteral(otherwise));
const classAttributeOf = (choices, otherwise) => {
  const expression = classExpressionOf(choices, otherwise);
  const singleQuotes = expression.includes('"') && !expression.includes("'");
  const quote = singleQuotes ? "'" : '"';
  const text = escaped(expression);

  return ` class=${quote}{{ ${singleQuotes ? text.replaceAll('&quot;', '"') : text} }}${quote}`;
};
const affectsClasses = (name) =>
  /^(?:\[\(?|bind(?:on)?-)?(?:attr\.)?(?:class(?:name)?|ngclass)(?:\)?\])?$/iu.test(name);
const isStatic = (value) => typeof value === 'string';
/** @returns {string} the expression a parent's template writes for `value`: a text, a flag, `{ expression }` or `{ rows }` */
const sourceOf = (value) => {
  if (isStatic(value)) return quoted(value);
  if (value === undefined || typeof value === 'boolean') return String(value);
  if (value.rows)
    return `[${value.rows
      .map(
        (row) =>
          `{ ${Object.entries(row)
            .filter(([, own]) => own !== undefined)
            .map(([name, own]) => `${name}: ${sourceOf(own)}`)
            .join(', ')} }`,
      )
      .join(', ')}]`;

  return value.expression;
};
const attributeOf = (name, value) => {
  if (value === undefined) return '';
  if (isStatic(value)) return ` ${name}="${escaped(value)}"`;
  if (value?.event) return ` (${name})="${value.expression.replaceAll('"', '&quot;')}"`;

  return ` [${name}]="${value.expression?.replaceAll('"', '&quot;') ?? sourceOf(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"`;
};

/** The name of an SDK input without the brackets of a binding, or `undefined` for any other attribute. */
const sdkInputOf = ({ defaults }, { name }) => {
  const bare = name.replace(/^\[([\w-]+)\]$/u, '$1');

  return defaults?.has(bare) ? bare : undefined;
};
/** What an SDK input holds where a place does not give it. */
const sdkDefaultOf = ({ tag, defaults }, name) => {
  const value = defaults.get(name);
  if (value === undefined) throw new Refused(`${tag} ${name} in one place only, its default is not known`);

  if (value === UNSET) return { expression: 'undefined', names: new Set() };

  return isStatic(value) || typeof value === 'boolean' ? value : { expression: String(value), names: new Set() };
};

const treeOf = (html) => {
  const { nodes, errors } = parseTemplate(html, FILE, { preserveWhitespaces: true });
  if (errors?.length) throw new Error(errors.map(String).join('\n'));
  const textAt = (span) => html.slice(span.start.offset ?? span.start, span.end.offset ?? span.end);
  const expressionOf = (ast) => ({
    expression: html.slice(ast.sourceSpan.start, ast.sourceSpan.end).trim(),
    names: namesOf(ast),
  });
  const classStateOf = (ast) => {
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
      choices.push({ read: expressionOf(tail.condition).expression, value });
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
      const { strings, expressions } = node.value.ast ?? node.value;

      return text(
        strings.flatMap((string, at) => [
          string.replace(/[ \t\n\r\f]+/gu, ' '),
          ...(expressions[at] ? [expressionOf(expressions[at])] : []),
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
        ...[...node.inputs, ...node.outputs].map((one) => {
          const source = textAt(one.sourceSpan);
          const name = /^[^=]+/u.exec(source)[0].trim();

          return {
            name,
            source,
            classState: name === 'class' ? classStateOf(one.value?.ast) : undefined,
            value: {
              ...expressionOf(one.value ?? one.handler),
              expression: /=\s*(["'])([\s\S]*)\1\s*$/u.exec(source)?.[2] ?? '',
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
        mark: node.attributes.find(({ name }) => name === COMPONENT_MARK)?.value.trim(),
        isForeign: !isTemplate && node.name.startsWith(':'),
        isHost: isSdkHost(node),
        defaults: sdkHostOf(node)?.defaults,
        isSection: node.attributes.some(({ name }) => name === 'data-section'),
        isVoid: !node.endSourceSpan || VOID_TAGS.has(tag),
        at: node.startSourceSpan.start.offset + 1 + tag.length,
      };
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

    return block.source.startsWith('<!--') ? null : block;
  };

  return childrenOf(nodes, null, false);
};

const walk = (nodes, visit) => {
  for (const node of nodes) {
    visit(node);
    walk(node.children ?? [], visit);
  }
};
/** Gives each element of `tree` the class names that `names` holds for it, in document order; without a list for each the written ones stay. */
const nameElements = (tree, html, names) => {
  const elements = elementsOf(html);
  if (names?.length !== elements.length) return;
  const namesAt = new Map(elements.map(({ at }, index) => [at, names[index]]));
  walk(tree, (node) => {
    if (node.kind === 'element') node.own = node.classes = namesAt.get(node.at) ?? node.classes;
  });
};
/** The names of the `#ref`s that stand inside `nodes`: nothing outside can give their value. */
const refsIn = (nodes) => {
  const names = [];
  walk(nodes, ({ attributes = [] }) => {
    for (const { name } of attributes) if (name.startsWith('#')) names.push(name.slice(1));
  });

  return names;
};
const isInside = (node, outer) => {
  for (let up = node.parent; up; up = up.parent) if (up === outer) return true;

  return false;
};
const isInLoopOf = (node, outer) => {
  for (let up = node.parent; up && up !== outer; up = up.parent) if (up.loop || up.isRows) return true;

  return false;
};
const PLACE_MARK = new RegExp(`^\\[studio-element-${PLACE}(\\d+)\\]$`, 'u');
const pathOf = (node) => {
  let up = node.parent;
  let path = node.tag;
  while (up && (up.kind !== 'element' || !up.own[0])) {
    if (up.kind === 'element' && !up.isTemplate) path = `${up.tag}>${path}`;
    up = up.parent;
  }

  return up ? `.${up.own[0]}>${path}` : path;
};
const keyOf = (node) => (node.own[0] ? `${node.tag}.${node.own[0]}` : pathOf(node));
const kindOfNode = (node) =>
  node.component ? `component ${node.component.id}` : node.kind === 'element' ? keyOf(node) : node.kind;

const leavesOf = (node) => {
  if (node.kind === 'text') return 1;
  if (node.kind === 'run') return 1;
  const inner = node.children.reduce((sum, child) => sum + leavesOf(child), 0);

  return inner || 1;
};

const scoreOf = (a, b) => {
  if (a.kind !== b.kind || a.of !== b.of) return 0;
  if (a.kind !== 'element') return a.kind === 'block' && a.shape !== b.shape ? 0 : 2;
  if (a.component || b.component) return a.component?.id === b.component?.id ? 4 : 0;
  if (a.tag !== b.tag) return 0;
  const shared = a.classes.filter((name) => b.classes.includes(name)).length;
  const all = new Set([...a.classes, ...b.classes]).size;

  return all && !shared ? 0.5 : 2 + (all ? shared / all : 0);
};

/** Pairs the children of several places in order; each column holds one node or `undefined` per place. */
const columnsOf = (lists) => {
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
const matchedOf = (a, b) => {
  if (a.kind === 'text' || !a.children.length || !b.children?.length)
    return a.children?.length || b.children?.length ? 0 : 1;

  return columnsOf([a.children, b.children]).reduce(
    (sum, [one, two]) => sum + (one && two ? matchedOf(one, two) : 0),
    0,
  );
};
const isAlike = (a, b) =>
  matchedOf(a, b) / Math.max(leavesOf(a), leavesOf(b)) >=
  (a.own.length && String(a.own) === String(b.own) ? ALIKE_IN_CLASS : ALIKE);

/**
 * Leaves in `own` the classes that name a node: a class that a node built alike at the same path does without, while it has
 * all the others, is a state of this place. A path starts at a class that names, so the levels go from the outside in.
 */
const nameByOwnClasses = (tree) => {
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
const withRuns = (lists) => {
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

/** The names that a value reads, those of its rows included. */
const namesIn = (value) =>
  value?.rows ? value.rows.flatMap((row) => Object.values(row).flatMap(namesIn)) : [...(value?.names ?? [])];
const lastNameOf = (expression) => /([\w$]+)(?:\(\))?$/u.exec(expression)?.[1];

/** The value that stands for the input `name` of a known component while its template is merged with new places. */
const symbolOf = (name) => `\uE000${name}\uE001`;
const symbolIn = (value) =>
  /^(?:assets\/)?\uE000([^\uE000\uE001]+)\uE001$/u.exec(isStatic(value) ? value : (value?.expression ?? ''))?.[1];
const holdsSymbol = (value) => (JSON.stringify(value) ?? '').includes('\uE000');
const defaultOf = (value) =>
  value === undefined
    ? undefined
    : JSON.parse(JSON.stringify(value, (name, own) => (name === 'names' ? undefined : own)));
/** The attribute that gives a component this value; none where the input has it by itself. */
const givenOf = (slots, name, value) => {
  const own = slots.find((slot) => slot.name === name)?.default;
  if (own === undefined) return attributeOf(name, value);
  if (value === undefined) return ` [${name}]="undefined"`;

  return JSON.stringify(defaultOf(value)) === JSON.stringify(own) ? '' : attributeOf(name, value);
};

const chosenClasses = ({ choices, otherwise }, value) => {
  const own = classesOf(value).toSorted().join(' ');
  const matches = (one) => classesOf(one).toSorted().join(' ') === own;
  const at = choices.findIndex(({ value }) => matches(value));
  if (at < 0 && !matches(otherwise)) return null;

  return choices.map(({ read }, index) => [read, index === at]);
};

/** A text or an element of a known component as the new places write it: with static values where theirs are static. */
const writtenLike = (known, others) => {
  if (known.kind === 'text') {
    const isPlain = others.length > 0 && others.every(({ parts }) => parts.length === 1);
    if (!isPlain || known.parts.length !== 3 || !symbolIn(known.parts[1])) return known;

    return { ...known, parts: [`${known.parts[0]}${known.parts[1].expression}${known.parts[2]}`] };
  }
  if (known.kind !== 'element' || !others.length) return known;
  const attributes = known.attributes.map((one) => {
    if (one.name === 'class' && !one.classState && !isStatic(one.value))
      return { ...one, value: one.value.expression.replace(/\{\{\s*(\uE000[^\uE001]+\uE001)\s*\}\}/gu, '$1') };
    const [, attr, name] = /^\[(attr\.)?([\w-]+)\]$/u.exec(one.name) ?? [];
    const pipe = /\s*\|\s*assetUrl\s*$/u;
    const expression = one.value?.expression;
    if (!name || !symbolIn({ expression: expression.replace(pipe, '') })) return one;
    if (others.some((node) => node.attributes.some((own) => own.name === one.name))) return one;

    return {
      name,
      source: one.source,
      value: `${pipe.test(expression) ? 'assets/' : ''}${expression.replace(pipe, '')}`,
      isAttribute: Boolean(attr),
    };
  });

  return { ...known, attributes };
};

/**
 * The template of a known component as a place of its own, for `mergerOf`: each input it reads is its `symbolOf`, a piece that an
 * input shows is there with that input as `when`, and rows are a `run` of the one row with the input as `rows`.
 */
const knownPlaceOf = ({ key, tag, html, slots, elementClasses }, componentsById) => {
  const types = new Map(slots.map(({ name, type }) => [name, type]));
  const names = new Set([...types.keys(), ...[...html.matchAll(/\beintrag\.([\w$]+)/gu)].map(([, name]) => name)]);
  const readIn = (isRow, expression) => {
    const [, row, name, call] = /^(eintrag\.)?([\w$]+)(\(\))?$/u.exec(expression) ?? [];

    return isRow ? (row && !call ? name : undefined) : !row && call && types.has(name) ? name : undefined;
  };
  const valueOf = (value, isRow) => {
    if (!value || isStatic(value)) return value;
    const pipe = /\s*\|\s*assetUrl\s*$/u;
    const name = readIn(isRow, value.expression.replace(pipe, ''));
    if (!name) return value;

    return { expression: `${symbolOf(name)}${pipe.test(value.expression) ? ' | assetUrl' : ''}`, names: new Set() };
  };
  const attributeIn = (one, isRow) => {
    const { name, value, event } = one;
    if (isStatic(value)) return one;
    const sent = event && emitIn(value.expression);
    if (sent && types.get(sent.output) === 'event')
      return { ...one, value: { expression: symbolOf(sent.output), names: new Set(), event: true, sent: sent.names } };
    if (name !== 'class') return { ...one, value: valueOf(value, isRow) };
    if (one.classState) {
      const { choices, otherwise } = one.classState;
      const reads = choices.map(({ read }) => readIn(isRow, read));
      if (reads.every(Boolean))
        return {
          ...one,
          classState: {
            choices: choices.map((choice, index) => ({ ...choice, read: symbolOf(reads[index]) })),
            otherwise,
          },
        };
    }
    const expression = value.expression.replace(/\{\{\s*([^{}]+?)\s*\}\}/gu, (text, own) => {
      const read = readIn(isRow, own);

      return read ? `{{ ${symbolOf(read)} }}` : text;
    });

    return { ...one, value: { ...value, expression } };
  };
  const hosted = (node, id) => {
    const own = componentsById.get(id);
    if (!own) throw new Refused(`the component ${id} is not known`);
    const inputs = Object.fromEntries(own.slots.map((slot) => [slot.name, slot.default]));
    const attributes = node.attributes.filter(({ name, value }) => {
      const bare = name.replace(/^[[(]|[\])]$/gu, '');
      if (Object.hasOwn(inputs, bare)) {
        const literal = { true: true, false: false }[value?.expression];
        inputs[bare] = literal ?? (value?.expression === 'undefined' ? undefined : value);

        return false;
      }

      return name !== `studio-component-${id}`;
    });
    return { ...node, attributes, component: { id, slots: own.slots, inputs } };
  };
  const convert = (list, parent, isRow) =>
    list.flatMap((node) => {
      if (node.kind === 'text') return [{ ...node, parent, parts: node.parts.map((part) => valueOf(part, isRow)) }];
      if (node.kind === 'block') {
        const test = node.branches?.length === 1 && node.branches[0].test;
        const shown = test && readIn(isRow, test.expression);
        const [child, ...more] = shown ? convert(node.branches[0].children, parent, isRow) : [];
        if (child && !more.length && !child.when && child.kind !== 'run' && types.get(shown) !== 'value')
          return [{ ...child, when: shown }];
        const rows = node.loop?.item === 'eintrag' && readIn(isRow, node.loop.list.expression);
        if (rows && node.branches.length === 1 && ['rows', undefined].includes(isRow ? undefined : types.get(rows))) {
          const items = convert(node.branches[0].children, parent, true);
          if (items.length === 1) return [{ kind: 'run', of: kindOfNode(items[0]), items, rows, parent }];
        }
        const block = { ...node, parent };
        block.subject = valueOf(node.subject, isRow);
        if (node.loop) block.loop = { ...node.loop, list: valueOf(node.loop.list, isRow) };
        block.branches = node.branches?.map((branch) => ({
          ...branch,
          test: valueOf(branch.test, isRow),
          cases: branch.cases?.map((one) => valueOf(one, isRow)),
          children: convert(branch.children, block, isRow),
        }));
        block.children = block.branches?.flatMap(({ children }) => children) ?? convert(node.children, block, isRow);

        return [block];
      }
      const element = { ...node, parent, attributes: node.attributes.map((one) => attributeIn(one, isRow)) };
      const bound = element.attributes.find(({ name, value }) => name === 'class' && !isStatic(value));
      if (bound && !bound.classState && !element.classes.length)
        element.own = element.classes = classesOf(bound.value.expression.replace(/\{\{[^}]*\}\}/gu, ''));
      element.children = convert(node.children, element, isRow);
      const id = node.attributes.map(({ name }) => /^studio-component-(.+)$/u.exec(name)?.[1]).find(Boolean);

      return [id ? hosted(element, id) : element];
    });
  const steps = key.startsWith(`${tag}.`) ? [key] : key.split('>');
  const root = steps.reduce((parent, step) => {
    const [, name, own] = /^([^.]*)(?:\.(.+))?$/u.exec(step);
    const classes = own ? [own] : [];

    return { kind: 'element', tag: name || 'div', attributes: [], classes, own: classes, parent, children: [] };
  }, null);
  const tree = treeOf(html);
  nameElements(tree, html, elementClasses);
  root.children = convert(tree, root, false);

  return { place: root, types, names };
};

/**
 * Whether the place is built as the known component: with or without its optional pieces, with as many rows as the place has, and
 * with the markup of the components inside, as a page looks before it is cut.
 */
const isBuiltAs = (known, node, placeOf) => {
  const countOf = (row) => {
    let count = 0;
    walk(node.children, (child) => (count += child.kind === 'element' && keyOf(child) === keyOf(row) ? 1 : 0));

    return Math.max(count, 1);
  };
  const shaped = (own, isLean) => {
    const inside = own.component ? placeOf(own.component.id) : own;
    const children = (inside?.children ?? []).flatMap((child) => {
      if (isLean && child.when) return [];
      if (child.kind !== 'run') return [shaped(child, isLean)];

      return new Array(countOf(child.items[0])).fill(shaped(child.items[0], isLean));
    });

    return { ...own, children, component: undefined };
  };
  const place = shaped(node, false);

  return [true, false].some((isLean) => isAlike(shaped(known, isLean), place));
};

/**
 * Writes the one template of `places` into `out`; what differs between them, or reads a name from outside, becomes a slot. With
 * `known`, `{ types, names }` of the slots of a known component, the first place is that component (`knownPlaceOf`): its slots keep
 * their names, and the value it has in a new slot is the default of that slot.
 */
const mergerOf = (
  count,
  prefix,
  isRow = false,
  known = null,
  states = new Set(),
  elementClasses = [],
  renames = new Map(),
) => {
  const slots = [];
  const inner = new Set();
  let checkLook = false;
  let fixedShape = false;
  let look;
  let hasOldState = false;
  const declare = (all) =>
    walk(all, ({ branches = [], names: own = [] }) =>
      [own, ...branches.map(({ names }) => names)].flat().forEach((name) => inner.add(name)),
    );
  const slotOf = (values, hint, scope, type = 'text') => {
    if (type === 'class')
      for (const name of values.flatMap((value) => (isStatic(value) && !holdsSymbol(value) ? classesOf(value) : [])))
        states.add(name);
    if (values.some((value) => namesIn(value).some((name) => name !== '$event' && scope.has(name))))
      throw new Refused('an expression that reads inner and outer names');
    const key = JSON.stringify([type, values]);
    const found = slots.find((slot) => slot.key === key);
    if (found) return found;
    const old = known && symbolIn(values[0]);
    if (old) {
      if (slots.some((slot) => slot.name === old)) throw new Refused(`two values for the input ${old}`);
      const slot = { key, first: old, name: old, values, type, read: isRow ? `eintrag.${old}` : `${old}()` };
      slots.push(slot);

      return slot;
    }
    if (known && holdsSymbol(values[0])) throw new Refused('a part of a known input differs');
    if (known && namesIn(values[0]).length) throw new Refused('a default that reads a name');
    if (known && isRow && values[0]) throw new Refused('a row that needs a default');
    if (isRow && values.some((value) => value?.event)) throw new Refused('an event in a row');
    let name = inputNameOf(hint);
    const base = FREE_NAMES[name] ?? (RESERVED.has(name) || HTML_ATTRIBUTES.has(name) ? `${name}wert` : name);
    name = base;
    for (
      let number = 2;
      inner.has(name) || known?.names.has(name) || slots.some((slot) => slot.first === name);
      number++
    )
      name = `${base}${number}`;
    const first = name;
    name = renames.get(isRow ? `eintrag.${first}` : first) ?? first;
    const slot = { key, first, name, values, type, read: isRow ? `eintrag.${name}` : `${name}()` };
    if (known) slot.default = defaultOf(values[0]);
    slots.push(slot);

    return slot;
  };
  const spread = (at, values) => {
    const all = new Array(count).fill(undefined);
    at.forEach((place, index) => (all[place] = values[index]));

    return all;
  };
  const same = (values) => values.every((value) => JSON.stringify(value) === JSON.stringify(values[0]));
  const trackLook = (values, at) => {
    if (!checkLook) return;
    const kinds = [...new Set(values)];
    if (kinds.length > 2) throw new DifferentLooks('more than one class state');
    if (kinds.length < 2) return;
    const pattern = JSON.stringify(
      spread(
        at,
        values.map((value) => value === values[0]),
      ),
    );
    if (hasOldState || (look && look !== pattern)) throw new DifferentLooks('independent class states');
    look = pattern;
  };
  const classesIn = (given, values, at, scope) => {
    const old = given[0]?.classState;
    if (old && old.choices.every(({ read }) => holdsSymbol(read))) {
      if (values.slice(1).some((value) => value !== undefined && !isStatic(value)))
        throw new Refused('a class state with another binding');
      const variants = values.slice(1).map((value) => value ?? '');
      const matches = variants.map((value) => chosenClasses(old, value));
      const newValues = [...new Set(variants.filter((_, index) => !matches[index]))];
      hasOldState = true;
      if (checkLook && look) throw new DifferentLooks('independent class states');
      const knownClasses = new Set([old.otherwise, ...old.choices.map(({ value }) => value)].flatMap(classesOf));
      const extra = newValues.map((value) => {
        for (const token of classesOf(value)) if (!knownClasses.has(token)) states.add(token);
        const flags = [false, ...variants.map((one, index) => !matches[index] && one === value)];

        return { value, read: slotOf(spread(at, flags), 'zustand', scope, 'flag').read };
      });
      const choices = old.choices.map(({ read, value }, index) => ({
        value,
        read: slotOf(
          spread(at, [read, ...matches.map((one) => one?.[index][1] ?? false)]),
          symbolIn(read),
          scope,
          'flag',
        ).read,
      }));

      return classAttributeOf([...extra, ...choices], old.otherwise);
    }
    if (values.some((value) => value !== undefined && !isStatic(value)))
      throw new DifferentLooks('a class binding that needs a value from outside');
    if (holdsSymbol(values[0])) {
      const lists = values.map(classesOf);
      const shared = lists[0].filter((one) => !holdsSymbol(one) && lists.every((list) => list.includes(one)));
      const rest = lists.map((list) => list.filter((one) => !shared.includes(one)).join(' '));
      const slot = slotOf(spread(at, rest), 'art', scope, 'class');

      return ` class="${[...shared, `{{ ${slot.read} }}`].join(' ')}"`;
    }
    const variants = values.map((value) => value ?? '');
    trackLook(variants, at);
    const distinct = [...new Set(variants)];
    if (distinct.length === 1) return distinct[0] ? attributeOf('class', distinct[0]) : '';
    const lists = distinct.map(classesOf);
    for (const token of lists.flat()) if (!lists.every((list) => list.includes(token))) states.add(token);
    const otherwise = distinct.includes('') ? '' : distinct[0];
    const choices = distinct
      .filter((value) => value !== otherwise)
      .map((value) => {
        const flags = spread(
          at,
          variants.map((variant) => variant === value),
        );
        const inverted =
          distinct.length === 2 &&
          slots.find(
            (slot) =>
              slot.type === 'flag' &&
              flags.every((flag, index) => slot.values[index] === (flag === undefined ? undefined : !flag)),
          );

        return {
          read: inverted?.read ?? slotOf(flags, 'zustand', scope, 'flag').read,
          value,
          inverted: Boolean(inverted),
        };
      });
    if (choices.length === 1 && choices[0].inverted)
      return classAttributeOf([{ ...choices[0], value: otherwise }], choices[0].value);

    return classAttributeOf(choices, otherwise);
  };
  const isOwn = (value, scope) =>
    (isStatic(value) && !holdsSymbol(value)) ||
    value === undefined ||
    typeof value === 'boolean' ||
    (!holdsSymbol(value) &&
      (value.names || namesIn(value).length > 0) &&
      namesIn(value).every((name) => scope.has(name)));
  const hintOf = (element, fallback) => {
    const [first] = element?.classes ?? [];
    if (first) {
      const last = (first.startsWith(prefix) ? first.slice(prefix.length) : first)
        .split(/__|--|_|-/u)
        .filter(Boolean)
        .at(-1);
      if (last) return last;
    }

    return TAG_NAMES[element?.tag] ?? fallback;
  };
  const plain = ({ expression, names, event }) => ({ expression, names, ...(event ? { event } : {}) });
  /** An expression that reads names of both sides with each outer read as an input; null where that is not what differs. */
  const mixedOf = (values, at, scope) => {
    const isInner = (name) => scope.has(name);
    const isMixed = (value) => value?.expression && !holdsSymbol(value) && namesIn(value).some(isInner);
    if (!values.every(isMixed)) return null;
    const cuts = values.map(({ expression }) => outerPartsOf(expression, isInner));
    if (cuts.some((cut) => !cut) || !same(cuts.map(({ texts }) => texts))) return null;
    const [{ texts, parts }] = cuts;

    return texts.reduce((text, after, index) => {
      const own = cuts.map((cut) => cut.parts[index - 1]);
      const hint = lastNameOf(parts[index - 1].expression) ?? 'wert';

      return `${text}${slotOf(spread(at, own), hint, scope, 'value').read}${after}`;
    });
  };
  /** A handler as an output: it sends the names known inside, and the page around the component does every write. */
  const emitOf = (values, hint, at, scope) => {
    const isInner = (name) => scope.has(name);
    const handlers = values.filter((value) => value && !holdsSymbol(value));
    const sent =
      values.find((value) => value?.sent)?.sent ??
      sentNamesOf(
        handlers.map(({ expression }) => expression),
        isInner,
      );
    const around = values.map((value) =>
      handlers.includes(value)
        ? sent && handlerAroundOf(value, sent, isInner)
        : value && { ...plain(value), event: true },
    );
    if (around.includes(null)) throw new Refused('a handler that needs a name its output does not send');

    return `${slotOf(spread(at, around), hint, scope, 'event').name}.emit(${sentTextOf(sent)})`;
  };
  /** The head of a block: as written where all of it is known inside, else an input. */
  const headOf = (values, at, scope, fallback) => {
    if (same(values) && isOwn(values[0], scope)) return values[0].expression;

    return (
      mixedOf(values, at, scope) ??
      slotOf(spread(at, values), lastNameOf(values[0].expression) ?? fallback, scope, 'value').read
    );
  };
  const blockOf = (all, at, scope, owner) => {
    const [{ loop, subject, branches }] = all;
    const bodies = branches.map(({ names }, index) => {
      const own = new Set([...scope, ...names]);

      return () =>
        `{${lists(
          all.map((block) => block.branches[index].children),
          at,
          own,
          owner,
        )}}`;
    });
    if (!same(all.map((block) => block.branches.map(({ names }) => names))))
      throw new Refused('blocks with other names of their own');
    if (loop) {
      if (isRow && loop.names.includes('eintrag')) throw new Refused('a loop in a row with the name of the row');
      if (
        !same(all.map((block) => [block.loop.track, block.loop.lets])) ||
        !isOwn(loop.track, new Set([...scope, ...loop.names]))
      )
        throw new Refused('a track that reads outer names or differs');
      const list = headOf(
        all.map((block) => block.loop.list),
        at,
        scope,
        'liste',
      );
      const lets = loop.lets.length ? `; let ${loop.lets.join(', ')}` : '';

      return `@for (${loop.item} of ${list}; track ${loop.track.expression}${lets}) ${bodies[0]()}${bodies[1] ? ` @empty ${bodies[1]()}` : ''}`;
    }
    if (subject) {
      const head = headOf(
        all.map((block) => block.subject),
        at,
        scope,
        'auswahl',
      );
      const casesOf = ({ cases }, index) =>
        cases
          .map((one, place) => {
            if (!one) return '@default ';
            const values = all.map((block) => block.branches[index].cases[place]);

            return `@case (${headOf(values, at, scope, 'fall')}) `;
          })
          .join('');

      return `@switch (${head}) {${branches.map((branch, index) => `${casesOf(branch, index)}${bodies[index]()}`).join(' ')}}`;
    }

    return branches
      .map(({ test, alias }, index) => {
        if (!test) return `@else ${bodies[index]()}`;
        const head = headOf(
          all.map((block) => block.branches[index].test),
          at,
          scope,
          'bedingung',
        );

        return `${index ? '@else if' : '@if'} (${head}${alias ? `; as ${alias}` : ''}) ${bodies[index]()}`;
      })
      .join(' ');
  };
  /** The flag of a piece that is optional in the known component already. */
  const oldFlagOf = (name, column, at, scope) => {
    const slot = slots.find((one) => one.name === name);
    if ((known.types.get(name) ?? slot?.type ?? 'flag') === 'flag')
      return slotOf(spread(at, [symbolOf(name), ...column.slice(1).map(Boolean)]), name, scope, 'flag');
    const isShown = column.every((node, index) => {
      const value = slot?.values[at[index]];

      return !index || (node ? isSet(value) : value === undefined);
    });
    if (!slot || !isShown) throw new Refused(`a piece that ${name} does not show`);

    return slot;
  };
  const lists = (all, at, scope, owner) =>
    columnsOf(all.length > 1 && !fixedShape ? withRuns(all) : all)
      .map((column) => {
        const present = column.flatMap((node, index) => (node ? [index] : []));
        const from = slots.length;
        const text = nodes(
          present.map((index) => column[index]),
          present.map((index) => at[index]),
          scope,
          owner,
        );
        const old = known && at[0] === 0 ? column[0]?.when : undefined;
        if (old) return `@if (${oldFlagOf(old, column, at, scope).read}) {${text}}`;
        if (present.length === column.length || column.find(Boolean).kind === 'run') return text;
        const flag =
          slots
            .slice(from)
            .find(
              (slot) =>
                slot.type === 'text' &&
                present.every(
                  (index) =>
                    isStatic(slot.values[at[index]]) && slot.values[at[index]] && !holdsSymbol(slot.values[at[index]]),
                ),
            ) ?? slotOf(spread(at, column.map(Boolean)), `mit${hintOf(column.find(Boolean), 'zusatz')}`, scope, 'flag');

        return `@if (${flag.read}) {${text}}`;
      })
      .join('');
  const nodes = (given, at, scope, owner) => {
    const isOld = Boolean(known) && at[0] === 0;
    const all = isOld ? [writtenLike(given[0], given.slice(1)), ...given.slice(1)] : given;
    const [first] = all;
    if (first.kind === 'run') {
      const items = all.flatMap((run) => run.items);
      const rows = mergerOf(
        items.length,
        prefix,
        true,
        first.rows ? { types: new Map(), names: known.names } : null,
        states,
        elementClasses,
        renames,
      );
      const text = rows.merge(items);
      let used = 0;
      const values = all.map((run) => {
        const records = run.items.map(() => ({ ...rows.recordOf(used++) }));

        return run.rows ? { expression: symbolOf(run.rows), names: new Set() } : { rows: records };
      });
      if (!known && isFixedRows(values))
        return first.items
          .map((_, index) =>
            nodes(
              all.map(({ items: own }) => own[index]),
              at,
              scope,
              owner,
            ),
          )
          .join('');
      const slot = slotOf(
        spread(at, values).map((value) => value ?? { rows: [] }),
        'eintraege',
        scope,
        'rows',
      );

      return `@for (eintrag of ${slot.read}; track $index) {${text}}`;
    }
    if (first.kind === 'block') {
      if (!first.branches) throw new Refused(`a block ${/^@?\w+/u.exec(first.source)?.[0] ?? ''} inside a component`);

      return blockOf(all, at, scope, owner);
    }
    if (first.kind === 'text') {
      if (
        all.every(
          ({ parts }) =>
            parts.length === first.parts.length &&
            parts.every((part, index) => !isStatic(part) || part === first.parts[index]),
        )
      )
        return first.parts
          .map((part, index) => {
            if (isStatic(part)) return escaped(part);
            const values = all.map(({ parts }) => parts[index]);
            if (same(values.map(plain)) && isOwn(part, scope)) return `{{ ${part.expression} }}`;
            const mixed = mixedOf(values, at, scope);
            if (mixed) return `{{ ${mixed} }}`;

            return `{{ ${slotOf(spread(at, values.map(plain)), /([\w$]+)$/u.exec(part.expression)?.[1] ?? hintOf(owner, 'text'), scope).read} }}`;
          })
          .join('');
      if (all.some(({ parts }) => parts.length > 1)) throw new Refused('texts of another build');
      const texts = all.map(({ parts }) => parts[0]);
      const start = texts.every((text) => text.startsWith(' ')) ? ' ' : '';
      const end = texts.every((text) => text.endsWith(' ')) ? ' ' : '';
      const values = texts.map((text) => text.slice(start.length, text.length - end.length));

      return `${start}{{ ${slotOf(spread(at, values), hintOf(owner, 'text'), scope).read} }}${end}`;
    }
    const isStudio = first.tag.startsWith('studio-');
    const takesBindings = Object.hasOwn(STUDIO_INPUTS, first.tag);
    elementClasses.push(first.classes.filter((name) => all.every(({ classes }) => classes.includes(name))));
    const nameIn = (node, one) => sdkInputOf(node, one) ?? one.name;
    const names = [...new Set(all.flatMap((node) => node.attributes.map((one) => nameIn(node, one))))];
    const attributes = names.map((name) => {
      const given = all.map((node) => node.attributes.find((one) => nameIn(node, one) === name));
      const values = given.map((one) => one?.value);
      if (
        same(values.map((value) => (value?.expression === undefined ? value : plain(value)))) &&
        isOwn(values[0], scope)
      )
        return ` ${given[0].source}`;
      if (name === 'class') return classesIn(given, values, at, scope);
      if (affectsClasses(name)) throw new DifferentLooks('a class binding that needs a value from outside');
      const studioInput = STUDIO_INPUTS[first.tag]?.[name];
      if (studioInput && values.every((value) => value === undefined || isStatic(value))) {
        const own = values.map((value) => value ?? STUDIO_DEFAULTS[name]);
        if (!known && isStatic(own[0]) && same(own)) return attributeOf(name, own[0]);

        return ` [${name}]="${slotOf(spread(at, own), studioInput, scope, 'studio').read}"`;
      }
      if (all.every(({ defaults }) => defaults?.has(name))) {
        const mixed = mixedOf(values, at, scope);
        if (mixed) return ` [${name}]="${mixed.replaceAll('"', '&quot;')}"`;
        const own = values.map((value, index) => {
          if (value === undefined) return sdkDefaultOf(all[index], name);

          return isStatic(value) ? value : plain(value);
        });

        return ` [${name}]="${slotOf(spread(at, own), name, scope, 'value').read}"`;
      }
      const isEvent = given.every((one) => one?.event);
      if (!isEvent && ((isStudio && !takesBindings) || name.startsWith('#') || first.isHost))
        throw new Refused(`${first.tag} ${name}`);
      const bound = values.some((value) => value && !isStatic(value));
      if (bound && values.some((value) => isStatic(value) || !value))
        throw new Refused(`${name} bound in one place only`);
      if (bound) {
        if (isEvent) return ` ${name}="${emitOf(values, `bei${name}`, at, scope)}"`;
        const mixed = mixedOf(values, at, scope);
        if (mixed) return ` ${name}="${mixed.replaceAll('"', '&quot;')}"`;
        const pipe = /\|\s*assetUrl\s*$/u;
        const isAsset = values.every((value) => pipe.test(value.expression));
        const own = values.map((value) => ({
          expression: isAsset ? value.expression.replace(pipe, '').trim() : value.expression,
          names: value.names,
        }));
        const slot = slotOf(spread(at, own), /([\w$]+)$/u.exec(own[0].expression)?.[1] ?? name, scope, 'value');

        return ` ${name}="${slot.read}${isAsset ? ' | assetUrl' : ''}"`;
      }
      const isFile = name === 'src' && values.every((value) => value?.startsWith('assets/'));
      if (isOld && !isFile && holdsSymbol(values[0]) && values[0].startsWith('assets/'))
        throw new Refused('an image that is no file of the product');
      const property = PROPERTIES.has(name) && values.every(isStatic) && !given[0]?.isAttribute ? name : `attr.${name}`;
      const slot = slotOf(
        spread(at, values),
        ATTRIBUTE_NAMES[name] ?? name,
        scope,
        property.startsWith('attr.') ? 'attribute' : 'text',
      );

      return ` [${property}]="${slot.read}${isFile ? ' | assetUrl' : ''}"`;
    });
    if (first.component) {
      const inputs = [...new Set(all.flatMap(({ component }) => Object.keys(component.inputs)))].map((name) => {
        const values = all.map(({ component }) => component.inputs[name]);
        const { slots: own } = first.component;
        if (same(values) && isOwn(values[0], scope)) return givenOf(own, name, values[0]);
        const { type } = own.find((slot) => slot.name === name);
        if (type === 'class' && !symbolIn(values[0])) throw new DifferentLooks('a nested class input that differs');
        if (type === 'event') return ` (${name})="${emitOf(values, name, at, scope)}"`;
        const mixed = mixedOf(values, at, scope);
        if (mixed) return attributeOf(name, { expression: mixed });

        return ` [${name}]="${slotOf(spread(at, values), name, scope, type).read}"`;
      });

      return `<${first.tag} studio-component-${first.component.id}${attributes.join('')}${inputs.join('')}></${first.tag}>`;
    }
    const open = `<${first.tag}${attributes.join('')}>`;

    return first.isVoid && !first.children.length
      ? open
      : `${open}${lists(
          all.map(({ children }) => children),
          at,
          first.names?.length ? new Set([...scope, ...first.names]) : scope,
          first,
        )}</${first.tag}>`;
  };
  const range = (all) => all.map((_, index) => index);

  return {
    slots,
    inner,
    states,
    elementClasses,
    merge: (all) => {
      declare(all);

      return nodes(all, range(all), new Set(['$event', ...refsIn(all)]), null);
    },
    mergeInside: (all, { oneLook = false, keepShape = false } = {}) => {
      checkLook = oneLook;
      fixedShape = keepShape;
      declare(all);
      trackLook(
        all.map(({ classes }) => classes.join(' ')),
        range(all),
      );

      return lists(
        all.map(({ children }) => children),
        range(all),
        new Set(['$event', ...refsIn(all.flatMap(({ children }) => children))]),
        all[0],
      );
    },
    recordOf: (index) => Object.fromEntries(slots.map((slot) => [slot.name, slot.values[index]])),
  };
};

/** The inputs, outputs and row values that the template of a component reads, in document order, by the kind of place that reads them. */
const readsOf = (html, names) => {
  const reads = new Map();
  const add = (place, value) => {
    for (const [, row, name] of (value?.expression ?? '').matchAll(/(?<![\w$.])(eintrag\.)?([\w$]+)/gu)) {
      if (!row && !names.has(name)) continue;
      const key = `${place} ${row ?? ''}`;
      reads.set(key, [...(reads.get(key) ?? []), `${row ?? ''}${name}`]);
    }
  };
  walk(treeOf(html), (node) => {
    for (const { name, value } of node.attributes ?? []) add(`${node.tag} ${name}`, value);
    for (const part of node.parts ?? []) add(`${node.parent?.tag} text`, part);
    add('subject', node.subject);
    add('list', node.loop?.list);
    for (const { test, cases = [] } of node.branches ?? []) [test, ...cases].forEach((one) => add('test', one));
  });

  return reads;
};

/** The names of `old` for what the new template `html` reads, by the names it has there: only where both read as much at a kind of place. */
const keptNamesOf = (old, { html, slots, inner }) => {
  const before = readsOf(old.html, new Set(old.slots.map(({ name }) => name)));
  const now = readsOf(html, new Set(slots.map(({ name }) => name)));
  const pairs = new Map();
  for (const [place, names] of now) {
    const own = before.get(place);
    if (own?.length !== names.length) continue;
    names.forEach((name, index) => pairs.set(name, new Set([...(pairs.get(name) ?? []), own[index]])));
  }
  const all = new Set([...now.values()].flat());
  const kept = new Map([...pairs].flatMap(([name, [own, ...more]]) => (more.length ? [] : [[name, own]])));
  for (;;) {
    const lost = [...kept].find(
      ([name, own]) =>
        inner.has(own.replace('eintrag.', '')) ||
        [...kept].some(([other, to]) => other !== name && to === own) ||
        (own !== name && all.has(own) && !kept.has(own)),
    );
    if (!lost) break;
    kept.delete(lost[0]);
  }

  return new Map([...kept].map(([name, own]) => [name, own.replace('eintrag.', '')]));
};
const hasInside = (node, matches) => {
  let found = false;
  walk(node.children ?? [], (child) => (found ||= Boolean(matches(child))));

  return found;
};
/** The element that a chain of tags around one child ends in. */
const coreOf = (node) =>
  node.children?.length === 1 && node.children[0].kind === 'element' ? coreOf(node.children[0]) : node;
const sectionOf = (node) => (!node || node.isSection ? node : sectionOf(node.parent));
/** Most places are nearly all of the section they stand in: the section is the unit, not the block. */
const isWholeSection = ({ places }) =>
  places.filter((node) => {
    const section = sectionOf(node.parent);

    return section && !node.repeated && leavesOf(node) >= leavesOf(section) * SECTION_SHARE;
  }).length >
  places.length / 2;

const canBeComponent = (node) =>
  node.kind === 'element' &&
  !node.isSection &&
  !node.isHost &&
  !node.isForeign &&
  !node.tag.includes('-') &&
  !node.attributes.some(({ name }) => name.startsWith('studio-') || name.startsWith('#')) &&
  !hasInside(node, ({ isSection }) => isSection);

const isLink = (node) =>
  node.tag === 'a' &&
  node.attributes.some(({ name }) => ['href', '[href]', '[attr.href]', 'routerLink', '[routerLink]'].includes(name));

const isControl = (node) => node.tag === 'button' || isLink(node);
const isIcon = ({ tag }) => tag === 'svg' || Boolean(tag?.endsWith('-icon'));
const isInNavigation = (node) =>
  Boolean(node) &&
  (node.tag === 'nav' ||
    Boolean(node.attributes?.some(({ name, value }) => name === 'role' && value === 'navigation')) ||
    isInNavigation(node.parent));

const renderedPiecesOf = (node, root = true) => {
  if (node.kind === 'text') return ['inline'];
  if (!root && isLink(node)) return ['link'];
  if (
    (!root && node.tag === 'button') ||
    node.isHost ||
    node.isForeign ||
    (node.tag?.includes('-') && !node.isTemplate)
  )
    return ['element'];
  if (node.isVoid && VOID_TAGS.has(node.tag)) return node.tag === 'br' || node.tag === 'wbr' ? [] : ['element'];

  const pieces = node.children.flatMap((child) =>
    root && isControl(node) && isIcon(child) ? [] : renderedPiecesOf(child, false),
  );
  if (
    !root &&
    node.kind === 'element' &&
    !INLINE_TEXT_TAGS.has(node.tag) &&
    pieces.length > 0 &&
    pieces.length <= 2 &&
    pieces.every((piece) => piece === 'inline')
  )
    return ['block'];

  return pieces;
};

/**
 * A control with nothing but a label is one only as an item of a navigation, and two bare texts are one only when the element
 * around them paints a box of its own. Both count only where they repeat.
 */
const hasComponentSize = (node, repeats, paintsBox) => {
  const core = coreOf(node);
  if (core !== node && isControl(core)) return hasComponentSize(core, repeats, paintsBox);
  const pieces = renderedPiecesOf(node);
  if (pieces.length > 2 || (pieces.length === 2 && pieces.some((piece) => piece !== 'inline'))) return true;
  if (!repeats) return false;

  return isControl(node) ? isInNavigation(node.parent) : pieces.length === 2 && paintsBox(node.at);
};

/** Whether what every place draws is of component size by itself: else a joined component would be flags and lists only. */
const hasCommonCore = (places, paintsBox) => {
  const { at, parent } = places.at(-1);

  return hasComponentSize({ ...commonCoreOf(places, { columnsOf, withRuns }), at, parent }, true, paintsBox);
};

const lookAttributesOf = (node) =>
  (node?.attributes ?? [])
    .filter(({ name }) => affectsClasses(name) || /^(?:\[(?:attr\.)?)?(?:class\.|style\b)/iu.test(name))
    .map(({ name, value }) => [name, sourceOf(value)])
    .toSorted(([a], [b]) => a.localeCompare(b));

const hasSameLook = (a, b) =>
  String(a?.classes ?? []) === String(b?.classes ?? []) &&
  JSON.stringify(lookAttributesOf(a)) === JSON.stringify(lookAttributesOf(b)) &&
  columnsOf([a?.children ?? [], b?.children ?? []]).every(([one, two]) => hasSameLook(one, two));

const oneLook = (places, { known = null, strict = false } = {}) => {
  try {
    mergerOf(places.length, '', false, known).mergeInside(places, { oneLook: true, keepShape: strict });
    return true;
  } catch (error) {
    if (error instanceof Refused) return !strict && !(error instanceof DifferentLooks);
    throw error;
  }
};

const onlyPieceOf = ({ places }, other) => {
  const outers = places.map((node) => other.places.find((outer) => isInside(node, outer) && !isInLoopOf(node, outer)));

  return outers.every(Boolean) && new Set(outers).size === outers.length;
};

const sharedKey = (places) =>
  `shared ${places
    .map(({ at }) => at)
    .toSorted((a, b) => a - b)
    .join(' ')}`;

const sharedGroupsOf = (nodes, groups, marked, reused, isBarred) => {
  const owners = new Map(reused.flatMap(({ places }) => places.map((node) => [node, null])));
  for (const group of [...groups, ...marked]) for (const node of group.places) owners.set(node, group);
  const ownerOf = (node) => {
    let outer = node.parent;
    while (outer && !owners.has(outer)) outer = outer.parent;

    return owners.get(outer);
  };
  const shapes = new WeakMap();
  const signatures = new Map();
  const shapeOf = (node) => {
    if (shapes.has(node)) return shapes.get(node);
    const signature = JSON.stringify([node.kind, node.tag ?? node.shape, (node.children ?? []).map(shapeOf)]);
    const id = signatures.get(signature) ?? signatures.set(signature, signatures.size).get(signature);
    shapes.set(node, id);

    return id;
  };
  const singles = nodes.filter((node) => !owners.has(node)).map((node) => ({ key: keyOf(node), places: [node] }));
  const byShape = new Map();
  for (const group of [...groups, ...singles]) {
    const { places } = group;
    const parents = places.map(ownerOf);
    if (!parents.every(Boolean)) continue;
    const shape = shapeOf(places[0]);
    if (!places.every((node) => shapeOf(node) === shape)) continue;
    const clusters = byShape.get(shape) ?? byShape.set(shape, []).get(shape);
    const cluster = clusters.find((other) => {
      const together = [...other.places, ...places];

      return !isBarred(together) && oneLook(together, { strict: true });
    });
    if (cluster) {
      cluster.places.push(...places);
      cluster.parents.push(...parents);
      cluster.groups.push(group);
    } else clusters.push({ key: group.key, places: [...places], parents, groups: [group] });
  }
  const shared = [...byShape.values()]
    .flat()
    .filter(({ parents, groups }) => groups.length > 1 && new Set(parents).size > 1);
  const kept = shared.filter((group) => !shared.some((other) => other !== group && onlyPieceOf(group, other)));
  const replaced = new Set(kept.flatMap(({ groups }) => groups));

  return [
    ...groups.filter((group) => !replaced.has(group)),
    ...kept.map(({ key, places }) => ({ key, places, isShared: true })),
  ];
};

/**
 * The components of the page as groups of places. The mark of the agent names one and says where it stands, once or often.
 * What has no mark is one when it is built and styled alike at least twice (a row of a repeat counts as more than one).
 * `reused` are the groups of the known components: they are no groups again, nor is anything inside them. `claimed` are the
 * places that widen one.
 */
const groupsOf = (tree, rules, joined, refused, reused, claimed, { isMarkedBarred, isSharedBarred }, paintsBox) => {
  const isReused = (node) => Boolean(node && (node.component || isReused(node.parent)));
  const marked = [];
  const nodes = [];
  walk(tree, (node) => {
    if (claimed.has(node) || isReused(node)) return;
    if (!canBeComponent(node)) {
      if (node.mark) refused.push({ key: keyOf(node), reason: `${node.mark}: a component cannot stand on this tag` });

      return;
    }
    if (!node.mark) return void nodes.push(node);
    const group = marked.find(
      ({ name, places }) =>
        name === node.mark && places[0].tag === node.tag && !places.some((one) => isInside(node, one)),
    );
    if (group) group.places.push(node);
    else marked.push({ key: keyOf(node), name: node.mark, places: [node] });
  });
  const byKey = new Map();
  const fits = (node, places) =>
    places[0].tag === node.tag &&
    places.every((one) => !isInside(node, one) && !isInside(one, node)) &&
    isAlike(places[0], node);
  const small = new Set(nodes.filter((node) => !hasComponentSize(node, true, paintsBox)));
  for (const node of nodes) {
    if (small.has(node)) continue;
    const key = joined.get(keyOf(node)) ?? keyOf(node);
    const named = marked.find(
      ({ key: own, places }) =>
        own === key &&
        fits(node, places) &&
        !isMarkedBarred(node, places[0]) &&
        hasCommonCore([...places, node], paintsBox) &&
        places.filter((place) => place.mark).every((place) => hasSameLook(place, node)),
    );
    if (named) {
      named.places.push(node);
      continue;
    }
    const clusters = byKey.get(key) ?? byKey.set(key, []).get(key);
    const cluster = clusters.find(
      (places) => fits(node, places) && hasCommonCore([...places, node], paintsBox) && oneLook([...places, node]),
    );
    if (cluster) cluster.push(node);
    else clusters.push([node]);
  }
  const sized = marked.flatMap((group) => {
    const places = group.places.filter((node) => {
      if (hasComponentSize(node, group.places.length > 1 || node.repeated, paintsBox)) return true;
      if (node.mark) refused.push({ key: keyOf(node), reason: `${node.mark}: a component is too small` });

      return false;
    });
    return places.length ? [{ ...group, places }] : [];
  });
  let groups = [...byKey].flatMap(([key, clusters]) =>
    clusters
      .filter((places) => (places.length > 1 || places[0].repeated) && places.some((node) => hasOwnLook(node, rules)))
      .map((places) => ({ key, places })),
  );
  const onlyChild = ({ places }, inner) =>
    places.every((node) => !node.own.length && node.children.length === 1 && inner.places.includes(node.children[0]));
  groups = groups.filter(
    (group) => ![...groups, ...sized, ...reused].some((other) => other !== group && onlyChild(group, other)),
  );
  groups = groups.filter((group) => !isWholeSection(group));
  // A piece that stands once in each place of another group repeats only because that one does.
  const isPiece = (group) =>
    [...groups, ...sized, ...reused].some((other) => other !== group && onlyPieceOf(group, other));
  groups = groups.filter((group) => !isPiece(group));
  // A tag around nothing but rows of one component is a list, not a component.
  const isList = ({ places }) =>
    places.every(
      ({ children }) =>
        children.length > 0 &&
        [...groups, ...sized, ...reused].some((other) =>
          children.every(
            (child) =>
              other.places.includes(child) ||
              other.places.includes(coreOf(child)) ||
              ((child.kind === 'block' || child.isTemplate) &&
                (child.branches?.[0] ?? child).children.every((row) => other.places.includes(row))),
          ),
        ),
    );

  const own = groups.filter((group) => !isList(group));

  const inside = nodes.filter(
    (node) => hasComponentSize(node, node.repeated, paintsBox) && !isList({ places: [node] }),
  );

  return [...sized, ...sharedGroupsOf(inside, own, sized, reused, isSharedBarred)];
};

/**
 * Whether a place can be the known component `one`. A single piece is like any other of its tag, so its build tells nothing:
 * the mark of the agent makes it one, or its key where the component stood in the markup this page replaces.
 */
const canBeKnown = (node, one, joined) =>
  leavesOf(node) > 1 ||
  (node.mark
    ? node.mark === one.name
    : Boolean(one.isReplaced) && (joined.get(keyOf(node)) ?? keyOf(node)) === one.key);

/**
 * The places that a page split at once would have put into one group with a known component, each with the first one that fits. A
 * known component with `isReplaced` that no place takes this way also takes the first one built like it, whatever its class.
 */
const widerOf = (tree, known, joined, isBarred) => {
  const componentsById = new Map(known.map((one) => [one.id, one]));
  const isTaken = (node) => Boolean(node && (node.component || isTaken(node.parent)));
  const seeds = known.flatMap((one) => {
    if (!one.key) return [];
    try {
      return [
        {
          id: one.id,
          name: one.name,
          tag: one.tag,
          key: one.key,
          isReplaced: one.isReplaced,
          place: knownPlaceOf(one, componentsById).place,
          places: [],
        },
      ];
    } catch (error) {
      if (error instanceof Refused) return [];
      throw error;
    }
  });
  const isBuiltAsSeed = (one, node) =>
    isBuiltAs(one.place, node, (id) => seeds.find((other) => other.id === id)?.place);
  walk(tree, (node) => {
    if (!canBeComponent(node) || isTaken(node)) return;
    const key = joined.get(keyOf(node)) ?? keyOf(node);
    const seed = seeds.find(
      (one) =>
        one.tag === node.tag &&
        !one.places.some((outer) => isInside(node, outer)) &&
        !isBarred(node, one.id) &&
        canBeKnown(node, one, joined) &&
        (node.mark ? one.name === node.mark : one.key === key && isBuiltAsSeed(one, node)),
    );
    seed?.places.push(node);
  });
  const placed = new Set();
  walk(tree, (node) => node.component && placed.add(node.component.id));
  walk(tree, (node) => {
    if (!canBeComponent(node) || isTaken(node) || node.mark) return;
    if (seeds.some(({ places }) => places.some((outer) => outer === node || isInside(node, outer)))) return;
    const seed = seeds.find(
      (one) =>
        one.isReplaced &&
        !one.places.length &&
        !placed.has(one.id) &&
        one.tag === node.tag &&
        !isBarred(node, one.id) &&
        canBeKnown(node, one, joined) &&
        isBuiltAsSeed(one, node),
    );
    seed?.places.push(node);
  });

  return seeds.filter(({ places }) => places.length);
};

const depthOf = (node) => (node.parent ? depthOf(node.parent) + 1 : 0);
const depth = ({ places }) => Math.max(...places.map(depthOf));

const rulesOf = (css) => {
  const found = [];
  const visit = (node, chain) => {
    if (node.type === 'comment') return;
    if (node.type === 'atrule' && node.nodes && !/keyframes$|^font-face$/iu.test(node.name))
      return node.nodes.forEach((child) => visit(child, [...chain, `@${node.name} ${node.params}`]));
    const body = node.type === 'rule' ? node.nodes.map(String).join(';').replace(/\s+/gu, ' ') : String(node);
    for (const selector of node.type === 'rule' ? node.selectors : [null])
      found.push({ chain, selector, body, key: JSON.stringify([chain, selector, body.replace(/\s+/gu, ' ')]) });
  };
  postcss.parse(css).nodes.forEach((node) => visit(node, []));

  return found;
};

/**
 * Gives each place that a known component renders as it is that component, the deepest first, and returns them as groups. `isBarred`
 * tells a place from a component it cannot take. Of several that fit, the one that leaves the fewest inputs unset is taken.
 */
const reuseOf = (tree, known, isBarred) => {
  const slotsById = new Map(known.map(({ id, slots }) => [id, slots]));
  const all = known.map((one) => ({ ...one, nodes: treeOf(one.html), places: [] }));
  const nodes = [];
  if (all.length)
    walk(tree, (node) => {
      if (canBeComponent(node)) nodes.push(node);
    });
  const clear = (children, used) => {
    for (const child of children) {
      if (used.includes(child)) continue;
      delete child.component;
      clear(child.children ?? [], used);
    }
  };
  for (const node of nodes.sort((a, b) => depthOf(b) - depthOf(a))) {
    const fits = all.flatMap(({ id, tag, slots, nodes: template }) => {
      if (tag !== node.tag || isBarred(node, id)) return [];
      const env = matcherOf(slots, slotsById).matchOf(template, node.children);
      if (!env) return [];
      const inputs = Object.fromEntries(slots.map(({ name }) => [name, env.values.get(name)]));

      return [{ id, slots, inputs, used: env.used, unset: Object.values(inputs).filter((value) => !value).length }];
    });
    const [best] = fits.sort((a, b) => a.unset - b.unset);
    if (!best) continue;
    clear(node.children, best.used);
    node.component = { id: best.id, slots: best.slots, inputs: best.inputs };
  }
  for (const node of nodes) if (node.component) all.find(({ id }) => id === node.component.id).places.push(node);

  return all.filter(({ places }) => places.length);
};

const joinedRulesOf = (sheets) => {
  const all = [];
  for (const sheet of sheets) {
    let at = 0;
    for (const rule of sheet) {
      const known = all.findIndex(({ key }, index) => index >= at && key === rule.key);
      if (known < 0) all.splice(at++, 0, rule);
      else at = known + 1;
    }
  }

  return all;
};
/** The rules of several sheets, each once and after all that stand before it in any sheet; null where the sheets disagree. */
const orderedRulesOf = (sheets) => {
  const rules = new Map();
  const before = new Map();
  for (const sheet of sheets) {
    if (new Set(sheet.map(({ key }) => key)).size < sheet.length) return null;
    sheet.forEach((rule, index) => {
      if (!rules.has(rule.key)) rules.set(rule.key, rule);
      const own = before.get(rule.key) ?? before.set(rule.key, new Set()).get(rule.key);
      if (index) own.add(sheet[index - 1].key);
    });
  }
  const all = [];
  while (rules.size) {
    const next = [...rules.keys()].find((key) => [...before.get(key)].every((one) => !rules.has(one)));
    if (next === undefined) return null;
    all.push(rules.get(next));
    rules.delete(next);
  }

  return all;
};
/** One stylesheet out of those of several places, each one's rules in its own order; with `isOnce` no rule stands twice where that is possible. */
export const joinedCssOf = (sheets, { isOnce = false } = {}) => {
  const read = sheets.map(rulesOf);
  const all = (isOnce && orderedRulesOf(read)) || joinedRulesOf(read);
  const lines = [];
  for (let index = 0; index < all.length; index++) {
    const { chain, selector, body } = all[index];
    const selectors = [selector];
    while (
      selector !== null &&
      all[index + 1]?.selector &&
      all[index + 1].body === body &&
      String(all[index + 1].chain) === String(chain)
    )
      selectors.push(all[++index].selector);
    const rule = selector === null ? body : `${selectors.join(', ')} { ${body} }`;
    lines.push(chain.reduceRight((text, outer) => `${outer} { ${text} }`, rule));
  }

  return lines.join('\n');
};

/**
 * The known component `old` with the markup and css of its picked look, read as a later split reads it; null when it cannot be known.
 * `names` are the class names each element of `html` was drawn with, `slots` its inputs now and `known` the components inside.
 */
export const pickedKnownOf = (old, { html, css, slots, names }, known) => {
  const next = { ...old, html, css, slots, elementClasses: names };
  if (readsMoreOf(next)) return null;
  try {
    const flagged = flaggedOf([...known, next]);
    const {
      place,
      types,
      names: inputs,
    } = knownPlaceOf(flagged.at(-1), new Map(flagged.slice(0, -1).map((one) => [one.id, one])));
    const merger = mergerOf(1, place.own[0] ?? '', false, { types, names: inputs });
    if (holdsSymbol(merger.mergeInside([place]))) return null;

    return { ...next, elementClasses: merger.elementClasses };
  } catch (error) {
    if (error instanceof Refused) return null;
    throw error;
  }
};

const isSet = (value) => value === true || (isStatic(value) && value !== '');

/**
 * Reads places against the template of a known component: `matchOf(nodes, children, env)` returns the env of the first fit, where
 * `values` holds what each slot takes and `used` the places inside it that stay components, or null when anything is left over.
 */
const matcherOf = (slots, slotsById, isRow = false) => {
  const types = new Map(slots.map(({ name, type }) => [name, type]));
  const read = ({ expression }) => {
    const [, row, name, call] = /^(eintrag\.)?([\w$]+)(\(\))?$/u.exec(expression) ?? [];

    return isRow ? (row && !call ? name : undefined) : !row && call && types.has(name) ? name : undefined;
  };
  const bind = (env, name, value, scope) => {
    if (!env || namesIn(value).some((one) => one !== '$event' && scope.has(one))) return null;
    if (env.values.has(name)) return JSON.stringify(env.values.get(name)) === JSON.stringify(value) ? env : null;

    return { ...env, values: new Map(env.values).set(name, value) };
  };
  const plain = ({ expression, names, event }) => ({ expression, names, ...(event ? { event } : {}) });
  /** An expression of both sides (`mixedOf`): the same around its outer reads, which the inputs take. */
  const mixed = (known, place, scope, env) => {
    if (known.expression === place.expression) return env;
    const isInput = (name) => (isRow ? name === 'eintrag' : types.has(name));
    const isInner = (name) => !isInput(name);
    const own = outerPartsOf(known.expression, isInner);
    const given = own && outerPartsOf(place.expression, (name) => scope.has(name));
    if (!given || String(own.texts) !== String(given.texts)) return null;

    return own.parts.reduce((now, part, index) => {
      const slot = read(part);

      return slot ? bind(now, slot, given.parts[index], scope) : null;
    }, env);
  };
  /** A handler of a place as the output of the known component that sends what it needs. */
  const emitted = ({ output, names }, place, scope, env) => {
    const around = handlerAroundOf(place, names, (name) => scope.has(name));

    return around && bind(env, output, around, scope);
  };
  const head = (known, place, scope, env) => {
    if (!known || !place) return known === place ? env : null;
    const name = read(known);
    if (name) return bind(env, name, plain(place), scope);

    return mixed(known, place, scope, env);
  };
  const text = (known, place, scope, env) => {
    const [start, slot, end] = known;
    if (known.length === place.length)
      return known.reduce(
        (now, part, index) =>
          now && (isStatic(part) ? (part === place[index] ? now : null) : head(part, place[index], scope, now)),
        env,
      );
    const [own] = place;
    if (known.length !== 3 || place.length !== 1 || !read(slot)) return null;
    if (own.length < start.length + end.length || !own.startsWith(start) || !own.endsWith(end)) return null;

    return bind(env, read(slot), own.slice(start.length, own.length - end.length), scope);
  };
  const attribute = (known, place, scope, env, defaults) => {
    const { name, value, source } = known;
    if (isStatic(value)) {
      if (!isStatic(place?.value)) return null;
      if (name !== 'class') return place.value === value ? env : null;

      return String(classesOf(value).toSorted()) === String(classesOf(place.value).toSorted()) ? env : null;
    }
    if (name === 'class') {
      if (known.classState) {
        if (known.classState.choices.some(({ read: expression }) => !read({ expression })))
          return place?.source === source ? env : null;
        if (place && !isStatic(place.value)) return null;
        const matches = chosenClasses(known.classState, place?.value);
        if (!matches) return null;
        return matches.reduce((now, [expression, value]) => {
          const slot = read({ expression });

          return slot ? bind(now, slot, value, scope) : null;
        }, env);
      }
      const [, shared, expression] = /^([^{]*)\{\{\s*([^{}]+?)\s*\}\}$/u.exec(value.expression) ?? [];
      const slot = expression && read({ expression });
      if (!slot) return place?.source === source ? env : null;
      const own = classesOf(place?.value && isStatic(place.value) ? place.value : '');
      if ((place && !isStatic(place.value)) || !classesOf(shared).every((one) => own.includes(one))) return null;

      return bind(env, slot, own.filter((one) => !classesOf(shared).includes(one)).join(' '), scope);
    }
    if (known.event) {
      if (!place?.event) return null;
      const sent = emitIn(value.expression);
      if (types.get(sent?.output) === 'event') return emitted(sent, place.value, scope, env);

      return value.expression === place.value.expression ? env : null;
    }
    const pipe = /\s*\|\s*assetUrl\s*$/u;
    const isAsset = pipe.test(value.expression);
    const slot = read({ expression: value.expression.replace(pipe, '') });
    if (!slot) return place?.value?.expression ? mixed(value, place.value, scope, env) : null;
    const input = !place && sdkInputOf({ defaults }, known);
    if (input && defaults.get(input) !== undefined) return bind(env, slot, sdkDefaultOf({ defaults }, input), scope);
    if (!place) return name.startsWith('[attr.') ? bind(env, slot, undefined, scope) : null;
    if (isStatic(place.value)) {
      if (/\bsrc\b/u.test(name) && place.value.startsWith('assets/') !== isAsset) return null;

      return bind(env, slot, place.value, scope);
    }
    if (place.name !== name || pipe.test(place.value.expression) !== isAsset) return null;

    return bind(env, slot, { ...plain(place.value), expression: place.value.expression.replace(pipe, '') }, scope);
  };
  const attributesOf = (known, place, scope, env, defaults) => {
    const rest = new Set(place);
    const bare = (name) => name.replace(/^\[(?:attr\.)?|\]$/gu, '');
    let now = env;
    for (const one of known) {
      const own =
        place.find(({ name }) => name === one.name) ??
        (one.name.startsWith('[') ? place.find(({ name }) => name === bare(one.name)) : undefined);
      now &&= attribute(one, own, scope, now, defaults);
      rest.delete(own);
    }

    return rest.size ? null : now;
  };
  const hosted = (known, id, place, scope, env) => {
    if (place.component?.id !== id) return null;
    const inputs = new Set((slotsById.get(id) ?? []).map(({ name }) => name));
    const bare = (name) => name.replace(/^[[(]|[\])]$/gu, '');
    const given = known.attributes.filter(({ name }) => inputs.has(bare(name)));
    const others = known.attributes.filter((one) => !given.includes(one) && one.name !== `studio-component-${id}`);
    let now = attributesOf(others, place.attributes, scope, env);
    const { inputs: own } = place.component;
    for (const { name, value, source, event } of given) {
      const passed = own[bare(name)];
      const sent = event && emitIn(value.expression);
      const slot = !event && !isStatic(value) && read(value);
      if (types.get(sent?.output) === 'event')
        now &&= passed ? emitted(sent, passed, scope, now) : bind(now, sent.output, passed, scope);
      else if (slot) now &&= bind(now, slot, passed, scope);
      else if (attributeOf(bare(name), passed).trim() !== source.trim()) return null;
    }
    const names = given.map(({ name }) => bare(name));
    if (Object.entries(own).some(([name, value]) => !names.includes(name) && givenOf(slotsById.get(id), name, value)))
      return null;

    return now && { ...now, used: [...now.used, place] };
  };
  const block = (known, place, scope, env, next) => {
    if (!known.branches || !place.branches || known.shape !== place.shape) return null;
    const shapeOf = ({ loop, branches }) =>
      JSON.stringify([loop?.track.expression, loop?.lets, branches.map(({ names }) => names)]);
    if (shapeOf(known) !== shapeOf(place)) return null;
    const heads = ({ loop, subject, branches }) => {
      if (loop) return [loop.list];

      return subject
        ? [subject, ...branches.flatMap(({ cases }) => cases.map((one) => one ?? undefined))]
        : branches.map(({ test }) => test ?? undefined);
    };
    const own = heads(place);
    const start = heads(known).reduce((now, one, index) => now && head(one, own[index], scope, now), env);
    const branchFrom = (index, now) =>
      index === known.branches.length
        ? next(now)
        : lists(
            known.branches[index].children,
            place.branches[index].children,
            new Set([...scope, ...known.branches[index].names]),
            now,
            (after) => branchFrom(index + 1, after),
          );

    return start && branchFrom(0, start);
  };
  const node = (known, place, scope, env, next) => {
    const then = (now) => now && next(now);
    if (known.kind !== place.kind) return null;
    if (known.kind === 'text') return then(text(known.parts, place.parts, scope, env));
    if (known.kind === 'block') return block(known, place, scope, env, next);
    if (known.tag !== place.tag) return null;
    const id = known.attributes.map(({ name }) => /^studio-component-(.+)$/u.exec(name)?.[1]).find(Boolean);
    if (id) return then(hosted(known, id, place, scope, env));
    const now = attributesOf(known.attributes, place.attributes, scope, env, place.defaults);
    const inner = place.names?.length ? new Set([...scope, ...place.names]) : scope;

    return now && lists(known.children, place.children, inner, now, next);
  };
  const rowsFrom = (row, slot, places, rest, scope, env, next) => {
    const rows = matcherOf([], slotsById, true);
    const read = (count, records, used) => {
      const more =
        places[count] &&
        rows.nodeOf(row, places[count], scope, { values: new Map(), used }, (now) =>
          read(count + 1, [...records, Object.fromEntries(now.values)], now.used),
        );
      if (more) return more;
      const now = bind({ ...env, used }, slot, { rows: records }, scope);

      return now && lists(rest, places.slice(count), scope, now, next);
    };

    return read(0, [], env.used);
  };
  const lists = (known, places, scope, env, next) => {
    if (!known.length) return places.length ? null : next(env);
    const [first, ...rest] = known;
    const slot = first.loop ? read(first.loop.list) : first.branches?.[0].test && read(first.branches[0].test);
    if (slot && first.loop?.item === 'eintrag' && first.children.length === 1 && types.get(slot) !== 'value')
      return rowsFrom(first.children[0], slot, places, rest, scope, env, next);
    const found =
      places[0] && node(first, places[0], scope, env, (now) => lists(rest, places.slice(1), scope, now, next));
    if (found || !slot || first.loop || first.branches.length > 1 || types.get(slot) === 'value') return found || null;
    // The piece is there: its flag is a text that it shows, or an input of its own.
    const shown = lists([...first.children, ...rest], places, scope, env, (now) =>
      now.values.has(slot) ? (isSet(now.values.get(slot)) ? next(now) : null) : next(bind(now, slot, true, scope)),
    );
    if (shown) return shown;
    if (env.values.has(slot)) return isSet(env.values.get(slot)) ? null : lists(rest, places, scope, env, next);

    return lists(rest, places, scope, bind(env, slot, types.get(slot) === 'flag' ? false : undefined, scope), next);
  };

  return {
    nodeOf: node,
    matchOf: (known, places) =>
      lists(known, places, new Set(refsIn(places)), { values: new Map(), used: [] }, (env) => env),
  };
};

const withoutHosts = (css) =>
  css.replace(/:where\(\[data-section\](?:, \[studio-component-[\w-]+\])*\)/gu, ':where([data-section])');
const unescaped = (name) => name.replaceAll('\\', '');
const classNamesIn = (selector) =>
  [...selector.matchAll(/\.((?:\\.|[\w-]|[^\p{ASCII}])+)/gu)].map(([, name]) => unescaped(name));
/** What stands in a place and what stands around it, as far as a selector can ask for it. */
const factsOf = (place) => {
  const tags = new Set();
  const classes = new Set();
  const attributes = new Map();
  let isOpen = false;
  const add = (node) => {
    if (node.kind !== 'element') return;
    tags.add(node.tag);
    isOpen ||= node.isHost || node.tag.startsWith('studio-');
    if (['details', 'dialog'].includes(node.tag)) attributes.set('open', [{}]);
    for (const { name, value, classState } of node.attributes) {
      const written = name.replace(/^\[(?:attr\.)?|\]$/gu, '');
      if (written.startsWith('class.')) classes.add(written.slice(6));
      const bare = written.toLowerCase();
      if (classState)
        for (const token of [classState.otherwise, ...classState.choices.map(({ value }) => value)].flatMap(classesOf))
          classes.add(token);
      else if (/^(?:class|classname|ngclass)$/u.test(bare))
        for (const word of (isStatic(value) ? value : value.expression).split(/[\s'"`{}[\],:]+/u)) classes.add(word);
      attributes.set(bare, [...(attributes.get(bare) ?? []), value]);
    }
  };
  for (let up = place; up; up = up.parent) add(up);
  walk(place.children, add);

  return { tags, classes, attributes, isOpen };
};
/** Whether a rule may apply in the place: only a class, tag or attribute that is not there rules it out. */
const canApply = (selector, { tags, classes, attributes, isOpen }) => {
  let own = selector;
  for (let before; before !== own;) {
    before = own;
    own = own.replace(/::?(?!host)[\w-]+\([^()]*\)/gu, '');
  }
  if (classNamesIn(own).some((name) => !classes.has(name) && !(isOpen && name.startsWith('et-')))) return false;
  for (const [, name, equals, value] of own.matchAll(/\[\s*([\w-]+)\s*(=)?[^\]"']*["']?([^\]"']*)["']?[^\]]*\]/gu)) {
    const given = attributes.get(name.toLowerCase());
    if (name.startsWith('data-section') || isOpen) continue;
    if (!given || (equals && given.every((one) => isStatic(one) && one !== value))) return false;
  }
  if (isOpen) return true;
  const plain = own.replace(/\[[^\]]*\]|::?[\w-]+|[.#](?:\\.|[\w-]|[^\p{ASCII}])+/gu, ' ').match(/[a-z][\w-]*/giu);

  return (plain ?? []).every((tag) => tags.has(tag.toLowerCase()));
};
/**
 * Whether something styles the place or what is in it beyond what every such tag of the page gets: a class or a style
 * it carries, or a rule in `rules` that finds it by more than its tag.
 */
const hasOwnLook = (place, rules) => {
  const isStyled = ({ kind, classes, isHost, attributes }) =>
    kind === 'element' &&
    (classes.length > 0 || isHost || attributes.some(({ name }) => /^(?:\[?style|\[class)/u.test(name)));
  if (isStyled(place) || hasInside(place, isStyled)) return true;
  const inside = factsOf({ ...place, parent: null });
  const around = factsOf(place);

  return rules.some(
    ({ selector }) =>
      /[.#[]/u.test(selector ?? '') &&
      canApply(selector, around) &&
      canApply(/[^\s>+~]*$/u.exec(selector.trim())[0], inside),
  );
};
/** Whether the place looks as the known component does: no rule that applies to it is on one side only. */
const hasLookOf = (known, css, place) => {
  const isEmpty = ({ selector, body }) => selector !== null && !body.trim();
  const all = rulesOf(withoutHosts(known));
  const own = rulesOf(withoutHosts(css));
  const names = new Set(all.flatMap(({ selector }) => classNamesIn(selector ?? '')));
  if (own.filter(isEmpty).some(({ selector }) => classNamesIn(selector).some((name) => !names.has(name)))) return false;
  const facts = factsOf(place);
  const keys = new Set(all.map(({ key }) => key));
  let at = 0;
  const rules = own.filter(
    (rule) => !isEmpty(rule) && (keys.has(rule.key) || rule.selector === null || canApply(rule.selector, facts)),
  );
  for (const rule of all) {
    if (isEmpty(rule)) continue;
    if (rules[at]?.key === rule.key) at++;
    else if (rule.selector !== null && canApply(rule.selector, facts)) return false;
  }

  return at === rules.length;
};

/**
 * What stands in a known component, the components inside it included, and what its css names: a place it has may have those around
 * it. `more` are classes that a place may give it.
 */
const factsOfKnown = ({ place, css }, componentsById, more) => {
  const facts = factsOf({ ...place, children: [] });
  const add = (nodes) => {
    walk(nodes, (node) => {
      const own = factsOf({ ...node, parent: null, children: [] });
      for (const tag of own.tags) facts.tags.add(tag);
      for (const name of own.classes) facts.classes.add(name);
      for (const [name, values] of own.attributes)
        facts.attributes.set(name, [...(facts.attributes.get(name) ?? []), ...values]);
      facts.isOpen ||= own.isOpen;
      if (node.component) add(treeOf(componentsById.get(node.component.id).html));
      if (node.kind === 'run') add(node.items);
    });
  };
  add(place.children);
  for (const name of [...more, ...rulesOf(css).flatMap(({ selector }) => classNamesIn(selector ?? ''))])
    facts.classes.add(name);

  return facts;
};
/** What `selector` asks for inside the component: what it asks of the host and around it may hold in any place. */
const innerSelectorOf = (selector) => {
  let own = selector;
  for (let before; before !== own;) {
    before = own;
    own = own.replace(/::?(?!host)[\w-]+\([^()]*\)/gu, '');
  }

  return own.replace(/^.*:host(?:-context)?(?:\([^()]*\))?(?:[.#:[][^\s>+~]*)?/u, '');
};
/** The first rule that `sheets` bring and that may change a place the known component has already. */
const foreignRuleOf = (known, sheets, facts) => {
  const own = rulesOf(known);
  const old = new Set(own);
  const named = new Set(own.filter(({ selector }) => selector === null).map(({ body }) => /^[^{]*/u.exec(body)[0]));

  return joinedRulesOf([own, ...sheets.map(rulesOf)]).find((rule) => {
    if (old.has(rule)) return false;
    if (rule.selector === null) return named.has(/^[^{]*/u.exec(rule.body)[0]);

    return rule.body.trim() && canApply(innerSelectorOf(rule.selector), facts);
  });
};

const inputTextOf = ({ type, default: own }, is) => {
  if (type === 'event') return `output<${is}>()`;
  const isUnset = own === undefined || own === false || own === '';
  if (type === 'flag') return isUnset ? 'input(false)' : `input<boolean>(${sourceOf(own)})`;
  if (!isUnset) return `input<${is}>(${sourceOf(own)})`;
  if (type === 'rows') return `input<${is}>([])`;

  return is === 'string' && type !== 'attribute' && type !== 'value' ? "input('')" : `input<${is}>()`;
};
const sourceTextOf = (component, componentOf) => {
  const types = componentTypesOf(component, componentOf);
  for (const slot of component.slots) {
    const { options } = types.get(slot.name);
    if (options) slot.options = options;
  }

  return `export class Baustein {\n${component.slots.map((slot) => `  public readonly ${slot.name} = ${inputTextOf(slot, types.get(slot.name).type)};\n`).join('')}}\n`;
};
const slotTextOf = ({ name, type, default: own, options }) => ({
  name,
  type,
  ...(own === undefined ? {} : { default: own }),
  ...(options ? { options } : {}),
});

/**
 * The slots that the class of a component declares, with `old` ones where the name stays: the reverse of `sourceTextOf`.
 * `declared` are `{ name, isOutput, type, value }`, `value` the literal an input has by itself.
 */
export const slotsOfClass = (declared, old) =>
  declared.map(({ name, isOutput, type: typeText, value }) => {
    const before = old.find((slot) => slot.name === name);
    const isEmpty = value === undefined || value === false || value === '' || (Array.isArray(value) && !value.length);
    const type = isOutput
      ? 'event'
      : (before?.type ??
        (typeof value === 'boolean'
          ? 'flag'
          : typeof value === 'string'
            ? 'text'
            : Array.isArray(value)
              ? 'rows'
              : typeText === 'string'
                ? 'attribute'
                : 'value'));

    if (type === 'state') return before;

    return slotTextOf({ name, type, default: isEmpty ? undefined : value });
  });

/**
 * Cuts a free page into its sections (`splitSectionsOf`) and makes every structure that stands on it at least twice, and every area
 * of a section with its own job, one component: `components` hold `{ id, key, name, tag, uses, html, css, source, inputs, slots }`, what differs between the places is an
 * input. `agent` is `{ names: { <key>: name }, same: [[key, key]] }`; what does not fit in it is ignored. `refused` names
 * the structures that stay copied, with the reason. `known` are components that stand already, `{ id, tag, html, css, slots }` as `components`
 * returns them: a place that one of them renders as it is, look included, takes it, and `reused` counts those as `{ id, uses }`; `taken` are the offsets of the tags of all places that a known one takes. A known
 * component with its `key` also takes the places that would be one component with it on a page split at once: `widened` holds it as
 * `components` would (its `classes`, those its places give it, tell which rules may touch them, its `elementClasses` are the names each element had on the pages), with its old inputs and new ones whose `default` in `slots` is what it shows today. `source`, `uncut` and `reasons` are those of `splitSectionsOf`.
 * A known one with `isReplaced` stood in the markup this page replaces: a place built like it is it, also under another class.
 * With `isUnused` nothing else uses it: its changed places build it anew, and `widened` holds it with what they need alone.
 * `same` is an agent's word on which components are one thing, `[["components/<id>", "components/<id>"], ...]`: `joined` holds
 * the entries that became one component as `{ id, of }`, `unjoined` the others as `{ entry, reason }`.
 */
export function splitComponentsOf(page, { same, known: standing = [], ...more } = {}) {
  const known = flaggedOf(standing);
  const options = { ...more, known };
  const banned = new Map();
  const unlike = new Map();
  for (;;) {
    const { split, unplaced, others = [], made } = cutOf(page, options, banned, unlike);
    if (!unplaced.size && !others.length) {
      const whole = Array.isArray(same)
        ? joinedOf(split, made, same, (plan) => cutOf(page, { ...options, plan }, banned, unlike))
        : split;
      const packed = packedSplitOf(whole, known);
      if (!packed.unfit.length) return packed.split;
      for (const id of packed.unfit) unlike.set(id, `not one with ${id}: two looks of one state`);
    }
    for (const [place, reason] of others) unlike.set(place, reason);
    for (const [at, reason] of unplaced) banned.set(at, reason);
  }
}

/**
 * `split` with the components that each entry of `same` names made one, under the id of the first. An entry that does not
 * work out is left out alone. `made` is what stands on the page and `cut` one try with a plan for it.
 */
const joinedOf = (split, made, same, cut) => {
  const partsOf = new Map(made.components.map((one) => [one.id, [one]]));
  const heads = new Map(made.components.map(({ id }) => [id, id]));
  const joined = [];
  const unjoined = [];
  let result = split;
  const depthOfEntry = (entry) =>
    Math.max(0, ...[entry].flat().map((key) => partsOf.get(String(key).replace(COMPONENT_KEY, ''))?.[0].depth ?? 0));
  const reasonOf = (entry) => {
    if (!Array.isArray(entry) || !entry.every((key) => typeof key === 'string')) return 'no list of components';
    const unknown = entry.find((key) => !COMPONENT_KEY.test(key) || !heads.has(key.replace(COMPONENT_KEY, '')));
    if (unknown !== undefined) return `no component of this split: ${unknown}`;
    const ids = [...new Set(entry.map((key) => heads.get(key.replace(COMPONENT_KEY, ''))))];
    if (ids.length < 2) return 'one component only';
    const [head] = ids;
    const next = new Map([...partsOf].filter(([id]) => !ids.includes(id)));
    next.set(
      head,
      ids.flatMap((id) => partsOf.get(id)),
    );
    const tried = cut({ ...made, groups: [...next.values()] });
    if (tried.broken) return tried.broken;
    const [lost] = [...tried.unplaced.values(), ...(tried.others ?? []).map(([, reason]) => reason)];
    if (lost) return lost;
    const left = new Set(tried.split.components.map(({ id }) => id));
    if (left.size !== next.size || [...next.keys()].some((id) => !left.has(id)))
      return 'another component would change';
    result = tried.split;
    partsOf.clear();
    for (const [id, parts] of next) partsOf.set(id, parts);
    for (const [id, own] of heads) if (ids.includes(own)) heads.set(id, head);
    joined.push({ id: head, of: entry });

    return null;
  };
  for (const entry of [...same].sort((a, b) => depthOfEntry(b) - depthOfEntry(a))) {
    const reason = reasonOf(entry);
    if (reason) unjoined.push({ entry, reason });
  }

  return { ...result, joined, unjoined };
};

/** The groups of a page with those that a plan makes one as one group, or why that cannot be (`broken`). */
const insideOut = (groups) => {
  const rest = [...groups].sort((a, b) => depth(b) - depth(a));
  const ordered = [];
  while (rest.length) {
    const next = rest.findIndex((group) =>
      rest.every(
        (other) => other === group || !other.places.some((node) => group.places.some((outer) => isInside(node, outer))),
      ),
    );
    if (next < 0) break;
    ordered.push(...rest.splice(next, 1));
  }

  return { ordered, rest };
};

const plannedOf = (tree, groups, plan) => {
  const nodes = new Map();
  walk(tree, (node) => node.kind === 'element' && nodes.set(node.at, node));
  const joins = plan.groups
    .filter((parts) => parts.length > 1)
    .map((parts) => ({
      key: parts[0].key,
      isJoin: true,
      parts: parts.map(({ ats }) => ats.map((at) => nodes.get(at))),
    }))
    .map((group) => ({ ...group, places: group.parts.flat() }));
  for (const { parts, places } of joins) {
    const [first] = parts;
    if (places.some(({ tag }) => tag !== places[0].tag)) return { broken: 'they stand on different tags' };
    if (places.some((node) => places.some((other) => isInside(node, other)))) return { broken: 'one holds the other' };
    if (parts.some(([node]) => matchedOf(first[0], node) < ONE_THING * Math.min(leavesOf(first[0]), leavesOf(node))))
      return { broken: 'too little of them is the same' };
  }
  const taken = new Set(joins.flatMap(({ places }) => places));
  const { ordered, rest } = insideOut([...groups.filter(({ places }) => !taken.has(places[0])), ...joins]);
  if (rest.length) return { broken: 'one holds the other through a third' };

  return { ordered };
};

/** What a component is called until the names turn says its role. */
export const UNNAMED = 'Baustein';
export const isUnnamed = (name) => new RegExp(`^${UNNAMED}(?: \\d+)?$`, 'u').test(name);

/**
 * One try: `unplaced` holds, by the offset of their tag, the places that cannot take a component, with the reason, and `others`
 * the places that look unlike the known component they were given, as `[<offset> <id>, reason]`, with a `+` where they cannot widen it.
 */
function cutOf(
  { html, css, source, names: classNames, isUtility = () => false, utilityCssOf },
  { agent = {}, taken = [], known = [], plan, isFinal, ...options },
  banned,
  unlike,
) {
  const tree = treeOf(html);
  if (classNames) nameElements(tree, html, classNames);
  nameByOwnClasses(tree);
  const keys = new Set();
  walk(tree, (node) => node.kind === 'element' && keys.add(keyOf(node)));
  const same = (Array.isArray(agent?.same) ? agent.same : []).filter(
    (pair) => Array.isArray(pair) && pair.length === 2 && pair[0] !== pair[1] && pair.every((key) => keys.has(key)),
  );
  const joined = new Map(same.map(([from, to]) => [to, from]));
  const refused = [];
  const kept = [];
  const planned = new Map(plan?.groups.flat().map((one) => [one.ats[0], one]));
  const ids = new Set([...taken, ...known.map(({ id }) => id), ...[...planned.values()].map(({ id }) => id)]);
  const names = new Set([...known, ...planned.values()].map(({ name }) => name));
  const joins = [];
  const matchedMarks = new Map();
  const sharedPlaces = new Set();
  const markedKey = (node, seed) => `${node.at} ${seed.at} marked`;
  let broken = null;
  const firsts = [];
  const namingClassOf = (node) => node.own?.find((name) => !isUtility(name));
  walk(tree, (node) => namingClassOf(node) && firsts.push(namingClassOf(node)));
  const lead = /^[a-z0-9]+-/u.exec(firsts[0] ?? '')?.[0] ?? '';
  const shared = lead && firsts.filter((name) => name.startsWith(lead)).length > firsts.length * 0.8 ? lead : '';
  const componentOf = (id) => kept.find((one) => one.id === id) ?? current.get(id);
  const build = (group) => {
    const { key, places, name: mark } = group;
    const barred = places.find(({ at }) => banned.has(at));
    if (barred) {
      refused.push({ key, reason: banned.get(barred.at) });

      return;
    }
    const [first] = /[\w-]+(?=>[^>]*$)|[\w-]+$/u.exec(key.replace(/^.*\./u, '')) ?? ['teil'];
    const named = namingClassOf(places[0]);
    const own = named ?? (group.isShared || places[0].own.length || isUtility(first) ? places[0].tag : first);
    const given = agent?.names?.[key];
    const before = planned.get(places[0].at);
    const isGiven = typeof given === 'string' && Boolean(given.trim());
    const said = mark || isGiven ? null : UNNAMED;
    const base =
      (isGiven && given.trim()) ||
      (isFinal && said) ||
      own
        .slice(own.startsWith(shared) ? shared.length : 0)
        .replace(/[-_]+/gu, ' ')
        .trim();
    const written = mark ?? base[0].toUpperCase() + base.slice(1);
    let name = before?.name ?? said ?? written;
    for (let number = 2; !before && said && names.has(name); number++) name = `${said} ${number}`;
    names.add(name);
    let id = before?.id ?? (wordOf(isFinal && said ? name : written) || 'teil');
    for (let number = 2; !before && ids.has(id); number++)
      id = `${wordOf(isFinal && said ? name : written) || 'teil'}-${number}`;
    const merger = mergerOf(places.length, own);
    try {
      const markup = merger.mergeInside(places, { keepShape: group.isShared });
      ids.add(id);
      const component = {
        id,
        key,
        name,
        tag: places[0].tag,
        uses: places.length,
        html: markup,
        source: sourceTextOf({ html: markup, slots: merger.slots }, componentOf),
        slots: merger.slots,
        classes: [...merger.states],
        elementClasses: merger.elementClasses,
      };
      places.forEach((node, index) => (node.component = { id, slots: merger.slots, inputs: merger.recordOf(index) }));
      kept.push({ ...component, places });
      if (group.isJoin) joins.push(places);
      if (group.isShared) sharedPlaces.add(places);
      if (mark) {
        const [seed] = places;
        for (const node of places) if (!node.mark) matchedMarks.set(node, seed);
      }
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      refused.push({ key, reason: error.message });
      if (group.isJoin) broken ??= error.message;
      if (group.isShared) failed.push([sharedKey(places), error.message]);
    }
  };
  const fitting = reuseOf(
    tree,
    known,
    (node, id) => banned.has(node.at) || unlike.has(id) || unlike.has(`${node.at} ${id}`),
  );
  const wider = widerOf(tree, known, joined, (node, id) => {
    if (banned.has(node.at)) return true;
    const reason = unlike.get(`${node.at} ${id} +`) ?? unlike.get(id);
    if (reason && !refused.some((one) => one.key === keyOf(node) && one.reason === reason))
      refused.push({ key: keyOf(node), reason });

    return Boolean(reason);
  });
  const sure = new Set(
    [...fitting, ...wider].flatMap((one) => one.places.filter((node) => canBeKnown(node, one, joined))),
  );
  const reused = fitting.flatMap((one) => {
    const places = one.places.filter((node) => sure.has(node) || [...sure].some((outer) => isInside(node, outer)));
    for (const node of one.places) if (!places.includes(node)) delete node.component;

    return places.length ? [{ ...one, places }] : [];
  });
  const current = new Map(known.map((one) => [one.id, one]));
  const widened = [];
  const failed = [];
  const rebuild = (old, places) => {
    const { id } = old;
    const prefix = places[0].own[0] ?? '';
    const mergedWith = (renames) => {
      const merger = mergerOf(places.length, prefix, false, null, new Set(), [], renames);

      return { ...merger, html: merger.mergeInside(places) };
    };
    const first = mergedWith();
    const merger = mergedWith(keptNamesOf(old, first));
    const source = sourceTextOf(merger, componentOf);
    const slots = merger.slots.map(({ name, type, options }) => slotTextOf({ name, type, options }));
    const next = {
      ...old,
      key: keyOf(places[0]),
      html: merger.html,
      slots,
      classes: [...merger.states],
      elementClasses: merger.elementClasses,
      source,
    };
    current.set(id, next);
    places.forEach((node, index) => (node.component = { id, slots, inputs: merger.recordOf(index) }));
    widened.push({ ...next, places });
  };
  const widen = ({ id, places }) => {
    const old = current.get(id);
    try {
      if (old.isUnused && !reused.some((one) => one.id === id)) return void rebuild(old, places);
      const { place, types, names } = knownPlaceOf(old, current);
      const alike = [place, ...(reused.find((one) => one.id === id)?.places ?? [])];
      const other = places.filter(
        (node) =>
          !node.mark &&
          !(
            hasCommonCore([...alike, node], paintsBox) &&
            oneLook([...alike, node], { known: { types, names } }) &&
            alike.push(node)
          ),
      );
      if (other.length)
        return void failed.push(...other.map(({ at }) => [`${at} ${id} +`, `not one with ${id}: another look`]));
      const merger = mergerOf(places.length + 1, place.own[0] ?? places[0].own[0] ?? '', false, { types, names });
      const markup = merger.mergeInside([place, ...places]);
      if (holdsSymbol(markup)) throw new Refused('an input that would be lost');
      const more = merger.slots.filter(({ name }) => !types.has(name));
      const slots = [...old.slots, ...more.map(slotTextOf)];
      const classes = [...new Set([...(old.classes ?? []), ...merger.states])];
      const { elementClasses } = merger;
      const read = slots.map((slot) => ({ ...slot, values: more.find(({ name }) => name === slot.name)?.values }));
      const source = sourceTextOf({ html: markup, slots: read }, componentOf);
      slots.forEach((slot, index) => read[index].options && (slot.options = read[index].options));
      const wide = { ...old, html: markup, slots, classes, elementClasses, source };
      current.set(id, wide);
      places.forEach((node, index) => (node.component = { id, slots, inputs: merger.recordOf(index + 1) }));
      for (const node of reused.find((one) => one.id === id)?.places ?? [])
        node.component = {
          id,
          slots,
          inputs: { ...Object.fromEntries(more.map((slot) => [slot.name, slot.default])), ...node.component.inputs },
        };
      widened.push({ ...wide, places, seed: { place, css: old.css }, before: old.classes ?? classes });
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      failed.push(...places.map(({ at }) => [`${at} ${id} +`, `not one with ${id}: ${error.message}`]));
    }
  };
  const paintsBox = boxPaintOf({ html, css, source, utilityCssOf });
  const claimed = new Set(wider.flatMap(({ places }) => places));
  const isMarkedBarred = (node, seed) => banned.has(node.at) || unlike.has(markedKey(node, seed));
  const isSharedBarred = (places) => places.some(({ at }) => banned.has(at)) || unlike.has(sharedKey(places));
  const groups = [
    ...wider,
    ...groupsOf(
      tree,
      rulesOf(css),
      joined,
      refused,
      [...reused, ...wider],
      claimed,
      { isMarkedBarred, isSharedBarred },
      paintsBox,
    ),
  ];
  const order = plan ? plannedOf(tree, groups, plan) : insideOut(groups);
  if (order.broken) return { unplaced: new Map(), broken: order.broken };
  for (const { key } of order.rest ?? []) refused.push({ key, reason: 'one holds the other through a third' });
  order.ordered.forEach((group) => (claimed.has(group.places[0]) ? widen(group) : build(group)));
  if (broken) return { unplaced: new Map(), broken };
  if (failed.length) return { unplaced: new Map(), others: failed };
  const placedGroups = [...reused, ...widened, ...kept];
  const marks = placedGroups.flatMap(({ places }) => places).sort((a, b) => a.at - b.at);
  const marked = marks.reduceRight(
    (text, node, index) => `${text.slice(0, node.at)} data-section="${PLACE}${index}"${text.slice(node.at)}`,
    html,
  );
  const split = splitSectionsOf({ html: marked, css, source }, { ...options, taken });
  const reasonOf = (id) => split.reasons.find((line) => line.startsWith(`${id}: `))?.slice(id.length + 2);
  const unplaced = new Map(
    marks.flatMap(({ at }, index) => {
      const id = `${PLACE}${index}`;
      const place = split.elements.find((element) => element.id === id);
      if (place && !place.source) return [];

      return [[at, place ? 'a name inside it is read outside' : reasonOf(id)]];
    }),
  );
  if (unplaced.size) return { unplaced };

  const sheets = new Map(split.elements.map((element) => [element.id, element.css]));
  const hosts = ['[data-section]', ...placedGroups.map(({ id }) => `[studio-component-${id}]`)].join(', ');
  // A section that stays as markup is no host, so the css then names the places one by one.
  const placesNamed = (text) =>
    text.replace(/:where\((\[studio-element-[\w-]+\](?:, \[studio-element-[\w-]+\])*)\)/gu, (_, list) => {
      const names = list.split(', ').map((one) => {
        const [, index] = PLACE_MARK.exec(one) ?? [];

        return index ? `[studio-component-${marks[index].component.id}]` : one;
      });

      return `:where(${[...new Set(names)].join(', ')})`;
    });
  const styled = (text) => placesNamed(text).replaceAll(':where([data-section])', `:where(${hosts})`);
  const cssOf = (node) => styled(sheets.get(`${PLACE}${marks.indexOf(node)}`));
  const others = reused.flatMap(({ id, css: look, places }) =>
    places.filter((node) => !hasLookOf(look, cssOf(node), node)).map(({ at }) => [`${at} ${id}`, 'another look']),
  );
  for (const [node, seed] of matchedMarks) {
    const own = cssOf(node);
    const marked = cssOf(seed);
    if (!hasLookOf(own, marked, seed) || !hasLookOf(marked, own, node))
      others.push([markedKey(node, seed), 'another look']);
  }
  for (const one of widened) {
    const { id, places, seed, before } = one;
    if (!seed) {
      one.css = joinedCssOf(places.map(cssOf));
      continue;
    }
    const old = withoutHosts(seed.css);
    const sheetsOf = places.map((node) => withoutHosts(cssOf(node)));
    const foreign = foreignRuleOf(old, sheetsOf, factsOfKnown(seed, current, before));
    const hostsBefore = [...seed.css.matchAll(/\[studio-component-([\w-]+)\]/gu)].map(([, own]) => own);
    const all = [...new Set([...hostsBefore, ...placedGroups.map((group) => group.id)])];
    const joined = joinedCssOf([old, ...sheetsOf]);
    one.css = joined.replaceAll(
      ':where([data-section])',
      `:where(${['[data-section]', ...all.map((own) => `[studio-component-${own}]`)].join(', ')})`,
    );
    const reason = foreign
      ? `the rule ${foreign.selector ?? foreign.body.slice(0, 40)} may change it`
      : places.some((node, index) => !hasLookOf(joined, sheetsOf[index], node)) &&
        'a rule of it is not on the new place';
    if (reason) others.push(...places.map(({ at }) => [`${at} ${id} +`, `not one with ${id}: ${reason}`]));
  }
  for (const places of sharedPlaces) {
    const look = joinedCssOf(places.map(cssOf), { isOnce: true });
    if (places.some((node) => !hasLookOf(look, cssOf(node), node)))
      others.push([sharedKey(places), 'a rule of one would change the other']);
  }
  for (const places of joins) {
    const look = joinedCssOf(places.map(cssOf), { isOnce: true });
    if (places.some((node) => !hasLookOf(look, cssOf(node), node)))
      return { unplaced, broken: 'a rule of one would change the other' };
  }
  if (others.length) return { unplaced, others };
  const changesOf = (id) => {
    const wide = widened.find((one) => one.id === id);
    if (!wide) return 0;
    const before = new Set(known.find((one) => one.id === id).slots.map(({ name }) => name));

    return 1 + wide.slots.filter(({ name }) => !before.has(name)).length;
  };
  const placed = (text) =>
    marks.reduce((out, { component }, index) => {
      const id = `${PLACE}${index}`;
      const inputs = Object.entries(component.inputs)
        .map(([name, value]) => givenOf(component.slots, name, value))
        .join('');

      return out.replace(
        ` studio-element-${id} data-section="${id}"`,
        () => ` studio-component-${component.id}${inputs}`,
      );
    }, text);

  const result = {
    html: placed(split.html),
    css: styled(split.css),
    elements: split.elements
      .filter(({ id }) => !id.startsWith(PLACE))
      .map((element) => ({ ...element, html: placed(element.html), css: styled(element.css) })),
    components: kept.map(({ places, slots, ...component }) => ({
      ...component,
      inputs: slots.map(({ name }) => name),
      slots: slots.map(({ name, type, options }) => slotTextOf({ name, type, options })),
      css: joinedCssOf(places.map(cssOf), { isOnce: joins.includes(places) || sharedPlaces.has(places) }),
    })),
    reused: reused.map(({ id, places }) => ({ id, uses: places.length })),
    taken: [...reused, ...widened].flatMap(({ places }) => places.map(({ at }) => at)),
    changes: [...reused, ...widened].flatMap(({ id, places }) => places.map(() => changesOf(id))),
    widened: widened.map(({ id, key, name, tag, html: markup, css: look, source: code, slots, places, ...more }) => ({
      id,
      key,
      name,
      tag,
      uses: places.length,
      html: markup,
      css: look,
      source: code,
      inputs: slots.map((slot) => slot.name),
      slots,
      classes: more.classes,
      elementClasses: more.elementClasses,
    })),
    refused,
    uncut: split.uncut,
    reasons: split.reasons,
  };

  const made = {
    components: kept.map(({ id, key, name, places }) => ({
      id,
      key,
      name,
      depth: depth({ places }),
      ats: places.map(({ at }) => at),
    })),
  };

  return { split: result, unplaced, made };
}

/** The files of `splitFilesOf` with the components of the page beside its elements. */
export function splitComponentFilesOf(source, { page = 'start', ...options } = {}) {
  const split = splitComponentsOf(source, options);
  const files = {
    [`pages/${page}/page.json`]: JSON.stringify({ free: true, split: true }),
    [`pages/${page}/page.html`]: split.html,
    [`pages/${page}/page.css`]: split.css,
  };
  for (const { id, name, tag, html, css, source: code } of split.elements) {
    files[`elements/${id}/${id}.json`] = JSON.stringify({ name, page, tag });
    files[`elements/${id}/${id}.html`] = html;
    files[`elements/${id}/${id}.css`] = css;
    if (code) files[`elements/${id}/${id}.component.ts`] = code;
  }
  for (const { id, html, css, source: code } of split.widened) {
    files[`components/${id}/${id}.html`] = html;
    files[`components/${id}/${id}.css`] = css;
    files[`components/${id}/${id}.component.ts`] = code;
  }
  for (const { id, name, tag, html, css, source: code } of split.components) {
    files[`components/${id}/${id}.json`] = JSON.stringify({ name, tag });
    files[`components/${id}/${id}.html`] = html;
    files[`components/${id}/${id}.css`] = css;
    files[`components/${id}/${id}.component.ts`] = code;
  }

  return {
    files,
    components: split.components,
    reused: split.reused,
    widened: split.widened,
    taken: split.taken,
    changes: split.changes,
    refused: split.refused,
    uncut: split.uncut,
    reasons: split.reasons,
    crossing: split.elements.filter(({ crossing }) => crossing.length).map(({ id }) => id),
    ...(split.joined ? { joined: split.joined, unjoined: split.unjoined } : {}),
  };
}
