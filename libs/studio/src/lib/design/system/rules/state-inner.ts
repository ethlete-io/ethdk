import { DesignConfig } from '../../design-config';
import { WarmDraw } from '../../warm-draw';
import { PartModuleLoader, withPartLoader } from '../action-lost';
import { STATE_INNER_RULE } from '../build-ready-contract';
import { isInteractionState } from '../complete';
import { folderModulesOf } from '../imports';
import { Problem } from '../problem';
import { partKeyOf, ResolvedPart, ResolvedProduct } from '../resolve-product';

const TOKEN =
  /<!--[\s\S]*?-->|<\/?([a-zA-Z][\w:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/u;
const PART_ATTRIBUTE = /\sdata-et-part\s*=\s*"([^"]*)"/u;
const SLOT_ATTRIBUTE = /\sdata-et-slot\s*=\s*"([^"]*)"/u;
const CONTROL_ATTRIBUTE = /\sdata-et-control\s*=\s*"([^"]*)"/u;
const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title']);

type Instance = { key: string; parent: number; markup: string; sharedRoot: boolean };

type Owned = { page: string; instances: Instance[]; controls: Set<string> };

const keysOf = (attributes: string, pattern: RegExp) =>
  pattern.exec(attributes)?.[1]?.split(/\s+/u).filter(Boolean) ?? [];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** The part each control of `controls` takes its interactions from, by control id. */
const controlPartsOf = (controls: unknown): Record<string, string> =>
  Object.fromEntries(
    isRecord(controls)
      ? Object.entries(controls).flatMap(([id, control]) =>
          isRecord(control) && typeof control['part'] === 'string' ? [[id, control['part']]] : [],
        )
      : [],
  );

/**
 * `markup` split by owner: the part's own markup, with a placeholder where each embedded part instance starts, and
 * the markup each instance draws itself. An element marked `data-et-part`, or a control whose entry in
 * `controlParts` names a part, starts an instance. Markup a host passes into a part (`data-et-slot`) belongs to that
 * host.
 */
const ownedOf = (
  markup: string,
  { own, controlParts }: { own: string; controlParts: Record<string, string> },
): Owned => {
  const instances: Instance[] = [];
  const controls = new Set<string>();
  const open: number[] = [];
  let page = '';
  let at = 0;
  const append = (owner: number, text: string) => {
    const instance = instances[owner];

    if (instance) instance.markup += text;
    else page += text;
  };
  const tokens = new RegExp(TOKEN.source, 'gu');

  for (let match = tokens.exec(markup); match; match = tokens.exec(markup)) {
    const [token, name = '', attributes = '', selfClosing] = match;
    const current = open[open.length - 1] ?? -1;

    append(current, markup.slice(at, match.index));
    at = match.index + token.length;

    if (!name) continue;

    if (token.startsWith('</')) {
      append(current, token);
      open.pop();
      continue;
    }

    const tag = name.toLowerCase();
    const leaf = VOID.has(tag) || selfClosing === '/';
    const slots = keysOf(attributes, SLOT_ATTRIBUTE);
    const marked = keysOf(attributes, PART_ATTRIBUTE);
    const [control] = keysOf(attributes, CONTROL_ATTRIBUTE);
    const controlPart =
      control !== undefined && Object.prototype.hasOwnProperty.call(controlParts, control)
        ? controlParts[control]
        : null;
    const parts = marked.length > 0 ? marked.filter((key) => !slots.includes(key)) : controlPart ? [controlPart] : [];
    const ownIndex = parts.indexOf(own);
    let owner = current;

    while (owner >= 0 && slots.includes(instances[owner]?.key ?? '')) owner = instances[owner]?.parent ?? -1;

    for (const key of parts.slice(0, ownIndex < 0 ? undefined : ownIndex).reverse()) {
      append(owner, `<et-inner-part ${key}>`);
      instances.push({ key, parent: owner, markup: '', sharedRoot: ownIndex >= 0 });
      owner = instances.length - 1;
    }

    if (control !== undefined && owner < 0) controls.add(control);
    append(owner, token);

    if (RAW_TEXT.has(tag) && !leaf) {
      const close = markup.toLowerCase().indexOf(`</${tag}`, at);
      const end = close < 0 ? markup.length : close;

      append(owner, markup.slice(at, end));
      at = end;
      tokens.lastIndex = end;
    }

    if (!leaf) open.push(owner);
  }

  append(open[open.length - 1] ?? -1, markup.slice(at));

  return { page, instances, controls };
};

const chainOf = (instances: Instance[], index: number) => {
  const chain: number[] = [];

  for (let at = index; at >= 0; at = instances[at]?.parent ?? -1) chain.push(at);

  return chain;
};

/**
 * The key of the one embedded part whose drawn markup holds every difference between the markup `base` and `state`
 * of the part `own`, when its own markup, the markup it passes into its parts included, is the same in both; `null`
 * otherwise. Of nested parts it names the innermost one that holds them all. `controlParts` maps a control id to the
 * part it takes its interactions from.
 */
