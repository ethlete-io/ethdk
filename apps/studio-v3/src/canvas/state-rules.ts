const STATES = /:(?:hover|active|focus-visible|focus-within|focus)(?![\w-])/giu;
const PSEUDO_ELEMENTS = /::[\w-]+(?:\([^)]*\))?/gu;
const COMBINATORS = ' >+~';

/** The end of what stands at `from` in a selector, `step` by `step`, before one of `ends` or the bracket around it. */
const edgeFrom = (selector: string, { from, step, ends }: { from: number; step: 1 | -1; ends: string }) => {
  let depth = 0;
  let at = from;
  for (; at >= 0 && at < selector.length; at += step) {
    const char = selector.charAt(at);
    if ('([])'.includes(char)) {
      depth += '(['.includes(char) === step > 0 ? 1 : -1;
      if (depth < 0) break;
    } else if (!depth && ends.includes(char)) break;
  }

  return at;
};

/** What of `selector` names the element that is in the state at `start` to `end`. */
const placeAround = (selector: string, { start, end }: { start: number; end: number }): string => {
  const left = edgeFrom(selector, { from: start - 1, step: -1, ends: ',' }) + 1;
  const right = edgeFrom(selector, { from: end, step: 1, ends: `,${COMBINATORS}` });
  const place = `${selector.slice(left, start)}${selector.slice(end, right)}`.replaceAll(STATES, '').trim();
  if (place) return /[>+~]$/u.test(place) ? `${place} *` : place;
  if (selector.charAt(left - 1) !== '(') return '*';
  const name = /:[\w-]+$/u.exec(selector.slice(0, left - 1));

  return name
    ? placeAround(selector, { start: name.index, end: edgeFrom(selector, { from: right, step: 1, ends: '' }) + 1 })
    : '*';
};

/** The selectors of the elements that `selector` gives another look in the state `state` of the browser. */
export const placesInState = (selector: string, state: string) =>
  [...selector.matchAll(STATES)]
    .filter(({ index, 0: found }) => found.slice(1) === state && selector.charAt(index - 1) !== '\\')
    .map(({ index, 0: found }) => placeAround(selector, { start: index, end: index + found.length }));

const rulesIn = (rules: Iterable<CSSRule>, { state, parent = '' }: { state: string; parent?: string }): string[] =>
  [...rules].flatMap((rule) => {
    const { selectorText, cssRules } = rule as Partial<CSSStyleRule>;
    const nested = selectorText?.includes('&') ? selectorText : `& ${selectorText}`;
    const selector = selectorText && parent ? nested.replaceAll('&', () => `:is(${parent})`) : (selectorText ?? parent);
    const own = selectorText ? placesInState(selector.replaceAll(PSEUDO_ELEMENTS, ''), state) : [];

    return cssRules ? [...own, ...rulesIn(cssRules, { state, parent: selector })] : own;
  });

const openRulesOf = (sheet: CSSStyleSheet) => {
  try {
    return sheet.cssRules;
  } catch {
    // The browser throws for a sheet of another origin, such as a linked font.
    return null;
  }
};

/** The selectors of all elements of `document` that have a rule for `state`. */
export const placesWithRule = (document: Document, state: string) => [
  ...new Set([...document.styleSheets].flatMap((sheet) => rulesIn(openRulesOf(sheet) ?? [], { state }))),
];
