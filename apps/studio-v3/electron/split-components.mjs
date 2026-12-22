import {
  parseTemplate,
  RecursiveAstVisitor,
  ThisReceiver,
  ImplicitReceiver,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstForLoopBlock,
  TmplAstIfBlock,
  TmplAstText,
} from '@angular/compiler';
import postcss from 'postcss';
import { isSdkHost } from './sdk-hosts.mjs';
import { PLACE, splitSectionsOf } from './split-page.mjs';

const FILE = 'page.html';
const ALIKE = 0.5;
const ALIKE_IN_CLASS = 0.3;
const SECTION_SHARE = 0.8;
const HEAD_LEAVES = 4;
const PICTURES = new Set(['img', 'picture', 'studio-media', 'et-picture']);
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
  'studio-media': { asset: 'bild', label: 'alternativtext' },
  'studio-icon': { name: 'symbol' },
};
const ATTRIBUTE_NAMES = { src: 'bild', href: 'ziel', alt: 'alternativtext', class: 'art', title: 'hinweis' };

/** A difference no input can carry: the places stay as they are. */
class Refused extends Error {}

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

const namesOf = (ast) => {
  const names = new Set();
  new (class extends RecursiveAstVisitor {
    visitPropertyRead(read, context) {
      if (read.receiver instanceof ImplicitReceiver || read.receiver instanceof ThisReceiver) names.add(read.name);
      super.visitPropertyRead(read, context);
    }
  })().visit(ast);

  return names;
};

