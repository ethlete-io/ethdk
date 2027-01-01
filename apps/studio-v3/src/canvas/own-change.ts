/* eslint-disable ethlete/no-dom-query -- a use holds the agent's own markup; no Angular query sees it */
import { ɵgetLContext as getLContext } from '@angular/core';
import { deepestForcedIn, WHEN_ATTRIBUTE } from './browser-states.ts';
import { USE_WHEN_ATTRIBUTE } from './sdk-use-rows.ts';

/** `change` is what the state changes on the elements of the component itself, empty for nothing. `isHeld` when only something the component holds is in the state and changes. */
export type OwnChange = { change: string; isHeld: boolean };

const HOST = 0;
const TYPE = 1;
const DECLARATION_COMPONENT_VIEW = 15;
const OWN_COMPONENT = 'studio-component-';

/** The browser answers these with the size the content gave the element, or they are never seen in a picture. */
const NOT_A_LOOK =
  /^(?:(?:min-|max-)?(?:width|height|inline-size|block-size)|(?:perspective|transform)-origin|cursor|pointer-events|user-select|will-change|(?:transition|animation)-.*)$/u;
const PSEUDO_ELEMENTS = ['::before', '::after'];

const drawnBy = (element: Element) => {
  const context = getLContext(element);
  const view = context?.lView as unknown as unknown[] | null | undefined;
  if (!context || !view) return null;
  const component = view[DECLARATION_COMPONENT_VIEW] as unknown[] | undefined;
  const slot = view[context.nodeIndex];
  const own = Array.isArray(slot) && slot[TYPE] === true ? slot[HOST] : slot;

  return { host: component?.[HOST] ?? null, isComponent: Array.isArray(own) };
};

/** Whether the template of the component on `use` draws `element`. A component of the SDK draws the components in its own template too; one of the product only uses them. */
const isOwnOf = (use: Element, element: Element) => {
  if (element === use) return true;
  const isProducts = use.getAttributeNames().some((name) => name.startsWith(OWN_COMPONENT));
  const drawn = drawnBy(element);
  if (isProducts) return drawn?.host === use && !drawn.isComponent;
  for (let host = drawn?.host; host instanceof Element && use.contains(host);) {
    if (host === use) return true;
    const next = drawnBy(host)?.host;
    if (next === host) return false;
    host = next;
  }

  return false;
};

const ownElementsOf = (use: Element) => [use, ...use.querySelectorAll('*')].filter((one) => isOwnOf(use, one));

const changesOf = (rest: CSSStyleDeclaration, now: CSSStyleDeclaration) =>
  [...now].flatMap((name) => {
    if (NOT_A_LOOK.test(name)) return [];
    const [from, to] = [rest.getPropertyValue(name), now.getPropertyValue(name)];

    return from === to ? [] : [`${name}: ${from} > ${to}`];
  });

const changeBetween = (rests: readonly Element[], own: readonly Element[]) =>
  rests.length === own.length
    ? own
        .flatMap((element, at) => {
          const rest = rests[at] as Element;

          return [undefined, ...PSEUDO_ELEMENTS].flatMap((pseudo) => {
            const [from, to] = [getComputedStyle(rest, pseudo), getComputedStyle(element, pseudo)];
            if (pseudo && from.content === 'none' && to.content === 'none') return [];

            return changesOf(from, to).map((change) => `${at}${pseudo ?? ''} ${change}`);
          });
        })
        .join('\n')
    : `${rests.length} > ${own.length} elements`;

const SLOT_IN_CELL = ':scope > :not([data-use-cell-title])';

/** A part that needs nothing around it stands in the cell itself. */
const useIn = (slot: Element | null | undefined) =>
  slot?.matches('[data-use-row], [data-use-cell]') ? slot.querySelector('[data-use]') : (slot ?? null);

const whenOf = (slot: Element) => slot.getAttribute(USE_WHEN_ATTRIBUTE) ?? slot.getAttribute(WHEN_ATTRIBUTE);

/** The same use at rest as the one in `slot`, a row or cell that is shown in a state of the browser. */
const restOf = (slot: HTMLElement) => {
  if (slot.dataset['useRow'] !== undefined)
    return useIn(slot.parentElement?.querySelector(':scope > [data-use-row="rest"]'));
  const when = whenOf(slot);
  const line = slot.closest<HTMLElement>('[data-use-line]');
  const column = slot.closest<HTMLElement>('[data-use-column]')?.dataset['useColumn'];
  if (column === when)
    return useIn(line?.querySelector(':scope > [data-use-column="rest"]')?.querySelector(SLOT_IN_CELL));
  if (line?.dataset['useLine'] !== when) return null;
  const cells = line?.parentElement?.querySelectorAll<HTMLElement>(
    ':scope > [data-use-line="rest"] > [data-use-column]',
  );

  return useIn([...(cells ?? [])].find(({ dataset }) => dataset['useColumn'] === column)?.querySelector(SLOT_IN_CELL));
};

/** Tells for the rows and cells of a drawing that are shown in a state of the browser what of the component itself changes; null for any other. */
export const ownChangesIn = () => {
  const known = new Map<Element, Element[]>();
  const elementsOf = (use: Element) => {
    const own = known.get(use) ?? ownElementsOf(use);
    known.set(use, own);

    return own;
  };

  return (slot: HTMLElement): OwnChange | null => {
    const use = whenOf(slot) ? useIn(slot) : null;
    const rest = use && restOf(slot);
    const inState = use && deepestForcedIn(slot);
    if (!use || !rest || !inState) return null;
    const change = changeBetween(elementsOf(rest), elementsOf(use));

    return { change, isHeld: !change && use !== inState && use.contains(inState) && !isOwnOf(use, inState) };
  };
};
