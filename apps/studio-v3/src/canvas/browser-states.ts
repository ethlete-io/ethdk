/* eslint-disable ethlete/no-dom-query -- a drawing names an element of the agent's own markup; no Angular query sees it */
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { AngularRenderer } from '@ethlete/core';
import {
  markIdleColumns,
  operatedIn,
  pointedIn,
  sizeTitles,
  USE_IDLE_ATTRIBUTE,
  USE_WHEN_ATTRIBUTE,
} from './sdk-use-rows.ts';
import { placesWithRule } from './state-rules.ts';

export const WHEN_ATTRIBUTE = 'data-when';
const WANTED_ATTRIBUTE = 'data-studio-force';
const FORCED_ATTRIBUTE = 'data-studio-forced';

const STATES_AT_END = /(?:(?<!\\):[a-z-]+)+$/iu;
/** The browser gives these to all around the element too. */
const REACHES_AROUND = ['hover', 'active', 'focus-within'];
/** Any element can be in one of these, the strongest first. */
const POINTER_STATES = ['active', 'hover'];
const OWN_COMPONENT = 'studio-component-';

/** A press on one of these shows its focus too, on any other only a key does. */
const KEEPS_FOCUS_LOOK = ':read-write, [role="combobox"]';

type NamedElement = { words: string; element: Element | null };

/** `words` and `element` are those of the first one that is not found, else of the first one. */
export type NamedState = NamedElement & {
  all: readonly (NamedElement & { isInDrawing: boolean; isInUse?: boolean })[];
};

type SearchedIn = { drawing: Element; host: HTMLElement; isPage: boolean };

const matches = (element: Element, selector: string) => {
  try {
    return element.matches(selector);
  } catch {
    return false;
  }
};

const partsOf = (words: string, component: string | null) => {
  const states = STATES_AT_END.exec(words)?.[0] ?? '';

  return {
    place: words.slice(0, words.length - states.length).trim() || (component === null ? '' : `[${component}]`),
    states: states.split(':').filter(Boolean),
  };
};

const statesOnElement = (states: readonly string[]) => {
  const all = new Set(states);
  if (all.has('focus-visible')) all.add('focus');
  if (all.has('focus')) all.add('focus-within');

  return [...all];
};

/** The element in `drawing` that `words` name, the one already in most of their states first. */
const elementNamedBy = ({ place, states }: ReturnType<typeof partsOf>, { drawing, host, isPage }: SearchedIn) => {
  const found = [drawing, ...drawing.querySelectorAll('*')].filter((one) => one !== host && matches(one, place));
  const seen = isPage ? found.filter((one) => one.checkVisibility()) : [];
  const ownStatesOf = (one: Element) => states.filter((state) => matches(one, `:${state}`)).length;

  return (seen.length ? seen : found).reduce<Element | null>(
    (best, one) => (best && ownStatesOf(best) >= ownStatesOf(one) ? best : one),
    null,
  );
};

/** The place a drawing of the page names when all it shows is in one state at the same time. */
const EVERYWHERE = '*';

