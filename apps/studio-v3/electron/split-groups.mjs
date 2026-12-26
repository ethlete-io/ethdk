import { commonCoreOf } from './split-core.mjs';
import {
  Refused,
  VOID_TAGS,
  columnsOf,
  hasInside,
  isAlike,
  isInLoopOf,
  isInside,
  isLink,
  keyOf,
  leavesOf,
  treeOf,
  walk,
  withRuns,
} from './split-tree.mjs';
import { affectsClasses, isBuiltAs, knownPlaceOf, oneLook, sourceOf } from './split-merge.mjs';
import { hasOwnLook, matcherOf } from './split-look.mjs';

const SECTION_SHARE = 0.8;
const INLINE_TEXT_TAGS = new Set(
  'abbr b bdi bdo cite code del em i ins kbd mark q s samp small span strong sub sup time u var'.split(' '),
);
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
  !(node.mark ? node.holdsContent : node.isHost) &&
  !node.isForeign &&
  !node.tag.includes('-') &&
  !node.attributes.some(({ name }) => name.startsWith('studio-') || name.startsWith('#')) &&
  !hasInside(node, ({ isSection }) => isSection);

const isControl = (node) => node.tag === 'button' || isLink(node);
const isIcon = ({ tag }) => tag === 'svg' || Boolean(tag?.endsWith('-icon'));

const renderedPiecesOf = (node, root = true) => {
  if (node.kind === 'text') return ['inline'];
  if (!root && isLink(node)) return ['link'];
  if (
    (!root && node.tag === 'button') ||
    (root ? node.holdsContent : node.isHost) ||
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
 * A control with nothing but a label is one only where it repeats, and two bare texts only where they repeat in an element that
 * paints a box of its own.
 */
const hasComponentSize = (node, repeats, paintsBox) => {
  const core = coreOf(node);
  if (core !== node && isControl(core)) return hasComponentSize(core, repeats, paintsBox);
  const pieces = renderedPiecesOf(node);
  if (pieces.length > 2 || (pieces.length === 2 && pieces.some((piece) => piece !== 'inline'))) return true;
  if (!repeats) return false;

  return isControl(node) || (pieces.length === 2 && paintsBox(node.at));
};

/** Whether `node` draws nothing but SDK parts: a part's label and icon belong to it, any other markup in it is the page's own. */
const holdsOnlySdkParts = (node, isInPart = false) => {
  if (node.kind === 'text' || node.isForeign) return isInPart;
  if (node.isSdkPart) return node.children.every((child) => holdsOnlySdkParts(child, true));
  if (node.kind === 'element' && !node.isTemplate) {
    if (!node.children.length || isControl(node) || (isInPart && !INLINE_TEXT_TAGS.has(node.tag))) return false;
  }

  return node.children.every((child) => holdsOnlySdkParts(child, isInPart));
};

/** Whether what every place draws is of component size by itself: else a joined component would be flags and lists only. */
export const hasCommonCore = (places, paintsBox) => {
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

const onlyPieceOf = ({ places }, other) => {
  const outers = places.map((node) => other.places.find((outer) => isInside(node, outer) && !isInLoopOf(node, outer)));

  return outers.every(Boolean) && new Set(outers).size === outers.length;
};

export const sharedKey = (places) =>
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
 * What has no mark is one when it is built and styled alike at least twice (a row of a repeat counts as more than one) and draws
 * more than SDK parts.
 * `reused` are the groups of the known components: they are no groups again, nor is anything inside them. `claimed` are the
 * places that widen one.
 */
export const groupsOf = (
  tree,
  rules,
  joined,
  refused,
  reused,
  claimed,
  { isMarkedBarred, isSharedBarred },
  paintsBox,
) => {
  const isReused = (node) => Boolean(node && (node.component || isReused(node.parent)));
  const marked = [];
  const nodes = [];
  walk(tree, (node) => {
    if (claimed.has(node) || isReused(node)) return;
    if (!canBeComponent(node)) {
      if (node.mark)
        refused.push({
          key: keyOf(node),
          mark: node.mark,
          reason: `${node.mark}: a component cannot stand on this tag`,
        });

      return;
    }
    if (!node.mark && !node.isMarkedOnly) return void nodes.push(node);
    const group = marked.find(
      ({ key, name, places }) =>
        name === node.mark &&
        (name || key === keyOf(node)) &&
        places[0].tag === node.tag &&
        !places.some((one) => isInside(node, one)),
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
      if (node.mark)
        refused.push({ key: keyOf(node), mark: node.mark, reason: `${node.mark}: a component is too small` });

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

  return [
    ...sized,
    ...sharedGroupsOf(inside, own, sized, reused, isSharedBarred).filter(
      ({ places }) => !places.every((node) => holdsOnlySdkParts(node)),
    ),
  ];
};

/**
 * Whether a place can be the known component `one`. A single piece is like any other of its tag, so its build tells nothing:
 * the mark of the agent makes it one, or its key where the component stood in the markup this page replaces.
 */
export const canBeKnown = (node, one, joined) =>
  leavesOf(node) > 1 ||
  (node.mark
    ? node.mark === one.name
    : Boolean(one.isReplaced) && (joined.get(keyOf(node)) ?? keyOf(node)) === one.key);

/**
 * The places that a page split at once would have put into one group with a known component, each with the first one that fits. A
 * known component with `isReplaced` that no place takes this way also takes the first one built like it, whatever its class.
 */
export const widerOf = (tree, known, joined, isBarred) => {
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
export const depth = ({ places }) => Math.max(...places.map(depthOf));

/**
 * Gives each place that a known component renders as it is that component, the deepest first, and returns them as groups. `isBarred`
 * tells a place from a component it cannot take. Of several that fit, the one that leaves the fewest inputs unset is taken.
 */
export const reuseOf = (tree, known, isBarred) => {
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
