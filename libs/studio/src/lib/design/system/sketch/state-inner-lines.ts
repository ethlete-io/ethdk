import { STATE_INNER_RULE } from '../build-ready-contract';
import { Problem } from '../problem';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { checksInnerStates, InnerOnlyState, innerOnlyStatesOf, stateInnerMessageOf } from '../rules/state-inner';
import { SketchVariant } from '../system-modules';
import { EDIT_OLD } from './edit-old-base';
import { isEditSketch } from './merged-parts';
import { overlaySketch } from './overlay';
import { rejectionOf, Sketch } from './sketch';
import { SketchPartLoader } from './unchanged-states';

export const stateInnerLinesOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  load: SketchPartLoader;
  onBefore?: (entry: { variant: string; before: Problem[] }) => void;
}): Promise<string[]> => {
  const { product, sketch, load, onBefore } = options;
  const lines: string[] = [];
  const baseline = isEditSketch(sketch) ? { target: sketch.target, variant: EDIT_OLD } : null;
  const baselineParts = baseline ? overlaySketch({ product, sketch, variant: baseline.variant }).parts : product.parts;
  const statesBefore = new Map<string, InnerOnlyState[]>();
  const statesOf = async ({ file, own, on }: { file: string; own: string; on: SketchVariant | null }) => {
    const loaded = (await load({ file, product: product.name, sketch: on }).catch(() => null)) as {
      default?: unknown;
    } | null;

    return innerOnlyStatesOf({ own, definition: loaded?.default });
  };

  for (const variant of sketch.variants.filter((entry) => !rejectionOf(sketch, entry))) {
    const parts = overlaySketch({ product, sketch, variant }).parts;
    const before: Problem[] = [];

    for (const target of sketch.targets) {
      const part = parts.find((entry) => partKeyOf(entry) === target);

      if (!part || !checksInnerStates(part)) continue;

      const found = await statesOf({ file: part.file, own: target, on: { target: sketch.target, variant } });

      if (found.length === 0) continue;

      let merged = statesBefore.get(target);

      if (!merged) {
        const previous = baselineParts.find((entry) => partKeyOf(entry) === target);

        merged =
          variant === baseline?.variant
            ? found
            : previous
              ? await statesOf({ file: previous.file, own: target, on: baseline })
              : [];
        statesBefore.set(target, merged);
      }

      for (const inner of found) {
        const message = stateInnerMessageOf({ own: target, ...inner });

        if (merged.some(({ state, part }) => state === inner.state && part === inner.part))
          before.push({ rule: STATE_INNER_RULE, file: part.file, part: target, at: inner.state, message });
        else lines.push(`${STATE_INNER_RULE} ${sketch.target} ${variant} ${target}: ${message}`);
      }
    }

    if (before.length > 0) onBefore?.({ variant, before });
  }

  return lines;
};
