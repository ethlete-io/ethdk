import postcss, { type Declaration, type Node, type Rule } from 'postcss';
import { coloursIn, withoutVarFallbacks } from './colour.mts';
import { accentTokens, surfaceTokensByRole } from './product-theme.mts';

export type OwnCssUtility = { selector: string; declarations: string[]; utilities: string[] };

const KEYWORDS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  display: {
    block: 'block',
    flex: 'flex',
    grid: 'grid',
    inline: 'inline',
    'inline-block': 'inline-block',
    'inline-flex': 'inline-flex',
    'inline-grid': 'inline-grid',
    contents: 'contents',
    'flow-root': 'flow-root',
    none: 'hidden',
  },
  position: { relative: 'relative', absolute: 'absolute', fixed: 'fixed', sticky: 'sticky', static: 'static' },
  'flex-direction': {
    row: 'flex-row',
    column: 'flex-col',
    'row-reverse': 'flex-row-reverse',
    'column-reverse': 'flex-col-reverse',
  },
  'flex-wrap': { wrap: 'flex-wrap', nowrap: 'flex-nowrap', 'wrap-reverse': 'flex-wrap-reverse' },
  'align-items': {
    center: 'items-center',
    start: 'items-start',
    'flex-start': 'items-start',
    end: 'items-end',
    'flex-end': 'items-end',
    baseline: 'items-baseline',
    stretch: 'items-stretch',
  },
  'justify-content': {
    center: 'justify-center',
    start: 'justify-start',
    'flex-start': 'justify-start',
    end: 'justify-end',
    'flex-end': 'justify-end',
    'space-between': 'justify-between',
    'space-around': 'justify-around',
    'space-evenly': 'justify-evenly',
  },
  'align-self': {
    center: 'self-center',
    start: 'self-start',
    'flex-start': 'self-start',
    end: 'self-end',
    'flex-end': 'self-end',
    stretch: 'self-stretch',
  },
  'text-align': { left: 'text-left', center: 'text-center', right: 'text-right', justify: 'text-justify' },
  'text-transform': { uppercase: 'uppercase', lowercase: 'lowercase', capitalize: 'capitalize' },
  'font-style': { italic: 'italic', normal: 'not-italic' },
  'white-space': { nowrap: 'whitespace-nowrap', normal: 'whitespace-normal', pre: 'whitespace-pre' },
  'text-overflow': { ellipsis: 'text-ellipsis', clip: 'text-clip' },
  overflow: {
    hidden: 'overflow-hidden',
    auto: 'overflow-auto',
    visible: 'overflow-visible',
    scroll: 'overflow-scroll',
  },
  'overflow-x': { hidden: 'overflow-x-hidden', auto: 'overflow-x-auto', scroll: 'overflow-x-scroll' },
  'overflow-y': { hidden: 'overflow-y-hidden', auto: 'overflow-y-auto', scroll: 'overflow-y-scroll' },
  'object-fit': { cover: 'object-cover', contain: 'object-contain', fill: 'object-fill' },
  cursor: { pointer: 'cursor-pointer', default: 'cursor-default' },
  'flex-grow': { '1': 'grow', '0': 'grow-0' },
  'flex-shrink': { '1': 'shrink', '0': 'shrink-0' },
  flex: { '1': 'flex-1', none: 'flex-none', auto: 'flex-auto' },
  'text-decoration': { underline: 'underline', none: 'no-underline', 'line-through': 'line-through' },
};

const FONT_WEIGHTS: Readonly<Record<string, string>> = {
  '100': 'font-thin',
  '200': 'font-extralight',
  '300': 'font-light',
  '400': 'font-normal',
  normal: 'font-normal',
  '500': 'font-medium',
  '600': 'font-semibold',
  '700': 'font-bold',
  bold: 'font-bold',
  '800': 'font-extrabold',
  '900': 'font-black',
};

const SPACING_PREFIXES: Readonly<Record<string, string>> = {
  padding: 'p',
  'padding-top': 'pt',
  'padding-right': 'pr',
  'padding-bottom': 'pb',
  'padding-left': 'pl',
  'padding-inline': 'px',
  'padding-block': 'py',
  margin: 'm',
  'margin-top': 'mt',
  'margin-right': 'mr',
  'margin-bottom': 'mb',
  'margin-left': 'ml',
  'margin-inline': 'mx',
  'margin-block': 'my',
  gap: 'gap',
  'row-gap': 'gap-y',
  'column-gap': 'gap-x',
};

