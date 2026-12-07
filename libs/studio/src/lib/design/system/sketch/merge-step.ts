import { clearDiscardsOf } from './discard-records';
import { repoInvocation } from '@ethlete/cli-core/invocation';
import { DesignConfig } from '../../design-config';
import { timedPhase } from '../../phase-timing';
import { decisionRefsOf } from '../decision-refs';
import { refreshHarnessMap } from '../harness-map';
import { portItemLineOf, unportedPropsOf } from '../dropped-props';
import { partKeyOf, resolveProduct, ResolvedProduct } from '../resolve-product';
import { configOf, isModelId, oneProductOf } from './cli-args';
import { commitMergeResultSync, dirtyFilesOfSync, pickedFilesOf } from './merge-commit';
import { mergeSketch, MergeRefusal, rebaseOthersAfterMerge } from './merge';
import { embedderCheckAroundMerge } from './merge-embedders';
import { SketchRebases } from './after-merge';
import { openJournal } from '../write-journal';
import { appGatedMergeOf } from './merge-app-gate';
import { regenerateStudioThemesOf } from './merge-studio-themes';
import { recordMergeReason } from './merged-parts';
import { originOf } from '../write-origin';
import { EDIT_NEW, EDIT_OLD } from './edit-old-base';
import { isEditSketch } from './merged-parts';
import {
  decideSketch,
  findSketch,
  parseTarget,
  rejectionOf,
  Sketch,
  SketchDecisionInput,
  writeSketchFile,
} from './sketch';

export const MERGE_WAIT_MS = 300_000;

export type DesignStep = { line: string; run: () => Promise<number> };

const isNewOverOldEdit = (options: { sketch: Sketch; live: readonly string[]; variant: string }) => {
  const { sketch, live, variant } = options;

  return (
    isEditSketch(sketch) &&
    variant === EDIT_NEW &&
    live.length === 2 &&
    live.includes(EDIT_NEW) &&
    live.includes(EDIT_OLD)
  );
};

/**
 * The sketch with the pick a plan allows: its only live variant when `variant` names it and nobody picked yet, or `new`
 * of an @edit sketch whose live variants are just `new` and its baseline `old`.
 */
export const allowedMergeOf = (options: { sketch: Sketch; variant: string; by?: string; editRef?: boolean }) => {
  const { sketch, variant, by = '', editRef } = options;
  const live = sketch.variants.filter((candidate) => !rejectionOf(sketch, candidate));
  const allowed = editRef
    ? live.includes(variant)
    : (live.length === 1 && live[0] === variant) || isNewOverOldEdit({ sketch, live, variant });

  if (!allowed)
    return `${sketch.target} has ${live.length} live variants (${live.join(', ') || 'none'}), not only "${variant}" - the user picks in Studio`;

  return decideSketch({ sketch, decision: { kind: 'pick', variant, ...originOf(by) } });
};

/** The variant a person picked; a pick an agent wrote with `merge --allowed-by` counts as no pick. */
export const humanPickOf = (sketch: Sketch) =>
  sketch.decision?.kind === 'pick' && !isModelId(sketch.decision.by ?? '') ? sketch.decision.variant : undefined;

/** The variant of a pick an agent recorded as its own with `sketch pick`; `merge --allowed-by` writes none. */
export const agentPickOf = (sketch: Sketch) =>
  sketch.decision?.kind === 'pick' && sketch.decision.agentPick && isModelId(sketch.decision.by ?? '')
    ? sketch.decision.variant
    : undefined;

export const standingPickOf = (sketch: Sketch) => humanPickOf(sketch) ?? agentPickOf(sketch);

const withoutAgentPickOf = (sketch: Sketch): Sketch =>
  sketch.decision?.kind === 'pick' && standingPickOf(sketch) === undefined
    ? { ...sketch, decision: undefined }
    : sketch;

export const editRefOf = (options: { target: string; sketch: Sketch; planRef: string }) =>
  options.sketch.target.endsWith('@edit') &&
  decisionRefsOf({ target: options.target, text: options.planRef }).length > 0;

