import { existsSync, readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { mergedNamesOf } from './merged-parts.mts';
import type { SdkOverride } from './sdk-override.mts';
import { cssOf, declarationsOf, flatRulesOf, withoutComments } from './source-css.mts';

const PRODUCT_LAYER = /@layer\s+components\s*\{/gu;
const SDK_CLASS = /\.(et-(?!(?:color|surface)--)[a-z][\w-]*)/u;

export type SdkDeviation =
  | { kind: 'rule'; className: string; selector: string; properties: string[]; part: string; file: string }
  | { kind: 'override'; className: string; reason: string; part: string };

const layerBodiesOf = (css: string) => {
  const text = withoutComments(css);
  const bodies: string[] = [];

  for (const match of text.matchAll(PRODUCT_LAYER)) {
    const start = match.index + match[0].length;
    let depth = 1;
    let end = start;

    while (end < text.length && depth > 0) {
      if (text[end] === '{') depth++;
      else if (text[end] === '}') depth--;
      end++;
    }
    bodies.push(text.slice(start, depth === 0 ? end - 1 : end));
  }

  return bodies;
};

/**
 * The rules a stylesheet puts on an SDK class `.et-*` inside its own `@layer components`, one per selector, with the
 * properties each sets and the rule as written, which is what a cell applies.
 */
export const sdkClassRulesOf = (css: string) =>
  layerBodiesOf(css).flatMap((body) =>
    flatRulesOf(body).flatMap(({ selectors, body: declarations }) => {
      const properties = [...new Set(declarationsOf(declarations).map(({ property }) => property))];

      return properties.length
        ? selectors.flatMap((selector) => {
            const className = SDK_CLASS.exec(selector)?.[1];

            return className ? [{ className, selector, properties, rule: `${selector} {${declarations}}` }] : [];
          })
        : [];
    }),
  );

/**
 * Every deviation of a product from the SDK: the product-wide rules its foundations put on an SDK class in
 * `@layer components`, and the SDK components it overrode in a merged part, from `merged.json`.
 */
export const sdkDeviationsOf = (
  designRoot: string,
  product: string,
  overrides: ReadonlyMap<string, Pick<SdkOverride, 'className' | 'reason'>>,
  projectRoot: string,
): SdkDeviation[] => [
  ...mergedNamesOf(designRoot, product)
    .filter(({ part, file }) => part.startsWith('foundations/') && existsSync(file))
    .flatMap(({ part, file }) =>
      sdkClassRulesOf(cssOf(readFileSync(file, 'utf8')).join('\n')).map(
        ({ className, selector, properties }): SdkDeviation => ({
          kind: 'rule',
          className,
          selector,
          properties,
          part,
          file: relative(projectRoot, file),
        }),
      ),
    ),
  ...[...overrides].map(([part, { className, reason }]): SdkDeviation => ({
    kind: 'override',
    className,
    reason,
    part,
  })),
];
