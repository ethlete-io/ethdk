import { DesignConfig } from '../../design-config';
import { WarmDraw } from '../../warm-draw';
import { RenderIssue, renderIssuesOf } from '../render-check';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { overlaySketch } from './overlay';
import { Sketch } from './sketch';
import { SketchPartLoader, unchangedStatesOf } from './unchanged-states';
import { VariantChange } from './viewed-shots';

/** A focus ring the render check's focus probe found cut off by an overflow-clipping ancestor. */
export const isClippedFocusRing = (issue: RenderIssue) =>
  issue.rule === 'CLIPPED' && issue.detail.startsWith('focus-visible ');

const fixLineOf = (variant: string, fixed: RenderIssue[]) => {
  const byPlace = new Map<string, string[]>();

  for (const { part, path, state } of fixed) {
    const place = `${part} ${path}`;
    const states = byPlace.get(place) ?? [];

    if (!states.includes(state)) states.push(state);
    byPlace.set(place, states);
  }

  const places = [...byPlace].map(([place, states]) => `${place} (${states.join(', ')})`);

  return `variant ${variant} no longer clips the focus ring of ${places.join('; ')}`;
};

const statesOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
  part: string;
  load: SketchPartLoader;
}) => {
  const { product, sketch, variant, part, load } = options;
  const file = overlaySketch({ product, sketch, variant }).parts.find((entry) => partKeyOf(entry) === part)?.file;
  const drawn = { target: sketch.target, variant };
  const loaded = file ? await load({ file, product: product.name, sketch: drawn }).catch(() => null) : null;
  const states = (loaded as { default?: { states?: unknown } } | null)?.default?.states;

  return states && typeof states === 'object' ? Object.keys(states) : null;
};

const sameStatesOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
  load: SketchPartLoader;
}) =>
  Promise.all(
    options.sketch.targets.map(async (part) => {
      const same = await unchangedStatesOf({ ...options, part });
      const all = await statesOf({ ...options, part });

      return { part, same, whole: all !== null && all.every((state) => same.includes(state)) };
    }),
  );

/**
 * `changes` with each variant that draws no changed state counted as a change when the product clips a focus ring
 * of a target that the variant no longer clips, so a ring fix that moves no pixel at rest still proves a change.
 * With `load`, a state the variant draws from the product's markup and styles is not drawn: it frees no ring.
 */
export const withFixedFocusRings = async (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  sketch: Sketch;
  changes: VariantChange[];
  warm?: WarmDraw;
  load?: SketchPartLoader;
}): Promise<VariantChange[]> => {
  const { target, config, product, sketch, changes, warm, load } = options;
  const counted: VariantChange[] = [];

  for (const change of changes) {
    if (change.changed !== 0) {
      counted.push(change);
      continue;
    }

    const same = load ? await sameStatesOf({ product, sketch, variant: change.variant, load }) : [];

    if (same.length > 0 && same.every(({ whole }) => whole)) {
      counted.push(change);
      continue;
    }

    const rendered = await renderIssuesOf({
      target,
      config,
      warm,
      cached: true,
      jobs: [
        {
          product: product.name,
          sketch: { target: sketch.target, variant: change.variant },
          parts: sketch.targets,
          unchanged: Object.fromEntries(same.map(({ part, same: states }) => [part, states])),
        },
      ],
      before: sketch.targets.map((part) => ({ product: product.name, part })),
    });
    const fixed =
      'unavailable' in rendered || rendered.noVerdict ? [] : (rendered.fixed ?? []).filter(isClippedFocusRing);
    const states = new Set(fixed.map(({ part, state }) => JSON.stringify([part, state])));

    counted.push(
      fixed.length === 0 ? change : { ...change, changed: states.size, change: fixLineOf(change.variant, fixed) },
    );
  }

  return counted;
};