const treeOf = (html) => {
  const { nodes, errors } = parseTemplate(html, FILE, { preserveWhitespaces: true });
  if (errors?.length) throw new Error(errors.map(String).join('\n'));
  const textAt = (span) => html.slice(span.start.offset ?? span.start, span.end.offset ?? span.end);
  const expressionOf = (ast) => ({
    expression: html.slice(ast.sourceSpan.start, ast.sourceSpan.end).trim(),
    names: namesOf(ast),
  });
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
    if (node instanceof TmplAstElement && node.name === 'studio-field' && repeated)
      return text([
        '',
        {
          expression: `studioRow.${node.attributes.find(({ name }) => name === 'name')?.value}`,
          names: new Set(['studioRow']),
        },
        '',
      ]);
    if (node instanceof TmplAstElement) {
      const attributes = [
        ...node.attributes.map((one) => ({ name: one.name, source: textAt(one.sourceSpan), value: one.value })),
        ...[...node.inputs, ...node.outputs].map((one) => {
          const source = textAt(one.sourceSpan);

          return {
            name: /^[^=]+/u.exec(source)[0].trim(),
            source,
            value: {
              ...expressionOf(one.value ?? one.handler),
              expression: /=\s*(["'])([\s\S]*)\1\s*$/u.exec(source)?.[2] ?? '',
            },
            event: !one.value,
          };
        }),
        ...node.references.map((one) => ({ name: `#${one.name}`, source: textAt(one.sourceSpan), value: '' })),
      ].filter(({ source }) => source);
      const classes = classesOf(node.attributes.find(({ name }) => name === 'class')?.value);
      const element = {
        ...base,
        kind: 'element',
        tag: node.name.replace(/^:\w+:/u, ''),
        attributes,
        classes,
        own: classes,
        isHost: isSdkHost(node),
        isSection: node.attributes.some(({ name }) => name === 'data-section'),
        isVoid: !node.endSourceSpan || VOID_TAGS.has(node.name),
        at: node.startSourceSpan.start.offset + 1 + node.name.replace(/^:\w+:/u, '').length,
      };
      element.children = childrenOf(node.children, element, repeated || node.name === 'studio-repeat');

      return element;
    }
    const block = { ...base, kind: 'block', source: textAt(node.sourceSpan) };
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
    block.shape = block.branches
      ? `${block.loop ? 'for' : 'if'} ${block.branches.map(({ test }) => Boolean(test))}`
      : block.source;
    block.children =
      block.branches?.flatMap(({ children }) => children) ?? childrenOf(node.children ?? [], block, repeated);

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
const isInside = (node, outer) => {
  for (let up = node.parent; up; up = up.parent) if (up === outer) return true;

  return false;
};
const isInLoopOf = (node, outer) => {
  for (let up = node.parent; up && up !== outer; up = up.parent) if (up.loop) return true;

  return false;
};
/** `splitSectionsOf` leaves a section inside a `studio-*` element as markup, so no component can stand there. */
const isInStudio = ({ parent }) => Boolean(parent && (parent.tag?.startsWith('studio-') || isInStudio(parent)));
const pathOf = (node) => {
  let up = node.parent;
  let path = node.tag;
  while (up && (up.kind !== 'element' || !up.own[0])) {
    if (up.kind === 'element') path = `${up.tag}>${path}`;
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
      level.filter((node) => node.kind === 'element' && leavesOf(node) > 1),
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
  const varying = [...kinds].filter((kind) => {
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

/** Writes the one template of `places` into `out`; what differs between them, or reads a name from outside, becomes a slot. */
const mergerOf = (count, prefix, isRow = false) => {
  const slots = [];
  const inner = new Set();
  const declare = (all) =>
    walk(all, ({ branches = [] }) => branches.forEach(({ names }) => names.forEach((name) => inner.add(name))));
  const slotOf = (values, hint, scope, type = 'text') => {
    if (values.some((value) => namesIn(value).some((name) => name !== '$event' && scope.has(name))))
      throw new Refused('an expression that reads inner and outer names');
    const key = JSON.stringify([type, values]);
    const known = slots.find((slot) => slot.key === key);
    if (known) return known;
    if (isRow && values.some((value) => value?.event)) throw new Refused('an event in a row');
    let name = inputNameOf(hint);
    const base = FREE_NAMES[name] ?? (RESERVED.has(name) || HTML_ATTRIBUTES.has(name) ? `${name}wert` : name);
    name = base;
    for (let number = 2; inner.has(name) || slots.some((slot) => slot.name === name); number++)
      name = `${base}${number}`;
    const slot = { key, name, values, type, read: isRow ? `eintrag.${name}` : `${name}()` };
    slots.push(slot);

    return slot;
  };
  const spread = (at, values) => {
    const all = new Array(count).fill(undefined);
    at.forEach((place, index) => (all[place] = values[index]));

    return all;
  };
  const same = (values) => values.every((value) => JSON.stringify(value) === JSON.stringify(values[0]));
  const isOwn = (value, scope) =>
    isStatic(value) ||
    value === undefined ||
    typeof value === 'boolean' ||
    ((value.names || namesIn(value).length > 0) && namesIn(value).every((name) => scope.has(name)));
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
  /** The head of a block: as written where all of it is known inside, else an input. */
  const headOf = (values, at, scope, fallback) => {
    if (same(values) && isOwn(values[0], scope)) return values[0].expression;

    return slotOf(spread(at, values), lastNameOf(values[0].expression) ?? fallback, scope, 'value').read;
  };
  const blockOf = (all, at, scope, owner) => {
    const [{ loop, branches }] = all;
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
  const lists = (all, at, scope, owner) =>
    columnsOf(all.length > 1 ? withRuns(all) : all)
      .map((column) => {
        const present = column.flatMap((node, index) => (node ? [index] : []));
        const from = slots.length;
        const text = nodes(
          present.map((index) => column[index]),
          present.map((index) => at[index]),
          scope,
          owner,
        );
        if (present.length === column.length || column.find(Boolean).kind === 'run') return text;
        const flag =
          slots
            .slice(from)
            .find(
              (slot) =>
                slot.type === 'text' &&
                present.every((index) => isStatic(slot.values[at[index]]) && slot.values[at[index]]),
            ) ?? slotOf(spread(at, column.map(Boolean)), `mit${hintOf(column.find(Boolean), 'zusatz')}`, scope, 'flag');

        return `@if (${flag.read}) {${text}}`;
      })
      .join('');
  const nodes = (all, at, scope, owner) => {
    const [first] = all;
    if (first.kind === 'run') {
      const items = all.flatMap((run) => run.items);
      const rows = mergerOf(items.length, prefix, true);
      const text = rows.merge(items);
      let used = 0;
      const values = all.map((run) => ({ rows: run.items.map(() => ({ ...rows.recordOf(used++) })) }));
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
    if (first.tag === 'studio-repeat') throw new Refused('a repeat inside a component');
    const names = [...new Set(all.flatMap(({ attributes }) => attributes.map(({ name }) => name)))];
    const attributes = names.map((name) => {
      const given = all.map((node) => node.attributes.find((one) => one.name === name));
      const values = given.map((one) => one?.value);
      if (
        same(values.map((value) => (value?.expression === undefined ? value : plain(value)))) &&
        isOwn(values[0], scope) &&
        !(isStudio && name === 'field')
      )
        return ` ${given[0].source}`;
      const studioInput = STUDIO_INPUTS[first.tag]?.[name];
      if (studioInput && values.every((value) => value && isStatic(value))) {
        return ` [${name}]="${slotOf(spread(at, values), studioInput, scope, 'studio').read}"`;
      }
      const isEvent = given.every((one) => one?.event);
      if (!isEvent && (isStudio || name.startsWith('#') || first.isHost)) throw new Refused(`${first.tag} ${name}`);
      const bound = values.some((value) => value && !isStatic(value));
      if (bound && values.some((value) => isStatic(value) || !value))
        throw new Refused(`${name} bound in one place only`);
      if (bound) {
        const event = given[0].event;
        const pipe = /\|\s*assetUrl\s*$/u;
        const isAsset = values.every((value) => pipe.test(value.expression));
        const own = values.map((value) => ({
          expression: isAsset ? value.expression.replace(pipe, '').trim() : value.expression,
          names: value.names,
          ...(event ? { event } : {}),
        }));
        const slot = slotOf(
          spread(at, own),
          event ? `bei${name}` : (/([\w$]+)$/u.exec(own[0].expression)?.[1] ?? name),
          scope,
          event ? 'event' : 'value',
        );

        return event
          ? ` ${name}="${slot.name}.emit($event)"`
          : ` ${name}="${slot.read}${isAsset ? ' | assetUrl' : ''}"`;
      }
      if (name === 'class') {
        const lists = values.map(classesOf);
        const shared = lists[0].filter((one) => lists.every((list) => list.includes(one)));
        const rest = lists.map((list) => list.filter((one) => !shared.includes(one)).join(' '));

        return ` class="${[...shared, `{{ ${slotOf(spread(at, rest), 'art', scope, 'class').read} }}`].join(' ')}"`;
      }
      const isFile = name === 'src' && values.every((value) => value?.startsWith('assets/'));
      const property = PROPERTIES.has(name) && values.every(isStatic) ? name : `attr.${name}`;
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
        if (same(values) && isOwn(values[0], scope)) return attributeOf(name, values[0]);
        const { type } = first.component.slots.find((slot) => slot.name === name);
        const slot = slotOf(spread(at, values), name, scope, type);

        return type === 'event' ? ` (${name})="${slot.name}.emit($event)"` : ` [${name}]="${slot.read}"`;
      });

      return `<${first.tag} studio-component-${first.component.id}${attributes.join('')}${inputs.join('')}></${first.tag}>`;
    }
    const open = `<${first.tag}${attributes.join('')}>`;

    return first.isVoid && !first.children.length
      ? open
      : `${open}${lists(
          all.map(({ children }) => children),
          at,
          scope,
          first,
        )}</${first.tag}>`;
  };
  const range = (all) => all.map((_, index) => index);

  return {
    slots,
    merge: (all) => {
      declare(all);

      return nodes(all, range(all), new Set(['$event']), null);
    },
    mergeInside: (all) => {
      declare(all);

      return lists(
        all.map(({ children }) => children),
        range(all),
        new Set(['$event']),
        all[0],
      );
    },
    recordOf: (index) => Object.fromEntries(slots.map((slot) => [slot.name, slot.values[index]])),
  };
};

const hasInside = (node, matches) => {
  let found = false;
  walk(node.children ?? [], (child) => (found ||= Boolean(matches(child))));

  return found;
};
const isPicture = ({ tag }) => PICTURES.has(tag);
/** The element that a chain of tags around one child ends in. */
const coreOf = (node) =>
  node.children?.length === 1 && node.children[0].kind === 'element' ? coreOf(node.children[0]) : node;
/** One link, button or image with nothing else to it is no component, whatever tags stand around it. */
const isSingle = (node) => {
  const isControl = ['a', 'button', 'label'].includes(node.tag) || ['a', 'button', 'label'].includes(coreOf(node).tag);
  if (isControl && leavesOf(node) < 3) return !hasInside(node, isPicture);
  let pictures = 0;
  walk(node.children, (child) => (pictures += isPicture(child) ? 1 : 0));

  return pictures === 1 && !hasInside(node, (child) => child.kind !== 'element' || (child.isHost && !isPicture(child)));
};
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
  !node.tag.includes('-') &&
  !node.attributes.some(({ name }) => name.startsWith('studio-') || name.startsWith('#')) &&
  !hasInside(node, ({ isSection }) => isSection);
const isHeading = ({ tag }) => /^h[1-6]$/u.test(tag ?? '');
/**
 * The areas of the sections with their own job, each as a group of one: a `nav` with two or more links, and the blocks of
 * a section that has two or more of them and no heading over them, which would make them one topic. Blocks built alike are
 * left out: each would be a copy.
 */
const areasOf = (tree) => {
  const areas = [];
  walk(tree, (section) => {
    if (!section.isSection || isInStudio(section)) return;
    const blocks = coreOf(section).children.filter((node) => node.kind === 'element' && !node.component);
    const isNav = (node) => node.tag === 'nav' && leavesOf(node) > 1 && hasInside(node, ({ tag }) => tag === 'a');
    const isBlock = (node) =>
      leavesOf(node) >= 3 && !['p', 'svg', 'a', 'button', 'label'].includes(node.tag) && !isHeading(node);
    const large = blocks.filter((node) => canBeComponent(node) && isBlock(node));
    const isTopic = coreOf(section).children.some(
      (node, index) =>
        (!large.includes(node) || (!index && leavesOf(node) <= HEAD_LEAVES)) &&
        (isHeading(node) || hasInside(node, isHeading)),
    );
    for (const node of blocks)
      if (canBeComponent(node) && (isNav(node) || (!isTopic && large.length > 1 && large.includes(node))))
        areas.push({ key: keyOf(node), places: [node] });
  });

  return areas.filter(
    ({ key, places: [node] }) =>
      !areas.some(({ key: other, places: [one] }) => one !== node && other === key && isAlike(one, node)),
  );
};

/** The places that are built alike, as groups of two or more (a row of a repeat counts as more than one). */
const groupsOf = (tree, same, refused) => {
  const joined = new Map(same.map(([from, to]) => [to, from]));
  const byKey = new Map();
  walk(tree, (node) => {
    if (!canBeComponent(node) || ['option', 'svg', 'path', 'source'].includes(node.tag)) return;
    if (leavesOf(node) < 2 || isSingle(node)) return;
    const key = joined.get(keyOf(node)) ?? keyOf(node);
    if (isInStudio(node)) {
      const reason = 'a place inside a studio element';
      if (!refused.some((one) => one.key === key && one.reason === reason)) refused.push({ key, reason });

      return;
    }
    const clusters = byKey.get(key) ?? byKey.set(key, []).get(key);
    const cluster = clusters.find(([seed]) => seed.tag === node.tag && !isInside(node, seed) && isAlike(seed, node));
    if (cluster) cluster.push(node);
    else clusters.push([node]);
  });
  let groups = [...byKey].flatMap(([key, clusters]) =>
    clusters.filter((places) => places.length > 1 || places[0].repeated).map((places) => ({ key, places })),
  );
  const onlyChild = ({ places }, inner) =>
    places.every((node) => !node.own.length && node.children.length === 1 && inner.places.includes(node.children[0]));
  groups = groups.filter((group) => !groups.some((other) => other !== group && onlyChild(group, other)));
  groups = groups.filter((group) => !isWholeSection(group));
  // A piece that stands once in each place of another group repeats only because that one does.
  const isPiece = (group) =>
    groups.some((other) => {
      if (other === group) return false;
      const outers = group.places.map((node) =>
        other.places.find((outer) => isInside(node, outer) && !isInLoopOf(node, outer)),
      );

      return outers.every(Boolean) && new Set(outers).size === outers.length;
    });
  groups = groups.filter((group) => !isPiece(group));
  // A tag around nothing but rows of one component is a list, not a component.
  const isList = ({ places }) =>
    places.every(
      ({ children }) =>
        children.length > 0 &&
        groups.some((other) =>
          children.every(
            (child) =>
              other.places.includes(child) ||
              other.places.includes(coreOf(child)) ||
              (child.kind === 'block' &&
                (child.branches?.[0] ?? child).children.every((row) => other.places.includes(row))),
          ),
        ),
    );

  return groups.filter((group) => !isList(group));
};

const depthOf = (node) => (node.parent ? depthOf(node.parent) + 1 : 0);

const rulesOf = (css) => {
  const found = [];
  const visit = (node, chain) => {
    if (node.type === 'comment') return;
    if (node.type === 'atrule' && node.nodes && !/keyframes$|^font-face$/iu.test(node.name))
      return node.nodes.forEach((child) => visit(child, [...chain, `@${node.name} ${node.params}`]));
    const body = node.type === 'rule' ? node.nodes.map(String).join(';').replace(/\s+/gu, ' ') : String(node);
    for (const selector of node.type === 'rule' ? node.selectors : [null])
      found.push({ chain, selector, body, key: JSON.stringify([chain, selector, body]) });
  };
  postcss.parse(css).nodes.forEach((node) => visit(node, []));

  return found;
};

/** One stylesheet out of those of several places, each one's rules in its own order. */
export const joinedCssOf = (sheets) => {
  const all = [];
  for (const sheet of sheets) {
    let at = 0;
    for (const rule of rulesOf(sheet)) {
      const known = all.findIndex(({ key }, index) => index >= at && key === rule.key);
      if (known < 0) all.splice(at++, 0, rule);
      else at = known + 1;
    }
  }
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

const TYPES = {
  flag: 'input(false)',
  rows: 'input<Record<string, unknown>[]>([])',
  value: 'input<unknown>()',
  attribute: 'input<string>()',
  event: 'output<unknown>()',
};
const sourceTextOf = (slots) =>
  `export class Baustein {\n${slots.map(({ name, type }) => `  public readonly ${name} = ${TYPES[type] ?? "input<unknown>('')"};\n`).join('')}}\n`;

/**
 * Cuts a free page into its sections (`splitSectionsOf`) and makes every structure that stands on it at least twice, and every area
 * of a section with its own job, one component: `components` hold `{ id, key, name, tag, uses, html, css, source }`, what differs between the places is an
 * input. `agent` is `{ names: { <key>: name }, same: [[key, key]] }`; what does not fit in it is ignored. `refused` names
 * the structures that stay copied, with the reason. `source`, `uncut` and `reasons` are those of `splitSectionsOf`.
 */
export function splitComponentsOf(page, options = {}) {
  const banned = new Map();
  for (;;) {
    const { split, unplaced } = cutOf(page, options, banned);
    if (!unplaced.size) return split;
    for (const [at, reason] of unplaced) banned.set(at, reason);
  }
}

/** One try: `unplaced` holds, by the offset of their tag, the places that cannot take a component, with the reason. */
function cutOf({ html, css, source }, { agent = {}, taken = [], ...options }, banned) {
  const tree = treeOf(html);
  nameByOwnClasses(tree);
  const keys = new Set();
  walk(tree, (node) => node.kind === 'element' && keys.add(keyOf(node)));
  const same = (Array.isArray(agent?.same) ? agent.same : []).filter(
    (pair) => Array.isArray(pair) && pair.length === 2 && pair[0] !== pair[1] && pair.every((key) => keys.has(key)),
  );
  const refused = [];
  const kept = [];
  const ids = new Set(taken);
  const firsts = [];
  walk(tree, (node) => node.own?.[0] && firsts.push(node.own[0]));
  const lead = /^[a-z0-9]+-/u.exec(firsts[0] ?? '')?.[0] ?? '';
  const shared = lead && firsts.filter((name) => name.startsWith(lead)).length > firsts.length * 0.8 ? lead : '';
  const depth = ({ places }) => Math.max(...places.map(depthOf));
  const build = (group) => {
    const { key, places } = group;
    const barred = places.find(({ at }) => banned.has(at));
    if (barred) {
      refused.push({ key, reason: banned.get(barred.at) });

      return;
    }
    const [first] = /[\w-]+(?=>[^>]*$)|[\w-]+$/u.exec(key.replace(/^.*\./u, '')) ?? ['teil'];
    const own = places[0].own[0] ?? first;
    const given = agent?.names?.[key];
    const base =
      (typeof given === 'string' && given.trim()) ||
      own
        .slice(own.startsWith(shared) ? shared.length : 0)
        .replace(/[-_]+/gu, ' ')
        .trim();
    const name = base[0].toUpperCase() + base.slice(1);
    let id = wordOf(name) || 'teil';
    for (let number = 2; ids.has(id); number++) id = `${wordOf(name) || 'teil'}-${number}`;
    const merger = mergerOf(places.length, own);
    try {
      const markup = merger.mergeInside(places);
      ids.add(id);
      const component = {
        id,
        key,
        name,
        tag: places[0].tag,
        uses: places.length,
        html: markup,
        source: sourceTextOf(merger.slots),
        slots: merger.slots,
      };
      places.forEach((node, index) => (node.component = { id, slots: merger.slots, inputs: merger.recordOf(index) }));
      kept.push({ ...component, places });
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      refused.push({ key, reason: error.message });
    }
  };
  groupsOf(tree, same, refused)
    .sort((a, b) => depth(b) - depth(a))
    .forEach(build);
  // A block refused as one of several places would come back here as a copy per place.
  const copied = new Set(refused.map(({ key }) => key));
  areasOf(tree)
    .filter(({ key }) => !copied.has(key))
    .forEach(build);
  const marks = kept.flatMap(({ places }) => places).sort((a, b) => a.at - b.at);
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
  const hosts = ['[data-section]', ...kept.map(({ id }) => `[studio-component-${id}]`)].join(', ');
  const styled = (text) => text.replaceAll(':where([data-section])', `:where(${hosts})`);
  const placed = (text) =>
    marks.reduce((out, { component }, index) => {
      const id = `${PLACE}${index}`;
      const inputs = Object.entries(component.inputs)
        .map(([name, value]) => attributeOf(name, value))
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
      css: joinedCssOf(places.map((node) => styled(sheets.get(`${PLACE}${marks.indexOf(node)}`)))),
    })),
    refused,
    uncut: split.uncut,
    reasons: split.reasons,
  };

  return { split: result, unplaced };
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
  for (const { id, name, tag, html, css, source: code } of split.components) {
    files[`components/${id}/${id}.json`] = JSON.stringify({ name, tag });
    files[`components/${id}/${id}.html`] = html;
    files[`components/${id}/${id}.css`] = css;
    files[`components/${id}/${id}.component.ts`] = code;
  }

  return {
    files,
    components: split.components,
    refused: split.refused,
    uncut: split.uncut,
    reasons: split.reasons,
    crossing: split.elements.filter(({ crossing }) => crossing.length).map(({ id }) => id),
  };
}