/**
 * Merges the picked variant of `sketch` and logs the reason; answers the merged variant and part keys, or why not. With
 * `pick` it records that pick in the same journaled step, so a refused merge leaves no pick behind.
 */
export const mergeAndRecord = (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  sketch: Sketch;
  note?: string;
  replaceNote?: boolean;
  by?: string;
  decidedBy?: string;
  allowed?: { variant: string; planRef: string; editRef?: boolean };
  pick?: Extract<SketchDecisionInput, { kind: 'pick' }>;
}): { variant: string; parts: string[] } | string => {
  const { target, config, product, sketch, note, replaceNote, by, decidedBy, allowed, pick } = options;
  const own = withoutAgentPickOf(sketch);
  const decided = allowed
    ? allowedMergeOf({ sketch: own, variant: allowed.variant, by, editRef: allowed.editRef })
    : pick
      ? { ...own, decision: { ...pick, decidedAt: new Date().toISOString() } }
      : own;

  if (typeof decided === 'string') return decided;

  const variant = decided.decision?.kind === 'pick' ? decided.decision.variant : '';
  const reason = note?.trim() || undefined;
  const result = timedPhase('merge-files', () =>
    journaledMergeOf({
      target,
      product,
      sketch: decided,
      merge: () => {
        const toMerge = pick ? decideSketch({ sketch: own, decision: pick }) : decided;

        if (typeof toMerge === 'string') return { reason: toMerge };

        return mergeSketch({
          target,
          config,
          product,
          sketch: toMerge,
          note,
          replaceNote,
          author: by,
          deferRebase: true,
          ...(allowed
            ? { decidedBy: `plan: ${allowed.planRef.trim()}` }
            : decidedBy
              ? { decidedBy }
              : agentPickOf(sketch)
                ? { decidedBy: sketch.decision?.by }
                : {}),
        });
      },
      finish: (before, { sketchDirs, pickedFiles }) => {
        const refreshed = timedPhase('harness-map', () => refreshHarnessMap({ target, product }));

        if (typeof refreshed === 'string') console.error(`merged, but the harness map is still stale: ${refreshed}`);

        if (allowed || reason)
          for (const part of sketch.targets)
            recordMergeReason({ product, part, planRef: allowed?.planRef.trim(), reason });

        const cleared = clearDiscardsOf({ productDir: product.dir, keys: sketch.targets });
        const extraFiles = [
          ...regenerateStudioThemesOf({ target, product, parts: sketch.targets }),
          ...(cleared ? [cleared] : []),
        ];

        return commitMergeResultSync({
          target,
          product,
          sketch,
          variant,
          before,
          sketchDirs,
          extraFiles,
          pickedFiles,
        });
      },
    }),
  );

  if (!Array.isArray(result)) {
    if (allowed) writeSketchFile(sketch, { replace: true });

    return result.reason;
  }

  return { variant, parts: result };
};

/** Prints a `PORT` line for each merged part whose design states now send a prop its app component has no input for. */
export const printPortItems = async (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  parts: readonly string[];
}) => {
  const { target, config, product, parts } = options;
  const merged = resolveProduct({ target, name: product.name, config: product.config });

  for (const unported of await unportedPropsOf({ target, config, product: merged, parts }))
    console.log(portItemLineOf(unported, product.name));
};

/** Re-checks each ready sketch the merge rebased (`recheckReadyBases`); its result never changes the merge's exit code. */
export const recheckAfterMerge = async (options: { target: string; product: ResolvedProduct }) => {
  const { recheckReadyBases } = await import('./recheck-ready-base.js');

  await recheckReadyBases({
    target: options.target,
    invocation: repoInvocation({ root: options.target, subcommand: 'design' }),
    name: options.product.name,
    rules: false,
  });
};

/**
 * Runs `merge` behind the app gate and then `finish` (the writes that complete it, up to its commit) as one journaled
 * step: a refusal, a throw or a commit git refuses (`finish` answers git's reason) undoes every file it wrote, and the
 * next process that takes the product lock undoes a killed one, or finishes it once its commit landed. Before `finish` it rebases the other sketches the merge made stale
 * and hands `finish` their folders, so the merge commit holds them. Waits for a merge of the product that another thread
 * or process still finishes.
 */
