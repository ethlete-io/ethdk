import { existsSync } from 'fs';
import { resolve } from 'path';
import { readConfig } from '../../design-config';
import { withLegacyProducts } from '../../legacy';
import { writeDiscardNote } from '../comments/comment';
import { recordDiscard } from './discard-records';
import { productDirOf } from '../product';
import { partKeyOf, resolveProduct, ResolvedProduct } from '../resolve-product';
import { WriteOrigin } from '../write-origin';
import { endsInPartName, REUSABLE_LAYERS } from './sub-parts';
import { sketchEndOf, untilSketchOf } from './merged-parts';
import {
  liveVariantsOf,
  mergeVariantOf,
  sharedDirOf,
  Sketch,
  SketchSeed,
  SketchSeedChoice,
  SketchSource,
  SketchSubSketch,
  SketchTarget,
  findSketch,
  parseTarget,
  variantDirOf,
  writeSketchFile,
} from './sketch';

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

/** The Studio labels of the two choices on a sub-sketch seed, as the agent texts name them. */
export const SEED_CHOICE_LABELS: Record<SketchSeedChoice, string> = {
  work: 'So ausarbeiten',
  explore: 'Erst 3 Richtungen',
};

const seedFromOf = (seed: SketchSeed) =>
  `${seed.product ? `${seed.product}:` : ''}${seed.parent} direction ${seed.variant}`;

/**
 * Where a sub-sketch of `parent` starts: `child` as the parent's chosen direction draws it in its own folder
 * (`<variant>/<layer>/<name>`), with the parent's `shared/` folder. A part the product already holds and the direction
 * does not draw starts as the product resolves it; a new part the direction does not draw is refused.
 */
export const subSketchSeedOf = (options: {
  parent: Sketch;
  parentProduct: Pick<ResolvedProduct, 'name'>;
  childProduct: Pick<ResolvedProduct, 'name'>;
  child: SketchTarget;
  isNew: boolean;
}): { like?: SketchSource; seed: SketchSeed } | string => {
  const { parent, parentProduct, childProduct, child, isNew } = options;
  const variant = mergeVariantOf(parent);

  if (variant === null) return `${parent.target} has no chosen direction - the user chooses it first`;

  const seed: SketchSeed = {
    parent: parent.target,
    variant,
    ...(parentProduct.name !== childProduct.name ? { product: parentProduct.name } : {}),
  };
  const folder = resolve(variantDirOf(parent, variant), child.layer, child.name);

  if (existsSync(folder))
    return {
      seed,
      like: {
        folder,
        name: child.name,
        shared: existsSync(sharedDirOf(parent)) ? sharedDirOf(parent) : null,
      },
    };

  return isNew
    ? `${seedFromOf(seed)} draws no ${child.layer}/${child.name} in ${child.layer}/${child.name}/ of its variant folder - draw it there first: the sub-sketch starts with that look`
    : { seed };
};

/** Why the agent does not draw on or make `sketch` ready yet: it is a seed that waits for the user's choice; else `null`. */
export const seedChoiceProblemOf = (sketch: Pick<Sketch, 'target' | 'seed'>) =>
  sketch.seed && !sketch.seed.choice
    ? `${sketch.target} starts with the look of ${seedFromOf(sketch.seed)} and waits for the user's choice in Studio: "${SEED_CHOICE_LABELS.work}" (work this one variant out) or "${SEED_CHOICE_LABELS.explore}" (draw 3 clearly different directions first) - draw nothing until then`
    : null;

/**
 * Records the user's choice on a seed. `work` makes the seed variant the chosen direction, so the agent works this one
 * version out; `explore` leaves no direction, so ready needs 3 live, clearly different directions like any exploration.
 */
export const chooseSeed = (options: {
  sketch: Sketch;
  choice: SketchSeedChoice;
  origin: WriteOrigin;
}): Sketch | string => {
  const { sketch, choice, origin } = options;
  const { seed } = sketch;

  if (!seed)
    return `${sketch.target} is no sub-sketch seed - "${SEED_CHOICE_LABELS.work}" and "${SEED_CHOICE_LABELS.explore}" are for a sub-sketch that starts with its parent's look`;
  if (seed.choice) return `${sketch.target} already chose "${SEED_CHOICE_LABELS[seed.choice]}"`;

  const live = liveVariantsOf(sketch);
  const variant = live[0];

  if (live.length !== 1 || variant === undefined)
    return `${sketch.target} holds ${live.length} live variants - a seed holds one`;

  const decidedAt = new Date().toISOString();
  const chosen: Sketch = {
    ...sketch,
    seed: { ...seed, choice, decidedAt, ...origin },
    ...(choice === 'work' ? { direction: { variant, decidedAt, ...origin } } : {}),
  };

  writeSketchFile(chosen, { base: sketch });

  return chosen;
};

/** The Studio view of a seed: where its look comes from and the user's choice, `pending` until made; `null` for no seed. */
export const seedStateOf = (sketch: Pick<Sketch, 'seed'>) =>
  sketch.seed
    ? {
        parent: `${sketch.seed.product ? `${sketch.seed.product}:` : ''}${sketch.seed.parent}`,
        variant: sketch.seed.variant,
        choice: sketch.seed.choice ?? ('pending' as const),
      }
    : null;

const nextStepOf = (options: { target: string; product: string; sketch: Sketch }) => {
  const { target, product, sketch } = options;
  const entry = withLegacyProducts(target, readConfig(target) ?? {}).products?.[product];
  const base = (entry ? resolveProduct({ target, name: product, config: entry }).parts : []).filter(
    (part) => part.origin !== 'product' && REUSABLE_LAYERS.has(part.layer),
  );
  const names = sketch.targets ?? [sketch.target];
  const matched = (part: (typeof base)[number]) =>
    names.some((key) => endsInPartName(key.split('/')[1] ?? '', part.name));
  const keys = [...base.filter(matched), ...base.filter((part) => !matched(part))].map(partKeyOf);
  const proposal = `Propose to the user: a base or SDK part from the list below that does the job of ${sketch.target}, or else "Ohne ${sketch.target} weiter" - draw nothing before the answer.`;

  return keys.length > 0 ? [proposal, ...keys.map((key) => `- ${key}`)].join('\n') : proposal;
};

/**
 * Once the sub-sketch `sketch` of a parent is discarded: writes the user's `reason` as a comment on the parent and
 * lets the parent go on without it, back in progress for its agent to redraw. Does nothing for a sketch that is no
 * sub-sketch or whose parent is gone. Call it after the sub-sketch's folder is removed.
 */
export const noteSubSketchDiscard = (options: { target: string; sketch: Sketch; reason: string }) => {
  const { target, sketch, reason } = options;
  const { seed } = sketch;
  const asked = seed ? parseTarget(seed.parent) : null;

  if (!seed || !asked || typeof asked === 'string') return false;

  const product = seed.product ?? sketch.product;
  const parent = findSketch({ productDir: productDirOf({ target, product }), product, sketch: asked });

  if (!parent || typeof parent === 'string') return false;

  const name = product === sketch.product ? sketch.target : `${sketch.product}:${sketch.target}`;

  writeDiscardNote({ sketch: parent, variant: seed.variant, discarded: name, reason });
  recordDiscard({
    productDir: productDirOf({ target, product: sketch.product }),
    record: {
      targets: sketch.targets ?? [sketch.target],
      reason,
      parent: parent.target,
      next: `Redraw ${parent.target} without it.\n${nextStepOf({ target, product, sketch })}`,
    },
  });
  dropSubSketch({ parent, name });

  return true;
};
