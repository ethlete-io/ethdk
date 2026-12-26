import { flaggedOf, packedSplitOf } from './named-states.mjs';
import { PLACE, splitSectionsOf } from './split-page.mjs';
import { boxPaintOf } from './tailwind-css.mjs';
import {
  Refused,
  isInside,
  keyOf,
  leavesOf,
  matchedOf,
  nameByOwnClasses,
  nameElements,
  treeOf,
  walk,
} from './split-tree.mjs';
import { givenOf, holdsSymbol, keptNamesOf, knownPlaceOf, mergerOf, oneLook, wordOf } from './split-merge.mjs';
import {
  factsOfKnown,
  foreignRuleOf,
  hasLookOf,
  joinedCssOf,
  rulesOf,
  slotTextOf,
  sourceTextOf,
  tagMayCarry,
  withoutHosts,
} from './split-look.mjs';
import { canBeKnown, depth, groupsOf, hasCommonCore, reuseOf, sharedKey, widerOf } from './split-groups.mjs';
import { placingTestOf, taggedOf, withHostLooksOf } from './split-host-look.mjs';
import { isTagName } from './tag-name.mjs';

export { pickedKnownOf } from './split-merge.mjs';
export { joinedCssOf, slotsOfClass } from './split-look.mjs';

/** Of the smaller of two components that an agent calls one, the share that has to stand in the other too. */
const ONE_THING = 0.5;

const COMPONENT_KEY = /^components\//u;
const PLACE_MARK = new RegExp(`^\\[studio-element-${PLACE}(\\d+)\\]$`, 'u');

/**
 * Cuts a free page into its sections (`splitSectionsOf`) and makes every structure that stands on it at least twice, and every area
 * of a section with its own job, one component: `components` hold `{ id, key, name, tag, uses, html, css, source, inputs, slots }`, what differs between the places is an
 * input. `agent` is `{ names: { <key>: name }, same: [[key, key]] }`; what does not fit in it is ignored. `refused` names
 * the structures that stay copied, with the reason and the `mark` of the agent if they have one. `known` are components that stand already, `{ id, tag, html, css, slots }` as `components`
 * returns them: a place that one of them renders as it is, look included, takes it, and `reused` counts those as `{ id, uses }`; `taken` are the offsets of the tags of all places that a known one takes; as an option it holds the ids and `takenNames` the shown names that the product uses already. A known
 * component with its `key` also takes the places that would be one component with it on a page split at once: `widened` holds it as
 * `components` would (its `classes`, those its places give it, tell which rules may touch them, its `elementClasses` are the names each element had on the pages), with its old inputs and new ones whose `default` in `slots` is what it shows today. `source`, `uncut` and `reasons` are those of `splitSectionsOf`.
 * A known one with `isReplaced` stood in the markup this page replaces: a place built like it is it, also under another class.
 * Of the places it stood at there, `replacedUses` are not placed again: as many changed places stay it, also when they draw less.
 * One with `mayCarry(names)` tells whether a place it has elsewhere may carry all these classes; without it any may.
 * With `isUnused` nothing else uses it: its changed places build it anew, and `widened` holds it with what they need alone.
 * `same` is an agent's word on which components are one thing, `[["components/<id>", "components/<id>"], ...]`: `joined` holds
 * the entries that became one component as `{ id, of }`, `unjoined` the others as `{ entry, reason }`.
 */
export function splitComponentsOf(page, { same, known: standing = [], ...more } = {}) {
  const known = flaggedOf(taggedOf(standing));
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
      if (!packed.unfit.length) return withHostLooksOf(packed.split, standing, placingTestOf(page));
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
export const isUnnamed = (name) => new RegExp(`^${UNNAMED}(?: \\d+)?$`, 'u').test(name) || isTagName(name);

/**
 * One try: `unplaced` holds, by the offset of their tag, the places that cannot take a component, with the reason, and `others`
 * the places that look unlike the known component they were given, as `[<offset> <id>, reason]`, with a `+` where they cannot widen it.
 */
function cutOf(
  { html, css, source, names: classNames, isUtility = () => false, utilityCssOf },
  { agent = {}, taken = [], takenNames = [], known = [], plan, isFinal, ...options },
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
  const names = new Set([...takenNames, ...[...known, ...planned.values()].map(({ name }) => name)]);
  const isFree = (name) => !names.has(name) && !ids.has(wordOf(name));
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
      refused.push({ key, ...(mark ? { mark } : {}), reason: banned.get(barred.at) });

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
    for (let number = 2; !before && said && !isFree(name); number++) name = `${said} ${number}`;
    let id = before?.id ?? (wordOf(isFinal && said ? name : written) || 'teil');
    for (let number = 2; !before && ids.has(id); number++)
      id = `${wordOf(isFinal && said ? name : written) || 'teil'}-${number}`;
    const merger = mergerOf(places.length, own);
    try {
      const markup = merger.mergeInside(places, { keepShape: group.isShared });
      ids.add(id);
      names.add(name);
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
      refused.push({ key, ...(mark ? { mark } : {}), reason: error.message });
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
      if (old.isUnused && !reused.some((one) => one.id === id)) {
        const own = places.filter(({ mark }) => mark);
        if (!own.length) own.push(places[0]);
        const apart = places.filter(
          (node) => !own.includes(node) && !(hasCommonCore([...own, node], paintsBox) && own.push(node)),
        );
        if (apart.length)
          return void failed.push(...apart.map(({ at }) => [`${at} ${id} +`, `not one with ${id}: nothing in common`]));

        return void rebuild(old, places);
      }
      const { place, types, names } = knownPlaceOf(old, current);
      const alike = [place, ...(reused.find((one) => one.id === id)?.places ?? [])];
      const stands = alike.length - 1;
      const takes = (node) => oneLook([...alike, node], { known: { types, names } }) && Boolean(alike.push(node));
      const unlikeOnes = places.filter(
        (node) => !node.mark && !(hasCommonCore([...alike, node], paintsBox) && takes(node)),
      );
      let usesLeft = (old.replacedUses ?? 0) - stands - (places.length - unlikeOnes.length);
      const other = unlikeOnes.filter((node) => {
        const isUse = usesLeft > 0 && takes(node);
        if (isUse) usesLeft--;

        return !isUse;
      });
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
  const split = splitSectionsOf({ html: marked, css, source, utilityCssOf }, { ...options, taken });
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
    const { mayCarry = () => true } = current.get(id);
    const here = reused.find((own) => own.id === id)?.places ?? [];
    const foreign = foreignRuleOf(
      old,
      sheetsOf,
      factsOfKnown(seed, current, before),
      (names) => here.some((node) => tagMayCarry(node, names)) || mayCarry(names),
    );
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
    ...(split.source ? { source: split.source } : {}),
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
  for (const { id, source: code } of split.looked) files[`components/${id}/${id}.component.ts`] = code;
  for (const { id, name, tag, html, css, source: code } of split.components) {
    files[`components/${id}/${id}.json`] = JSON.stringify({ name, tag });
    files[`components/${id}/${id}.html`] = html;
    files[`components/${id}/${id}.css`] = css;
    files[`components/${id}/${id}.component.ts`] = code;
  }

  return {
    files,
    ...(split.source ? { source: split.source } : {}),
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
