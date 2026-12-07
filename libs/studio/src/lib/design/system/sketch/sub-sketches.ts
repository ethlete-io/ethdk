import { ResolvedProduct } from '../resolve-product';
import { sketchEndOf, untilSketchOf } from './merged-parts';
import { liveVariantsOf, Sketch, SketchSubSketch, writeSketchFile } from './sketch';

type ProductRef = Pick<ResolvedProduct, 'name' | 'dir' | 'base'>;

const subSketchNameOf = (sub: SketchSubSketch) => (sub.product ? `${sub.product}:${sub.target}` : sub.target);

const reopenCommandOf = (sketch: Pick<Sketch, 'target' | 'product'>, sub: SketchSubSketch) =>
  sub.product
    ? `sketch new ${sub.target} --product ${sub.product} --for ${sketch.product}:${sketch.target}`
    : `sketch new ${sub.target} --for ${sketch.target}`;

/** The open and discarded sub-sketches `sketch` still waits on, by name; merged ones are not listed. */
export const subSketchStatesOf = (sketch: Pick<Sketch, 'dir' | 'product' | 'subSketches'>) =>
  (sketch.subSketches ?? []).flatMap((sub) => {
    const end = sketchEndOf({ sketch, until: sub });

    return end === 'merged' ? [] : [{ name: subSketchNameOf(sub), state: end ?? ('open' as const) }];
  });

/**
 * Why `sketch` is not worked out, made ready or merged yet: a sub-sketch opened for it is still open, or was discarded
 * and not opened again. `null` once each sub-sketch merged.
 */
export const subSketchProblemOf = (sketch: Pick<Sketch, 'target' | 'dir' | 'product' | 'subSketches'>) => {
  const ended = (sketch.subSketches ?? []).map((sub) => ({ sub, end: sketchEndOf({ sketch, until: sub }) }));
  const open = ended.filter(({ end }) => end === null).map(({ sub }) => subSketchNameOf(sub));
  const discarded = ended.filter(({ end }) => end === 'discarded').map(({ sub }) => sub);
  const lines = [
    ...(open.length > 0
      ? [`${sketch.target} waits on its open sub-sketch ${open.join(', ')} - each merges first, with its own click`]
      : []),
    ...discarded.map(
      (sub) =>
        `${sketch.target} waits on its sub-sketch ${subSketchNameOf(sub)}, which was discarded - open it again: ${reopenCommandOf(sketch, sub)}`,
    ),
  ];

  return lines.length > 0 ? lines.join('\n') : null;
};

/** Why `parent` cannot take a sub-sketch yet: it still explores several directions; `null` when it can. */
export const subSketchParentProblemOf = (parent: Sketch) => {
  const live = liveVariantsOf(parent);

  return parent.direction || live.length <= 1
    ? null
    : `${parent.target} explores ${live.join(', ')} - the user chooses its direction first, and each sub-sketch starts with that look`;
};

/**
 * Records `child` as a sub-sketch of `parent`, which then waits until the child merged. A ready parent goes back in
 * progress. The child opens in the parent's product or in its base.
 */
export const recordSubSketch = (options: {
  parent: Sketch;
  parentProduct: ProductRef;
  child: Sketch;
  childProduct: ProductRef;
}): Sketch | string => {
  const { parent, parentProduct, child, childProduct } = options;
  const refused = subSketchParentProblemOf(parent);

  if (refused !== null) return refused;
  if (parent.dir === child.dir) return `${child.target} cannot be a sub-sketch of itself`;

  const named =
    childProduct.dir === parentProduct.dir
      ? child.target
      : childProduct.dir === parentProduct.base?.dir
        ? `${childProduct.name}:${child.target}`
        : null;

  if (named === null)
    return `a sub-sketch of ${parentProduct.name}:${parent.target} opens in ${parentProduct.name}${parentProduct.base ? ` or ${parentProduct.base.name}` : ''}, not in ${childProduct.name}`;

  const sub = untilSketchOf({
    productDir: parentProduct.dir,
    product: parentProduct.name,
    target: named,
    base: parentProduct.base,
  });

  if (typeof sub === 'string') return sub;

  const { readyContent: _readyContent, mergeHold: _mergeHold, ...unready } = parent;
  const kept = (parent.subSketches ?? []).filter(
    (known) => known.target !== sub.target || known.product !== sub.product,
  );
  const recorded: Sketch = {
    ...(parent.status === 'ready' ? { ...unready, status: 'in progress' as const } : parent),
    subSketches: [...kept, sub],
  };

  writeSketchFile(recorded, { base: parent });

  return recorded;
};

/**
 * Drops the discarded sub-sketch `name` from `parent`, so the parent goes on without it. The parent goes back in
 * progress for its agent to redraw. An open or merged entry is refused.
 */
export const dropSubSketch = (options: { parent: Sketch; name: string }): Sketch | string => {
  const { parent, name } = options;
  const sub = (parent.subSketches ?? []).find((known) => subSketchNameOf(known) === name);

  if (!sub) return `${parent.target} has no sub-sketch ${name}`;

  const end = sketchEndOf({ sketch: parent, until: sub });

  if (end !== 'discarded')
    return `${name} is ${end === null ? 'still open' : 'merged'} - only a discarded sub-sketch can be dropped`;

  const { readyContent: _readyContent, mergeHold: _mergeHold, subSketches: _subSketches, ...unready } = parent;
  const kept = (parent.subSketches ?? []).filter((known) => known !== sub);
  const dropped: Sketch = {
    ...unready,
    status: 'in progress' as const,
    ...(kept.length > 0 ? { subSketches: kept } : {}),
  };

  writeSketchFile(dropped, { base: parent });

  return dropped;
};
