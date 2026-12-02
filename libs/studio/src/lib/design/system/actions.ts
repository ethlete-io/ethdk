import { DBLCLICK_PREFIX, OPENS_PREFIX, PART_NAME } from './action-grammar';

export const ACTION_INPUTS = ['click', 'Enter', 'Space', 'dblclick', 'ArrowRight', 'ArrowLeft', 'type'] as const;

export type ActionInput = (typeof ACTION_INPUTS)[number];

const SPACE_ONLY_ROLES = ['switch', 'checkbox', 'radio', 'input-checkbox', 'input-radio'];

const ARROW_ROLES = ['separator', 'slider', 'input-range'];

const TEXT_ENTRY_ROLES = ['combobox', 'textbox', 'input-text', 'input-search'];

/**
 * The inputs that press an element of `key`: a checkable control toggles on Space like a native checkbox, not on Enter;
 * a focusable separator or slider moves on the arrow keys and takes no press; a text-entry control that emits is typed into;
 * an option takes no Space, and its Enter goes to the element that controls its listbox.
 */
export const actionInputsOf = (key: string, action?: DeclaredAction | string | null): readonly ActionInput[] => {
  if (typeof action === 'object' && action?.gesture === 'dblclick') return ['dblclick'];

  const role = key.slice(0, key.indexOf(' '));

  if (ARROW_ROLES.includes(role)) return ['ArrowRight', 'ArrowLeft'];

  if (typeof action === 'object' && action?.kind === 'emit' && TEXT_ENTRY_ROLES.includes(role)) return ['type'];

  if (role === 'option') return ['click', 'Enter'];

  return SPACE_ONLY_ROLES.includes(role) ? ['click', 'Space'] : ['click', 'Enter', 'Space'];
};

/** What a design declares an interactive element does: reach a state of the part, fire one of its outputs, or open another part. */
export type DeclaredAction = (
  { kind: 'state'; state: string } | { kind: 'emit'; output: string } | { kind: 'opens'; part: string }
) & {
  gesture?: 'dblclick';
};

const isPageWideAction = (bare: string) => bare.startsWith('emit:') || bare.startsWith(OPENS_PREFIX);

/** The interactive elements the action check presses, in a design picture and in the app. */
export const INTERACTIVE_SELECTOR = [
  'button',
  'a[href]',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  ...[
    'button',
    'link',
    'option',
    'menuitem',
    'menuitemradio',
    'menuitemcheckbox',
    'tab',
    'switch',
    'checkbox',
    'radio',
    'treeitem',
  ].map((role) => `[role="${role}"]`),
  '[tabindex]:not([tabindex^="-"])',
].join(', ');

/**
 * An interactive element of a page: `key` is its role and whitespace-free accessible name, `name` the same with its
 * spaces for a report line, `occurrence` its index among equal keys.
 */
export type ActionElement = {
  key: string;
  name?: string;
  occurrence: number;
  probe: number;
  action: string | null;
  control: string | null;
  owners?: readonly string[];
  /** True when the element sits in a `visibility: hidden` subtree: on screen nobody can see or click it. */
  hidden?: boolean;
};

/**
 * A script that lists the visible, enabled interactive elements under the `roots` selectors in document order and marks
 * each with `data-et-action-probe` for a locator.
 */
export const actionScanScriptOf = (roots: string[]) => `(() => {
  const implicit = { BUTTON: 'button', A: 'link', SELECT: 'combobox', TEXTAREA: 'textbox' };
  const seen = new Set();
  const counts = new Map();
  const found = [];
  for (const root of document.querySelectorAll(${JSON.stringify(roots.join(', '))})) {
    for (const element of [root, ...root.querySelectorAll('*')]) {
      if (seen.has(element) || !element.matches(${JSON.stringify(INTERACTIVE_SELECTOR)})) continue;
      seen.add(element);
      if (element.matches(':disabled, [aria-disabled="true"]') || element.closest('[inert], [aria-hidden="true"]')) continue;
      if (element.getClientRects().length === 0) continue;
      const role = element.getAttribute('role') ?? (element.tagName === 'INPUT' ? 'input-' + element.type : implicit[element.tagName] ?? (['DIV', 'SPAN'].includes(element.tagName) || element.tagName.includes('-') ? 'generic' : element.tagName.toLowerCase()));
      const label = element.getAttribute('aria-label') ?? element.textContent ?? '';
      const key = role + ' "' + label.replace(/\\s+/g, '') + '"';
      const name = role + ' "' + label.replace(/\\s+/g, ' ').trim() + '"';
      const occurrence = counts.get(key) ?? 0;
      counts.set(key, occurrence + 1);
      element.setAttribute('data-et-action-probe', String(found.length));
      found.push({ key, name, occurrence, probe: found.length, action: element.getAttribute('data-et-action'), control: element.getAttribute('data-et-control'), ...(getComputedStyle(element).visibility === 'visible' ? {} : { hidden: true }) });
    }
  }
  return found;
})()`;

