import { DomElementSchemaRegistry } from '@angular/compiler';
import { UNSET } from './sdk-hosts.mjs';
import { flaggedOf, readsMoreOf } from './named-states.mjs';
import { isFixedRows } from './split-core.mjs';
import { drawingGroupsOf, drawingsOf } from './split-drawings.mjs';
import { emitIn, handlerAroundOf, outerPartsOf, sentNamesOf, sentTextOf } from './split-mixed.mjs';
import {
  Refused,
  classesOf,
  columnsOf,
  isAlike,
  isStatic,
  keyOf,
  kindOfNode,
  nameElements,
  refsIn,
  treeOf,
  walk,
  withRuns,
} from './split-tree.mjs';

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
class DifferentLooks extends Refused {}

export const wordOf = (text) =>
  text
    .toLowerCase()
    .replaceAll('ß', 'ss')
    .replace(/[äöü]/gu, (char) => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[char])
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '');
const inputNameOf = (text) => wordOf(text).replaceAll('-', '').replace(/^\d+/u, '') || 'wert';
const escaped = (text) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('{', '&#123;');
// Unicode noncharacters, which no HTML text may hold: a new line one step deeper, one step less deep, or as deep as before.
const [DEEPER, HIGHER, LINE] = ['\uFDD0', '\uFDD1', '\uFDD2'];
const LINES = /[\uFDD0-\uFDD2]/gu;
const KEEPS_BLANKS = new Set(['pre', 'textarea']);
const holdsTwoWay = (nodes) => {
  let isFound = false;
  walk(nodes, ({ attributes = [], component }) => {
    const values = [...attributes.map(({ value }) => value), ...Object.values(component?.inputs ?? {})];
    isFound ||= values.some((value) => value?.isTwoWay);
  });

  return isFound;
};
const isText = (node) => (node.kind === 'run' ? node.items.some(isText) : node.kind === 'text');
const LONGEST_TAG = 120;
/** Pieces `{ text, isText }` in a row. A line breaks only between tags and blocks: Angular drops blanks there, but beside a text it draws them. */
const rowOf = (pieces) =>
  pieces
    .map(({ text, isText: own }, index) => `${index && !own && !pieces[index - 1].isText ? LINE : ''}${text}`)
    .join('');
const onOwnLines = (pieces) =>
  pieces.length && !pieces[0].isText && !pieces.at(-1).isText ? `${DEEPER}${rowOf(pieces)}${HIGHER}` : rowOf(pieces);
const bodyOf = (pieces) => `{${onOwnLines(pieces)}}`;
const insideOf = (host, pieces) =>
  KEEPS_BLANKS.has(host.tag) || host.attributes.some(({ name }) => name === 'ngPreserveWhitespaces')
    ? rowOf(pieces).replaceAll(LINES, '')
    : onOwnLines(pieces);
/** The open tag with `all` its attributes, each with a blank before it or empty. */
const openTagOf = (tag, all) => {
  const attributes = all.filter(Boolean);
  const text = `<${tag}${attributes.join('')}>`;

  return attributes.length > 1 && text.length > LONGEST_TAG
    ? `<${tag}${DEEPER}${attributes.join(LINE)}${HIGHER}>`
    : text;
};
const indented = (text) => {
  let depth = 0;

  return text.replaceAll(/([\uFDD0-\uFDD2]) ?/gu, (_, mark) => {
    depth += { [DEEPER]: 1, [HIGHER]: -1, [LINE]: 0 }[mark];

    return `\n${'  '.repeat(depth)}`;
  });
};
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
export const affectsClasses = (name) =>
  /^(?:\[\(?|bind(?:on)?-)?(?:attr\.)?(?:class(?:name)?|ngclass)(?:\)?\])?$/iu.test(name);
