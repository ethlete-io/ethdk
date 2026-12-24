import { ɵgetLContext as getLContext, ɵSIGNAL as SIGNAL } from '@angular/core';
import { InputValue, ShownInputs } from '../app/component-inputs';
import { ComponentPlace } from '../app/canvas-messages';
import { componentIdOf, componentPlacesIn } from './page-outline-dom';

type InputNode = {
  value: unknown;
  transformFn?: unknown;
  applyValueToInputSignal: (node: InputNode, value: unknown) => void;
};
type Written = { original: unknown; written: InputValue };

const TVIEW = 1;

/** The component Angular placed on `element`. The debug API that reads it is missing in a production build. */
const componentAt = (element: Element) => {
  const context = getLContext(element);
  const view = context?.lView as unknown as unknown[] | null | undefined;
  if (!context || !view) return null;
  const { data } = view[TVIEW] as { data: ({ directiveStart: number; componentOffset: number } | null)[] };
  const node = data[context.nodeIndex];

  return node && node.componentOffset > -1 ? (view[node.directiveStart + node.componentOffset] as object) : null;
};

const inputNodesOf = (component: object) => {
  const { inputs } = (component.constructor as unknown as { ɵcmp: { inputs: Record<string, readonly [string]> } }).ɵcmp;

  return new Map(
    Object.entries(inputs).flatMap(([key, [property]]) => {
      const read = (component as Record<string, unknown>)[property];
      const node = typeof read === 'function' ? (read as unknown as Record<symbol, InputNode>)[SIGNAL] : undefined;

      return node && 'applyValueToInputSignal' in node && !node.transformFn ? [[key, node] as const] : [];
    }),
  );
};

/** Angular keeps a symbol in a required input until the page around the component was drawn once. */
const isUnset = (value: unknown) => typeof value === 'symbol';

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

/** Writes trial values into the inputs of a drawn component and gives the page's own values back. */
export const componentTrial = () => {
  const writtenIn = new WeakMap<object, Map<string, Written>>();
  let shown: object | null = null;

  const write = (component: object, values: Readonly<Record<string, InputValue>>) => {
    const written = writtenIn.get(component) ?? new Map<string, Written>();
    writtenIn.set(component, written);
    const originals: ShownInputs = {};
    const nodes = [...inputNodesOf(component)];
    if (nodes.some(([, node]) => isUnset(node.value))) return null;
    for (const [key, node] of nodes) {
      const before = written.get(key);
      const original = before && Object.is(before.written, node.value) ? before.original : node.value;
      const isTried = Object.hasOwn(values, key);
      const next = isTried ? values[key] : original;
      if (isTried) written.set(key, { original, written: values[key] as InputValue });
      else written.delete(key);
      if (!Object.is(next, node.value)) node.applyValueToInputSignal(node, next);
      if (original === undefined) originals[key] = {};
      else if (isInputValue(original)) originals[key] = { value: original };
    }

    return originals;
  };

  return {
    /** The values the page gives the component on `element`, after `values` replaced some of them. */
    show: (element: Element | null, values: Readonly<Record<string, InputValue>>): ShownInputs | null => {
      const component = element && componentAt(element);
      if (shown && shown !== component) write(shown, {});
      shown = component;

      return component && write(component, values);
    },
  };
};
