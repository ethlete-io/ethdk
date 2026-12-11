import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { iconUseOf } from './icon-use.mts';
import { baseOfProduct } from './sdk-base.mts';
import type { PartSummary } from './sketch-store.mts';

export const ICON_FOUNDATION = 'foundations/icons';

/** The product's own artwork for SDK icons: each `assets/icons/<icon name>.svg`, by name. */
export const iconOverridesOf = (designRoot: string, product: string) => {
  const dir = join(designRoot, product, 'assets', 'icons');
  if (!existsSync(dir)) return [];

  return readdirSync(dir)
    .filter((file) => file.endsWith('.svg'))
    .sort()
    .map((file) => ({ name: file.slice(0, -'.svg'.length), svg: readFileSync(join(dir, file), 'utf8') }));
};

/**
 * The product's parts with `foundations/icons` carrying its overrides and the SDK icons its parts use; a product on the
 * SDK base that merged none inherits one once a part uses an icon.
 */
export const withIconFoundation = (
  parts: PartSummary[],
  options: { designRoot: string; product: string; look: Pick<PartSummary, 'themes' | 'scale'> },
): (PartSummary & { iconUse?: string[] })[] => {
  const iconOverrides = iconOverridesOf(options.designRoot, options.product);
  const iconUse = iconUseOf(options.designRoot, options.product, ICON_FOUNDATION);
  const drawn = parts.some(({ part }) => part === ICON_FOUNDATION);

  return [
    ...parts.map((part) => (part.part === ICON_FOUNDATION ? { ...part, iconOverrides, iconUse } : part)),
    ...(drawn ||
    baseOfProduct(options.designRoot, options.product) !== 'sdk' ||
    (!iconUse.length && !iconOverrides.length)
      ? []
      : [
          {
            product: options.product,
            part: ICON_FOUNDATION,
            variant: null,
            entry: '',
            ...options.look,
            notes: [],
            changedAt: null,
            discarded: [],
            parent: null,
            widths: [],
            inherited: true,
            iconOverrides,
            iconUse,
          },
        ]),
  ];
};