/** @returns {string} the expression a parent's template writes for `value`: a text, a flag, `{ expression }` or `{ rows }` */
export const sourceOf = (value) => {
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
export const attributeOf = (name, value) => {
  if (value === undefined) return '';
  if (isStatic(value)) return ` ${name}="${escaped(value)}"`;
  if (value?.event) return ` (${name})="${value.expression.replaceAll('"', '&quot;')}"`;

  const bound = value.isTwoWay ? `[(${name})]` : `[${name}]`;

  return ` ${bound}="${value.expression?.replaceAll('"', '&quot;') ?? sourceOf(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"`;
};

/** The name of an SDK input without the brackets of a binding, or `undefined` for any other attribute. */
export const sdkInputOf = ({ defaults }, { name }) => {
  const bare = name.replace(/^\[([\w-]+)\]$/u, '$1');

  return defaults?.has(bare) ? bare : undefined;
};
/** What an SDK input holds where a place does not give it. */
export const sdkDefaultOf = ({ tag, defaults }, name) => {
  const value = defaults.get(name);
  if (value === undefined) throw new Refused(`${tag} ${name} in one place only, its default is not known`);

  if (value === UNSET) return { expression: 'undefined', names: new Set() };

  return isStatic(value) || typeof value === 'boolean' ? value : { expression: String(value), names: new Set() };
};

/** The names that a value reads, those of its rows included. */
export const namesIn = (value) =>
  value?.rows ? value.rows.flatMap((row) => Object.values(row).flatMap(namesIn)) : [...(value?.names ?? [])];
const lastNameOf = (expression) => /([\w$]+)(?:\(\))?$/u.exec(expression)?.[1];

/** The value that stands for the input `name` of a known component while its template is merged with new places. */
const symbolOf = (name) => `\uE000${name}\uE001`;
const symbolIn = (value) =>
  /^(?:assets\/)?\uE000([^\uE000\uE001]+)\uE001$/u.exec(isStatic(value) ? value : (value?.expression ?? ''))?.[1];
export const holdsSymbol = (value) => (JSON.stringify(value) ?? '').includes('\uE000');
const defaultOf = (value) =>
  value === undefined
    ? undefined
    : JSON.parse(JSON.stringify(value, (name, own) => (name === 'names' ? undefined : own)));
/** The attribute that gives a component this value; none where the input has it by itself. */
export const givenOf = (slots, name, value) => {
  const own = slots.find((slot) => slot.name === name)?.default;
  if (own === undefined) return attributeOf(name, value);
  if (value === undefined) return ` [${name}]="undefined"`;

  return JSON.stringify(defaultOf(value)) === JSON.stringify(own) ? '' : attributeOf(name, value);
};

export const chosenClasses = ({ choices, otherwise }, value) => {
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
export const knownPlaceOf = ({ key, tag, html, slots, elementClasses }, componentsById) => {
  const types = new Map(slots.map(({ name, type }) => [name, type]));
  const names = new Set([...types.keys(), ...[...html.matchAll(/\beintrag\.([\w$]+)/gu)].map(([, name]) => name)]);
  const readIn = (isRow, expression) => {
    const [, row, name, call] = /^(eintrag\.)?([\w$]+)(\(\))?$/u.exec(expression) ?? [];

    return isRow ? (row && !call ? name : undefined) : !row && call && types.has(name) ? name : undefined;
  };
  const valueOf = (value, isRow) => {
    if (!value || isStatic(value)) return value;
    if (value.textAround) {
      const { strings, parts } = value.textAround;

      return { ...value, textAround: { strings, parts: parts.map((part) => valueOf(part, isRow)) } };
    }
    if (value.isTwoWay)
      return !isRow && types.get(value.expression) === 'model'
        ? { expression: symbolOf(value.expression), names: new Set(), isTwoWay: true }
        : value;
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
      const bare = name.replace(/^(?:\[\(|[[(])|(?:\)\]|[\])])$/gu, '');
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
        block.drawings = drawingsOf(block);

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
export const isBuiltAs = (known, node, placeOf) => {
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
export const mergerOf = (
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
    if (isRow && type === 'model') throw new Refused('a two-way binding in a row');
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
  const plain = ({ expression, names, event, isTwoWay }) => ({
    expression,
    names,
    ...(event ? { event } : {}),
    ...(isTwoWay ? { isTwoWay } : {}),
  });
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
  const withTextAround = (name, values, at, scope) => {
    const all = values.map((value) => value?.textAround);
    if (!all.every(Boolean) || !same(all.map(({ strings }) => strings)))
      throw new Refused(`${name} with other text in one place`);
    const [{ strings, parts }] = all;
    const text = parts.map((part, index) => {
      const own = all.map((one) => one.parts[index]);
      const read =
        same(own) && isOwn(part, scope)
          ? part.expression
          : (mixedOf(own, at, scope) ??
            slotOf(spread(at, own), lastNameOf(part.expression) ?? name, scope, 'value').read);

      return `{{ ${read.replaceAll('"', '&quot;')} }}${escaped(strings[index + 1])}`;
    });

    return ` ${name}="${escaped(strings[0])}${text.join('')}"`;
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
        bodyOf(
          piecesOf(
            all.map((block) => block.branches[index].children),
            at,
            own,
            owner,
          ),
        );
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

      const cases = branches.map((branch, index) => ({ text: `${casesOf(branch, index)}${bodies[index]()}` }));

      return `@switch (${head}) ${bodyOf(cases)}`;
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
  const piecesOf = (all, at, scope, owner) =>
    columnsOf(all.length > 1 && !fixedShape ? withRuns(all) : all).map((column) => {
      const present = column.flatMap((node, index) => (node ? [index] : []));
      const from = slots.length;
      const text = nodes(
        present.map((index) => column[index]),
        present.map((index) => at[index]),
        scope,
        owner,
      );
      const old = known && at[0] === 0 ? column[0]?.when : undefined;
      const piece = { text, isText: isText(column.find(Boolean)) };
      if (old) return { text: `@if (${oldFlagOf(old, column, at, scope).read}) ${bodyOf([piece])}` };
      if (present.length === column.length || column.find(Boolean).kind === 'run') return piece;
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

      return { text: `@if (${flag.read}) ${bodyOf([piece])}` };
    });
  /** Drawings are never taken apart: places that draw differently choose one of them whole. */
  const drawingChoiceOf = (given, at, scope, owner) => {
    const groups = drawingGroupsOf(given, wordOf);
    const values = given.map((node, index) =>
      node.drawings ? plain(node.subject) : groups.find(({ members }) => members.includes(index)).name,
    );
    const { read } = slotOf(spread(at, values), 'zeichnung', scope);
    const cases = groups.map(({ name, nodes: drawn, members }) => {
      const places = members.map((index) => at[index]);

      return { text: `@case (${quoted(name)}) ${bodyOf([{ text: nodes(drawn, places, scope, owner) }])}` };
    });

    return `@switch (${read}) ${bodyOf(cases)}`;
  };
  const nodes = (given, at, scope, owner) => {
    if (given.some(({ isDrawing }) => isDrawing)) {
      if (given.slice(1).some(({ isDrawing }) => !isDrawing)) throw new Refused('a drawing next to a choice');
      if (given[0].drawings || drawingGroupsOf(given, wordOf).length > 1)
        return drawingChoiceOf(given, at, scope, owner);
    }
    const isOld = Boolean(known) && at[0] === 0;
    const all = isOld ? [writtenLike(given[0], given.slice(1)), ...given.slice(1)] : given;
    const [first] = all;
    if (first.kind === 'run') {
      const items = all.flatMap((run) => run.items);
      const unrolled = () =>
        rowOf(
          first.items.map((item, index) => ({
            text: nodes(
              all.map(({ items: own }) => own[index]),
              at,
              scope,
              owner,
            ),
            isText: isText(item),
          })),
        );
      if (!known && holdsTwoWay(items) && same(all.map((run) => run.items.length))) return unrolled();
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
      if (!known && isFixedRows(values)) return unrolled();
      const slot = slotOf(
        spread(at, values).map((value) => value ?? { rows: [] }),
        'eintraege',
        scope,
        'rows',
      );

      return `@for (eintrag of ${slot.read}; track $index) ${bodyOf([{ text, isText: isText(items[0]) }])}`;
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
      const isSdkInput = all.every(({ defaults }) => defaults?.has(name));
      const hasTextAround = values.some((value) => value?.textAround);
      if (isSdkInput && !hasTextAround) {
        const mixed = mixedOf(values, at, scope);
        if (mixed) return ` [${name}]="${mixed.replaceAll('"', '&quot;')}"`;
        const own = values.map((value, index) => {
          if (value === undefined) return sdkDefaultOf(all[index], name);

          return isStatic(value) ? value : plain(value);
        });

        return ` [${name}]="${slotOf(spread(at, own), name, scope, 'value').read}"`;
      }
      const isEvent = given.every((one) => one?.event);
      const isTwoWay = values.some((value) => value?.isTwoWay);
      if (
        !isEvent &&
        !isTwoWay &&
        ((isStudio && !takesBindings) ||
          name.startsWith('#') ||
          (first.isHost &&
            !isSdkInput &&
            !(
              all.every((node) => isDomBinding(node, name)) &&
              (values.every((value) => value && !isStatic(value)) ||
                (values.every((value) => value === undefined || isStatic(value)) &&
                  !all.some(({ staticAttributes }) => staticAttributes?.has(name.toLowerCase()))))
            )))
      )
        throw new Refused(`${first.tag} ${name}`);
      if (hasTextAround) return withTextAround(name, values, at, scope);
      const bound = values.some((value) => value && !isStatic(value));
      if (bound && values.some((value) => isStatic(value) || !value))
        throw new Refused(`${name} bound in one place only`);
      if (bound) {
        if (isEvent) return ` ${name}="${emitOf(values, `bei${name}`, at, scope)}"`;
        const mixed = mixedOf(values, at, scope);
        if (mixed) return ` ${name}="${mixed.replaceAll('"', '&quot;')}"`;
        if (isTwoWay)
          return ` ${name}="${slotOf(spread(at, values.map(plain)), lastNameOf(values[0].expression) ?? name, scope, 'model').name}"`;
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
        if (mixed) return attributeOf(name, { expression: mixed, isTwoWay: type === 'model' });
        if (type === 'model') return ` [(${name})]="${slotOf(spread(at, values), name, scope, type).name}"`;

        return ` [${name}]="${slotOf(spread(at, values), name, scope, type).read}"`;
      });

      return `${openTagOf(first.tag, [` studio-component-${first.component.id}`, ...attributes, ...inputs])}</${first.tag}>`;
    }
    const open = openTagOf(first.tag, attributes);

    return first.isVoid && !first.children.length
      ? open
      : `${open}${insideOf(
          first,
          piecesOf(
            all.map(({ children }) => children),
            at,
            first.names?.length ? new Set([...scope, ...first.names]) : scope,
            first,
          ),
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

      const row = rowOf(
        piecesOf(
          all.map(({ children }) => children),
          range(all),
          new Set(['$event', ...refsIn(all.flatMap(({ children }) => children))]),
          all[0],
        ),
      );

      return indented(row);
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
export const keptNamesOf = (old, { html, slots, inner }) => {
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

const DOM = new DomElementSchemaRegistry();
const isDomBinding = ({ tag, isTemplate, defaults }, name) => {
  if (/^\[(?:attr|style)\./u.test(name)) return true;
  const property = /^\[?([\w-]+)\]?$/u.exec(name)?.[1];
  if (!property || isTemplate || !defaults) return false;

  return DOM.hasProperty(tag, DOM.getMappedPropName(property), []);
};

export const oneLook = (places, { known = null, strict = false } = {}) => {
  try {
    mergerOf(places.length, '', false, known).mergeInside(places, { oneLook: true, keepShape: strict });
    return true;
  } catch (error) {
    if (error instanceof Refused) return !strict && !(error instanceof DifferentLooks);
    throw error;
  }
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

export const isSet = (value) => value === true || (isStatic(value) && value !== '');