export const journaledMergeOf = (options: {
  target: string;
  product: ResolvedProduct;
  sketch: Sketch;
  merge: () => string[] | MergeRefusal;
  finish: (
    before: Map<string, string> | null,
    merged: { sketchDirs: string[]; pickedFiles: string[] },
  ) => string | null | void;
}): string[] | MergeRefusal => {
  const { target, product, sketch } = options;
  const journal = openJournal({
    productDir: product.dir,
    root: target,
    label: `merge of ${sketch.target}`,
    waitMs: MERGE_WAIT_MS,
  });

  let merged: string[] | MergeRefusal;
  let rebases: SketchRebases;

  try {
    const before = dirtyFilesOfSync({ target, product });
    const pickedFiles =
      sketch.decision?.kind === 'pick' ? pickedFilesOf({ product, sketch, variant: sketch.decision.variant }) : [];

    merged = appGatedMergeOf({ target, product, sketch, merge: options.merge });

    if (!Array.isArray(merged)) {
      journal.rollback();

      return merged;
    }

    rebases = rebaseOthersAfterMerge({ target, product, sketch });

    const refused = options.finish(before, { sketchDirs: rebases.dirs, pickedFiles });

    if (refused) {
      journal.rollback();

      return { reason: `git refused the merge commit of ${sketch.target}, so nothing was merged: ${refused}` };
    }
  } catch (error) {
    journal.rollback();

    throw error;
  }

  journal.close();
  rebases.lines.forEach((line) => console.log(line));

  return merged;
};

/** A merge of one ready sketch as a step, or why it may not run; checks everything a merge needs before anything is written. */
export const mergeStepOf = (options: {
  target: string;
  product: string | undefined;
  part: string;
  variant?: string;
  note: string;
  by: string;
}): DesignStep | string => {
  const { target, by, variant } = options;
  const note = options.note.trim();
  const config = configOf(target);
  const parsed = parseTarget(options.part);

  if (typeof config === 'string') return config;
  if (typeof parsed === 'string') return parsed;

  const product = oneProductOf({ target, config, asked: options.product });

  if (typeof product === 'string') return product;

  const part = partKeyOf(parsed);
  const sketch = findSketch({ productDir: product.dir, product: product.name, sketch: parsed });

  if (sketch === null) return `no sketch on ${part} in ${product.name}`;
  if (typeof sketch === 'string') return sketch;
  if (sketch.status !== 'ready')
    return `${sketch.target} is ${sketch.status} - mark it ready first: design sketch ready ${sketch.target} --by <model id> --product ${product.name}`;

  const picked = standingPickOf(sketch);
  const allowed =
    variant !== undefined && picked === undefined
      ? { variant, planRef: note, editRef: editRefOf({ target, sketch, planRef: note }) }
      : undefined;

  if (variant !== undefined && picked !== undefined && picked !== variant)
    return `${sketch.target} was picked as variant "${picked}", not "${variant}"`;

  if (allowed) {
    const decided = allowedMergeOf({
      sketch: withoutAgentPickOf(sketch),
      variant: allowed.variant,
      by,
      editRef: allowed.editRef,
    });

    if (typeof decided === 'string') return decided;

    writeSketchFile(sketch, { replace: true });
  } else if (picked === undefined)
    return `${sketch.target} has no pick - name the variant in the entry, or the user picks in Studio`;

  return {
    line: `merge ${product.name} ${part}${variant ? ` variant ${variant}` : ''} - ${note}`,
    run: async () => {
      const afterMerge = await embedderCheckAroundMerge({
        target,
        config,
        product,
        sketch,
        variant: allowed?.variant ?? picked,
      });
      const merged = mergeAndRecord({ target, config, product, sketch, note, by, allowed });

      if (typeof merged === 'string') {
        console.error(merged);

        return 1;
      }

      await afterMerge();
      console.log(`merged ${sketch.target} variant ${merged.variant} into ${product.name}: ${merged.parts.join(', ')}`);
      await printPortItems({ target, config, product, parts: merged.parts });
      await recheckAfterMerge({ target, product });

      return 0;
    },
  };
};