const gestureOf = (value: string) => {
  const trimmed = value.trim();

  return trimmed.startsWith(DBLCLICK_PREFIX)
    ? { gesture: { gesture: 'dblclick' as const }, bare: trimmed.slice(DBLCLICK_PREFIX.length).trim() }
    : { gesture: {}, bare: trimmed };
};

/**
 * Parses a `data-et-action` value: `<state>`, `emit:<output>` or `opens:<part>`, with an optional `dblclick:` prefix
 * for an action reached by a double click; a string names what is wrong with it.
 */
export const parseAction = (value: string | null, states: readonly string[]): DeclaredAction | string | null => {
  if (value === null) return null;

  const { gesture, bare } = gestureOf(value);

  if (bare.startsWith('emit:')) {
    const output = bare.slice('emit:'.length);

    return /^[A-Za-z_$][\w$-]*$/.test(output)
      ? { kind: 'emit', output, ...gesture }
      : `data-et-action="${value}" names no output`;
  }

  if (bare.startsWith(OPENS_PREFIX)) {
    const part = bare.slice(OPENS_PREFIX.length);

    return new RegExp(`^${PART_NAME}$`, 'u').test(part)
      ? { kind: 'opens', part, ...gesture }
      : `data-et-action="${value}" names no part`;
  }

  return states.includes(bare)
    ? { kind: 'state', state: bare, ...gesture }
    : `data-et-action="${value}" names no state of the part - its states: ${states.join(', ')}`;
};

/**
 * A script over a design picture that answers, per `data-et-action-probe`, the embedded parts that draw the element,
 * innermost first: each `data-et-part` root around it whose markup was not passed into it through props, up to `part`.
 */
export const embeddedOwnersScriptOf = (part: string) => `(() => {
  const keysOf = (element, name) => (element.getAttribute(name) ?? '').split(' ').filter(Boolean);
  const owners = {};

  for (const element of document.querySelectorAll('[data-et-action-probe]')) {
    const slotted = keysOf(element, 'data-et-slot');
    const chain = [];

    walk: for (let at = element; at; at = at.parentElement)
      for (const key of keysOf(at, 'data-et-part')) {
        const index = slotted.indexOf(key);

        if (index >= 0) slotted.splice(index, 1);
        else if (key === ${JSON.stringify(part)}) break walk;
        else if (!chain.includes(key)) chain.push(key);
      }

    owners[element.getAttribute('data-et-action-probe')] = chain;
  }

  return owners;
})()`;

export const appOwnersScriptOf = (selectors: [string, string][]) => `(() => {
  const selectors = ${JSON.stringify(selectors)};
  const owners = {};

  for (const element of document.querySelectorAll('[data-et-action-probe]')) {
    for (let at = element; at; at = at.parentElement) {
      const parts = selectors.flatMap(([part, selector]) => at.matches(selector) ? [part] : []);

      if (parts.length === 0) continue;

      owners[element.getAttribute('data-et-action-probe')] = parts;
      break;
    }
  }

  return owners;
})()`;

/**
 * Where a declared action resolves: an output against the components of the embedded parts that draw the element and
 * of the page; a state against the innermost of those parts that has it, the page last. An embedded part in `settled`
 * already draws that state, so the action names it only when the page has no such state.
 */