const ARBITRARY_PREFIXES: Readonly<Record<string, string>> = {
  'font-size': 'text',
  'line-height': 'leading',
  'letter-spacing': 'tracking',
};

const COLOUR_PROPERTIES: Readonly<Record<string, string>> = {
  color: 'text',
  background: 'bg',
  'background-color': 'bg',
  'border-color': 'border',
  fill: 'fill',
  stroke: 'stroke',
};

const COLOUR_TOKENS = new Set<string>([...surfaceTokensByRole.flatMap(([, tokens]) => tokens), ...accentTokens]);

const colourUtilityNameOf = (token: string) => token.replace(/^--et-/u, '').replace(/^theme-color-/u, '');

const arbitraryOf = (value: string) => `[${value.trim().replace(/\s+/gu, '_')}]`;

const SPACING_CALC = /^calc\(\s*var\(--et-spacing(?:\s*,[^)]*)?\)\s*\*\s*(-?[\d.]+)\s*\)$/u;
const SIMPLE_LENGTH = /^-?[\d.]+(?:px|rem|em|%|vw|vh|ch|cqi)?$|^var\(--[\w-]+\)$|^calc\([^;]*\)$/u;

const spacingValueOf = (value: string) => {
  const trimmed = value.trim();
  if (trimmed === 'auto') return 'auto';
  const scaled = SPACING_CALC.exec(trimmed)?.[1];
  if (scaled) return scaled;

  return SIMPLE_LENGTH.test(trimmed) ? arbitraryOf(trimmed) : null;
};

const spacingUtilitiesOf = (prefix: string, value: string): string[] => {
  const parts = value.trim().split(/\s+(?![^(]*\))/u);
  const [first, second] = parts.map(spacingValueOf);
  if (parts.length === 1 && first) return [`${prefix}-${first}`];
  if (parts.length === 2 && first && second && ['p', 'm'].includes(prefix))
    return [`${prefix}y-${first}`, `${prefix}x-${second}`];

  return [];
};

const utilitiesOf = ({ prop, value }: Declaration): string[] => {
  const property = prop.toLowerCase();
  const text = value.trim();
  const keyword = KEYWORDS[property]?.[text.toLowerCase()];
  if (keyword) return [keyword];

  const spacing = SPACING_PREFIXES[property];
  if (spacing) return spacingUtilitiesOf(spacing, text);

  const weight = FONT_WEIGHTS[text.toLowerCase()];
  if (property === 'font-weight') return weight ? [weight] : [];

  const arbitrary = ARBITRARY_PREFIXES[property];
  if (arbitrary) return SIMPLE_LENGTH.test(text) ? [`${arbitrary}-${arbitraryOf(text)}`] : [];

  if (property === 'font-family') {
    if (text === 'var(--et-font-family)') return ['font-sans'];
    if (text === 'var(--et-font-family-heading)') return ['font-heading'];

    return [];
  }

  if ((property === 'width' || property === 'height') && text === '100%')
    return [property === 'width' ? 'w-full' : 'h-full'];

  if (property === 'border-radius') {
    const radius = /^var\(--et-radius-([\w-]+)\)$/u.exec(text)?.[1];
    if (radius) return [`rounded-${radius}`];

    return SIMPLE_LENGTH.test(text) ? [`rounded-${arbitraryOf(text)}`] : [];
  }

  const colourPrefix = COLOUR_PROPERTIES[property];
  const token = /^var\((--et-[\w-]+)\)$/u.exec(text)?.[1];
  if (colourPrefix && token && COLOUR_TOKENS.has(token)) return [`${colourPrefix}-${colourUtilityNameOf(token)}`];

  if (property === 'grid-template-columns') {
    const columns = /^repeat\(\s*(\d+)\s*,\s*(?:1fr|minmax\(0,\s*1fr\))\s*\)$/u.exec(text)?.[1];

    return [columns ? `grid-cols-${columns}` : `grid-cols-${arbitraryOf(text)}`];
  }

  return [];
};

const hasKeptContext = (node: Declaration) => {
  for (let parent: Node | undefined = node.parent; parent; parent = parent.parent) {
    if (parent.type === 'atrule') return true;
    if (parent.type === 'rule' && /:|&/u.test((parent as Rule).selector)) return true;
  }

  return false;
};

const declarationKeyOf = (selector: string, prop: string, value: string) => `${selector}\n${prop}: ${value}`;

const declarationKeysOf = (css: readonly string[]) => {
  const keys = new Set<string>();
  for (const block of css) {
    try {
      postcss.parse(block).walkDecls(({ parent, prop, value }) => {
        if (parent?.type === 'rule') keys.add(declarationKeyOf((parent as Rule).selector, prop, value));
      });
    } catch {
      continue;
    }
  }

  return keys;
};

