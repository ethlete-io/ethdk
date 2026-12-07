import { STATE_INNER_RULE } from '../build-ready-contract';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { checksInnerStates, innerOnlyStatesOf, stateInnerMessageOf } from '../rules/state-inner';
import { overlaySketch } from './overlay';
import { ReadyFinding } from './ready-findings';
import { rejectionOf, Sketch } from './sketch';
import { SketchPartLoader } from './unchanged-states';

export const stateInnerFindingsOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  load: SketchPartLoader;
}): Promise<ReadyFinding[]> => {
  const { product, sketch, load } = options;
  const findings: ReadyFinding[] = [];

  for (const variant of sketch.variants.filter((entry) => !rejectionOf(sketch, entry))) {
    const parts = overlaySketch({ product, sketch, variant }).parts;

    for (const target of sketch.targets) {
      const part = parts.find((entry) => partKeyOf(entry) === target);

      if (!part || !checksInnerStates(part)) continue;

      const loaded = (await load({
        file: part.file,
        product: product.name,
        sketch: { target: sketch.target, variant },
      }).catch(() => null)) as { default?: unknown } | null;

      for (const inner of await innerOnlyStatesOf({ own: target, definition: loaded?.default }))
        findings.push({
          line: `${STATE_INNER_RULE} ${sketch.target} ${variant} ${target}: ${stateInnerMessageOf({ own: target, ...inner })}`,
          scope: { part: target, variants: [variant], states: [inner.state, inner.base] },
        });
    }
  }

  return findings;
};
