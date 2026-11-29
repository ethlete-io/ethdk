import { DesignConfig } from '../../design-config';
import { WarmDraw } from '../../warm-draw';
import { RenderIssue, renderIssuesOf } from '../render-check';
import { ResolvedProduct } from '../resolve-product';
import { Sketch } from './sketch';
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

/**
 * `changes` with each variant that draws no changed state counted as a change when the product clips a focus ring
 * of a target that the variant no longer clips, so a ring fix that moves no pixel at rest still proves a change.
 */
export const withFixedFocusRings = async (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  sketch: Sketch;
  changes: VariantChange[];
  warm?: WarmDraw;
}): Promise<VariantChange[]> => {
  const { target, config, product, sketch, changes, warm } = options;
  const counted: VariantChange[] = [];

  for (const change of changes) {
    if (change.changed !== 0) {
      counted.push(change);
      continue;
    }

    const rendered = await renderIssuesOf({
      target,
      config,
      warm,
      cached: true,
      jobs: [
        { product: product.name, sketch: { target: sketch.target, variant: change.variant }, parts: sketch.targets },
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
