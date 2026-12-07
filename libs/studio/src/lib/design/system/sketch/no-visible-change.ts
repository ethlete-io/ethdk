import { INTERACTIONS } from '../../force-interactions';
import { compareMerge, PictureOf } from '../../merge-compare';
import { readPartModule } from '../list-system';
import { partFilesOf } from '../product';
import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { EDIT_NEW, EDIT_OLD } from './edit-old-base';
import { mergePreviewOf } from './merge-preview';
import { isEditSketch } from './merged-parts';
import { overlaySketch } from './overlay';
import { ReadyFinding } from './ready-findings';
import { rejectionOf, Sketch, variantDirOf } from './sketch';
import { SketchPartLoader, unchangedStatesOf } from './unchanged-states';
import { VariantChange, VariantInteractionFallback } from './viewed-shots';

type Counted = Omit<VariantChange, 'variant'>;

const SAME: Counted = { changed: 0, change: null };

const uncounted = (change: string): Counted => ({ changed: null, change });

type PartStates = Extract<Awaited<ReturnType<typeof readPartModule>>, { problem: null }>;

const interactionFallbacksOf = ({ base, drawn }: { base: PartStates; drawn: string[] }) => {
  const cells = base.grid?.cells ?? [];
  const restByRow = new Map(cells.filter(({ column }) => column === 'rest').map(({ row, state }) => [row, state]));
  const cellsByState = new Map(cells.map((cell) => [cell.state, cell]));

  return base.states.flatMap((state) => {
    if (drawn.includes(state)) return [];

    const cell = cellsByState.get(state);
    const interaction = INTERACTIONS.find((name) =>
      cell ? cell.column === name : state === name || state.endsWith(`-${name}`),
    );

    if (!interaction) return [];

    const rest = cell
      ? restByRow.get(cell.row)
      : state === interaction
        ? base.states.find((name) => name === 'rest' || name === 'default')
        : state.slice(0, -interaction.length - 1);

    return rest && base.states.includes(rest) && drawn.includes(rest) ? [{ state, rest }] : [];
  });
};

const affectedChangeOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
  load: SketchPartLoader;
  pictureOf: PictureOf;
}): Promise<Counted> => {
  const { product, sketch, variant, load, pictureOf } = options;
  const { changed } = await compareMerge({
    product,
    sketch,
    variant,
    size: null,
    params: new URLSearchParams(),
    pictureOf,
    load,
  });

  if (changed.length === 0) return SAME;

  const rows = changed.map((row) =>
    [row.part, row.state, row.error ? `(${row.error})` : ''].filter((entry) => entry !== '').join(' '),
  );

  return { changed: rows.length, change: `variant ${variant} changes ${rows.join(', ')}` };
};

const partChangeOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
  load: SketchPartLoader;
  pictureOf: PictureOf;
  part: string;
  named: boolean;
}): Promise<Counted> => {
  const { product, sketch, variant, load, pictureOf, part, named } = options;
  const file = overlaySketch({ product, sketch, variant }).parts.find((entry) => partKeyOf(entry) === part)?.file;

  if (!file) return uncounted(`variant ${variant} does not draw ${part}`);

  const read = await readPartModule({
    part: { file },
    product: product.name,
    load: () => load({ file, product: product.name, sketch: { target: sketch.target, variant } }),
  });
  const of = named ? ` ${part}` : '';

  if (read.problem !== null) return uncounted(`variant ${variant}${of} does not load: ${read.problem}`);
  if (read.states.length === 0) return uncounted(`variant ${variant}${of} has no states`);

  const failures = new Set<string>();
  const failedStates = new Set<string>();
  const recording: PictureOf = async (picture) => {
    try {
      return await pictureOf(picture);
    } catch (error) {
      failures.add(error instanceof Error ? error.message : String(error));
      failedStates.add(picture.state);
      throw error;
    }
  };
  const editing = isEditSketch(sketch);
  const compared = editing && variant === EDIT_NEW ? EDIT_OLD : variant;
  const comparison = { product, sketch, variant: compared, load, pictureOf: recording, part };
  const unchanged = await unchangedStatesOf(comparison);
  const changed = read.states.filter((state) => !unchanged.includes(state));

  if (changed.length === 0) return SAME;

  const current = product.parts.find((entry) => partKeyOf(entry) === part);
  let interactionFallbacks: VariantInteractionFallback[] = [];

  if (!editing && current?.origin === 'base') {
    const base = await readPartModule({
      part: current,
      product: product.name,
      load: () => load({ file: current.file, product: product.name, sketch: null }),
    });
    if (base.problem === null) {
      const fallbacks = interactionFallbacksOf({ base, drawn: read.states }).filter(({ rest }) =>
        changed.includes(rest),
      );
      const rests = [...new Set(fallbacks.map(({ rest }) => rest))];
      const framesDiffer =
        JSON.stringify([base.widths, base.interactions]) !== JSON.stringify([read.widths, read.interactions]);
      const same =
        framesDiffer && rests.length > 0
          ? await unchangedStatesOf({ ...comparison, compareFrames: false, states: rests })
          : [];

      interactionFallbacks = fallbacks.flatMap(({ state, rest }) =>
        same.includes(rest) || failedStates.has(rest) ? [] : [{ part, state, rest }],
      );
    }
  }

  const failed = failures.size > 0 ? ` - a shot failed: ${[...failures].join('; ')}` : '';

  return {
    changed: changed.length,
    change: `variant ${variant} changes${of} ${changed.join(', ')}${failed}`,
    ...(interactionFallbacks.length > 0 ? { interactionFallbacks } : {}),
  };
};

const variantChangeOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
  load: SketchPartLoader;
  pictureOf: PictureOf;
}): Promise<Counted> => {
  const { product, sketch, variant } = options;
  const others = partFilesOf(variantDirOf(sketch, variant))
    .parts.map(partKeyOf)
    .filter((key) => !sketch.targets.includes(key));

  const parts =
    others.length > 0
      ? sketch.targets.filter((key) => product.parts.some((part) => part.origin === 'base' && partKeyOf(part) === key))
      : [...sketch.targets, ...mergePreviewOf({ product, sketch, variant }).shared];
  const found: Counted[] = [];

  for (const part of parts) {
    const counted = await partChangeOf({ ...options, part, named: parts.length > 1 });

    if (counted.changed !== 0) found.push(counted);
  }

  const interactionFallbacks = found.flatMap((part) => part.interactionFallbacks ?? []);
  const details = interactionFallbacks.length > 0 ? { interactionFallbacks } : {};
  const uncountedChange =
    others.length > 0
      ? uncounted(`variant ${variant} also holds ${others.join(', ')}`)
      : found.find(({ changed }) => changed === null);

  if (uncountedChange) return { ...uncountedChange, ...details };
  if (found.length === 0) return affectedChangeOf(options);

  return {
    changed: found.reduce((sum, { changed }) => sum + (changed ?? 0), 0),
    change: found.map(({ change }) => change).join('; '),
    ...details,
  };
};

/**
 * `true` when every state of every target of every live variant of the sketch draws the same pixels as the product
 * does now, in every frame, and so does each state of every part a `shared/` edit of the variant reaches and of every
 * part that shows one of them; otherwise why not. A variant that holds a part other than a target, or a state that
 * fails to draw, counts as a change.
 */
export const sketchShowsNoChange = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  load: SketchPartLoader;
  pictureOf: PictureOf;
}): Promise<true | string> => {
  const changes = await variantChangesOf(options);

  return typeof changes === 'string' ? changes : noChangeOf(changes);
};

/** What each live variant of the sketch draws differently, as `sketchShowsNoChange` judges it; why not when it has none. */
export const variantChangesOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  load: SketchPartLoader;
  pictureOf: PictureOf;
}): Promise<VariantChange[] | string> => {
  const { sketch } = options;

  const live = sketch.variants.filter((variant) => !rejectionOf(sketch, variant));

  if (live.length === 0) return 'the sketch has no live variant';

  return Promise.all(live.map(async (variant) => ({ variant, ...(await variantChangeOf({ ...options, variant })) })));
};

