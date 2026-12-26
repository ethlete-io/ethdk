/* eslint-disable ethlete/no-dom-query -- a drawing names an element of the agent's own markup; no Angular query sees it */
import { AngularRenderer } from '@ethlete/core';

export const WHEN_ATTRIBUTE = 'data-when';
const WANTED_ATTRIBUTE = 'data-studio-force';
const FORCED_ATTRIBUTE = 'data-studio-forced';

const STATES_AT_END = /(?:(?<!\\):[a-z-]+)+$/iu;
/** The browser gives these to all around the element too. */
const REACHES_AROUND = ['hover', 'active', 'focus-within'];

export type NamedState = { words: string; element: Element | null };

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

/** Marks what the drawing under `host` wants to be shown in a state of the browser, with all around it; null when it names none. Without a `component` the drawing is the page itself and `when` names it. */
export const markStates = (
  host: HTMLElement,
  { component, when, renderer }: { component: string | null; when?: string; renderer: AngularRenderer },
): NamedState | null => {
  const drawing = component === null ? host : host.querySelector(`[data-studio-alone][${WHEN_ATTRIBUTE}]`);
  const words = component === null ? when : drawing?.getAttribute(WHEN_ATTRIBUTE)?.trim();
  const wanted = new Map<Element, string>();
  let element: Element | null = null;
  if (drawing && words) {
    const { place, states } = partsOf(words, component);
    const found = [drawing, ...drawing.querySelectorAll('*')].filter((one) => one !== host && matches(one, place));
    const seen = component === null ? found.filter((one) => one.checkVisibility()) : [];
    const named = seen.length ? seen : found;
    const ownStatesOf = (one: Element) => states.filter((state) => matches(one, `:${state}`)).length;
    element = named.reduce<Element | null>(
      (best, one) => (best && ownStatesOf(best) >= ownStatesOf(one) ? best : one),
      null,
    );
    const onElement = statesOnElement(states);
    const around = onElement.filter((state) => REACHES_AROUND.includes(state));
    for (let one = element; one && one !== host; one = one.parentElement)
      wanted.set(one, (one === element ? onElement : around).join(' '));
  }
  for (const one of host.querySelectorAll(`[${WANTED_ATTRIBUTE}]`)) if (!wanted.has(one)) wanted.set(one, '');
  for (const [one, states] of wanted) renderer.setAttribute(one as HTMLElement, WANTED_ATTRIBUTE, states);

  return words ? { words, element } : null;
};

/** Whether the main process has forced all that `markStates` marked under `host`. */
export const areStatesForced = (host: HTMLElement) =>
  [...host.querySelectorAll(`[${WANTED_ATTRIBUTE}]`)].every(
    (one) => one.getAttribute(FORCED_ATTRIBUTE) === one.getAttribute(WANTED_ATTRIBUTE),
  );

/** What `host` shows, as elements that nothing runs in; `markStates` marks count for them too. */
export const stillCopyOf = (host: HTMLElement, renderer: AngularRenderer) => {
  const copy = host.cloneNode(true) as HTMLElement;
  for (const one of copy.querySelectorAll<HTMLElement>(`[${FORCED_ATTRIBUTE}]`))
    renderer.removeAttribute(one, FORCED_ATTRIBUTE);
  // Two checked radio buttons of one name would uncheck the one in the picture.
  for (const one of copy.querySelectorAll<HTMLElement>('input[type="radio"]')) renderer.removeAttribute(one, 'name');

  return copy.children;
};

export const isShownAsNamed = ({ words, element }: NamedState, component: string | null) =>
  !!element && matches(element, words.startsWith(':') ? `[${component}]${words}` : words);
