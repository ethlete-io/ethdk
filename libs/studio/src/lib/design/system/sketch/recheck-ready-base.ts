import { sketchCheckRulesOf } from '../../code-hash';
import { readConfig } from '../../design-config';
import { designSketch, renderedVariantsOf } from '../../sketch-command';
import { ResolvedProduct } from '../resolve-product';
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
  writeSketchFile,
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

const recheckWhyOf = (sketch: Sketch, rules: boolean) =>
  sketch.recheck?.why ?? (!rules || sketch.readyRules === sketchCheckRulesOf() ? null : 'the check rules changed');

/**
 * Runs `sketch check` on each ready sketch that a merge rebased or that was judged under other check rules: it is
 * marked `recheck` (prüft) until the check passes, which records the current rules (bereit). Answers whether one failed.
 */
const recheckMarkedOrNewRules = async (options: {
  target: string;
  product: ResolvedProduct;
  invocation: string;
  skip: Set<string>;
  rules: boolean;
}) => {
  const { target, product, invocation, skip, rules: byRules } = options;
  let failed = false;

  for (const sketch of listSketches({ productDir: product.dir, product: product.name })) {
    if (typeof sketch === 'string' || sketch.status !== 'ready' || sketch.portAfterMerge || skip.has(sketch.dir))
      continue;

    const why = recheckWhyOf(sketch, byRules);

    if (why === null) continue;

    const id = `${product.name} ${sketch.target}`;
    const rules = sketchCheckRulesOf();
    const marked = withProductLock(product.dir, () => {
      const current = readSketch({ product: product.name, dir: sketch.dir });

      if (typeof current === 'string' || current.status !== 'ready') return null;
      if (current.recheck) return current;

      const next: Sketch = { ...current, recheck: { why, at: new Date().toISOString() } };

      writeSketchFile(next, { base: current });

      return next;
    });

    if (marked === null) continue;

    const contents = marked.variants.map((variant) => variantContentHashOf(marked, variant));

    console.log(`prüft ${id}: ${why}`);

    const code = await designSketch({
      target,
      argv: ['check', marked.target, '--product', product.name],
      invocation,
    });

    if (code !== 0) {
      console.error(
        `${id} stays prüft: ${invocation} sketch check ${marked.target} --product ${product.name} fails since ${why}`,
      );
      failed = true;
      continue;
    }

    const cleared = withProductLock(product.dir, () => {
      const current = readSketch({ product: product.name, dir: marked.dir });

      if (
        typeof current === 'string' ||
        current.status !== 'ready' ||
        current.variants.length !== contents.length ||
        current.variants.some((variant, index) => variantContentHashOf(current, variant) !== contents[index])
      )
        return false;

      const { recheck: _recheck, ...rest } = current;

      writeSketchFile({ ...rest, readyRules: rules }, { base: current });

      return true;
    });

    if (cleared) console.log(`bereit ${id}`);
    else {
      console.error(`${id}: the sketch changed while checking`);
      failed = true;
    }
  }

  return failed;
};

/**
 * Re-renders ready sketches whose variants already draw the new base through their imports, then re-checks the ready
 * sketches a merge rebased or, unless `rules` is false, that were judged under other check rules
 * (`recheckMarkedOrNewRules`).
 */
export const recheckReadyBases = async (options: {
  target: string;
  invocation: string;
  name?: string;
  rules?: boolean;
}) => {
  const { target, invocation, name, rules } = options;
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
    const skip = new Set(stale.keys());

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

    if (await recheckMarkedOrNewRules({ target, product, invocation, skip, rules: rules ?? true })) failed = true;
  }

  return failed ? 1 : 0;
};
