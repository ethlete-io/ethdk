import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FIRST_PART_FOUNDATIONS, requiredFoundationOf } from '../src/app/foundations.mts';
import { mergedNamesOf } from './merged-parts.mts';
import { scaleVarsOfPart } from './product-theme.mts';

export type FirstPartFoundation = {
  part: string;
  values: Record<string, string>;
  from: { part: string; file: string; key: string };
};

type PickedPart = { part: string; file: string; key: string; at: string };

const pickedPartsOf = (designRoot: string, product: string): PickedPart[] => {
  const sketches = join(designRoot, product, 'sketches');
  const picked = (existsSync(sketches) ? readdirSync(sketches) : []).flatMap((sketch): PickedPart[] => {
    const file = join(sketches, sketch, 'sketch.json');
    if (!existsSync(file)) return [];
    const json = JSON.parse(readFileSync(file, 'utf8')) as {
      target?: string;
      direction?: { variant?: string; decidedAt?: string };
    };
    const part = json.target?.split('@')[0];
    const variant = json.direction?.variant;
    const at = json.direction?.decidedAt ?? '';

    return part && variant && !part.startsWith('foundations/')
      ? [
          {
            part,
            file: join(sketches, sketch, variant, 'direction.component.ts'),
            key: `${sketch} ${variant} ${at}`,
            at,
          },
        ]
      : [];
  });
  const merged = mergedNamesOf(designRoot, product)
    .filter(({ part, isTheme }) => !isTheme && !part.startsWith('foundations/'))
    .map(({ part, file, mergedAt }) => ({ part, file, key: `merged ${part} ${mergedAt ?? ''}`, at: mergedAt ?? '' }));

  return [...merged, ...picked].sort((first, second) => first.at.localeCompare(second.at));
};

const settledPartsOf = (designRoot: string, product: string) => {
  const sketches = join(designRoot, product, 'sketches');
  const open = (existsSync(sketches) ? readdirSync(sketches) : []).flatMap((sketch) => {
    const file = join(sketches, sketch, 'sketch.json');
    if (!existsSync(file)) return [];
    const target = (JSON.parse(readFileSync(file, 'utf8')) as { target?: string }).target?.split('@')[0];
    return target ? [target] : [];
  });

  return new Set([...mergedNamesOf(designRoot, product).map(({ part }) => part), ...open]);
};

/**
 * The spacing, radius and typography foundations a product still lacks, each with the values the earliest picked or
 * merged component, element or page direction declares for it on its own; a foundation no picked direction declares
 * stays on the SDK defaults and is left out.
 */
export const firstPartFoundationsOf = (designRoot: string, product: string): FirstPartFoundation[] => {
  const settled = settledPartsOf(designRoot, product);
  const missing = FIRST_PART_FOUNDATIONS.filter(({ part }) => !settled.has(part));
  if (!missing.length) return [];
  const picked = pickedPartsOf(designRoot, product).map((entry) => ({ ...entry, scale: scaleVarsOfPart(entry.file) }));

  return missing.flatMap(({ part, tokens }) => {
    for (const { scale, ...from } of picked) {
      const values = Object.fromEntries(Object.entries(scale).filter(([name]) => tokens.test(name)));
      if (Object.keys(values).length)
        return [{ part, values, from: { part: from.part, file: from.file, key: from.key } }];
    }
    return [];
  });
};

/** Whether `product` has neither merged nor open sketches of a layer other than foundations. */
export const hasNoFirstPart = (designRoot: string, product: string) =>
  ![...settledPartsOf(designRoot, product)].some((part) => !part.startsWith('foundations/'));

/** The spacing, radius and typography foundations `product` has neither merged nor open. */
export const unsettledFirstPartFoundationsOf = (designRoot: string, product: string) => {
  const settled = settledPartsOf(designRoot, product);
  return FIRST_PART_FOUNDATIONS.map(({ part }) => part).filter((part) => !settled.has(part));
};

const FONT_FAMILY = '--et-font-family';
const HEADING_FAMILY = '--et-font-family-heading';

/** The `:host` styles that start a foundation's direction a from the values a picked part declared. */
export const firstPartSeedStylesOf = ({ part, values }: Pick<FirstPartFoundation, 'part' | 'values'>) => {
  const declared = requiredFoundationOf(part)?.fontTokens
    ? {
        [FONT_FAMILY]: values[FONT_FAMILY] ?? values[HEADING_FAMILY] ?? '',
        [HEADING_FAMILY]: values[HEADING_FAMILY] ?? values[FONT_FAMILY] ?? '',
      }
    : values;

  return `
    :host { display: block; ${Object.entries(declared)
      .map(([name, value]) => `${name}: ${value};`)
      .join(' ')} }
  `;
};

/**
 * The `--et-spacing`, `--et-radius-*` and `--et-font-family*` values `css` declares that differ from the merged
 * foundation that fixes them, each with that foundation.
 */
export const changedFixedValuesOf = (css: readonly string[], productScale: Readonly<Record<string, string>>) => {
  const declared = new Map(
    [...css.join('\n').matchAll(/(--et-[\w-]+)\s*:\s*([^;{}]*)/gu)].map(([, name = '', value = '']) => [
      name,
      value.trim(),
    ]),
  );

  return [...declared].flatMap(([name, value]) => {
    const fixed = productScale[name];
    const foundation = FIRST_PART_FOUNDATIONS.find(({ tokens }) => tokens.test(name))?.part;
    return foundation && fixed !== undefined && fixed !== value ? [{ name, value, fixed, foundation }] : [];
  });
};
