import { cssOf } from './source-css.mts';

export type FixedWidth = { line: number; selector: string; declaration: string; width: number };

const WIDTH_PROPERTIES = new Set(['width', 'inline-size']);
const MIN_WIDTH_PROPERTIES = new Set(['min-width', 'min-inline-size']);
const PIXELS = /^(\d+(?:\.\d+)?)px(?:\s*!important)?$/u;
const SHRINKS = /%|vw|cq[iw]|min\(/u;
const SCROLLS = /\b(?:auto|scroll)\b/u;

type Rule = { selector: string; atRule: boolean; declarations: { property: string; value: string; line: number }[] };

const lineOf = (text: string, index: number) => text.slice(0, index).split('\n').length;

const rulesOf = (source: string, css: string, offset: number) => {
  const rules: (Rule & { insideAtRule: boolean })[] = [];
  const stack: { rule: Rule; insideAtRule: boolean }[] = [];
  let buffer = '';
  let start = 0;

  const text = css.replace(/\/\*[\s\S]*?\*\//gu, (comment) => ' '.repeat(comment.length));

  for (let index = 0; index < text.length; index++) {
    const char = text[index];

    if (char === '{') {
      const header = buffer.trim();
      const insideAtRule = stack.some((entry) => entry.rule.atRule || entry.insideAtRule);
      const rule: Rule = { selector: header, atRule: header.startsWith('@'), declarations: [] };
      stack.push({ rule, insideAtRule });
      rules.push({ ...rule, insideAtRule });
      buffer = '';
    } else if (char === ';' || char === '}') {
      const declaration = buffer.trim();
      const colon = declaration.indexOf(':');
      const owner = stack.at(-1)?.rule;

      if (owner && colon > 0)
        owner.declarations.push({
          property: declaration.slice(0, colon).trim().toLowerCase(),
          value: declaration.slice(colon + 1).trim(),
          line: lineOf(source, offset + start + buffer.indexOf(declaration)),
        });
      if (char === '}') stack.pop();
      buffer = '';
    } else {
      if (!buffer.trim()) start = index - buffer.length;
      buffer += char;
    }
  }

  return rules;
};

const trackMinimumOf = (track: string): number => {
  const minmax = /^minmax\(\s*([^,]+),/u.exec(track);
  const pixels = PIXELS.exec(minmax?.[1]?.trim() ?? track);

  return pixels ? Number(pixels[1]) : 0;
};

const tracksOf = (value: string) => {
  const tracks: string[] = [];
  let depth = 0;
  let current = '';

  for (const char of value) {
    if (char === '(') depth++;
    if (char === ')') depth--;
    if (/\s/u.test(char) && depth === 0) {
      if (current) tracks.push(current);
      current = '';
    } else current += char;
  }
  if (current) tracks.push(current);

  return tracks;
};

const gridMinimumOf = (value: string): number =>
  tracksOf(value.replace(/\[[^\]]*\]/gu, ' ')).reduce((sum, track) => {
    const repeat = /^repeat\(\s*([^,]+),\s*([\s\S]*)\)$/u.exec(track);
    if (!repeat) return sum + trackMinimumOf(track);
    const count = /^\d+$/u.test(repeat[1]?.trim() ?? '') ? Number(repeat[1]) : 1;

    return sum + count * gridMinimumOf(repeat[2] ?? '');
  }, 0);

export const fixedWidthsOf = (source: string, limit: number): FixedWidth[] => {
  let from = 0;
  const rules = cssOf(source).flatMap((css) => {
    const offset = source.indexOf(css, from);
    from = offset === -1 ? from : offset + css.length;

    return offset === -1 ? [] : rulesOf(source, css, offset);
  });
  const hasScroller = rules.some(({ declarations }) =>
    declarations.some(
      ({ property, value }) => (property === 'overflow' || property === 'overflow-x') && SCROLLS.test(value),
    ),
  );

  return rules.flatMap(({ selector, atRule, insideAtRule, declarations }) => {
    if (atRule || insideAtRule) return [];
    if (hasScroller && selector !== ':host') return [];
    const shrinks = declarations.some(
      ({ property, value }) => (property === 'max-width' || property === 'max-inline-size') && SHRINKS.test(value),
    );

    return declarations.flatMap(({ property, value, line }) => {
      const width =
        MIN_WIDTH_PROPERTIES.has(property) || (WIDTH_PROPERTIES.has(property) && !shrinks)
          ? Number(PIXELS.exec(value)?.[1] ?? 0)
          : property === 'grid-template-columns'
            ? gridMinimumOf(value)
            : 0;

      return width > limit ? [{ line, selector, declaration: `${property}: ${value}`, width }] : [];
    });
  });
};
