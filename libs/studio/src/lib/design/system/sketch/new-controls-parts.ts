import { declaredControlsOf } from '../complete';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { overlaySketch } from './overlay';
import { Sketch } from './sketch';
import { SketchPartLoader, unchangedStatesOf } from './unchanged-states';

const definitionOf = (module: unknown) => {
  const loaded = typeof module === 'object' && module !== null ? (module as { default?: unknown }).default : undefined;

  return typeof loaded === 'object' && loaded !== null ? (loaded as Record<string, unknown>) : null;
};

/**
 * The parts of `parts` whose controls the variant may change: a part the variant holds draws every state as the
 * product does, with the same declared `controls`, adds no control gap and needs no drawing. A part that fails to
 * load, or that the variant does not hold of its own, stays in the list.
 */
export const partsWithNewControlsOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
  parts: string[];
  load: SketchPartLoader;
}): Promise<string[]> => {
  const { product, sketch, variant, parts, load } = options;
  const overlaid = overlaySketch({ product, sketch, variant });
  const kept = await Promise.all(
    parts.map(async (part) => {
      const drawn = overlaid.sketched.includes(part)
        ? overlaid.parts.find((entry) => partKeyOf(entry) === part)
        : undefined;
      const current = product.parts.find((entry) => partKeyOf(entry) === part);

      if (!drawn || !current || drawn.cssSource !== current.cssSource) return true;

      try {
        const [unchanged, variantModule, productModule] = await Promise.all([
          unchangedStatesOf({ product, sketch, variant, load, part }),
          load({ file: drawn.file, product: product.name, sketch: { target: sketch.target, variant } }),
          load({ file: current.file, product: product.name, sketch: null }),
        ]);
        const variantDefinition = definitionOf(variantModule);
        const states = variantDefinition?.['states'];

        if (!variantDefinition || typeof states !== 'object' || states === null) return true;

        const controlsOf = (definition: Record<string, unknown> | null) =>
          JSON.stringify(declaredControlsOf(definition?.['controls']));

        return (
          Object.keys(states).some((state) => !unchanged.includes(state)) ||
          controlsOf(variantDefinition) !== controlsOf(definitionOf(productModule))
        );
      } catch {
        return true;
      }
    }),
  );

  return parts.filter((_, index) => kept[index]);
};
