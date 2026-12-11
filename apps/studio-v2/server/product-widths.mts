import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import DEFAULT_PRODUCT_PRESETS from '../../../libs/studio/src/lib/design/product-presets.json' with { type: 'json' };

export type ProductWidth = { name: string; width: number; height: number };

export const DEFAULT_PRODUCT_WIDTHS: readonly ProductWidth[] = Object.entries(DEFAULT_PRODUCT_PRESETS).map(
  ([name, { width, height }]) => ({ name, width, height }),
);

const isSize = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;

/**
 * The widths every page of `product` is drawn in, from `products.<product>.presets` in `<designRoot>/config.json`
 * (`{ "desktop": { "width": 1440, "height": 900 } }`), in config order; phone 390 x 844 and desktop 1440 x 900 when
 * the product sets no presets. Throws with a message naming the bad entry when one is not a positive integer size.
 */
export const productWidthsOf = (designRoot: string, product: string): ProductWidth[] => {
  const file = join(designRoot, 'config.json');
  const config = existsSync(file)
    ? (JSON.parse(readFileSync(file, 'utf8')) as { products?: Record<string, { presets?: unknown }> })
    : {};
  const presets = config.products?.[product]?.presets;

  if (presets === undefined) return DEFAULT_PRODUCT_WIDTHS.map((entry) => ({ ...entry }));
  if (!presets || typeof presets !== 'object' || Array.isArray(presets))
    throw new Error(`products.${product}.presets in ${file} must be an object of { width, height } entries.`);

  const entries = Object.entries(presets as Record<string, unknown>);
  if (!entries.length) throw new Error(`products.${product}.presets in ${file} lists no width.`);

  return entries.map(([name, entry]) => {
    const { width, height } = (entry ?? {}) as { width?: unknown; height?: unknown };
    if (!isSize(width) || !isSize(height))
      throw new Error(
        `products.${product}.presets.${name} in ${file} needs a positive integer width and height, got ${JSON.stringify(entry)}.`,
      );
    return { name, width, height };
  });
};

/**
 * Whether a sketch is drawn in the product widths of its own: a component or element sketch that is no change and no
 * sub-sketch, as its merged part is.
 */
export const standsAtProductWidths = (json: { target?: string | null; change?: unknown; parent?: unknown }) =>
  !json.change && !json.parent && /^(components|elements)\//u.test(json.target ?? '');

export const productWidthsLineOf = (widths: readonly ProductWidth[]) =>
  widths.map(({ name, width, height }) => `${name} ${width} x ${height}`).join(', ');