/** Marks what the drawing under `host` wants to be shown in states of the browser, each with all around it; null when it names none. The drawing names one on its top element, and each element in it can name its own. Without a `component` the drawing is the page itself and `when` names it. */
export const markStates = (
  host: HTMLElement,
  { component, when, renderer }: { component: string | null; when?: string; renderer: AngularRenderer },
): NamedState | null => {
  const isPage = component === null;
  const drawings = isPage
    ? [host]
    : host.querySelectorAll(`[data-studio-alone][${WHEN_ATTRIBUTE}], [data-studio-alone] [${WHEN_ATTRIBUTE}]`);
  const wanted = new Map<Element, Set<string>>();
  const want = (element: Element | null, onElement: readonly string[]) => {
    const around = onElement.filter((state) => REACHES_AROUND.includes(state));
    for (let one = element; one && one !== host; one = one.parentElement) {
      const states = wanted.get(one) ?? new Set();
      for (const state of one === element ? onElement : around) states.add(state);
      wanted.set(one, states);
    }
  };
  const drawn = [...drawings].flatMap((drawing) => {
    const words = isPage ? when : drawing.getAttribute(WHEN_ATTRIBUTE)?.trim();
    if (!words) return [];
    const isInDrawing = !isPage && !drawing.matches('[data-studio-alone]');
    const parts = partsOf(words, isInDrawing ? WHEN_ATTRIBUTE : component);
    const element = isInDrawing && words.startsWith(':') ? drawing : elementNamedBy(parts, { drawing, host, isPage });
    const onElement = statesOnElement(parts.states);
    if (isPage && parts.place === EVERYWHERE)
      for (const one of host.querySelectorAll('*')) wanted.set(one, new Set(onElement));
    want(element, onElement);

    return [{ words, element, isInDrawing }];
  });
  const idleIn = () => [...host.querySelectorAll<HTMLElement>(`[data-studio-alone] [${USE_IDLE_ATTRIBUTE}]`)];
  const idleBefore = idleIn();
  // Order: a hidden row has nothing visible to operate, so all are shown before one is searched.
  for (const one of idleBefore) renderer.removeAttribute(one, USE_IDLE_ATTRIBUTE);
  const places = new Map<string, readonly string[]>();
  const placesFor = (states: readonly string[]) => {
    const state = POINTER_STATES.find((one) => states.includes(one));
    if (!state || !component?.startsWith(OWN_COMPONENT)) return [];
    const known = places.get(state) ?? placesWithRule(host.ownerDocument, state);
    places.set(state, known);

    return known;
  };
  const used = [...host.querySelectorAll<HTMLElement>(`[data-studio-alone] [${USE_WHEN_ATTRIBUTE}]`)].flatMap((row) => {
    const words = row.getAttribute(USE_WHEN_ATTRIBUTE) ?? '';
    const { states } = partsOf(words, null);
    const pointed = placesFor(states);
    const element = pointed.length ? pointedIn(row, pointed) : operatedIn(row);
    if (!element) {
      renderer.setAttribute(row, USE_IDLE_ATTRIBUTE, '');

      return [];
    }
    const isPressedField = states.includes('active') && element.matches(KEEPS_FOCUS_LOOK);
    want(element, statesOnElement(isPressedField ? [...states, 'focus-visible'] : states));

    return [{ words, element, isInDrawing: true, isInUse: true }];
  });
  markIdleColumns(host, renderer);
  const idle = idleIn();
  if (idle.length !== idleBefore.length || idle.some((one, at) => one !== idleBefore[at])) sizeTitles(host, renderer);
  const all = [...drawn, ...used];
  for (const one of host.querySelectorAll(`[${WANTED_ATTRIBUTE}]`)) if (!wanted.has(one)) wanted.set(one, new Set());
  for (const [one, states] of wanted)
    renderer.setAttribute(one as HTMLElement, WANTED_ATTRIBUTE, [...states].join(' '));
  const named = all.find(({ element }) => !element) ?? all[0];

  return named ? { words: named.words, element: named.element, all } : null;
};

export const forcedStatesOf = (element: Element) =>
  (element.getAttribute(FORCED_ATTRIBUTE) ?? '').split(' ').filter(Boolean);

/** The element under `row` that is in the states asked for; those around it only follow. */
export const deepestForcedIn = (row: HTMLElement) =>
  [row, ...row.querySelectorAll('*')].filter((one) => one.getAttribute(FORCED_ATTRIBUTE)).at(-1) ?? null;

/** Whether the main process has forced all that `markStates` marked under `host`. */
export const areStatesForced = (host: HTMLElement) =>
  [...host.querySelectorAll(`[${WANTED_ATTRIBUTE}]`)].every(
    (one) => one.getAttribute(FORCED_ATTRIBUTE) === one.getAttribute(WANTED_ATTRIBUTE),
  );

/** Takes back what `markStates` asked for under `host`. */
export const dropStates = (host: HTMLElement, renderer: AngularRenderer) => {
  for (const one of host.querySelectorAll<HTMLElement>(`[${WANTED_ATTRIBUTE}]`)) {
    renderer.removeAttribute(one, WANTED_ATTRIBUTE);
    renderer.removeAttribute(one, FORCED_ATTRIBUTE);
  }
};

/** Call it after elements under `host` moved in the DOM: the browser forgets their forced states, but not the marks that say they are forced. Answers whether any was. */
export const forgetForced = (host: HTMLElement, renderer: AngularRenderer) => {
  const forced = [...host.querySelectorAll<HTMLElement>(`[${FORCED_ATTRIBUTE}]`)];
  for (const one of forced) renderer.removeAttribute(one, FORCED_ATTRIBUTE);

  return forced.length > 0;
};

/** What `host` shows, as elements that nothing runs in; `markStates` marks count for them too. */
export const stillCopyOf = (host: HTMLElement, renderer: AngularRenderer) => {
  const copy = host.cloneNode(true) as HTMLElement;
  for (const one of copy.querySelectorAll<HTMLElement>(`[${FORCED_ATTRIBUTE}]`))
    renderer.removeAttribute(one, FORCED_ATTRIBUTE);
  // Two checked radio buttons of one name would uncheck the one in the picture.
  for (const one of copy.querySelectorAll<HTMLElement>('input[type="radio"]')) renderer.removeAttribute(one, 'name');

  return copy.children;
};

export const isShownAsNamed = ({ all }: NamedState, component: string | null) =>
  all.every(({ words, element, isInDrawing, isInUse }) => {
    const itself = isInUse ? '' : `[${isInDrawing ? WHEN_ATTRIBUTE : component}]`;

    return !!element && matches(element, words.startsWith(':') ? itself + words : words);
  });