export const resolveActionOf = (options: {
  value: string | null;
  owners: { part: string; states: readonly string[] }[];
  page: { part: string; states: readonly string[] };
  settled?: readonly string[];
}): { action: DeclaredAction | string | null; owner: string } => {
  const { value, owners, page, settled = [] } = options;
  const trimmed = gestureOf(value ?? '').bare;
  const having = owners.filter((candidate) => candidate.states.includes(trimmed));
  const owner = isPageWideAction(trimmed)
    ? page
    : (having.find((candidate) => !settled.includes(candidate.part)) ??
      (page.states.includes(trimmed) ? page : (having[0] ?? page)));

  return { action: parseAction(value, owner.states), owner: owner.part };
};

/** Whether a state's `aria-expanded` controls all show already in the drawing a press starts from. */
export const drawsStateAlreadyOf = (options: { expected: Record<string, string>; current: Record<string, string> }) => {
  const keys = Object.keys(options.expected);

  return keys.length > 0 && keys.every((key) => options.current[key] === options.expected[key]);
};

/**
 * The props a press from `start` must reach when it opens the surface state `goal` that `open` clicks open from
 * another state: `start`'s own props with the props that tell `goal` from `open.from`; `null` where `goal` itself is
 * the expected drawing or the opening removes a prop.
 */
export const openedFromOf = (options: {
  goal: string;
  start: string;
  states: Record<string, unknown>;
  open: { from: string } | string | undefined;
}): Record<string, unknown> | null => {
  const { goal, start, states, open } = options;

  if (open === undefined || typeof open === 'string' || start === goal || start === open.from) return null;

  const recordOf = (state: string) => {
    const props = states[state];

    return typeof props === 'object' && props !== null ? (props as Record<string, unknown>) : {};
  };
  const target = recordOf(goal);
  const from = recordOf(open.from);
  const own = recordOf(start);
  const keys = [...new Set([...Object.keys(target), ...Object.keys(from)])].filter(
    (key) => JSON.stringify(target[key]) !== JSON.stringify(from[key]),
  );

  if (keys.length === 0 || keys.some((key) => !(key in target))) return null;
  if (keys.every((key) => JSON.stringify(own[key]) === JSON.stringify(target[key]))) return null;

  return Object.fromEntries(keys.map((key) => [key, target[key]]));
};

/**
 * The key of the product part an `opens:<part>` action names: the full key (`components/command-palette`) or the part
 * name alone when exactly one part has it; a string names what is wrong with it.
 */
export const openedPartKeyOf = (options: { part: string; keys: readonly string[] }) => {
  const { part, keys } = options;

  if (keys.includes(part)) return part;

  const named = keys.filter((key) => key.slice(key.lastIndexOf('/') + 1) === part);

  if (named.length === 1 && named[0]) return named[0];

  return named.length === 0
    ? `data-et-action="opens:${part}" names no part of the product`
    : `data-et-action="opens:${part}" names ${named.length} parts (${named.join(', ')}) - write the full key`;
};

