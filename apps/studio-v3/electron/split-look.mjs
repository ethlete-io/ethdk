import { componentTypesOf } from './component-types.mjs';
import postcss from 'postcss';
import { emitIn, handlerAroundOf, outerPartsOf } from './split-mixed.mjs';
import { classesOf, hasInside, isStatic, refsIn, treeOf, walk } from './split-tree.mjs';
import {
  attributeOf,
  chosenClasses,
  givenOf,
  isSet,
  namesIn,
  sdkDefaultOf,
  sdkInputOf,
  sourceOf,
} from './split-merge.mjs';

export const rulesOf = (css) => {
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
 * Reads places against the template of a known component: `matchOf(nodes, children, env)` returns the env of the first fit, where
 * `values` holds what each slot takes and `used` the places inside it that stay components, or null when anything is left over.
 */
export const matcherOf = (slots, slotsById, isRow = false) => {
  const types = new Map(slots.map(({ name, type }) => [name, type]));
  const read = ({ expression, isTwoWay }) => {
    const [, row, name, call] = /^(eintrag\.)?([\w$]+)(\(\))?$/u.exec(expression) ?? [];

    if (isTwoWay) return !row && !call && types.get(name) === 'model' ? name : undefined;

    return isRow ? (row && !call ? name : undefined) : !row && call && types.has(name) ? name : undefined;
  };
  const bind = (env, name, value, scope) => {
    if (!env || namesIn(value).some((one) => one !== '$event' && scope.has(one))) return null;
    if (env.values.has(name)) return JSON.stringify(env.values.get(name)) === JSON.stringify(value) ? env : null;

    return { ...env, values: new Map(env.values).set(name, value) };
  };
  const plain = ({ expression, names, event, isTwoWay }) => ({
    expression,
    names,
    ...(event ? { event } : {}),
    ...(isTwoWay ? { isTwoWay } : {}),
  });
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
  const attribute = (known, place, scope, env, { defaults, staticAttributes } = {}) => {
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
    if (value.textAround) {
      const { strings, parts } = value.textAround;
      const given = place?.value?.textAround;
      if (JSON.stringify(given?.strings) !== JSON.stringify(strings)) return null;

      return parts.reduce((now, part, index) => head(part, given.parts[index], scope, now), env);
    }
    const pipe = /\s*\|\s*assetUrl\s*$/u;
    const isAsset = pipe.test(value.expression);
    const slot = read({ expression: value.expression.replace(pipe, '') });
    if (!slot) return place?.value?.expression ? mixed(value, place.value, scope, env) : null;
    const input = !place && sdkInputOf({ defaults }, known);
    if (input && defaults.get(input) !== undefined) return bind(env, slot, sdkDefaultOf({ defaults }, input), scope);
    if (!place) return name.startsWith('[attr.') ? bind(env, slot, undefined, scope) : null;
    if (isStatic(place.value)) {
      if (staticAttributes?.has(place.name.toLowerCase())) return null;
      if (/\bsrc\b/u.test(name) && place.value.startsWith('assets/') !== isAsset) return null;

      return bind(env, slot, place.value, scope);
    }
    if (place.name !== name || pipe.test(place.value.expression) !== isAsset) return null;

    return bind(env, slot, { ...plain(place.value), expression: place.value.expression.replace(pipe, '') }, scope);
  };
  const attributesOf = (known, place, scope, env, host) => {
    const rest = new Set(place);
    const bare = (name) => name.replace(/^\[(?:attr\.)?|\]$/gu, '');
    let now = env;
    for (const one of known) {
      const own =
        place.find(({ name }) => name === one.name) ??
        (one.name.startsWith('[') ? place.find(({ name }) => name === bare(one.name)) : undefined);
      now &&= attribute(one, own, scope, now, host);
      rest.delete(own);
    }

    return rest.size ? null : now;
  };
  const hosted = (known, id, place, scope, env) => {
    if (place.component?.id !== id) return null;
    const inputs = new Set((slotsById.get(id) ?? []).map(({ name }) => name));
    const bare = (name) => name.replace(/^(?:\[\(|[[(])|(?:\)\]|[\])])$/gu, '');
    const given = known.attributes.filter(({ name }) => inputs.has(bare(name)));
    const others = known.attributes.filter((one) => !given.includes(one) && one.name !== `studio-component-${id}`);
    let now = attributesOf(others, place.attributes, scope, env, place);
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
    if (known.drawings && place.isDrawing) {
      const slot = read(known.subject);

      return (
        slot &&
        known.drawings.reduce(
          (found, one) => found || node(one.node, place, scope, env, (now) => then(bind(now, slot, one.name, scope))),
          null,
        )
      );
    }
    if (known.kind !== place.kind) return null;
    if (known.kind === 'text') return then(text(known.parts, place.parts, scope, env));
    if (known.kind === 'block') return block(known, place, scope, env, next);
    if (known.tag !== place.tag) return null;
    const id = known.attributes.map(({ name }) => /^studio-component-(.+)$/u.exec(name)?.[1]).find(Boolean);
    if (id) return then(hosted(known, id, place, scope, env));
    const now = attributesOf(known.attributes, place.attributes, scope, env, place);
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

export const withoutHosts = (css) =>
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
export const hasOwnLook = (place, rules) => {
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
export const hasLookOf = (known, css, place) => {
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
export const factsOfKnown = ({ place, css }, componentsById, more) => {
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
/** Whether the tag of a place may have all of `names`: a class bound as a whole can be any. */
export const tagMayCarry = (node, names) => {
  const { classes } = factsOf({ ...node, parent: null, children: [] });
  const isOpen = node.attributes.some(
    ({ name, value, classState }) =>
      /^\[?(?:class|classname|ngclass)\]?$/iu.test(name) && !isStatic(value) && !classState,
  );

  return isOpen || names.every((name) => classes.has(name));
};
/** The classes that `selector` surely asks of the host itself. */
const hostClassesOf = (selector) => classNamesIn(/^[^(]*:host\(([^(),]*)\)/u.exec(selector)?.[1] ?? '');
/** The first rule that `sheets` bring and that may change a place the known component has already; `mayCarry(names)` tells whether one of those may have all these classes on its tag. */
export const foreignRuleOf = (known, sheets, facts, mayCarry) => {
  const own = rulesOf(known);
  const old = new Set(own);
  const named = new Set(own.filter(({ selector }) => selector === null).map(({ body }) => /^[^{]*/u.exec(body)[0]));

  return joinedRulesOf([own, ...sheets.map(rulesOf)]).find((rule) => {
    if (old.has(rule)) return false;
    if (rule.selector === null) return named.has(/^[^{]*/u.exec(rule.body)[0]);

    if (!rule.body.trim() || !canApply(innerSelectorOf(rule.selector), facts)) return false;
    const names = hostClassesOf(rule.selector);

    return !names.length || mayCarry(names);
  });
};

const inputTextOf = ({ type, default: own }, { type: is, isText }) => {
  if (type === 'event') return `output<${is}>()`;
  const isUnset = own === undefined || own === false || own === '';
  if (type === 'model') return `model<${is}>(${isUnset ? '' : sourceOf(own)})`;
  if (type === 'flag') return isUnset ? 'input(false)' : `input<boolean>(${sourceOf(own)})`;
  if (!isUnset) return `input<${is}>(${sourceOf(own)})`;
  if (type === 'rows') return `input<${is}>([])`;

  return isText ? "input('')" : `input<${is}>()`;
};
export const sourceTextOf = (component, componentOf) => {
  const types = componentTypesOf(component, componentOf);
  for (const slot of component.slots) {
    const { options } = types.get(slot.name);
    if (options) slot.options = options;
  }

  return `export class Baustein {\n${component.slots.map((slot) => `  public readonly ${slot.name} = ${inputTextOf(slot, types.get(slot.name))};\n`).join('')}}\n`;
};
export const slotTextOf = ({ name, type, default: own, options }) => ({
  name,
  type,
  ...(own === undefined ? {} : { default: own }),
  ...(options ? { options } : {}),
});

/**
 * The slots that the class of a component declares, with `old` ones where the name stays: the reverse of `sourceTextOf`.
 * `declared` are `{ name, isOutput, isModel, type, value }`, `value` the literal an input has by itself.
 */
export const slotsOfClass = (declared, old) =>
  declared.map(({ name, isOutput, isModel, type: typeText, value }) => {
    const before = old.find((slot) => slot.name === name);
    const isEmpty = value === undefined || value === false || value === '' || (Array.isArray(value) && !value.length);
    const type = isOutput
      ? 'event'
      : isModel
        ? 'model'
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
