import { INTERACTION_REPEAT_RULE } from '../build-ready-contract';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { interactionRepeatMessageOf, RepeatedInteractions, repeatedInteractionsOf } from '../rules/interaction-repeat';
import { mergedTargetsOf } from './fresh-review';
import { overlaySketch } from './overlay';
import { rejectionOf, Sketch } from './sketch';
import { SketchPartLoader, unchangedStatesOf } from './unchanged-states';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const comparedStatesOf = (definition: unknown, { row, baseRow, interactions }: RepeatedInteractions) => {
  const rows = isRecord(definition) && isRecord(definition['grid']) ? definition['grid']['rows'] : null;
  const cellsOf = (name: string) => (isRecord(rows) && isRecord(rows[name]) ? rows[name] : {});

  return [row, baseRow].flatMap((name) =>
    ['rest', ...interactions].map((column) => cellsOf(name)[column]).filter((state) => typeof state === 'string'),
  );
};

/**
 * One `INTERACTION-REPEAT` line per interaction cell of a target of a live variant, see `repeatedInteractionsOf`. On
 * a target the product has merged, a finding whose compared states the variant leaves unchanged is a warning.
 */
export const interactionRepeatLinesOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  load: SketchPartLoader;
}): Promise<{ refusals: string[]; warnings: string[] }> => {
  const { product, sketch, load } = options;
  const merged = mergedTargetsOf({ product, sketch });
  const refusals: string[] = [];
  const warnings: string[] = [];

  for (const variant of sketch.variants.filter((entry) => !rejectionOf(sketch, entry))) {
    const parts = overlaySketch({ product, sketch, variant }).parts;

    for (const target of sketch.targets) {
      const part = parts.find((entry) => partKeyOf(entry) === target);

      if (!part || part.origin === 'base') continue;

      const loaded = (await load({
        file: part.file,
        product: product.name,
        sketch: { target: sketch.target, variant },
      }).catch(() => null)) as { default?: unknown } | null;
      const found = await repeatedInteractionsOf(loaded?.default);
      const unchanged = new Set(
        found.length > 0 && merged.includes(target)
          ? await unchangedStatesOf({ product, sketch, variant, load, part: target })
          : [],
      );

      for (const repeated of found) {
        const line = `${INTERACTION_REPEAT_RULE} ${sketch.target} ${variant} ${target}: ${interactionRepeatMessageOf(repeated)}`;

        if (comparedStatesOf(loaded?.default, repeated).every((state) => unchanged.has(state)))
          warnings.push(`WARNING ${line} (merged, ${sketch.target} leaves these states unchanged)`);
        else refusals.push(line);
      }
    }
  }

  return { refusals, warnings };
};
