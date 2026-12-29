import { ɵgetLContext as getLContext, ɵSIGNAL as SIGNAL } from '@angular/core';
import { InputValue, RowInputs, ShownEntries, ShownInputs } from '../app/component-inputs';
import { ComponentPlace } from '../app/canvas-messages';
import { placedInRow } from './component-rows';
import { entryLabelsOf } from './entry-labels';
import { componentIdOf, componentPlacesIn } from './page-outline-dom';

type InputNode = {
  value: unknown;
  transformFn?: unknown;
  applyValueToInputSignal: (node: InputNode, value: unknown) => void;
};
type Written = { original: unknown; written: unknown };

const TVIEW = 1;

export type PlacedNode = {
  directiveStart: number;
  componentOffset: number;
  inputs: Record<string, readonly number[]> | null;
  hostDirectiveInputs: Record<string, readonly (number | string)[]> | null;
};

/** The component Angular placed on `element`. The debug API that reads it is missing in a production build. */
const componentAt = (element: Element) => {
  const context = getLContext(element);
  const view = context?.lView as unknown as unknown[] | null | undefined;
  if (!context || !view) return null;
  const { data } = view[TVIEW] as { data: (PlacedNode | null)[] };
  const node = data[context.nodeIndex];

  return node && node.componentOffset > -1
    ? { component: view[node.directiveStart + node.componentOffset] as object, node, view, index: context.nodeIndex }
    : null;
};

export type Placed = NonNullable<ReturnType<typeof componentAt>>;

/** The node of the signal input `property` of `directive`, null for any other member. */
export const inputNodeOf = (directive: unknown, property: string) => {
  const read = (directive as Record<string, unknown> | null)?.[property];
  const node = typeof read === 'function' ? (read as unknown as Record<symbol, InputNode>)[SIGNAL] : undefined;

  return node && 'applyValueToInputSignal' in node ? node : null;
};

const propertyOf = (directive: unknown, key: string) => {
  const { ɵcmp, ɵdir } = (directive as { constructor: Record<string, { inputs: Record<string, readonly [string]> }> })
    .constructor;

  return (ɵcmp ?? ɵdir)?.inputs[key]?.[0] ?? key;
};

const inputNodesOf = ({ component }: Placed) => {
  const { inputs } = (component.constructor as unknown as { ɵcmp: { inputs: Record<string, readonly [string]> } }).ɵcmp;

  return Object.entries(inputs).flatMap(([key, [property]]) => {
    const node = inputNodeOf(component, property);

    return node && !node.transformFn ? [[key, node] as const] : [];
  });
};

/** The inputs of every directive on an SDK element by the name its template writes: an SDK component leaves many of them to its host directives. */
const sdkInputNodesOf = ({ node, view }: Placed) =>
  [
    ...Object.entries(node.inputs ?? {}).flatMap(([key, indexes]) =>
      indexes.map((index) => [key, inputNodeOf(view[index], propertyOf(view[index], key))] as const),
    ),
    ...Object.entries(node.hostDirectiveInputs ?? {}).flatMap(([key, pairs]) =>
      pairs.flatMap((index, at) =>
        typeof index === 'number'
          ? [[key, inputNodeOf(view[index], propertyOf(view[index], String(pairs[at + 1])))] as const]
          : [],
      ),
    ),
  ].flatMap(([key, input]) => (input ? [[key, input] as const] : []));

/** Angular keeps a symbol in a required input until the page around the component was drawn once. */
const isUnset = (value: unknown) => typeof value === 'symbol';

const isEmptyList = (value: unknown) => Array.isArray(value) && !value.length;

const isInputValue = (value: unknown): value is InputValue =>
  value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value);

export type TrialPlace = { sectionId: string | null; component: ComponentPlace | null };

/** The element of the component place `use` names in the page under `host`. */
export const placeElementOf = (host: HTMLElement, use: TrialPlace | null | undefined) => {
  if (!use?.component || !use.sectionId) return null;
  const { id, at } = use.component;
  // eslint-disable-next-line ethlete/no-dom-query -- a page's sections come from the agent's own markup
  const section = host.querySelector(`[data-section="${CSS.escape(use.sectionId)}"]`);
  const own = section && componentIdOf(section) === id ? 1 : 0;
  if (own && at === 0) return section as HTMLElement;

  return section
    ? ((componentPlacesIn(section).find((place) => place.id === id && place.at === at - own)?.element ??
        null) as HTMLElement | null)
    : null;
};

