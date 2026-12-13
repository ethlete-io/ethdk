import { coloursIn, withoutVarFallbacks } from './colour.mts';
import { declaredVarsOf, type ThemeVars } from './product-theme.mts';

type CssBlocks = { selectors: string[]; declarations: string[] };

export const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

export type CssDeclaration = { property: string; value: string };

/** The `property: value` pairs of a declaration block, the property lower-cased, both trimmed. */
export const declarationsOf = (body: string): CssDeclaration[] =>
  body.split(';').flatMap((entry) => {
    const colon = entry.indexOf(':');

    return colon > 0
      ? [{ property: entry.slice(0, colon).trim().toLowerCase(), value: entry.slice(colon + 1).trim() }]
      : [];
  });

/** The rules of a CSS text without nesting: each rule's comma-separated selectors and its declaration block. */
export const flatRulesOf = (css: string) =>
  [...withoutComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map(([, selectors = '', body = '']) => ({
    selectors: selectors.split(',').map((selector) => selector.trim()),
    body,
  }));

export const cssBlocksOf = (css: string): CssBlocks => {
  const selectors: string[] = [];
  const declarations: string[] = [];
  let buffer = '';

  const flush = (into: string[]) => {
    const text = buffer.trim();

    if (text && !text.startsWith('@')) into.push(text);
    buffer = '';
  };

  for (const char of withoutComments(css)) {
    if (char === '{') flush(selectors);
    else if (char === ';' || char === '}') flush(declarations);
    else buffer += char;
  }

  flush(declarations);

  return { selectors, declarations };
};

export const declarationValueOf = (declaration: string) => {
  const colon = declaration.indexOf(':');

  return colon === -1 ? null : declaration.slice(colon + 1);
};

const inlineCssOf = (template: string): string[] => {
  const css: string[] = [];
  const tags = /<!--[\s\S]*?-->|<style\b[^>]*>([\s\S]*?)<\/style\s*>|<[a-z][\w-]*(?:[^>"']|"[^"]*"|'[^']*')*>/giu;
  const attributes = /\s+([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;

  for (const [tag, styleBlock] of template.matchAll(tags)) {
    if (styleBlock !== undefined) css.push(styleBlock);
    else if (!tag.startsWith('<!--')) {
      for (const [, name, doubleQuoted, singleQuoted, unquoted] of tag.matchAll(attributes)) {
        const value = doubleQuoted ?? singleQuoted ?? unquoted;

        if (name?.toLowerCase() === 'style' && value !== undefined) css.push(value);
      }
    }
  }

  return css;
};

const sourceTokensOf = (source: string) =>
  [
    ...source.matchAll(
      /(\/\/[^\r\n]*|\/\*[\s\S]*?\*\/)|`((?:\\[\s\S]|[^`\\])*)`|"((?:\\[\s\S]|[^"\\])*)"|'((?:\\[\s\S]|[^'\\])*)'|[\w$]+|\S/gu,
    ),
  ]
    .filter((token) => token[1] === undefined)
    .map((token) => [token[0], undefined, token[2] ?? token[3] ?? token[4]] as const);

/** The inline `template` literals of a component source. */
export const templatesOf = (source: string): string[] => {
  const tokens = sourceTokensOf(source);

  return tokens.flatMap((token, index) =>
    token[0] === 'template' && tokens[index + 1]?.[0] === ':' && tokens[index + 2]?.[2] !== undefined
      ? [tokens[index + 2]?.[2] ?? '']
      : [],
  );
};

export const cssOf = (source: string): string[] => {
  const tokens = sourceTokensOf(source);
  const css: string[] = [];

  for (let index = 0; index < tokens.length; index++) {
    const key = tokens[index]?.[0];

    if ((key !== 'styles' && key !== 'template') || tokens[index + 1]?.[0] !== ':') continue;

    const value = index + 2;
    const literal = tokens[value]?.[2];

    if (key === 'template' && literal !== undefined) css.push(...inlineCssOf(literal));
    if (key === 'styles' && literal !== undefined) css.push(literal);
    if (key === 'styles' && tokens[value]?.[0] === '[') {
      for (let entry = value + 1; entry < tokens.length; entry += 2) {
        const style = tokens[entry]?.[2];

        if (style === undefined) break;
        css.push(style);
        if (tokens[entry + 1]?.[0] !== ',') break;
      }
    }
  }

  return css;
};

const wholeColoursIn = (value: string) => {
  let from = 0;

  return coloursIn(value).map((colour) => {
    if (!colour.endsWith('(')) return colour;
    const start = value.indexOf(colour, from);
    const close = value.indexOf(')', start);
    from = close === -1 ? start + colour.length : close;

    return close === -1 ? colour : value.slice(start, close + 1);
  });
};

export const hardCodedColoursInCss = (css: readonly string[]): string[] => [
  ...new Set(
    css.flatMap((block) =>
      cssBlocksOf(block).declarations.flatMap((declaration) =>
        wholeColoursIn(withoutVarFallbacks(declarationValueOf(declaration) ?? '')),
      ),
    ),
  ),
];

export const sharedStylesInSource = (source: string, css: readonly string[]): string[] => {
  const encapsulation = /\bencapsulation\s*:\s*([\w.]+)/u.exec(source)?.[1];

  return [
    ...(encapsulation && encapsulation !== 'ViewEncapsulation.Emulated' ? [`encapsulation ${encapsulation}`] : []),
    ...(css.some((block) => block.includes('::ng-deep')) ? ['::ng-deep'] : []),
  ];
};

export const cssLinesOf = (source: string) =>
  cssOf(source).flatMap((css) => css.split('\n').map((line) => line.trim()));

const lineAt = (text: string, index: number) => {
  const end = text.indexOf('\n', index);

  return text.slice(text.lastIndexOf('\n', index) + 1, end === -1 ? undefined : end).trim();
};

const RENAMED_WORDS: Record<string, string> = { text: 'color' };

const wordsOf = (token: string) =>
  new Set(
    token
      .replace(/^--(?:color-)?et-/u, '')
      .split('-')
      .map((word) => RENAMED_WORDS[word] ?? word),
  );

/** The defined token whose name holds every word of an undefined one (`text` reads as `color`), shortest first. */
export const closestTokenOf = (token: string, defined: ReadonlySet<string>): string | null => {
  const words = wordsOf(token);
  let best: { name: string; extra: number } | null = null;

  for (const name of defined) {
    if (name.startsWith('--color-et-')) continue;
    const other = wordsOf(name);
    const extra = other.size - words.size;
    if (words.size >= 2 && [...words].every((word) => other.has(word)) && (!best || extra < best.extra))
      best = { name, extra };
  }

  return best?.name ?? null;
};

const CHANNEL_FUNCTIONS = new Set(['rgb', 'rgba', 'hsl', 'hsla']);

/**
 * Whether the `var(` at `index` reads a colour channel where channels belong: inside rgb()/hsl(), or as a custom
 * property's value, either directly or as the fallback of enclosing var()s.
 */
const isChannelPlace = (css: string, index: number) => {
  let depth = 0;

  for (let at = index - 1; at >= 0; at--) {
    const char = css[at];

    if (char === ')') depth++;
    else if (char === '(' && depth) depth--;
    else if (char === '(') {
      const name = /[\w-]*$/u.exec(css.slice(Math.max(0, at - 16), at))?.[0] ?? '';
      if (name !== 'var') return CHANNEL_FUNCTIONS.has(name);
    } else if (!depth && (char === ':' || char === ';' || char === '{' || char === '}')) {
      return char === ':' && /(?:^|[\s;{])--[\w-]+\s*$/u.test(css.slice(Math.max(0, at - 120), at));
    }
  }

  return false;
};

export const tokenProblemsInCss = (
  cssBlocks: readonly string[],
  theme: ThemeVars | null,
  unchangedLines: ReadonlySet<string> = new Set(),
  varPrefix = '--et-',
) => {
  const css = cssBlocks.join('\n');
  const own = declaredVarsOf(css);
  const undefinedVars = new Set<string>();
  const copiedUndefinedVars = new Set<string>();
  const channelVars = new Set<string>();

  for (const { 1: name = '', index } of css.matchAll(new RegExp(`var\\(\\s*(${varPrefix}[\\w-]+)`, 'gu'))) {
    if (own.has(name)) continue;
    if (!theme?.defined.has(name)) {
      (unchangedLines.has(lineAt(css, index)) ? copiedUndefinedVars : undefinedVars).add(name);
    } else if (theme.channels.has(name) && !isChannelPlace(css, index)) channelVars.add(name);
  }

  const replacements = Object.fromEntries(
    [...undefinedVars, ...copiedUndefinedVars].flatMap((name) => {
      const closest = theme ? closestTokenOf(name, theme.defined) : null;

      return closest ? [[name, closest]] : [];
    }),
  );

  return {
    undefinedVars: [...undefinedVars],
    copiedUndefinedVars: [...copiedUndefinedVars].filter((name) => !undefinedVars.has(name)),
    channelVars: [...channelVars],
    replacements,
  };
};

const OWN_SPACING_PROPERTY = /^(?:padding|margin|gap|row-gap|column-gap|inset)(?:-[\w-]+)?$/u;
const PLAIN_LENGTH = /^-?[\d.]+(?:rem|px|em)$/u;

/** Custom properties the CSS declares itself as one plain length and uses in two or more spacing declarations. */
export const ownSpacingVarsOf = (css: readonly string[]): string[] => {
  const { declarations } = cssBlocksOf(css.join('\n'));
  const lengths = declarations.flatMap((declaration) => {
    const name = /^(--[\w-]+)\s*:/u.exec(declaration)?.[1];

    return name && !name.startsWith('--et-') && PLAIN_LENGTH.test(declarationValueOf(declaration)?.trim() ?? '')
      ? [name]
      : [];
  });
  const uses = (name: string) =>
    declarations.filter(
      (declaration) =>
        OWN_SPACING_PROPERTY.test(declaration.split(':')[0]?.trim() ?? '') &&
        new RegExp(`var\\(\\s*${name}\\s*[,)]`, 'u').test(declaration),
    ).length;

  return [...new Set(lengths)].filter((name) => uses(name) >= 2);
};

const RADIUS_STEP_DECLARATION = /^(--et-radius-[\w-]+)\s*:/u;
const DYNAMIC_RADIUS_STEP = /--et-radius-(?=['"`$]|\{\{)/u;

/** The corner radius steps a spacing part draws as its own scale: declared `--et-radius-*` values, or names built from a step list. */
export const ownRadiusScaleOf = (source: string, css: readonly string[]): string[] => {
  const declared = cssBlocksOf(css.join('\n')).declarations.flatMap((declaration) => {
    const name = RADIUS_STEP_DECLARATION.exec(declaration)?.[1];

    return name ? [name] : [];
  });

  return [...new Set([...declared, ...(DYNAMIC_RADIUS_STEP.test(source) ? ['--et-radius-<Stufe>'] : [])])];
};

/** Whether a component's inline template holds any markup besides whitespace and HTML comments. */
export const drawsMarkup = (source: string): boolean =>
  templatesOf(source).some((template) => template.replace(/<!--[\s\S]*?-->/gu, '').trim() !== '');
