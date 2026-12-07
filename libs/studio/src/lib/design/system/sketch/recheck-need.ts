import { sketchCheckRulesOf } from '../../code-hash';
import { readConfig } from '../../design-config';
import { ResolvedProduct } from '../resolve-product';
import { withProductLock } from '../product-lock';
import { staleBaselineOf } from './baseline';
import { oneProductOf } from './cli-args';
import { listSketches, readSketch, Sketch, writeSketchFile } from './sketch';

const RULES_CHANGED = 'the check rules changed';

const isFromOldReady = (sketch: Sketch) =>
  sketch.status === 'ready' &&
  sketch.readyRules === undefined &&
  (sketch.recheck === undefined || sketch.recheck.why === RULES_CHANGED);

export const recheckWhyOf = (sketch: Sketch, rules: boolean) =>
  sketch.recheck?.why ??
  (!rules || sketch.readyRules === undefined || sketch.readyRules === sketchCheckRulesOf() ? null : RULES_CHANGED);

/**
 * Records the current check rules on a ready sketch readied before rules were recorded and drops a "rules changed"
 * re-check mark it got for that alone; answers the sketch as it is now.
 */
export const stampRulesOfOldReady = (product: ResolvedProduct, sketch: Sketch): Sketch => {
  if (!isFromOldReady(sketch)) return sketch;

  return withProductLock(product.dir, () => {
    const current = readSketch({ product: product.name, dir: sketch.dir });

    if (typeof current === 'string' || !isFromOldReady(current)) return sketch;

    const { recheck: _recheck, ...rest } = current;
    const stamped: Sketch = { ...rest, readyRules: sketchCheckRulesOf() };

    writeSketchFile(stamped, { base: current });

    return stamped;
  });
};

/**
 * Records the current check rules on each ready sketch readied before rules were recorded, then answers whether a
 * ready sketch needs `design status --recheck`: one marked `recheck`, judged under other rules, or holding a changed part.
 */
export const readyRecheckNeededOf = (target: string) => {
  const config = readConfig(target) ?? {};
  let needed = false;

  for (const asked of Object.keys(config.products ?? {})) {
    const product = oneProductOf({ target, config, asked });

    if (typeof product === 'string') continue;

    for (const sketch of listSketches({ productDir: product.dir, product: product.name })) {
      if (typeof sketch === 'string' || sketch.status !== 'ready' || sketch.portAfterMerge) continue;

      const stamped = stampRulesOfOldReady(product, sketch);

      needed ||=
        recheckWhyOf(stamped, true) !== null || (staleBaselineOf({ product, sketch: stamped })?.length ?? 0) > 0;
    }
  }

  return needed;
};