/** `true` when no variant changes anything; otherwise every change, joined. */
export const noChangeOf = (changes: VariantChange[]): true | string => {
  const found = changes.flatMap(({ changed, change }) => (changed === 0 || change === null ? [] : [change]));

  return found.length === 0 ? true : found.join('; ');
};

/** `true` when `sketch ready` would merge the sketch by itself, else why not; `changes` is `null` for a part the product lacks. */
export const autoMergeForecastOf = (changes: VariantChange[] | string | null): true | string =>
  changes === null ? 'new part, the user merges' : typeof changes === 'string' ? changes : noChangeOf(changes);

/** The line `sketch ready` prints for a forecast. */
export const autoMergeForecastLineOf = (forecast: true | string) =>
  forecast === true ? 'auto-merge forecast: merges by itself' : `auto-merge forecast: the user merges - ${forecast}`;

/** Why each target of each live variant of the sketch fails to load, one line each; `[]` when all of them load. */
export const variantLoadProblemsOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  load: SketchPartLoader;
}): Promise<string[]> => {
  const { product, sketch, load } = options;
  const live = sketch.variants.filter((variant) => !rejectionOf(sketch, variant));
  const problems: string[] = [];

  for (const variant of live) {
    const parts = overlaySketch({ product, sketch, variant }).parts;

    for (const target of sketch.targets) {
      const file = parts.find((entry) => partKeyOf(entry) === target)?.file;

      if (!file) continue;

      const read = await readPartModule({
        part: { file },
        product: product.name,
        load: () => load({ file, product: product.name, sketch: { target: sketch.target, variant } }),
      });

      if (read.problem) problems.push(`variant ${variant} ${target} does not load: ${read.problem}`);
    }
  }

  return problems;
};

/**
 * One `NO-CHANGED-STATE` line per live variant whose change is `null`: it draws no state that differs from the
 * product. `[]` when `noVisibleChange` is set and no live variant changes anything: that sketch merges by itself.
 */
export const noChangedStateLinesOf = (options: {
  sketch: Sketch;
  changes: VariantChange[];
  noVisibleChange: boolean;
}): string[] => {
  const { sketch, changes, noVisibleChange } = options;
  const unchanged = changes.filter(({ changed }) => changed === 0);
  const alone = unchanged.length === changes.length;

  if (alone && noVisibleChange) return [];

  const escape = alone ? ', or pass --no-visible-change to sketch ready when the sketch must change no pixel' : '';

  return unchanged.map(
    ({ variant }) =>
      `NO-CHANGED-STATE variant ${variant} of ${sketch.targets.join(', ')} draws no state that differs from the design - ` +
      `draw the state the sketch is about (for a marker sketch: draw the missing state)${escape}`,
  );
};

export const variantInteractionFallbackFindingsOf = (changes: VariantChange[]): ReadyFinding[] =>
  changes.flatMap(({ variant, interactionFallbacks = [] }) =>
    interactionFallbacks.map(({ part, state, rest }) => ({
      line:
        `VARIANT-INTERACTION-FALLBACK variant ${variant} of ${part}: ${state} falls back to the SDK after changing ${rest} - ` +
        `draw ${state} with the variant’s rest look`,
      scope: { part, variants: [variant], states: [state, rest] },
    })),
  );

/** One `CHANGED STATES` line per live variant: how many states it draws differently from the design. */
export const changedStateCountLinesOf = (options: { sketch: Sketch; changes: VariantChange[] }): string[] =>
  options.changes.map(
    ({ variant, changed, change }) =>
      `CHANGED STATES variant ${variant} of ${options.sketch.targets.join(', ')}: ` +
      (changed === null ? `not counted - ${change}` : `${changed}`),
  );