export const innerOnlyPartOf = (options: {
  own: string;
  base: string;
  state: string;
  controlParts?: Record<string, string>;
}): string | null => {
  const owner = { own: options.own, controlParts: options.controlParts ?? {} };
  const base = ownedOf(options.base, owner);
  const state = ownedOf(options.state, owner);

  return differingPartOf({ base, state });
};

const differingPartOf = ({
  base,
  state,
  interaction,
}: {
  base: Owned;
  state: Owned;
  interaction?: boolean;
}): string | null => {
  if (base.page !== state.page || base.instances.length !== state.instances.length) return null;

  const chains = state.instances.flatMap((instance, index) =>
    instance.markup === base.instances[index]?.markup ? [] : [chainOf(state.instances, index)],
  );
  const [first = [], ...rest] = chains;
  const holder = first.find((index) => rest.every((chain) => chain.includes(index)));

  const instance = holder === undefined ? undefined : state.instances[holder];

  return instance && (interaction || !instance.sharedRoot) ? instance.key : null;
};

const bodyOf = async (render: (props: unknown) => unknown, props: unknown) => {
  const drawn = await Promise.resolve()
    .then(() => render(props))
    .catch(() => null);

  return isRecord(drawn) && typeof drawn['body'] === 'string' ? drawn['body'] : null;
};

export const hasOwnedControls = async ({ own, definition }: { own: string; definition: unknown }) => {
  if (!isRecord(definition) || !isRecord(definition['controls'])) return false;

  const controls = Object.keys(definition['controls']);
  const controlParts = controlPartsOf(definition['controls']);
  const local = controls.filter(
    (id) => !Object.prototype.hasOwnProperty.call(controlParts, id) || controlParts[id] === own,
  );

  if (local.length === 0) return false;
  if (typeof definition['render'] !== 'function' || !isRecord(definition['states'])) return true;

  const render = (props: unknown) => (definition['render'] as (props: unknown) => unknown).call(definition, props);

  for (const props of Object.values(definition['states'])) {
    const body = await bodyOf(render, props);

    if (body === null) return true;

    const drawn = ownedOf(body, { own, controlParts });

    if (local.some((id) => drawn.controls.has(id))) return true;
  }

  return false;
};

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Whether the props of `state` repeat every prop of `base` with the same value. */
const repeatsProps = (state: unknown, base: unknown) =>
  isRecord(state) &&
  isRecord(base) &&
  Object.entries(base).every(([name, value]) => name in state && sameValue(state[name], value));

/**
 * Whether one prop that `state` changes against `base` leaves the drawn markup of `base` as it is: its effect lives
 * outside the markup (for example in a setup), so markup alone cannot show the state stays inside one part.
 */
const changesUnseenProp = async (options: {
  render: (props: unknown) => unknown;
  props: Record<string, unknown>;
  baseProps: Record<string, unknown>;
  baseBody: string;
}) => {
  const { render, props, baseProps, baseBody } = options;
  const names = new Set([...Object.keys(props), ...Object.keys(baseProps)]);

  for (const name of names) {
    if (sameValue(props[name], baseProps[name])) continue;

    const changed = { ...baseProps };

    if (name in props) changed[name] = props[name];
    else delete changed[name];

    if ((await bodyOf(render, changed)) === baseBody) return true;
  }

  return false;
};

export type InnerOnlyState = { state: string; base: string; part: string };

const restStatesOf = (grid: unknown): Map<string, string> =>
  new Map(
    isRecord(grid) && isRecord(grid['rows'])
      ? Object.values(grid['rows']).flatMap((row) => {
          if (!isRecord(row) || typeof row['rest'] !== 'string') return [];

          const rest = row['rest'];

          return Object.entries(row).flatMap(([column, state]) =>
            typeof state === 'string' && (isInteractionState(column) || column === 'disabled') ? [[state, rest]] : [],
          );
        })
      : [],
  );

/**
 * The states of a part definition that differ only inside one embedded part from the default state (the first) or
 * from another state whose props they all repeat, each with that state and the part.
 */
export const innerOnlyStatesOf = async (options: { own: string; definition: unknown }): Promise<InnerOnlyState[]> =>
  (await innerStatesOf(options)).map(({ interaction: _interaction, ...found }) => found);

