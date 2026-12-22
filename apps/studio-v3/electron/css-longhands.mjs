const SIDES = ['top', 'right', 'bottom', 'left'];
const CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
const BORDER_PARTS = ['width', 'style', 'color'];
const LINE_STYLE = /^(?:none|hidden|dotted|dashed|solid|double|groove|ridge|inset|outset|auto)$/u;
const LINE_WIDTH = /^(?:-?[\d.]+(?:[a-z]+)?|thin|medium|thick)$/u;
const COLOR =
  /^(?:#[\da-f]{3,8}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(.*\)|transparent|currentcolor|white|black)$/iu;
const GRADIENT = /^(?:repeating-)?(?:linear|radial|conic)-gradient\(.*\)$/u;
const RESET = {
  'background-color': 'transparent',
  'background-image': 'none',
  'background-position': '0 0',
  'background-size': 'auto',
  'background-repeat': 'repeat',
  'background-origin': 'padding-box',
  'background-clip': 'border-box',
  'background-attachment': 'scroll',
};
const TOGETHER = {
  flex: ['flex-grow', 'flex-shrink', 'flex-basis'],
  'flex-flow': ['flex-direction', 'flex-wrap'],
  transition: ['transition-property', 'transition-duration', 'transition-timing-function', 'transition-delay'],
  'grid-column': ['grid-column-start', 'grid-column-end'],
  'grid-row': ['grid-row-start', 'grid-row-end'],
  'grid-area': ['grid-row-start', 'grid-column-start', 'grid-row-end', 'grid-column-end'],
  'text-decoration': [
    'text-decoration-line',
    'text-decoration-style',
    'text-decoration-color',
    'text-decoration-thickness',
  ],
};
const PAIRS = {
  gap: ['row-gap', 'column-gap'],
  overflow: ['overflow-x', 'overflow-y'],
  'place-items': ['align-items', 'justify-items'],
  'place-content': ['align-content', 'justify-content'],
  'place-self': ['align-self', 'justify-self'],
};
/** Shorthands that are not taken apart here: a rule with one of them stays css. */
export const UNREAD_SHORTHAND =
  /^(?:all|animation|border-(?:image|block|inline)|columns|container|font|grid|grid-template|list-style|mask|offset|scroll-margin|scroll-padding|scroll-timeline|text-emphasis|view-timeline)$/u;

const splitOutsideBrackets = (text, isBreak) => {
  const parts = [''];
  let depth = 0;
  for (const char of text) {
    if (char === '(') depth++;
    if (char === ')') depth--;
    if (!depth && isBreak(char)) parts.push('');
    else parts[parts.length - 1] += char;
  }

  return parts.map((part) => part.trim()).filter(Boolean);
};

export const tokensOf = (value) => splitOutsideBrackets(value, (char) => /\s/u.test(char));
export const layersOf = (value) => splitOutsideBrackets(value, (char) => char === ',');

/** `value` in one spelling, so that two ways to write the same value compare equal. */
const plainValueOf = (value, prop = '') => {
  const text = value
    .trim()
    .replaceAll(/\s+/gu, ' ')
    .replaceAll(/\s*([,/])\s*/gu, '$1')
    .replaceAll(/\(\s+|\s+\)/gu, (bracket) => bracket.trim())
    .replaceAll(/(?<![\w.#-])0+(?=\.\d)/gu, '')
    .replaceAll(/(?<![\w.#-])0(?:px|rem|em)\b/gu, '0');
  const percent = prop === 'opacity' && /^([\d.]+)%$/u.exec(text);

  return percent ? String(Number(percent[1]) / 100).replace(/^0\./u, '.') : text;
};

const physicalOf = (prop) => {
  if (prop === 'inset-inline') return ['left', 'right'];
  if (prop === 'inset-block') return ['top', 'bottom'];
  const [, box, axis, end] = /^(margin|padding|inset|border)-(inline|block)(?:-(start|end))?$/u.exec(prop) ?? [];
  if (!box || (box === 'border' && !end)) return null;
  const sides = axis === 'inline' ? ['left', 'right'] : ['top', 'bottom'];
  const names = end ? [sides[end === 'start' ? 0 : 1]] : sides;

  return names.map((side) => (box === 'inset' ? side : `${box}-${side}`));
};

const boxOf = (names, tokens) => names.map((name, at) => [name, tokens[at] ?? tokens[at - 2] ?? tokens[0]]);

const lineOf = (names, tokens) => {
  const found = {};
  for (const token of tokens) {
    const part = LINE_STYLE.test(token) ? 'style' : LINE_WIDTH.test(token) ? 'width' : 'color';
    if (found[part]) return null;
    found[part] = token;
  }
  if (tokens.length === 1 && found.color) return null;
  const initial = { width: 'medium', style: 'none', color: 'currentcolor' };

  return names.flatMap((name) =>
    BORDER_PARTS.map((part) => [`${name}-${part}`, found[part] ?? initial[part], !found[part]]),
  );
};

/**
 * What `prop: value` sets, as `[longhand, value, isReset]`; `isReset` marks what a shorthand only puts back to its
 * initial value. Logical sides count as those of a left-to-right page. `isColor` tells whether a `var()` holds a colour.
 */
export const longhandsOf = (prop, given, isColor = () => false) => {
  const value = plainValueOf(given, prop);
  const tokens = tokensOf(value);
  const together = (names) => names.map((name) => [name, `${prop}(${value})`, false]);
  const physical = physicalOf(prop);
  if (physical) return boxOf(physical, tokens).map(([name, text]) => [name, text, false]);
  if (prop === 'margin' || prop === 'padding')
    return boxOf(
      SIDES.map((side) => `${prop}-${side}`),
      tokens,
    ).map(([name, text]) => [name, text, false]);
  if (prop === 'inset') return boxOf(SIDES, tokens).map(([name, text]) => [name, text, false]);
  if (prop === 'border-radius') {
    const corners = CORNERS.map((corner) => `border-${corner}-radius`);

    return value.includes('/') ? together(corners) : boxOf(corners, tokens).map(([name, text]) => [name, text, false]);
  }
  if (PAIRS[prop]) return PAIRS[prop].map((name, at) => [name, tokens[at] ?? tokens[0], false]);
  if (/^border-(?:width|style|color)$/u.test(prop)) {
    const part = prop.slice('border-'.length);

    return boxOf(
      SIDES.map((side) => `border-${side}-${part}`),
      tokens,
    ).map(([name, text]) => [name, text, false]);
  }
  const [, side] = /^border(?:-(top|right|bottom|left))?$/u.exec(prop) ?? [null, null];
  if (prop === 'outline' || prop === 'border' || side) {
    const names = prop === 'outline' ? [prop] : (side ? [side] : SIDES).map((name) => `border-${name}`);

    return lineOf(names, tokens) ?? names.flatMap((name) => together(BORDER_PARTS.map((part) => `${name}-${part}`)));
  }
  if (prop === 'background') {
    const own = GRADIENT.test(value) && layersOf(value).length === 1 ? 'background-image' : 'background-color';
    if (own === 'background-color' && !COLOR.test(value) && !isColor(value)) return together(Object.keys(RESET));

    return Object.entries(RESET).map(([name, initial]) =>
      name === own ? [name, value, false] : [name, initial, true],
    );
  }
  if (
    (prop === 'transition' && value === 'none') ||
    (prop === 'text-decoration' && /^(?:none|underline)$/u.test(value))
  )
    return TOGETHER[prop].map((name, at) => [name, at ? `initial(${name})` : value, at > 0]);
  if (TOGETHER[prop]) return together(TOGETHER[prop]);

  return [[prop, value, false]];
};

const VARIABLE = /^var\(\s*(--[\w-]+)\s*(?:,(.*))?\)$/u;

/** Tells for a `var()` value whether it holds a colour, from the custom properties `css` declares and the names of the SDK's colour tokens. */
export const colorCheckOf = (css) => {
  const declared = new Map();
  for (const [, name, value] of css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/gu))
    declared.set(name, [...(declared.get(name) ?? []), value.trim()]);
  const isColor = (value, seen = new Set()) => {
    if (COLOR.test(value)) return true;
    const [, name, fallback] = VARIABLE.exec(value) ?? [];
    if (!name || seen.has(name)) return false;
    if (/^--et-(?:surface|tone)-/u.test(name)) return true;
    const values = declared.get(name) ?? (fallback ? [fallback.trim()] : []);

    return values.length > 0 && values.every((one) => isColor(one, new Set([...seen, name])));
  };

  return (value) => isColor(value);
};
