import { declaredActionsOf } from '../declared-actions';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { overlaySketch } from './overlay';
import { rejectionOf, Sketch } from './sketch';
import { SketchPartLoader } from './unchanged-states';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/**
 * The action keys each target of each live variant declares, as `sketch ready` records them; a target that fails to
 * load or draw is left out, so the merge falls back to the names in its files.
 */
export const variantDeclaredActionsOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  load: SketchPartLoader;
}): Promise<Record<string, Record<string, string[]>>> => {
  const { product, sketch, load } = options;
  const declared: Record<string, Record<string, string[]>> = {};

  for (const variant of sketch.variants.filter((candidate) => !rejectionOf(sketch, candidate))) {
    const parts = overlaySketch({ product, sketch, variant }).parts;

    for (const target of sketch.targets) {
      const file = parts.find((entry) => partKeyOf(entry) === target)?.file;

      if (!file) continue;

      try {
        const module = await load({ file, product: product.name, sketch: { target: sketch.target, variant } });

        declared[variant] = {
          ...declared[variant],
          [target]: await declaredActionsOf(isRecord(module) ? module['default'] : undefined),
        };
      } catch {
        continue;
      }
    }
  }

  return declared;
};
