import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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

/** The product's parts with `foundations/icons` carrying its overrides; a product that merged none inherits one. */
export const withIconFoundation = (
  parts: PartSummary[],
  options: { designRoot: string; product: string; look: Pick<PartSummary, 'themes' | 'scale'> },
): PartSummary[] => {
  const iconOverrides = iconOverridesOf(options.designRoot, options.product);
  const drawn = parts.some(({ part }) => part === ICON_FOUNDATION);

  return [
    ...parts.map((part) => (part.part === ICON_FOUNDATION ? { ...part, iconOverrides } : part)),
    ...(drawn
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
          },
        ]),
  ];
};
