import { dirname } from 'path';
import { isBuiltInBase } from '../base';
import { baseProductOf, partKeyOf, ResolvedPart, ResolvedProduct } from '../resolve-product';
import { endsInPartName, REUSABLE_LAYERS } from './sub-parts';

/** What the agent says a sketch on a base-backed product is for: a product copy, a fold-back into the base, or a part for the product alone. */
export type SketchIntent = 'override' | 'into-base' | 'product-only';

type Owner = { part: ResolvedPart; exact: boolean };

const ownerIn = (base: ResolvedProduct, key: string): Owner | null => {
  const exact = base.parts.find((part) => partKeyOf(part) === key);

  if (exact) return { part: exact, exact: true };

  const [layer = '', name = ''] = key.split('/');

  if (!REUSABLE_LAYERS.has(layer)) return null;

  const match = base.parts
    .filter((part) => REUSABLE_LAYERS.has(part.layer) && endsInPartName(name, part.name))
    .sort((a, b) => b.name.length - a.name.length)[0];

  return match ? { part: match, exact: false } : null;
};

/**
 * Looks each target up in the product's base before a sketch opens on it, reading the base itself so a product override
 * never hides the base part. Returns the refusal that routes a base gap or a new reusable part to a sketch on the base,
 * or the lines that name an explicit `--override` or `--product-only`.
 */
export const sdkRouteOf = (options: {
  product: ResolvedProduct;
  keys: string[];
  intent?: SketchIntent;
  invocation: string;
  variants: string;
}): { refusal: string } | { notes: string[] } => {
  const { product, keys, intent, invocation, variants } = options;
  const baseProduct = baseProductOf(product);
  const base = product.base;

  if (!baseProduct || !base) return { notes: [] };

  const builtIn = isBuiltInBase(product.config.base ?? '');
  const routeOf = (key: string) => {
    if (builtIn) return `open it in the checkout that ships ${product.config.base}`;

    const command = `${invocation} sketch new ${key} --product ${base.name} --variants ${variants} --by <model id>`;

    return base.configFile === product.configFile ? command : `in ${dirname(dirname(base.configFile))}: ${command}`;
  };
  const waitOf = (key: string) =>
    `a sketch in ${product.name} that needs the change waits for it: ${invocation} sketch hold <that sketch> ${builtIn ? `--until "<the ${product.config.base} change>"` : `--until-sketch ${base.name}:${key}`} --by <model id>`;
  const notes: string[] = [];

  for (const key of keys) {
    const owner = ownerIn(baseProduct, key);
    const local = product.parts.find((part) => partKeyOf(part) === key);

    if (owner?.exact) {
      if (intent === 'override')
        notes.push(`${key} stays a copy in ${product.name} (--override): the change does not reach ${base.name}`);
      if (intent === 'override' || intent === 'into-base') continue;

      const alone =
        local?.origin === 'overridden'
          ? `pass --override to sketch its copy, or --into-base to fold the copy back into ${base.name}`
          : 'pass --override';

      return {
        refusal: `${key} is the ${base.name} part ${key}: a gap in it is a change sketch on that part, never a copy in ${product.name} - ${routeOf(key)}; ${waitOf(key)}; only a look for ${product.name} alone: ${alone}`,
      };
    }

    if (local || !REUSABLE_LAYERS.has(key.split('/')[0] ?? '')) continue;

    const ownerKey = owner ? partKeyOf(owner.part) : null;

    if (intent === 'product-only') {
      notes.push(
        `${key} is for ${product.name} only (--product-only): it does not go into ${base.name}${ownerKey ? `, whose ${ownerKey} it ends in` : ''}`,
      );
      continue;
    }

    const general = `general: ${routeOf(key)}; only for ${product.name}: add --product-only`;

    return {
      refusal:
        owner && ownerKey
          ? `${key} ends in the ${base.name} part ${ownerKey}: a gap in it is a change sketch on that part, never a copy in ${product.name} - ${routeOf(ownerKey)}; a new part that is no ${owner.part.name}: say where it goes - ${general}`
          : `${key} is no part of ${base.name}: say where the new part goes - ${general}`,
    };
  }

  return { notes };
};