/** The element selector of the Angular component `source` declares, or `null` without one. */
export const componentSelectorOf = (source: string) =>
  /@Component\s*\(\s*\{[\s\S]*?\bselector\s*:\s*(['"`])([^'"`]+)\1/u.exec(source)?.[2]?.trim() ?? null;

/**
 * A script that records each output the components under the `selectors` fire in `window.__etEmbeddedEmits`, and
 * answers how many components it listens to; `-1` without `window.ng` (a production build).
 */
export const listenEmbeddedScriptOf = (selectors: string[]) => `(() => {
  window.__etEmbeddedEmits = [];
  if (!window.ng) return -1;
  const listened = new Set();

  for (const host of document.querySelectorAll(${JSON.stringify(selectors.join(', '))})) {
    const component = window.ng.getComponent(host);

    if (!component || listened.has(component)) continue;

    listened.add(component);

    for (const [output, property] of Object.entries(window.ng.getDirectiveMetadata(component)?.outputs ?? {}))
      component[property]?.subscribe?.(() => window.__etEmbeddedEmits.push(output));
  }

  return listened.size;
})()`;

/**
 * A script that records in `window.__etUnchanged` when the model behind the component output `output` is set to the
 * value it already holds, which Angular does not emit; it wraps only that model, on the harness host's components.
 */
export const listenUnchangedScriptOf = (output: string) => `(() => {
  window.__etUnchanged = [];
  if (!window.ng) return;

  for (const host of document.querySelectorAll('[data-design-harness-host], [data-design-harness-host] *')) {
    const component = window.ng.getComponent(host);
    const property = component ? window.ng.getDirectiveMetadata(component)?.outputs?.[${JSON.stringify(output)}] : undefined;
    const model = property === undefined ? undefined : component[property];

    if (typeof model !== 'function' || typeof model.set !== 'function' || model.__etWrapped) continue;

    const set = model.set;

    model.__etWrapped = true;
    model.set = (value) => (Object.is(model(), value) && window.__etUnchanged.push(${JSON.stringify(output)}), set.call(model, value));
    if (typeof model.update === 'function') model.update = (update) => model.set(update(model()));
  }
})()`;

/** The state a key press on an element must reach: the declared state's `-focus-visible` row when the part draws one. */
export const targetStateOf = (options: { state: string; input: ActionInput; states: readonly string[] }) => {
  const { state, input, states } = options;
  const focused = `${state}-focus-visible`;

  return input !== 'click' && states.includes(focused) ? focused : state;
};

const actionRoleOf = (element: ActionElement) => element.key.slice(0, element.key.indexOf(' "'));

const labelOf = (element: ActionElement) => {
  const name = element.name ?? element.key;

  return name.slice(name.indexOf(' "') + 2, -1);
};

const labelWordsOf = (element: ActionElement) => labelOf(element).split(/\s+/).filter(Boolean);

export const isWholeSampleName = (element: ActionElement, samples: ReadonlySet<string>) =>
  samples.has(labelOf(element));

/**
 * Whether two names of one role differ only in one word each, around at least one shared word with a letter, and the
 * design's word is one of `samples`, the values of the product's sample data: the product or count the design puts
 * into a name the app fills from its own data ("Suchen in farn", "Suchen in studio" where `farn` is a sample value).
 */
export const differsInSampleDataOf = (options: {
  design: ActionElement;
  app: ActionElement;
  samples: ReadonlySet<string>;
}) => {
  const { design, app, samples } = options;

  if (actionRoleOf(design) !== actionRoleOf(app) || design.key === app.key) return false;

  const designWords = labelWordsOf(design);
  const appWords = labelWordsOf(app);

  if (designWords.length !== appWords.length) return false;

  const differing = designWords.flatMap((word, at) => (word === appWords[at] ? [] : [at]));
  const shared = designWords.filter((word, at) => word === appWords[at]);

  return (
    differing.length === 1 &&
    samples.has(designWords[differing[0] as number] as string) &&
    shared.some((word) => /\p{L}/u.test(word))
  );
};

const unmatchedSlotsOf = <T extends ActionElement>(options: {
  elements: T[];
  anchors: ReadonlyMap<ActionElement, number>;
  ownerParts?: ReadonlySet<string>;
}) => {
  const { elements, anchors, ownerParts } = options;
  const slots = new Map<string, T[]>();
  const nearest = new Map<string, number>();
  const next = new Map<T, number>();

  for (const element of [...elements].reverse()) {
    const role = actionRoleOf(element);
    const anchor = anchors.get(element);

    if (anchor !== undefined) nearest.set(role, anchor);
    else next.set(element, nearest.get(role) ?? -1);
  }

  nearest.clear();

  for (const element of elements) {
    const role = actionRoleOf(element);
    const anchor = anchors.get(element);

    if (anchor !== undefined) {
      nearest.set(role, anchor);
      continue;
    }

    const [owner, ...otherOwners] = element.owners ?? [];
    const slot =
      owner !== undefined && ownerParts?.has(owner)
        ? JSON.stringify([role, owner, ...otherOwners.filter((part) => ownerParts.has(part))])
        : JSON.stringify([role, nearest.get(role) ?? -1, next.get(element)]);

    slots.set(slot, [...(slots.get(slot) ?? []), element]);
  }

  return slots;
};

const renamedPairsOf = <TDesign extends ActionElement>(options: {
  design: TDesign[];
  app: ActionElement[];
  samples: ReadonlySet<string>;
  ownerParts?: ReadonlySet<string>;
}) => {
  const idOf = (element: ActionElement) => `${element.key}#${element.occurrence}`;
  const designs = new Map(options.design.map((design) => [idOf(design), design]));
  const apps = new Set(options.app.map(idOf));
  const renamed = new Map<ActionElement, TDesign>();
  const sampled = new Set<TDesign>();
  const designsLeft = options.design.filter((design) => !apps.has(idOf(design)));

  for (const app of options.app.filter((candidate) => !designs.has(idOf(candidate)))) {
    const design = designsLeft.find(
      (candidate) =>
        !sampled.has(candidate) && differsInSampleDataOf({ design: candidate, app, samples: options.samples }),
    );

    if (design) {
      renamed.set(app, design);
      sampled.add(design);
    }
  }

  const appAnchors = new Map<ActionElement, number>();
  const designAnchors = new Map<ActionElement, number>();

  for (const app of options.app) {
    const design = designs.get(idOf(app)) ?? renamed.get(app);

    if (design) {
      appAnchors.set(app, appAnchors.size);
      designAnchors.set(design, appAnchors.size - 1);
    }
  }

  const { ownerParts } = options;
  const designSlots = unmatchedSlotsOf({ elements: options.design, anchors: designAnchors, ownerParts });

  for (const [slot, [app, ...moreApps]] of unmatchedSlotsOf({
    elements: options.app,
    anchors: appAnchors,
    ownerParts,
  })) {
    const [design, ...moreDesigns] = designSlots.get(slot) ?? [];

    if (
      app &&
      design &&
      moreApps.length === 0 &&
      moreDesigns.length === 0 &&
      isWholeSampleName(design, options.samples)
    ) {
      renamed.set(app, design);
      sampled.add(design);
    }
  }

  const leftOf = <T extends ActionElement>(elements: T[], paired: (element: T) => boolean) => {
    const byRole = new Map<string, T[]>();

    for (const element of elements.filter((candidate) => !paired(candidate)))
      byRole.set(actionRoleOf(element), [...(byRole.get(actionRoleOf(element)) ?? []), element]);

    return byRole;
  };
  const designLeft = leftOf(options.design, (design) => apps.has(idOf(design)) || sampled.has(design));

  for (const [role, [app, ...moreApps]] of leftOf(options.app, (app) => designs.has(idOf(app)) || renamed.has(app))) {
    const [design, ...moreDesigns] = designLeft.get(role) ?? [];

    if (
      app &&
      design &&
      moreApps.length === 0 &&
      moreDesigns.length === 0 &&
      !isWholeSampleName(design, options.samples)
    )
      renamed.set(app, design);
  }

  return renamed;
};

/** The design elements of the app element's role that no app element shares a key with: what it may have meant. */
export const nearMissesOf = <TDesign extends ActionElement>(options: {
  element: ActionElement;
  design: TDesign[];
  app: ActionElement[];
  samples: ReadonlySet<string>;
}) => {
  const apps = new Set(options.app.map((element) => element.key));
  const role = actionRoleOf(options.element);

  return options.design.filter(
    (design) =>
      actionRoleOf(design) === role &&
      !apps.has(design.key) &&
      !options.app.some((app) => differsInSampleDataOf({ design, app, samples: options.samples })),
  );
};

/** The design and app elements of one state, paired by key and occurrence; a hidden app element without a design pair drops out. */
export const pairElementsOf = <TDesign extends ActionElement>(options: {
  design: TDesign[];
  app: ActionElement[];
  samples: ReadonlySet<string>;
}) => {
  const idOf = (element: ActionElement) => `${element.key}#${element.occurrence}`;
  const designs = new Map(options.design.map((element) => [idOf(element), element]));
  const apps = new Set(options.app.map(idOf));
  const renamed = renamedPairsOf(options);
  const renamedDesigns = new Set(renamed.values());

  return {
    paired: options.app.flatMap((app) => {
      const design = designs.get(idOf(app)) ?? renamed.get(app) ?? null;

      return design === null && app.hidden ? [] : [{ app, design }];
    }),
    missing: options.design.filter(
      (design) => design.action !== null && !apps.has(idOf(design)) && !renamedDesigns.has(design),
    ),
  };
};

export const ACCESSIBLE_NAME_RULE = 'ACCESSIBLE-NAME';

/** The paired elements whose accessible names differ between the design and the app beyond the sample data. */
export const accessibleNameDriftsOf = <TDesign extends ActionElement>(
  paired: { app: ActionElement; design: TDesign | null }[],
  samples: ReadonlySet<string>,
) =>
  paired.flatMap(({ app, design }) =>
    design !== null &&
    design.key !== app.key &&
    !isWholeSampleName(design, samples) &&
    !differsInSampleDataOf({ design, app, samples })
      ? [{ app, design }]
      : [],
  );

/** The failure line for an element the app names differently from the design. */
export const accessibleNameFailureOf = (options: { app: ActionElement; design: ActionElement }) =>
  `${ACCESSIBLE_NAME_RULE}: the design names it ${options.design.name ?? options.design.key}, the app names it ${options.app.name ?? options.app.key}`;

/** A script over a design picture that answers, per `data-et-action-probe`, the `data-et-control` names around the element, innermost first. */
export const enclosingControlsScriptOf = () => `(() => {
  const within = {};

  for (const element of document.querySelectorAll('[data-et-action-probe]')) {
    const names = [];

    for (let at = element.closest('[data-et-control]'); at; at = at.parentElement?.closest('[data-et-control]') ?? null)
      names.push(at.getAttribute('data-et-control'));

    within[element.getAttribute('data-et-action-probe')] = names;
  }

  return within;
})()`;

/**
 * Whether a design element without a `data-et-action` is exempt from declaring one, as `design complete` exempts it from
 * ACTION-UNDECLARED: the part declares a `consumerAction`, an embedded part draws it, or it sits in a control the part
 * declares with a `part`.
 */
export const exemptFromDeclaringOf = (options: {
  owners: readonly string[];
  within: readonly string[];
  controls: unknown;
  consumerAction?: unknown;
}) => {
  const controls = typeof options.controls === 'object' && options.controls !== null ? options.controls : {};

  return (
    declaresConsumerActionOf(options.consumerAction) ||
    options.owners.length > 0 ||
    options.within.some((name) => {
      const declared = (controls as Record<string, unknown>)[name];

      return (
        typeof declared === 'object' && declared !== null && typeof (declared as { part?: unknown }).part === 'string'
      );
    })
  );
};

/** Whether a part's `consumerAction` names a reason, so its consumer declares the action of each of its elements. */
export const declaresConsumerActionOf = (value: unknown) => typeof value === 'string' && value.trim().length > 0;

/** Whether an element of `key` is one of the product's declared host components, by its accessible name. */
export const isHostElementOf = (options: { key: string; hosts: readonly string[] }) =>
  options.hosts.some((host) => options.key.endsWith(` "${host}"`));

/**
 * The embedded parts that own a design element's action: its `owners`, or none when the element carries an action no
 * part of that chain declares, so the drawing part passed it in and checks it itself. An owner whose declared actions
 * are unknown (`undefined`) keeps the chain.
 */
export const actionOwnersOf = (options: {
  action: string | null;
  owners: readonly string[];
  declaredOf: (part: string) => readonly string[] | undefined;
}) => {
  const action = options.action?.trim() ?? '';
  const { owners } = options;

  if (action === '' || owners.length === 0) return owners;

  return owners.some((owner) => options.declaredOf(owner)?.includes(action) ?? true) ? owners : [];
};

/**
 * The elements the action check covers for one state: the part's own. A design element an embedded part draws, and the
 * app element it pairs with, are left to that part's own check, as is an unpaired app element of a role whose unpaired
 * design elements are several and all drawn by embedded parts: a list of sample data the app fills with its own. A
 * declared host the design does not draw is app chrome and is left out too; `skipped` names the hosts that were.
 */
export const ownScopeOf = <TDesign extends ActionElement & { owners: readonly string[] }>(options: {
  design: TDesign[];
  app: ActionElement[];
  hosts: readonly string[];
  samples: ReadonlySet<string>;
  ownerParts?: ReadonlySet<string>;
}) => {
  const idOf = (element: ActionElement) => `${element.key}#${element.occurrence}`;
  const own = options.design.filter((element) => element.owners.length === 0);
  const embedded = new Set(options.design.filter((element) => element.owners.length > 0).map(idOf));
  const ownIds = new Set(own.map(idOf));

  const renamed = renamedPairsOf(options);

  for (const [app, design] of renamed) if (design.owners.length > 0 && !ownIds.has(idOf(app))) embedded.add(idOf(app));

  const appIds = new Set(options.app.map(idOf));
  const renamedDesigns = new Set<TDesign>(renamed.values());
  const designsLeft = options.design.filter((design) => !appIds.has(idOf(design)) && !renamedDesigns.has(design));
  const designIds = new Set(options.design.map(idOf));

  for (const app of options.app) {
    if (designIds.has(idOf(app)) || renamed.has(app)) continue;

    const ofRole = designsLeft.filter((design) => actionRoleOf(design) === actionRoleOf(app));

    if (ofRole.length > 1 && ofRole.every((design) => design.owners.length > 0)) embedded.add(idOf(app));
  }

  const drawnKeys = new Set(options.design.map((element) => element.key));
  const skipped = new Set<string>();
  const app = options.app.filter((element) => {
    if (embedded.has(idOf(element)) && !ownIds.has(idOf(element))) return false;

    const host = options.hosts.find((candidate) => isHostElementOf({ key: element.key, hosts: [candidate] }));

    if (host === undefined || drawnKeys.has(element.key)) return true;

    skipped.add(host);

    return false;
  });

  return { design: own, app, skipped: [...skipped], embedded: options.design.length - own.length };
};

/** The name a report line gives an element. */
export const elementNameOf = (element: ActionElement) => {
  const name = element.name ?? element.key;

  return element.occurrence === 0 ? name : `${name} (${element.occurrence + 1}.)`;
};

export type ActionOutcome = {
  emitted: string[];
  /** The change outputs of models the press set to the value they already held. */
  unchanged?: string[];
  prevented: boolean;
  compare: { ok: boolean; detail: string } | null;
  reached?: string | null;
  opened?: boolean;
};

/**
 * Why one input on an element missed its declared action, or `null` when it reached it. A declared emit is also reached
 * by one of its `modelChanges`, or by a press that set its model to the value it already held (a user pressing it again
 * expects no change); a declared `opens:` by a press that `opened` the part.
 */
export const actionFailureOf = (options: {
  action: DeclaredAction;
  target: string;
  input: ActionInput;
  outcome: ActionOutcome;
  modelChanges?: readonly string[];
}): string | null => {
  const { action, target, input, outcome, modelChanges = [] } = options;
  const reached =
    action.kind === 'emit'
      ? [action.output, ...modelChanges].some(
          (output) => outcome.emitted.includes(output) || outcome.unchanged?.includes(output),
        )
      : action.kind === 'opens'
        ? outcome.opened === true
        : outcome.compare?.ok === true;

  if (reached) return null;

  const missed =
    action.kind === 'emit'
      ? `fired no ${action.output} output${outcome.emitted.length > 0 ? ` (fired ${outcome.emitted.join(', ')})` : ''}`
      : action.kind === 'opens'
        ? `does not open ${action.part}`
        : `does not reach state ${target}${outcome.compare === null ? '' : ` (${outcome.compare.detail})`}${outcome.reached ? `; ${outcome.reached}` : ''}`;

  return input !== 'click' && outcome.prevented ? `${missed}; its keydown default was prevented` : missed;
};

/**
 * The parts whose `controls` name `part` as a control's `part`. They own the elements `part` draws and declare their
 * actions, so `part` itself is exempt from declaring them.
 */
export const embeddersOf = (options: { part: string; controls: Record<string, unknown> }) =>
  Object.entries(options.controls)
    .filter(
      ([key, declared]) =>
        key !== options.part &&
        typeof declared === 'object' &&
        declared !== null &&
        Object.values(declared).some(
          (control) =>
            typeof control === 'object' && control !== null && (control as { part?: unknown }).part === options.part,
        ),
    )
    .map(([key]) => key)
    .sort();