const entriesOf = (
  rows: ReturnType<typeof placedInRow>,
  { keys, nodesOf }: { keys: string[]; nodesOf: (placed: Placed) => (readonly [string, InputNode])[] },
): ShownEntries | null => {
  const own = rows.find(({ isOwn }) => isOwn)?.at;
  const drawn = rows.map(({ at, row, element, placed }) => {
    const nodes = nodesOf(placed).filter(([key, { value }]) => keys.includes(key) && !isUnset(value));
    const values: ShownInputs = Object.fromEntries(
      nodes.flatMap(([key, { value }]) =>
        value === undefined ? [[key, {}]] : isInputValue(value) ? [[key, { value }]] : [],
      ),
    );

    return { at, row, element, values };
  });
  if (own === undefined || !drawn.some(({ values }) => Object.keys(values).length)) return null;
  const labels = entryLabelsOf(
    drawn.map(({ row, element, values }) => ({ row, element, given: Object.values(values).map(({ value }) => value) })),
  );

  return {
    own,
    keys,
    rows: drawn.flatMap(({ at, values }, index) => (labels[index] ? [{ at, label: labels[index], values }] : [])),
  };
};

/** Writes trial values into the inputs of a drawn component and gives the page's own values back. */
export const componentTrial = () => {
  const writtenIn = new WeakMap<InputNode, Written>();
  let entries: ShownEntries | null = null;
  let shown: { component: object; nodes: readonly (readonly [string, InputNode])[] } | null = null;

  const write = (
    { nodes }: { nodes: readonly (readonly [string, InputNode])[] },
    {
      values,
      filled = new Map(),
    }: { values: Readonly<Record<string, InputValue>>; filled?: ReadonlyMap<string, unknown> },
  ) => {
    const originals: ShownInputs = {};
    if (nodes.some(([, node]) => isUnset(node.value))) return null;
    for (const [key, node] of nodes) {
      const before = writtenIn.get(node);
      const original = before && Object.is(before.written, node.value) ? before.original : node.value;
      const isTried = Object.hasOwn(values, key) || filled.has(key);
      const next = Object.hasOwn(values, key) ? values[key] : isTried ? filled.get(key) : original;
      if (isTried) writtenIn.set(node, { original, written: next });
      else writtenIn.delete(node);
      if (!Object.is(next, node.value)) node.applyValueToInputSignal(node, next);
      if (Object.hasOwn(originals, key)) continue;
      if (original === undefined) originals[key] = {};
      else if (isInputValue(original)) originals[key] = { value: original };
    }

    return originals;
  };

  return {
    /** The rows of the loop the shown component stands in, with what each gives its inputs; null when no input reads one. */
    entries: () => entries,
    /** Whether tried values stand in the component on `element` now. */
    isTriedOn: (element: Element) =>
      !!shown &&
      componentAt(element)?.component === shown.component &&
      shown.nodes.some(([, node]) => writtenIn.has(node)),
    /** The values the page gives the component on `element`, after `values` replaced some of them. */
    show: (
      element: Element | null,
      {
        values = {},
        lists = {},
        sdk = false,
        row,
        entry,
      }: {
        values?: Readonly<Record<string, InputValue>>;
        lists?: Readonly<Record<string, readonly unknown[]>>;
        sdk?: boolean;
        row?: RowInputs;
        entry?: number;
      } = {},
    ): ShownInputs | null => {
      const placed = element && componentAt(element);
      if (shown && shown.component !== placed?.component) write(shown, { values: {} });
      const nodesOf = sdk ? sdkInputNodesOf : inputNodesOf;
      const isSame = !!placed && shown?.component === placed.component;
      const isTried = isSame && !!shown?.nodes.some(([, node]) => writtenIn.has(node));
      const rows = placed && row ? placedInRow(placed, row.up) : [];
      // A tried value stands in the drawn text: the names of the rows come from the page's own values only.
      if (!isTried) entries = row ? entriesOf(rows, { keys: row.keys, nodesOf }) : null;
      const chosen = rows.find(({ at }) => at === entry)?.placed;
      const emptyLists = (placed ? nodesOf(placed) : []).flatMap(([key, node]) =>
        Object.hasOwn(lists, key) && isEmptyList(writtenIn.get(node)?.original ?? node.value)
          ? [[key, lists[key]] as const]
          : [],
      );
      const filled = new Map<string, unknown>([
        ...emptyLists,
        ...(chosen
          ? nodesOf(chosen).flatMap(([key, node]) =>
              row?.keys.includes(key) && !isUnset(node.value)
                ? [[key, writtenIn.get(node)?.original ?? node.value] as const]
                : [],
            )
          : []),
      ]);
      shown = placed && {
        component: placed.component,
        nodes: nodesOf(placed),
      };

      return shown && write(shown, { values, filled });
    },
  };
};