/**
 * The declarations of a direction's own CSS that a Tailwind utility on the element does as well (layout, spacing,
 * font, colour from a theme token), grouped by selector. `:host`, at-rules (keyframes, media, container), pseudo
 * selectors, declarations a change sketch keeps from its base part (same selector and value) and anything without a matching utility
 * stay.
 */
export const ownCssUtilitiesOf = (css: readonly string[], baseCss: readonly string[] = []) => {
  const unchanged = declarationKeysOf(baseCss);
  const bySelector = new Map<string, OwnCssUtility>();

  for (const block of css) {
    let root: postcss.Root;
    try {
      root = postcss.parse(block);
    } catch {
      continue;
    }

    root.walkDecls((declaration) => {
      if (declaration.prop.startsWith('--') || hasKeptContext(declaration)) return;
      const rule = declaration.parent;
      if (rule?.type !== 'rule') return;
      if (unchanged.has(declarationKeyOf(rule.selector, declaration.prop, declaration.value))) return;
      const text = `${declaration.prop}: ${declaration.value}`;
      const utilities = utilitiesOf(declaration);
      if (!utilities.length) return;

      const found = bySelector.get(rule.selector) ?? { selector: rule.selector, declarations: [], utilities: [] };
      found.declarations.push(text);
      found.utilities.push(...utilities);
      bySelector.set(rule.selector, found);
    });
  }

  return [...bySelector.values()];
};

const MAX_LISTED = 6;

export const ownCssUtilityMessageOf = (key: string, found: readonly OwnCssUtility[]) => {
  const listed = found
    .slice(0, MAX_LISTED)
    .map(
      ({ selector, declarations, utilities }) => `${selector} { ${declarations.join('; ')} } -> ${utilities.join(' ')}`,
    );
  const more = found.length > MAX_LISTED ? ` +${found.length - MAX_LISTED} weitere` : '';

  return (
    `Richtung ${key}: eigenes CSS, wo ein Tailwind-Utility dasselbe tut: ${listed.join('; ')}${more} - setze die ` +
    'Utilities als Klassen ins Markup und lösche die Deklarationen; eigenes CSS bleibt nur, wo kein Utility reicht ' +
    '(SVG-Pfade, Keyframes, Gerüst auf :host).'
  );
};

const NAMED_COLOURS = new Set(
  (
    'white black red green blue yellow orange purple pink gray grey silver gold navy teal cyan magenta brown maroon ' +
    'lime olive aqua fuchsia indigo violet crimson coral salmon tomato khaki turquoise lavender beige ivory ' +
    'whitesmoke gainsboro lightgray lightgrey darkgray darkgrey dimgray dimgrey slategray slategrey'
  ).split(' '),
);
const COLOURED_PROPERTY = /color|background|border|outline|fill|stroke|shadow|filter/u;
const CHANNEL_TRIPLE = /^(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})$/u;
const COLOUR_ATTRIBUTE = /\b(?:fill|stroke|stop-color|flood-color|lighting-color)\s*=\s*"([^"]*)"/gu;

const namedColoursOf = (value: string) =>
  [...withoutVarFallbacks(value).matchAll(/(?<![\w-])([a-z]+)(?![\w(-])/giu)]
    .map(([, word = '']) => word.toLowerCase())
    .filter((word) => NAMED_COLOURS.has(word));

/**
 * The fixed colours the hex/function scan misses: named colours in a colour declaration, a custom property that
 * holds three bare channels (a colour reached through `rgb(var(--x))`), and a colour in an SVG paint attribute.
 */
export const looseColoursOf = (source: string, css: readonly string[]): string[] => {
  const found: string[] = [];

  for (const block of css) {
    let root: postcss.Root;
    try {
      root = postcss.parse(block);
    } catch {
      continue;
    }

    root.walkDecls(({ prop, value }) => {
      const property = prop.toLowerCase();
      if (property.startsWith('--')) {
        if (CHANNEL_TRIPLE.test(value.trim())) found.push(`${prop}: ${value.trim()}`);

        return;
      }
      if (COLOURED_PROPERTY.test(property)) found.push(...namedColoursOf(value));
    });
  }

  for (const [, value = ''] of source.matchAll(COLOUR_ATTRIBUTE))
    found.push(...coloursIn(withoutVarFallbacks(value)), ...namedColoursOf(value));

  return [...new Set(found)];
};
