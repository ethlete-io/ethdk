/* eslint-disable ethlete/no-dom-query -- a use holds the agent's own markup; no Angular query sees it */
import { ɵgetLContext as getLContext } from '@angular/core';
import { deepestForcedIn, forcedStatesOf, WHEN_ATTRIBUTE } from './browser-states.ts';
import { isAt, USE_WHEN_ATTRIBUTE } from './sdk-use-rows.ts';
import { placesWithRule } from './state-rules.ts';

/** An element by its tag and the names of its attributes. */
export type HeldElement = { tag: string; attributes: string[] };

/** `change` is what the state changes on the elements of the component itself, else on what it holds. `heldBy` only when the component itself does not react: the element in the state and the components it belongs to, from the inside out. */
export type OwnChange = { change: string; heldBy?: HeldElement[] };

const HOST = 0;
const TYPE = 1;
const DECLARATION_COMPONENT_VIEW = 15;
const OWN_COMPONENT = 'studio-component-';

/** The browser answers these with the size the content gave the element, or they are never seen in a picture. A variable is seen only in the properties that use it. */
const NOT_A_LOOK =
  /^(?:--.*|(?:min-|max-)?(?:width|height|inline-size|block-size)|(?:perspective|transform)-origin|cursor|pointer-events|user-select|will-change|(?:transition|animation)-.*)$/u;
/** An element itself and what its rules draw before and after it. */
const LOOKS = ['', '::before', '::after'];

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

const allOf = (use: Element) => [use, ...use.querySelectorAll('*')];

const ownElementsOf = (use: Element) => allOf(use).filter((one) => isOwnOf(use, one));

/** The values of the properties that are a look, in the order of their names. */
type Look = readonly string[];

/** Every element answers with the same properties, apart from its variables. */
const lookNamesOf = (document: Document) =>
  [...getComputedStyle(document.documentElement)].filter((name) => !NOT_A_LOOK.test(name));

/** An element that is `contents` has no box of its own, but hands its look on to what it holds. */
const isDrawn = (element: Element): boolean =>
  element.checkVisibility() ||
  (getComputedStyle(element).display === 'contents' && !!element.parentElement && isDrawn(element.parentElement));

/** Reads each element once: the one at rest is compared with every state. One that is not drawn has no look; the browser works out each of its values anew. */
const looksReader = (names: readonly string[]) => {
  const known = new Map<Element, ReadonlyMap<string, Look | null>>();
  const lookOf = (element: Element, pseudo: string): Look | null => {
    const style = getComputedStyle(element, pseudo || undefined);
    if (pseudo && style.content === 'none') return null;

    return names.map((name) => style.getPropertyValue(name));
  };

  return (element: Element) => {
    const looks =
      known.get(element) ?? new Map(LOOKS.map((pseudo) => [pseudo, isDrawn(element) ? lookOf(element, pseudo) : null]));
    known.set(element, looks);

    return looks;
  };
};

const changesOf = (names: readonly string[], { rest, now }: { rest?: Look | null; now?: Look | null }) =>
  rest || now
    ? names.flatMap((name, at) => (rest?.[at] === now?.[at] ? [] : [`${name}: ${rest?.[at]} > ${now?.[at]}`]))
    : [];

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

const heldElementOf = (element: Element): HeldElement => ({
  tag: element.localName,
  attributes: element.getAttributeNames(),
});

/** `inState` and the components it belongs to in `use`, from the inside out. */
const heldByIn = (use: Element, inState: Element) => {
  const held = [inState];
  for (let host = drawnBy(inState)?.host; host instanceof Element && host !== use && use.contains(host);) {
    if (held.includes(host)) break;
    held.push(host);
    host = drawnBy(host)?.host;
  }

  return held;
};

/** Tells for the rows and cells of a drawing that are shown in a state of the browser what of the component itself changes; null for any other. */
export const ownChangesIn = (document: Document) => {
  const known = new Map<Element, Element[]>();
  const elementsOf = (use: Element) => {
    const own = known.get(use) ?? ownElementsOf(use);
    known.set(use, own);

    return own;
  };
  const names = lookNamesOf(document);
  const looksOf = looksReader(names);
  const changeBetween = (rests: readonly Element[], all: readonly Element[]) =>
    rests.length === all.length
      ? all
          .flatMap((element, at) => {
            const atRest = looksOf(rests[at] as Element);

            return [...looksOf(element)].flatMap(([pseudo, look]) =>
              changesOf(names, { rest: atRest.get(pseudo), now: look }).map((change) => `${at}${pseudo} ${change}`),
            );
          })
          .join('\n')
      : `${rests.length} > ${all.length} elements`;
  const places = new Map<string, readonly string[]>();
  const hasRuleFor = (element: Element, state: string) => {
    const known = places.get(state) ?? placesWithRule(element.ownerDocument, state);
    places.set(state, known);

    return known.some((place) => isAt(element, place));
  };
  const isReacting = (element: Element) => forcedStatesOf(element).some((state) => hasRuleFor(element, state));

  return (slot: HTMLElement): OwnChange | null => {
    const use = whenOf(slot) ? useIn(slot) : null;
    const rest = use && restOf(slot);
    const inState = use && deepestForcedIn(slot);
    if (!use || !rest || !inState) return null;
    const own = elementsOf(use);
    const change = changeBetween(elementsOf(rest), own);
    if (change) return { change };
    const [all, allAtRest] = [allOf(use), allOf(rest)];
    if (own.includes(inState) || own.some(isReacting)) return { change: changeBetween(allAtRest, all) };
    const heldBy = heldByIn(use, inState);
    const outermost = heldBy.at(-1) ?? inState;
    const outermostAtRest = allAtRest[all.indexOf(outermost)];

    return {
      change: outermostAtRest ? changeBetween(allOf(outermostAtRest), allOf(outermost)) : '',
      heldBy: heldBy.map(heldElementOf),
    };
  };
};
