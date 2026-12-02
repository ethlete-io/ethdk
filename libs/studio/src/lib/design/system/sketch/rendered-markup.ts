import { createHash } from 'crypto';
import { resolve } from 'path';
import { productStylesheetFilesOf } from '../product-stylesheets';
import { partKeyOf, ResolvedProduct } from '../resolve-product';

export type LoadedPart = {
  states?: Record<string, unknown>;
  widths?: unknown;
  interactions?: unknown;
  grid?: unknown;
  render?: (props: unknown) => unknown;
  frame?: (body: string, props: unknown) => string;
};

export type Markup = { body: string; styles: string; size: number };

export type Rendered = { part: LoadedPart; frames: string; states: Map<string, Markup | null> };

export const hashOf = (value: string) => createHash('sha256').update(value).digest('hex');

const markupOf = async (part: LoadedPart, props: unknown): Promise<Markup | null> => {
  try {
    const drawn = (await part.render?.(props)) as { body?: unknown; styles?: unknown } | undefined;

    const styles = drawn?.styles ?? '';

    return typeof drawn?.body === 'string' && typeof styles === 'string'
      ? {
          body: hashOf(part.frame ? part.frame(drawn.body, props) : drawn.body),
          styles: hashOf(styles),
          size: drawn.body.length,
        }
      : null;
  } catch {
    return null;
  }
};

/** The loaded part with the hashed markup of each state, `null` for a state that renders only in a browser (`ng()`). */
export const renderedOf = async (load: () => Promise<unknown>): Promise<Rendered | null> => {
  try {
    const part = ((await load()) as { default?: LoadedPart }).default;
    const states = part?.states;

    if (!part || !states || typeof states !== 'object') return null;

    const hashes = await Promise.all(
      Object.entries(states).map(async ([state, props]) => [state, await markupOf(part, props)] as const),
    );

    return {
      part,
      frames: JSON.stringify([part.widths ?? null, part.interactions ?? null]),
      states: new Map(hashes),
    };
  } catch {
    return null;
  }
};

/** `true` when `overlaid` changes a part stylesheet the product's stylesheets `@import`, or the stylesheet of a
 * token part (drawn under every part), which no markup shows. */
export const restylesProductOf = (product: ResolvedProduct, overlaid: ResolvedProduct) => {
  const imported = productStylesheetFilesOf(product);

  return overlaid.parts.some((part) => {
    const own = product.parts.find((candidate) => partKeyOf(candidate) === partKeyOf(part));
    const global = !!own?.css && (imported.has(resolve(own.css)) || product.tokens.includes(partKeyOf(part)));

    return global && part.cssSource !== own?.cssSource;
  });
};

export const sameMarkup = (before: Markup | null | undefined, after: Markup | null | undefined) =>
  !!before && !!after && before.body === after.body && before.styles === after.styles;