const innerStatesOf = async (options: {
  own: string;
  definition: unknown;
}): Promise<(InnerOnlyState & { interaction: boolean })[]> => {
  const { definition, own } = options;

  if (!isRecord(definition) || typeof definition['render'] !== 'function' || !isRecord(definition['states'])) return [];

  const render = (props: unknown) => (definition['render'] as (props: unknown) => unknown).call(definition, props);
  const states = Object.entries(definition['states']);
  const [first] = states;
  const controlParts = controlPartsOf(definition['controls']);
  const rests = restStatesOf(definition['grid']);
  const bodies = new Map<string, { body: string; ownership: Owned }>();

  for (const [state, props] of states) {
    const body = await bodyOf(render, props);

    if (body) bodies.set(state, { body, ownership: ownedOf(body, { own, controlParts }) });
  }

  const found: (InnerOnlyState & { interaction: boolean })[] = [];

  for (const [state, props] of states) {
    const drawn = bodies.get(state);
    const rest = rests.get(state);

    if (!drawn?.ownership.instances.length || (state === first?.[0] && rest === undefined)) continue;

    for (const [base, baseProps] of states) {
      const baseline = bodies.get(base);

      if (base === state || !baseline || baseline.body === drawn.body) continue;
      if (rest !== undefined ? base !== rest : base !== first?.[0] && !repeatsProps(props, baseProps)) continue;

      const interaction = rest !== undefined || isInteractionState(state);
      const part = differingPartOf({ base: baseline.ownership, state: drawn.ownership, interaction });

      if (!part) continue;
      if (
        isRecord(props) &&
        isRecord(baseProps) &&
        (await changesUnseenProp({ render, props, baseProps, baseBody: baseline.body }))
      )
        continue;

      found.push({ state, base, part, interaction });
      break;
    }
  }

  return found;
};

/** Why `state` of the part `own` breaks STATE-INNER, and how to fix it. */
export const stateInnerMessageOf = ({ own, state, base, part }: InnerOnlyState & { own: string }) =>
  `state "${state}" differs from "${base}" only inside ${part}: add the state in ${part} and drop it from ${own}, which draws ${part} in its default`;

/** A STATE-INNER problem for each state of `parts` that changes only one inner part, by {@link innerOnlyStatesOf}. */
export const stateInnerOf = async (options: {
  load: PartModuleLoader;
  product: ResolvedProduct;
  parts: ResolvedPart[];
}): Promise<Problem[]> => {
  const problems: Problem[] = [];

  for (const part of options.parts) {
    const own = partKeyOf(part);
    const module = await options.load({ file: part.file, product: options.product.name }).catch(() => null);
    const definition = isRecord(module) ? module['default'] : undefined;

    for (const { state, base, part: inner } of await innerOnlyStatesOf({ own, definition }))
      problems.push({
        rule: STATE_INNER_RULE,
        file: part.file,
        at: state,
        states: [state],
        message: stateInnerMessageOf({ own, state, base, part: inner }),
      });
  }

  return problems;
};

const EMBEDS_PART =
  /@system\/(?:components|elements|pages)\/|@shared\/|@ethlete\/components\/design\/dialog\b|\bdata-et-part\s*=|\bpart\s*:\s*['"`](?:components|elements)\//u;

export const checksInnerStates = (part: ResolvedPart) =>
  part.origin !== 'base' &&
  (part.layer === 'pages' ||
    EMBEDS_PART.test(part.source) ||
    folderModulesOf(part).some(({ source }) => EMBEDS_PART.test(source)));

/** `STATE-INNER` for the own parts of `product`, or of `part` / `parts` only, loading each state's markup without a browser. */
export const stateInnerProblemsOf = async (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  part?: string;
  parts?: readonly string[];
  warm?: WarmDraw;
}): Promise<Problem[]> => {
  const parts = options.product.parts.filter(
    (part) =>
      checksInnerStates(part) &&
      (!options.part || partKeyOf(part) === options.part) &&
      (!options.parts || options.parts.includes(partKeyOf(part))),
  );

  if (parts.length === 0) return [];

  return withPartLoader(options, (load) => stateInnerOf({ load, product: options.product, parts }));
};

/**
 * Per key of `parts` in `product`, the interaction states that redraw only a control the part does not own, by the
 * ownership of {@link innerOnlyStatesOf}: a sketch may drop them without a `--drops`.
 */
export const unownedInteractionStatesWith = async (options: {
  load: PartModuleLoader;
  product: ResolvedProduct;
  parts: readonly string[];
}): Promise<Map<string, string[]>> => {
  const unowned = new Map<string, string[]>();

  for (const part of options.product.parts) {
    const own = partKeyOf(part);

    if (!options.parts.includes(own) || !checksInnerStates(part)) continue;

    const module = await options.load({ file: part.file, product: options.product.name }).catch(() => null);
    const states = (await innerStatesOf({ own, definition: isRecord(module) ? module['default'] : undefined }))
      .filter(({ interaction }) => interaction)
      .map(({ state }) => state);

    if (states.length > 0) unowned.set(own, states);
  }

  return unowned;
};

/** {@link unownedInteractionStatesWith}, loading the parts on the design server; no server starts when no part checks. */
export const unownedInteractionStatesOf = async (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  parts: readonly string[];
  warm?: WarmDraw;
}): Promise<Map<string, string[]>> =>
  options.product.parts.some((part) => options.parts.includes(partKeyOf(part)) && checksInnerStates(part))
    ? withPartLoader(options, (load) => unownedInteractionStatesWith({ ...options, load }))
    : new Map();
