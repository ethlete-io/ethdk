import { existsSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { isBuiltInBase } from '../base';
import { isStudioV2Product } from '../product';
import { baseProductOf, partKeyOf, ResolvedPart, ResolvedProduct } from '../resolve-product';
import { Args } from './cli-args';
import { SketchOwnership } from './sketch';
import { endsInPartName, REUSABLE_LAYERS } from './sub-parts';

/** What the agent says a sketch on a base-backed product is for: a product copy, a fold-back into the base, or a part for the product alone. */
export type SketchIntent = 'override' | 'into-base' | 'product-only';

type Owner = { part: ResolvedPart; exact: boolean };

/**
 * The intent and reason that `--override`, `--into-base` or `--product-only` with `--reason` state on `sketch new`,
 * `sketch target add` and `sketch sub-part`, or why the flags do not go together.
 */
export const sketchIntentOf = (
  args: Pick<Args, 'flags' | 'values'>,
): { intent?: SketchIntent; reason?: string } | string => {
  const asked = (['override', 'into-base', 'product-only'] as const).filter((intent) => args.flags.has(`--${intent}`));
  const reason = args.values['--reason']?.trim() || undefined;

  if (asked.length > 1) return 'pass one of --override, --into-base and --product-only';
  if (args.values['--reason'] !== undefined && asked[0] !== 'override' && asked[0] !== 'product-only')
    return '--reason goes with --override or --product-only: it says why the part stays in the product';

  return { intent: asked[0], reason };
};

/** The ownership record a sketch keeps for an `--override` or `--product-only` on `parts`, or `undefined` for none. */
export const ownershipOf = (options: { intent?: SketchIntent; reason?: string; parts: string[] }) =>
  (options.intent === 'override' || options.intent === 'product-only') && options.reason
    ? ({ kind: options.intent, reason: options.reason, parts: options.parts } satisfies SketchOwnership)
    : undefined;

const mergedKeysOf = (dir: string): string[] => {
  const file = join(dir, 'merged.json');

  return existsSync(file) ? Object.keys(JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>) : [];
};

/**
 * The refusal for `sketch new` on a part a Studio v2 product has merged: a change to it is an edit sketch, which
 * `sketch-agent edit` opens (the v1 `sketch new` knows no v2 parts), or `null` when no key is a merged v2 part.
 */
export const mergedV2PartRefusalOf = (options: { product: ResolvedProduct; keys: string[] }): string | null => {
  const { product, keys } = options;

  if (!isStudioV2Product(product.dir)) return null;

  const merged = new Set(mergedKeysOf(product.dir));
  const key = keys.find((each) => merged.has(each));

  return key === undefined
    ? null
    : `${key} is a merged part of ${product.name}: a change to it is an edit sketch, with one variant when nothing is to choose - node node_modules/.ethlete-studio/sketch-agent.mjs edit --product ${product.name} --part ${key} [--way fix|directions]; sketch new opens only a new part`;
};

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
 * or the lines that name an explicit `--override` or `--product-only`; either flag needs a `reason`.
 */
export const sdkRouteOf = (options: {
  product: ResolvedProduct;
  keys: string[];
  intent?: SketchIntent;
  reason?: string;
  invocation: string;
  variants: string;
}): { refusal: string } | { notes: string[] } => {
  const { product, keys, intent, reason, invocation, variants } = options;

  if ((intent === 'override' || intent === 'product-only') && !reason) {
    const needs = `--${intent} needs --reason "<why it stays in ${product.name}>"`;
    const without = sdkRouteOf({ ...options, intent: undefined });

    return { refusal: 'refusal' in without ? `${needs} - without it: ${without.refusal}` : needs };
  }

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
        notes.push(
          `${key} stays a copy in ${product.name} (--override: ${reason}): the change does not reach ${base.name}`,
        );
      if (intent === 'override' || intent === 'into-base') continue;

      const override = `--override --reason "<why ${product.name} keeps its own copy>"`;
      const alone =
        local?.origin === 'overridden'
          ? `pass ${override} to sketch its copy, or --into-base to fold the copy back into ${base.name}`
          : `pass ${override}`;

      return {
        refusal: `${key} is the ${base.name} part ${key}: a gap in it is a change sketch on that part, never a copy in ${product.name} - ${routeOf(key)}; ${waitOf(key)}; only a look for ${product.name} alone: ${alone}`,
      };
    }

    if (local || !REUSABLE_LAYERS.has(key.split('/')[0] ?? '')) continue;

    const ownerKey = owner ? partKeyOf(owner.part) : null;

    if (intent === 'product-only') {
      notes.push(
        `${key} is for ${product.name} only (--product-only: ${reason}): it does not go into ${base.name}${ownerKey ? `, whose ${ownerKey} it ends in` : ''}`,
      );
      continue;
    }

    const general = `general: ${routeOf(key)}; only for ${product.name}: add --product-only --reason "<why it is for ${product.name} alone>"`;

    return {
      refusal:
        owner && ownerKey
          ? `${key} ends in the ${base.name} part ${ownerKey}: a gap in it is a change sketch on that part, never a copy in ${product.name} - ${routeOf(ownerKey)}; a new part that is no ${owner.part.name}: say where it goes - ${general}`
          : `${key} is no part of ${base.name}: say where the new part goes - ${general}`,
    };
  }

  return { notes };
};
