import { readConfig } from '../../design-config';
import { renderedVariantsOf } from '../../sketch-command';
import { withProductLock } from '../product-lock';
import { baselineOf, staleBaselineOf } from './baseline';
import { oneProductOf } from './cli-args';
import {
  changedSinceReadyOf,
  listSketches,
  readSketch,
  rebaseSketch,
  rejectionOf,
  Sketch,
  variantContentHashOf,
} from './sketch';
import { staleSketchBasesOf } from './stale-base';

const readyVariantsOf = (sketch: Sketch) =>
  (sketch.direction ? [sketch.direction.variant] : sketch.variants).filter((variant) => !rejectionOf(sketch, variant));

const isStillReady = (sketch: Sketch, variants: string[]) =>
  sketch.status === 'ready' &&
  sketch.decision === undefined &&
  sketch.portAfterMerge === undefined &&
  variants.length > 0 &&
  !changedSinceReadyOf(sketch).some((variant) => variants.includes(variant));

/** Re-renders ready sketches whose variants already draw the new base through their imports. */
export const recheckReadyBases = async (options: { target: string; invocation: string; name?: string }) => {
  const { target, invocation, name } = options;
  const config = readConfig(target) ?? {};
  let failed = false;

  for (const asked of name ? [name] : Object.keys(config.products ?? {})) {
    const resolveProduct = () => oneProductOf({ target, config, asked });
    const product = resolveProduct();

    if (typeof product === 'string') {
      console.error(product);
      failed = true;
      continue;
    }

    const stale = new Map(staleSketchBasesOf({ product, invocation }).map(({ file, line }) => [file, line]));

    for (const sketch of listSketches({ productDir: product.dir, product: product.name })) {
      if (typeof sketch === 'string') continue;

      const staleLine = stale.get(sketch.dir);

      if (!staleLine || sketch.status !== 'ready') continue;

      const id = `${product.name} ${sketch.target}`;
      const variants = readyVariantsOf(sketch);

      if (!isStillReady(sketch, variants) || staleBaselineOf({ product, sketch }) !== null) {
        console.error(staleLine);
        failed = true;
        continue;
      }

      const baseline = JSON.stringify(baselineOf(product));
      const contents = variants.map((variant) => variantContentHashOf(sketch, variant));

      console.log(`prüft ${id}`);

      try {
        const rendered = await renderedVariantsOf({
          target,
          config,
          product,
          entries: variants.map((variant) => ({ sketch, variant })),
          drawn: false,
        });

        if ('unavailable' in rendered || rendered.noVerdict || rendered.issues.length > 0) {
          failed = true;
          continue;
        }

        const rebased = withProductLock(product.dir, () => {
          const current = readSketch({ product: product.name, dir: sketch.dir });
          const refreshed = resolveProduct();

          if (
            typeof current === 'string' ||
            typeof refreshed === 'string' ||
            JSON.stringify(current) !== JSON.stringify(sketch) ||
            variants.some((variant, index) => variantContentHashOf(current, variant) !== contents[index]) ||
            JSON.stringify(baselineOf(refreshed)) !== baseline
          )
            return false;

          rebaseSketch({ product: refreshed, sketch: current });

          return true;
        });

        if (rebased) console.log(`bereit ${id}`);
        else {
          console.error(`${id}: the sketch or its base changed while checking`);
          failed = true;
        }
      } catch (error) {
        console.error(`${id}: ${error instanceof Error ? error.message : String(error)}`);
        failed = true;
      }
    }
  }

  return failed ? 1 : 0;
};
