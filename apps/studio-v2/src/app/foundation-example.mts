export const spacingExampleStepsOf = (factors: readonly number[]) => {
  const closest = (target: number) =>
    factors.reduce(
      (best, factor) => (Math.abs(factor - target) < Math.abs(best - target) ? factor : best),
      factors[0] ?? target,
    );

  return { padding: closest(4), entryGap: closest(2), fieldGap: closest(3) };
};

const pxOf = (value: string) => Number(value.endsWith('px') ? value.slice(0, -2) : NaN);
const pxLabel = (pixels: number) => `${Math.round(pixels * 100) / 100}px`;

export const spacingMeasureLabel = (unit: string, length: string) => {
  const base = pxOf(unit);
  const pixels = pxOf(length);

  if (!(base > 0) || !Number.isFinite(pixels)) return null;

  return `${pxLabel(pixels)} · ×${Math.round((pixels / base) * 100) / 100}`;
};

export const clampedRadiusLabel = (radius: string, side: string) => {
  const pixels = pxOf(radius);
  const limit = pxOf(side) / 2;

  return pixels > limit ? pxLabel(limit) : null;
};

export const typeSizeLabel = (fontSize: string) => pxLabel(Number.parseFloat(fontSize));

export type TypeStep = { name: string; style: Record<string, string> };

/** The type steps a typography foundation defines, read from its CSS rules; `vars` are its own `:host` custom properties. */
export type TypeScale = { vars: Record<string, string>; base: Record<string, string>; steps: TypeStep[] };

type CssRule = { selectors: string[]; declarations: [string, string][] };

const TYPE_PROPERTIES = [
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'letter-spacing',
  'line-height',
  'text-transform',
  'color',
];
const HOST = ':host';

const splitTopLevel = (text: string, separator: string) => {
  const parts: string[] = [];
  let depth = 0;
  let buffer = '';

  for (const char of text) {
    if (char === '(') depth++;
    if (char === ')') depth--;
    if (char === separator && depth === 0) {
      parts.push(buffer);
      buffer = '';
    } else buffer += char;
  }

  return [...parts, buffer];
};

const selectorOf = (selector: string) =>
  selector.replaceAll('[_nghost-%COMP%]', HOST).replaceAll('[_ngcontent-%COMP%]', '').replace(/\s+/gu, ' ').trim();

const withoutNestedBlocks = (body: string) => {
  let flat = body;

  while (/\{[^{}]*\}/u.test(flat)) flat = flat.replace(/[^;{}]*\{[^{}]*\}/gu, '');

  return flat;
};

const rulesOf = (css: string): CssRule[] => {
  const rules: CssRule[] = [];
  const source = css.replace(/\/\*[\s\S]*?\*\//gu, '');
  let index = 0;

  while (index < source.length) {
    const open = source.indexOf('{', index);
    if (open === -1) break;

    let depth = 1;
    let close = open + 1;
    for (; close < source.length && depth; close++) {
      if (source[close] === '{') depth++;
      if (source[close] === '}') depth--;
    }

    const head = source
      .slice(Math.max(index, source.lastIndexOf('}', open) + 1, source.lastIndexOf(';', open) + 1), open)
      .trim();
    const body = source.slice(open + 1, close - 1);

    if (head.startsWith('@layer') || head.startsWith('@scope')) rules.push(...rulesOf(body));
    else if (!head.startsWith('@'))
      rules.push({
        selectors: splitTopLevel(head, ',').map(selectorOf).filter(Boolean),
        declarations: splitTopLevel(withoutNestedBlocks(body), ';').flatMap((declaration) => {
          const colon = declaration.indexOf(':');
          const name = declaration.slice(0, colon).trim().toLowerCase();
          const value = declaration.slice(colon + 1).trim();

          return colon > 0 && name && value ? [[name, value] as [string, string]] : [];
        }),
      });

    index = close;
  }

  return rules;
};

const typeStyleOf = (declarations: [string, string][]) =>
  Object.fromEntries(declarations.filter(([name]) => TYPE_PROPERTIES.includes(name)));

const ownVarOf = (value: string) => /^var\(\s*--(?!et-)([\w-]+)\s*(?:,[^)]*)?\)$/u.exec(value)?.[1] ?? null;

const lastNameOf = (selector: string) => {
  const compound = selector.split(/[\s>+~]+/u).at(-1) ?? '';
  const name = /\.([\w-]+)(?![\s\S]*\.[\w-])/u.exec(compound)?.[1] ?? /^([a-z][\w-]*)/iu.exec(compound)?.[1];

  return name ?? null;
};

const STEP_PREFIX = /^(?:text|font-size|fs|type|size)-(?=.)/u;

const stepLabelOf = (name: string) => {
  const bare = name.replace(STEP_PREFIX, '');

  return /^h[1-6]$/iu.test(bare) ? bare.toUpperCase() : bare.charAt(0).toUpperCase() + bare.slice(1);
};

const pixelsOf = (value: string | undefined, vars: Record<string, string>, seen = new Set<string>()): number => {
  if (!value) return Number.NaN;

  const own = ownVarOf(value);
  if (own) return seen.has(own) ? Number.NaN : pixelsOf(vars[`--${own}`], vars, seen.add(own));

  const match = /^(-?[\d.]+)(px|rem|em)$/u.exec(value.trim());

  return match ? Number(match[1]) * (match[2] === 'px' ? 1 : 16) : Number.NaN;
};

/** Every rule (except `:host`) that sets a font-size is a type step, named by its size variable or its selector. */
export const typeScaleOf = (styles: readonly string[]): TypeScale => {
  const rules = rulesOf(styles.join('\n'));
  const host = rules.filter(({ selectors }) => selectors.includes(HOST));
  const hostDeclarations = host.flatMap(({ declarations }) => declarations);
  const vars = Object.fromEntries(
    hostDeclarations.filter(([name]) => name.startsWith('--') && !name.startsWith('--et-')),
  );
  const base = typeStyleOf(hostDeclarations);
  const steps = new Map<string, TypeStep & { pixels: number; order: number }>();

  rules.forEach(({ selectors, declarations }, order) => {
    const size = typeStyleOf(declarations)['font-size'];
    if (!size || selectors.includes(HOST) || selectors.every((selector) => /:{1,2}[a-z-]+/u.test(selector))) return;

    const name = ownVarOf(size) ?? lastNameOf(selectors[0] ?? '');
    if (!name) return;

    const label = stepLabelOf(name);
    if (steps.has(label)) return;

    const style = {
      ...base,
      ...Object.assign(
        {},
        ...rules
          .filter((rule) => !rule.selectors.includes(HOST) && rule.selectors.some((one) => selectors.includes(one)))
          .map((rule) => typeStyleOf(rule.declarations)),
      ),
    } as Record<string, string>;

    steps.set(label, { name: label, style, pixels: pixelsOf(style['font-size'], vars), order });
  });

  return {
    vars,
    base,
    steps: [...steps.values()]
      .sort((a, b) =>
        Number.isNaN(a.pixels) || Number.isNaN(b.pixels)
          ? Number(Number.isNaN(a.pixels)) - Number(Number.isNaN(b.pixels)) || a.order - b.order
          : b.pixels - a.pixels || a.order - b.order,
      )
      .map(({ name, style }) => ({ name, style })),
  };
};
