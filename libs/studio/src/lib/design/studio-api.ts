import { git } from './git-reader';
import { originOf } from './system/write-origin';
import { IncomingMessage } from 'http';
import { relative } from 'path';
import { journaledAsync } from './system/write-journal';
import { MERGE_WAIT_MS } from './system/sketch/merge-step';
import { fromEvent, take, timer } from 'rxjs';
import { setImmediate } from 'timers/promises';
import { repoInvocation } from '@ethlete/cli-core/invocation';
import { DesignConfig, readConfig } from './design-config';
import {
  commentsOnSketch,
  CommentSize,
  createComment,
  deleteComment,
  DesignComment,
  isOpenComment,
  listComments,
  replyToComment,
  resolveComment,
  threadStateOf,
  staleReasonOf,
  withdrawReply,
} from './system/comments/comment';
import { addFlowNote, changeFlowNote, deleteFlowNote, FlowNote, FlowNoteChange, listFlows } from './system/flows/flow';
import {
  changeNote,
  createNote,
  deleteNote,
  DesignNote,
  listNotes,
  NoteChange,
  noteProblemOf,
} from './system/notes/note';
import { approveException, listExceptions } from './system/exceptions';
import { Inventory } from './system/inventory';
import { drawnFindingsOf } from './system/drawn-open-points';
import { openPointsInWorker } from './system/open-points-runner';
import { flowProblemsOf } from './system/rules/flow';
import { Problem } from './system/problem';
import { ResolvedProduct } from './system/resolve-product';
import { openSketchListingOf } from './system/sketch/check-sketches';
import { migrationCountsOf } from './system/sketch/merge-preview';
import { holdTargetEndOf, isEditSketch } from './system/sketch/merged-parts';
import {
  chooseSeed,
  dropSubSketch,
  seedStateOf,
  subSketchProblemOf,
  subSketchStatesOf,
} from './system/sketch/sub-sketches';
import { variantActivityOf } from './system/sketch/variant-activity';
import { staleBaseOf } from './system/sketch/stale-base';
import { rebaseUncommittedOf } from './system/sketch/rebase-uncommitted';
import { recordedReadyRefusalOf } from './system/sketch/ready-refusal';
import { CheckSketches } from './system/sketch/sketch-checker';
import { oneProductOf } from './system/sketch/cli-args';
import { retriedHeldMerges } from './sketch-command';
import { editAwaitsCommit } from './system/sketch/edit-awaits-commit';
import { editDiscardRefusalOf, headSnapshotStamp, withHeadSnapshot } from './system/sketch/edit-sketch';
import { editVariantInfoOf, withEditUnchanged } from './system/sketch/edit-summary';
import { EDIT_NEW } from './system/sketch/edit-old-base';
import { discardReasonOf, discardSketch } from './system/sketch/discard-sketch';
import { mergeRefusalOf } from './system/sketch/merge';
import { mergeInWorker } from './system/sketch/merge-runner';
import { startReadyRecheck } from './system/sketch/recheck-spawn';
import { DrawStates } from './system/accepted-pictures';
import { readPartModule } from './system/list-system';
import { PictureOf } from './merge-compare';
import { BoxOf, changedAreaOf, diffVariant } from './variant-diff';
import { stateDiffOf } from './state-diff';
import { addedSkipsOf } from './system/sketch/added-skips';
import { overlaySketch } from './system/sketch/overlay';
import {
  chooseDirection,
  decideSketch,
  findSketch,
  liveVariantsOf,
  mergeVariantOf,
  SketchDecisionInput,
  listSketches,
  changedSinceReadyOf,
  currentAutoMergeForecastOf,
  listSketchesInTurns,
  parseTarget,
  readSketchReport,
  rejectionOf,
  requestRound,
  Sketch,
  variantContentHashOf,
  variantDirOf,
  pickWidth,
} from './system/sketch/sketch';
import { noChangedStateLinesOf } from './system/sketch/no-visible-change';
import { partKeyOf } from './system/resolve-product';
import {
  keptComparisonOf,
  keptSameAsRestAtSizesOf,
  keptSameAsRestOf,
  sameAsRestAtSizesOf,
  sameAsRestOf,
  KeptStates,
  unchangedForFoldOf,
} from './system/sketch/unchanged-states';
import { LeftOutShot, leftOutLineOf, LISTING_LOG_ENV, shotFramesOf } from './system/sketch/shot-frames';
import { trace, traced, tracedCompareStep, tracing, withCompareTrace } from './trace-log';
import { SketchVariant } from './system/system-modules';

export const SKETCHES_PATH = '/__design/sketches';
export const SKETCH_DIFF_PATH = '/__design/sketch-diff';
export const SKETCH_CROP_PATH = '/__design/sketch-crop';
export const STATE_DIFF_PATH = '/__design/state-diff';
export const SKETCH_DECISION_PATH = '/__design/sketch-decision';

const SKETCH_DECISION_KINDS = [
  'direction',
  'merge',
  'discard',
  'reject',
  'reason',
  'reopen',
  'drop-sub-sketch',
  'seed',
  'width-pick',
] as const;

const SEED_CHOICES = ['work', 'explore'] as const;

type StudioDecisionKind = (typeof SKETCH_DECISION_KINDS)[number];
export const SKETCH_DISCARD_PATH = '/__design/sketch-discard';
export const SKETCH_ROUND_REQUEST_PATH = '/__design/sketch-round-request';
export const COMMENTS_PATH = '/__design/comments';
export const COMMENT_PATH = '/__design/comment';
export const COMMENT_DONE_PATH = '/__design/comment-done';
export const COMMENT_WITHDRAW_PATH = '/__design/comment-withdraw';
export const COMMENT_REPLY_PATH = '/__design/comment-reply';
export const COMMENT_EVENTS_PATH = '/__design/comment-events';
export const FLOWS_PATH = '/__design/flows';
export const NOTES_PATH = '/__design/notes';
export const NOTE_PATH = '/__design/note';
export const NOTE_CHANGE_PATH = '/__design/note-change';
export const NOTE_DELETE_PATH = '/__design/note-delete';
export const FLOW_NOTE_PATH = '/__design/flow-note';
export const FLOW_NOTE_CHANGE_PATH = '/__design/flow-note-change';
export const FLOW_NOTE_DELETE_PATH = '/__design/flow-note-delete';
export const INVENTORY_PATH = '/__design/inventory';
export const EXCEPTIONS_PATH = '/__design/exceptions';
export const EXCEPTION_APPROVE_PATH = '/__design/exception-approve';
export const MOTION_PATH = '/__design/motion';
export const OPEN_POINTS_PATH = '/__design/open-points';

export type Answer = { status: number; body: unknown };

/** Answers with the module of a part file as one variant of a sketch draws it, or as the product does without one. */
export type VariantPartLoader = (options: {
  file: string;
  product: string;
  sketch: SketchVariant | null;
}) => Promise<unknown>;

type Asked = {
  target: string;
  url: URL;
  request: IncomingMessage;
  load?: VariantPartLoader;
  errorLocationOf?: (error: Error) => string | undefined;
  pictureOf?: PictureOf;
  /** Where a server keeps compared states across restarts. */
  keptStates?: KeptStates;
  boxOf?: BoxOf;
  inventoryOf?: (options: { product: ResolvedProduct; part: string }) => Promise<Inventory | string>;
  drawStates?: DrawStates;
  checkSketches?: CheckSketches;
  /** Starts loading the renderer the listing's pictures draw with, so the first picture does not wait for it. */
  warmRenderer?: () => void;
  /** Aborts when the client closes the request before it has its answer. */
  signal?: AbortSignal;
};

const failure = (status: number, message: string): Answer => ({ status, body: { error: message } });

const refusal = (options: {
  status: number;
  reason: string;
  message: string;
  extra?: Record<string, unknown>;
}): Answer => ({
  status: options.status,
  body: { error: options.message, reason: options.reason, ...options.extra },
});

const productOf = ({ target, url }: Asked): { config: DesignConfig; product: ResolvedProduct } | Answer => {
  const asked = url.searchParams.get('product');
  const config = readConfig(target);

  if (!config) return failure(404, 'no design config');
  if (!asked) return failure(400, 'product is required');

  const product = oneProductOf({ target, config, asked });

  return typeof product === 'string' ? failure(404, product) : { config, product };
};

const isAnswer = (value: object): value is Answer => 'status' in value;

const bodyOf = async (request: IncomingMessage): Promise<Record<string, unknown> | null> => {
  const chunks: Buffer[] = [];

  for await (const chunk of request) chunks.push(Buffer.from(chunk as Uint8Array));

  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');

    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
};

const textOf = (value: unknown) => (typeof value === 'string' && value !== '' ? value : undefined);

type Found = { asked: Asked; config: DesignConfig; product: ResolvedProduct };

const withProduct = (method: 'GET' | 'POST', run: (found: Found) => Answer | Promise<Answer>) => (asked: Asked) => {
  if ((asked.request.method ?? 'GET') !== method) return failure(405, method === 'POST' ? 'POST only' : 'GET only');

  const found = productOf(asked);

  return isAnswer(found) ? found : run({ ...found, asked });
};

const stopping =
  <TArgs extends unknown[], TResult>(signal: AbortSignal, run: (...args: TArgs) => Promise<TResult>) =>
  async (...args: TArgs) => {
    signal.throwIfAborted();

    return run(...args);
  };

/** `asked` with its loaders refusing to start a module load or a picture once `signal` aborts. */
const stoppingOn = (asked: Asked, signal: AbortSignal | undefined): Asked => {
  if (!signal) return asked;

  const { load, pictureOf, boxOf } = asked;

  return {
    ...asked,
    ...(load ? { load: stopping(signal, load) } : {}),
    ...(pictureOf ? { pictureOf: stopping(signal, pictureOf) } : {}),
    ...(boxOf ? { boxOf: stopping(signal, boxOf) } : {}),
  };
};

const withSketch = (method: 'GET' | 'POST', run: (found: Found & { sketch: Sketch }) => Answer | Promise<Answer>) =>
  withProduct(method, (found) => {
    const parsed = parseTarget(found.asked.url.searchParams.get('sketch') ?? undefined);

    if (typeof parsed === 'string') return failure(400, parsed);

    const sketch = findSketch({ productDir: found.product.dir, product: found.product.name, sketch: parsed });

    if (sketch === null) return failure(404, `no sketch on ${parsed.layer}/${parsed.name} in ${found.product.name}`);
    if (typeof sketch === 'string') return failure(422, sketch);

    return run({ ...found, asked: stoppingOn(found.asked, found.asked.signal), sketch });
  });

const problemOf = ({ target, problem }: { target: string; problem: Problem }) => ({
  rule: problem.rule,
  file: relative(target, problem.file),
  message: problem.message,
});

const sketchOf = ({ sketch, target }: { sketch: Sketch; target: string }) => {
  const { dir, targets, autoMergeForecast: _forecast, ...rest } = sketch;

  return {
    ...rest,
    autoMergeForecast: currentAutoMergeForecastOf(sketch),
    targetParts: targets,
    dir: relative(target, dir),
    changedSinceReady: changedSinceReadyOf(sketch),
    holdTargetEnd: holdTargetEndOf(sketch),
    waitsOnSubSketches: subSketchProblemOf(sketch),
    subSketchStates: subSketchStatesOf(sketch),
    seedState: seedStateOf(sketch),
    migrationCounts: migrationCountsOf(sketch),
  };
};

const commentOf = ({
  comment,
  target,
  product,
}: {
  comment: DesignComment;
  target: string;
  product: ResolvedProduct;
}) => {
  const { file, ...rest } = comment;

  return {
    ...rest,
    file: relative(target, file),
    stale: isOpenComment(comment) ? staleReasonOf({ product, comment }) : null,
    threadState: threadStateOf(comment),
  };
};

type PartFacts = { states: string[]; note: string | null };
type ListingCompare = 'background' | 'kept' | 'wait';
type DeferredCompare = () => Promise<unknown>;

const variantChangesOf = ({ current, drawn }: { current: PartFacts; drawn: PartFacts }) => ({
  added: drawn.states.filter((state) => !current.states.includes(state)),
  dropped: current.states.filter((state) => !drawn.states.includes(state)),
  note: drawn.note === current.note ? null : { before: current.note, after: drawn.note },
});

const inheritedOf = ({ base, drawn }: { base: string[]; drawn: string[] }) => {
  const inherited = base.filter((state) => !drawn.includes(state));

  return inherited.length > 0 ? { inherited } : {};
};

/** Maps `items` side by side, each started once the server could answer other requests, and stops once `signal` aborts. */
const inTurns = async <TItem, TResult>(
  {
    items,
    signal,
    traceTurn,
  }: { items: readonly TItem[]; signal?: AbortSignal | undefined; traceTurn?: (item: TItem, waitedMs: number) => void },
  run: (item: TItem) => Promise<TResult>,
) => {
  const started: Promise<TResult>[] = [];

  for (const item of items) {
    const asked = traceTurn ? performance.now() : 0;

    await setImmediate();
    traceTurn?.(item, Math.round(performance.now() - asked));
    signal?.throwIfAborted();

    const result = run(item).then((value) => {
      signal?.throwIfAborted();

      return value;
    });

    result.catch(() => undefined);
    started.push(result);
  }

  return Promise.all(started);
};

/** Maps `items` one after another, each in its own turn of the event loop, and stops once `signal` aborts. */
const oneTurnEach = async <TItem, TResult>(
  { items, signal }: { items: readonly TItem[]; signal?: AbortSignal | undefined },
  run: (item: TItem, index: number) => Promise<TResult>,
) => {
  const results: TResult[] = [];

  for (const [index, item] of items.entries()) {
    await setImmediate();
    signal?.throwIfAborted();
    results.push(await run(item, index));
  }

  return results;
};

const keptOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
  part: string;
  pictured: boolean;
  completeOnly?: boolean;
}) => {
  const kept = await keptComparisonOf(options);
  if (options.completeOnly && !kept) return {};

  const rests = await keptSameAsRestOf(options);
  if (options.completeOnly && !rests) return {};

  const restSizes = await keptSameAsRestAtSizesOf(options);

  return {
    ...(kept ? { unchanged: kept.unchanged, crops: kept.changes } : {}),
    ...(rests ? { sameAsRest: rests } : {}),
    ...(restSizes && Object.keys(restSizes).length > 0 ? { sameAsRestAtSizes: restSizes } : {}),
  };
};

const comparedOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
  part: string;
  load: VariantPartLoader;
  pictureOf?: PictureOf;
  keptStates?: KeptStates;
  problem: unknown;
}): Promise<Awaited<ReturnType<typeof keptOf>>> => {
  if (options.problem) return { unchanged: [] };

  const unchanged = await tracedCompareStep('unchanged', () =>
    unchangedForFoldOf({ ...options, store: options.keptStates }),
  );
  const kept = await tracedCompareStep('kept', () => keptComparisonOf({ ...options, pictured: !!options.pictureOf }));
  const sameAsRest = await tracedCompareStep('rest', () => sameAsRestOf(options));
  const sameAsRestAtSizes = await tracedCompareStep('rest at sizes', () => sameAsRestAtSizesOf(options));

  return {
    unchanged,
    sameAsRest,
    ...(Object.keys(sameAsRestAtSizes).length > 0 ? { sameAsRestAtSizes } : {}),
    ...(kept ? { crops: kept.changes } : {}),
  };
};

const partTargetsOf = async ({
  product,
  sketch,
  part,
  load: loadPart,
  errorLocationOf,
  pictureOf,
  keptStates,
  signal,
  compare,
  deferred,
  drawUnsized,
  listingName,
}: {
  product: ResolvedProduct;
  sketch: Sketch;
  part: string;
  load?: VariantPartLoader;
  errorLocationOf?: Asked['errorLocationOf'];
  pictureOf?: PictureOf;
  keptStates?: KeptStates;
  signal?: AbortSignal;
  compare: ListingCompare;
  deferred?: DeferredCompare[];
  drawUnsized: boolean;
  listingName: string;
}) => {
  const traceTargets = tracing();
  const targetName = `${listingName}: targets ${sketch.target} ${part}`;
  const traceTarget = <T>(step: string, run: () => Promise<T>) =>
    traceTargets ? traced(`${targetName} ${step}`, run) : run();
  const load: VariantPartLoader | undefined =
    loadPart &&
    (traceTargets
      ? (options) =>
          traceTarget(`module ${options.sketch?.variant ?? 'current'}`, () =>
            tracedCompareStep(`load module ${options.sketch?.variant ?? 'current'}`, () => loadPart(options)),
          )
      : loadPart);
  const currentPart = product.parts.find((entry) => partKeyOf(entry) === part);
  const currentFile = currentPart?.file;
  const current =
    currentFile && load
      ? await readPartModule({
          part: { file: currentFile },
          product: product.name,
          load: () => load({ file: currentFile, product: product.name, sketch: null }),
        })
      : null;

  const traceTurn =
    traceTargets && compare !== 'kept'
      ? (variant: string, waitedMs: number) =>
          trace(`${targetName} compare ${variant} pre-start event-loop wait ${waitedMs} ms`)
      : undefined;
  const targets = await inTurns(
    { items: sketch.variants, signal, ...(traceTurn ? { traceTurn } : {}) },
    async (variant) => {
      const file = overlaySketch({ product, sketch, variant }).parts.find((entry) => partKeyOf(entry) === part)?.file;

      if (!file || !load)
        return {
          part,
          variant,
          states: [],
          interactions: [],
          ...(file ? {} : { error: `variant ${variant} has no part ${part}` }),
        };

      const reading = traceTurn ? performance.now() : 0;
      const { states, interactions, problem, note, ...details } = await readPartModule({
        part: { file },
        product: product.name,
        load: () => load({ file, product: product.name, sketch: { target: sketch.target, variant } }),
        errorLocationOf,
      });

      const name = `${targetName} compare ${variant}`;
      const compareVariant = () => {
        const run = () => comparedOf({ product, sketch, variant, load, pictureOf, keptStates, part, problem });

        return traceTurn ? withCompareTrace(name, () => traced({ name }, run)) : run();
      };

      if (traceTurn) trace(`${name} pre-start module read ${Math.round(performance.now() - reading)} ms`);
      if (!problem) deferred?.push(compareVariant);

      return {
        part,
        variant,
        states,
        ...('widths' in details ? { widths: details.widths } : {}),
        interactions,
        ...(compare === 'wait' ? await compareVariant() : {}),
        ...(problem || !current || current.problem
          ? {}
          : { changes: variantChangesOf({ current, drawn: { states, note } }) }),
        ...(problem || currentPart?.origin !== 'base' || !current || current.problem
          ? {}
          : inheritedOf({ base: current.states, drawn: states })),
        ...(problem ? { error: problem } : {}),
        ...('problemLocation' in details && details.problemLocation ? { errorLocation: details.problemLocation } : {}),
      };
    },
  );
  const drawn = [
    ...(current && !current.problem ? [{ ...current, variant: null }] : []),
    ...targets.filter((entry) => !('error' in entry)),
  ];

  const leftOut: LeftOutShot[] = [];
  const frames = pictureOf
    ? await traceTarget('shot frames', () =>
        shotFramesOf({
          product,
          sketch,
          part,
          drawn,
          pictureOf,
          drawUnsized,
          onLeftOut: (shot) => leftOut.push(shot),
        }),
      )
    : [];

  if (leftOut.length > 0 && process.env[LISTING_LOG_ENV] === '1')
    console.warn(leftOutLineOf({ target: sketch.target, listed: frames, leftOut }));

  return { targets, frames };
};

const sketchContentOf = (sketch: Sketch) =>
  sketch.variants.map((variant) => variantContentHashOf(sketch, variant)).join(':');

const targetsOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  load?: VariantPartLoader;
  errorLocationOf?: Asked['errorLocationOf'];
  pictureOf?: PictureOf;
  keptStates?: KeptStates;
  signal?: AbortSignal;
  compare: ListingCompare;
  deferred?: DeferredCompare[];
  drawUnsized: boolean;
  listingName: string;
}) => {
  const comparedContent = options.drawUnsized ? sketchContentOf(options.sketch) : null;
  const parts = await inTurns({ items: options.sketch.targets, signal: options.signal }, (part) =>
    partTargetsOf({ ...options, part }),
  );

  return {
    targets: parts.flatMap(({ targets }) => targets),
    shotFrames: parts.flatMap(({ frames }) => frames),
    comparedContent,
  };
};

type ListedTarget = Awaited<ReturnType<typeof targetsOf>>['targets'][number];

const currentTargetsOf = async ({
  asked,
  product,
  sketch,
  listed,
  compare,
  content,
  comparing,
}: {
  asked: Asked;
  product: ResolvedProduct;
  sketch: Sketch;
  listed: Awaited<ReturnType<typeof targetsOf>>;
  compare: ListingCompare;
  content: string | null;
  comparing: boolean;
}) => {
  const { targets, comparedContent } = listed;

  if (compare === 'wait' && (comparedContent === null || comparedContent === content))
    return withEditUnchanged(sketch, targets);

  const current = await Promise.all(
    targets.map(async (entry) => {
      if ('error' in entry || !asked.load) return entry;

      return {
        ...entry,
        ...(compare === 'wait'
          ? { unchanged: undefined, crops: undefined, sameAsRest: undefined, sameAsRestAtSizes: undefined }
          : {}),
        ...(await keptOf({
          product,
          sketch,
          variant: entry.variant,
          part: entry.part,
          pictured: !!asked.pictureOf,
          completeOnly: comparing,
        })),
      };
    }),
  );

  return withEditUnchanged(sketch, current);
};

const noChangedStateProblemsOf = ({ sketch, targets }: { sketch: Sketch; targets: ListedTarget[] }) => {
  const changes = sketch.variants.flatMap((variant) => {
    const drawn = targets.filter((entry) => entry.variant === variant);
    const compared = drawn.every(
      (entry) => !('error' in entry) && entry.states.length > 0 && 'unchanged' in entry && entry.unchanged,
    );

    if (rejectionOf(sketch, variant) || drawn.length === 0 || !compared) return [];
    if (isEditSketch(sketch) && variant === EDIT_NEW) return [];

    const changed = drawn.flatMap((entry) =>
      entry.states.filter((state) => !('unchanged' in entry && entry.unchanged?.includes(state))),
    ).length;

    return [{ variant, changed, change: changed > 0 ? 'changed' : null }];
  });
  const unchanged = changes.filter(({ changed }) => changed === 0);

  return noChangedStateLinesOf({ sketch, changes, noVisibleChange: sketch.status === 'ready' }).map(
    (line, index): Problem & { variant: string } => {
      const variant = unchanged[index]?.variant ?? '';

      return {
        variant,
        rule: 'NO-CHANGED-STATE',
        file: variantDirOf(sketch, variant),
        message: line.replace(/^NO-CHANGED-STATE /u, ''),
      };
    },
  );
};

type ListingBranch = 'pending' | 'fulfilled' | 'rejected';
type ListingProgress = { targets: ListingBranch; ruleCheck: ListingBranch | 'none'; name: string; startedAt: number };

const trackListingBranch = (
  promise: Promise<unknown>,
  { progress, branch }: { progress: ListingProgress; branch: 'targets' | 'ruleCheck' },
) => {
  const settled = (state: ListingBranch) => {
    trace(`${progress.name}: ${branch} ${state} after ${Date.now() - progress.startedAt} ms`);
    progress[branch] = state;
  };

  void promise.then(
    () => settled('fulfilled'),
    () => settled('rejected'),
  );
};

const listingOf = async ({
  asked,
  product,
  light,
  compare,
  deferred,
  signal,
  progress,
}: {
  asked: Asked;
  product: ResolvedProduct;
  light: boolean;
  compare: ListingCompare;
  deferred?: DeferredCompare[];
  signal: AbortSignal;
  progress: ListingProgress;
}) => {
  const { target } = asked;
  const listOnly = light && asked.url.searchParams.get('targets') === 'no';
  const only = asked.url.searchParams.get('sketch');
  const since = headSnapshotStamp();
  const listed = await listSketchesInTurns({ productDir: product.dir, product: product.name });
  const sketches = withHeadSnapshot(
    () =>
      listed
        .filter((sketch): sketch is Sketch => typeof sketch !== 'string' && (only === null || sketch.target === only))
        .map((sketch): Sketch =>
          editAwaitsCommit(product, sketch) ? { ...sketch, status: 'in progress' as const } : sketch,
        ),
    { since },
  );
  const comparing = compare === 'wait' ? [] : comparingOf({ checkout: target, product: product.name, sketches });
  if (compare !== 'kept' && asked.pictureOf) asked.warmRenderer?.();

  const { pictureOf } = asked;
  const listingPictureOf: PictureOf | undefined =
    pictureOf &&
    ((options) => pictureOf({ ...options, priority: options.priority === 'spare' ? 'spare' : 'idle', signal }));

  const targetsListed = inTurns({ items: sketches, signal }, (sketch) =>
    listOnly
      ? Promise.resolve(null)
      : targetsOf({
          product,
          sketch,
          load: asked.load,
          errorLocationOf: asked.errorLocationOf,
          pictureOf: listingPictureOf,
          keptStates: asked.keptStates,
          signal,
          compare,
          ...(deferred ? { deferred } : {}),
          drawUnsized: compare === 'wait' && only !== null,
          listingName: progress.name,
        }),
  );
  trackListingBranch(targetsListed, { progress, branch: 'targets' });

  const ruleCheck =
    progress.ruleCheck === 'none'
      ? null
      : asked.checkSketches
        ? asked.checkSketches({ target, product: product.name })
        : openSketchListingOf(product);
  if (ruleCheck) trackListingBranch(Promise.resolve(ruleCheck), { progress, branch: 'ruleCheck' });

  const [checked, sketchTargets] = await Promise.all([ruleCheck, targetsListed]);
  const unreadable =
    checked?.unreadable ??
    listed.flatMap((sketch): Problem[] =>
      typeof sketch === 'string' ? [{ rule: 'SKETCH', file: product.dir, message: sketch }] : [],
    );

  const rebaseUncommitted = rebaseUncommittedOf({
    productDir: product.dir,
    dirs: sketches.map((sketch) => sketch.dir),
  });

  const listedSketches = await oneTurnEach({ items: sketches, signal }, async (sketch, index) => {
    const listedTargets = sketchTargets[index] ?? null;
    const content = compare !== 'wait' || only !== null ? sketchContentOf(sketch) : null;
    const targets = listedTargets
      ? await currentTargetsOf({
          asked,
          product,
          sketch,
          listed: listedTargets,
          compare,
          content,
          comparing: comparing.includes(sketch.target),
        })
      : null;
    const unchanged = checked && targets ? noChangedStateProblemsOf({ sketch, targets }) : [];
    const variants = checked?.variants.filter((entry) => entry.target === sketch.target) ?? [];

    return {
      ...sketchOf({ sketch, target }),
      ...(content === null ? {} : { comparisonContent: content }),
      ...(isEditSketch(sketch) ? { variantInfo: editVariantInfoOf({ product, sketch, targets }) } : {}),
      staleBase: sketch.decision?.kind === 'discard' ? null : staleBaseOf({ product, sketch }),
      rebaseUncommitted: rebaseUncommitted.get(sketch.dir) ?? null,
      addedSkips: sketch.decision ? [] : addedSkipsOf({ product, sketch }),
      readyRefusal:
        sketch.status === 'ready' && changedSinceReadyOf(sketch).length === 0
          ? null
          : recordedReadyRefusalOf({ productDir: product.dir, sketch }),
      ...(checked
        ? {
            problems: [
              ...variants,
              ...unchanged
                .filter(({ variant }) => !variants.some((entry) => entry.variant === variant))
                .map(({ variant }) => ({ variant, problems: [] })),
            ].map((entry) => ({
              variant: entry.variant,
              problems: [...entry.problems, ...unchanged.filter(({ variant }) => variant === entry.variant)].map(
                (problem) => problemOf({ target, problem }),
              ),
            })),
          }
        : {}),
      ...(listedTargets ? { targets, shotFrames: listedTargets.shotFrames } : {}),
      report: readSketchReport({ checkout: target, sketch }),
      ...(sketch.status === 'in progress' && !sketch.decision
        ? { activity: variantActivityOf({ productDir: product.dir, sketch }) }
        : {}),
    };
  });

  return {
    status: 200,
    body: {
      sketches: listedSketches,
      unreadable: unreadable.map((problem) => problemOf({ target, problem })),
      ...(!light && compare !== 'wait' ? { comparisons: 'kept', comparing } : {}),
    },
  };
};

const runningListings = new Map<string, ReturnType<typeof startedListing>>();
const stopBackgroundCompares = new Map<string, () => void>();
let listingsStarted = 0;

type RunningCompare = { checkout: string; product: string; sketch: string | null };

const runningCompares = new Set<RunningCompare>();

const comparingOf = ({ checkout, product, sketches }: { checkout: string; product: string; sketches: Sketch[] }) => {
  const running = [...runningCompares].filter((one) => one.checkout === checkout && one.product === product);

  return sketches
    .map((sketch) => sketch.target)
    .filter((sketch) => running.some((one) => one.sketch === null || one.sketch === sketch));
};

/**
 * Lets the next sketch listing start anew instead of joining one that started before a file changed. A running listing
 * still answers the requests that already joined it.
 */
export const detachRunningListings = () => {
  for (const stop of stopBackgroundCompares.values()) stop();
  stopBackgroundCompares.clear();
  runningListings.clear();
};

const startedListing = ({
  key,
  asked,
  product,
  light,
  compare,
}: {
  key: string;
  asked: Asked;
  product: ResolvedProduct;
  light: boolean;
  compare: ListingCompare;
}) => {
  const stop = new AbortController();
  const startedAt = Date.now();
  const progress: ListingProgress = {
    targets: 'pending',
    ruleCheck: light || asked.url.searchParams.has('sketch') ? 'none' : 'pending',
    name: `sketches listing ${++listingsStarted}`,
    startedAt,
  };
  trace(`${progress.name}: started for ${asked.url.search}`);
  let pending = true;
  const logPending = () => {
    if (!pending) return;

    const state = asked.checkSketches?.stateOf?.({ kind: 'sketches', target: asked.target, product: product.name });
    const job = state?.currentKey ? JSON.stringify(state.currentKey) : '-';
    const phase = progress.ruleCheck === 'pending' ? (state?.phase ?? '-') : '-';

    console.warn(
      `design-explore: sketches product=${product.name} pending ${Date.now() - startedAt} ms: ` +
        `targets=${progress.targets} ruleCheck=${progress.ruleCheck} job=${job} ` +
        `phase=${phase} queue=${state?.queueLength ?? 0} runningFor=${state?.runningFor ?? '-'}`,
    );
  };
  const pendingLog = timer(50_000).subscribe(logPending);
  const deferred: DeferredCompare[] | undefined =
    compare === 'background' && !stopBackgroundCompares.has(key) ? [] : undefined;
  const running: RunningCompare | null =
    compare === 'wait' || deferred
      ? { checkout: asked.target, product: product.name, sketch: asked.url.searchParams.get('sketch') }
      : null;
  let detached = false;

  if (running) runningCompares.add(running);

  const detach = () => {
    detached = true;
    if (!pending) stop.abort();
    finish();
  };
  const finish = () => {
    if (running) runningCompares.delete(running);
    if (stopBackgroundCompares.get(key) === detach) stopBackgroundCompares.delete(key);
  };
  const listing = {
    name: progress.name,
    askers: 0,
    stop: () => {
      stop.abort();
      finish();
    },
    logPending,
    pending: () => pending,
    answer: listingOf({
      asked: stoppingOn(asked, stop.signal),
      product,
      light,
      compare,
      ...(deferred ? { deferred } : {}),
      signal: stop.signal,
      progress,
    }).finally(() => {
      trace(`${progress.name}: settled after ${Date.now() - startedAt} ms`);
      pending = false;
      pendingLog.unsubscribe();
      if (runningListings.get(key) === listing) runningListings.delete(key);
      if (!deferred) finish();
    }),
  };

  runningListings.set(key, listing);
  if (deferred) {
    stopBackgroundCompares.set(key, detach);
    void listing.answer
      .then(
        async () => {
          if (!deferred.length || detached || stop.signal.aborted) return;

          await inTurns({ items: deferred, signal: stop.signal }, async (run) => {
            try {
              await run();
            } catch (error) {
              if (!stop.signal.aborted) console.warn(`${progress.name}: sketch compare failed`, error);
            }
          });
        },
        () => undefined,
      )
      .then(finish, finish);
  }

  return listing;
};

/**
 * The open sketches of `?product=`, each with its target parts (`targetParts`, the first one first), variants, status,
 * decision, the rule problems of every variant, the states, widths and interactions of each target part as each variant
 * draws it (`targets`, one entry per part and variant, tagged with `part`, the first part's entries first), with the states it
 * has compared as the same as the product now (`unchanged`), where each state it draws differently differs from the product's
 * picture (`crops`, by state: picture size, box, pixel count and regions), the states it adds and drops and its part note when that differs
 * from the product's (`changes`), for a part inherited from the base the base states it does not draw (`inherited`), and the live report
 * of the agent (`report`, `null` when none runs), and with `targets` the size of each shot's picture drawn before (`shotFrames`, by part,
 * variant, `null` for the product, state and preset or width) so a client can size its cells before a shot loads. `&sketch=<layer>/<name>@<sketch>` answers that sketch alone, compared, without
 * `problems`: no rule check, so it answers before a full listing; it also draws a fitted shot of the product's part with
 * no picture and no recorded size, which the full listing leaves out. `?unchanged=no` answers without `problems`, and with the `unchanged` of a target only
 * while a full listing's comparison of the same sources is kept: no rule check, no pictures. `&targets=no` also leaves out `targets`: no part module loads.
 * The product listing starts any outstanding compares after its answer. Poll with `&comparisons=kept` to read results
 * without starting compares. Both return `comparisons: 'kept'` and `comparing`, the sketches with a compare in progress.
 * Use `&comparisons=wait` to get the product listing after all compares have finished.
 * Requests for the same pending listing share an answer until `detachRunningListings` runs. If every
 * client closes before the answer, the listing stops.
 * Each listing first runs the held automatic merges whose uncommitted files are gone.
 */
export const sketchesAnswer = withProduct('GET', ({ asked, config, product }) => {
  retriedHeldMerges({ target: asked.target, config });

  const { searchParams } = asked.url;
  const only = searchParams.get('sketch');
  const light = searchParams.get('unchanged') === 'no';
  const requested = searchParams.get('comparisons');
  const compare: ListingCompare =
    light || (only === null && requested === 'kept')
      ? 'kept'
      : only !== null || requested === 'wait'
        ? 'wait'
        : 'background';
  const key = JSON.stringify([asked.target, product.name, light, compare, searchParams.get('targets') === 'no', only]);
  const running = runningListings.get(key);
  const listing = running ?? startedListing({ key, asked, product, light, compare });

  if (running) trace(`sketches request joined ${running.name}`);
  const leave = () => {
    if (!listing.pending()) return;

    listing.logPending();
    listing.askers -= 1;

    if (listing.askers > 0) return;

    listing.stop();
    if (runningListings.get(key) === listing) runningListings.delete(key);
  };

  listing.askers += 1;

  if (asked.signal?.aborted) leave();
  else if (asked.signal) fromEvent(asked.signal, 'abort').pipe(take(1)).subscribe(leave);

  return listing.answer;
});

/**
 * `?product=&sketch=&variant=&size=` with optional `part=` (a target part, the first by default): per state of that
 * part, the box of the pixels the variant changes against the product now, at rest, in the theme of `surface` and `color`.
 */
export const sketchDiffAnswer = withSketch('GET', async ({ asked, product, sketch }) => {
  const variant = asked.url.searchParams.get('variant') ?? '';
  const part = asked.url.searchParams.get('part') ?? (sketch.targets[0] as string);
  const { load, pictureOf, boxOf } = asked;

  if (!sketch.variants.includes(variant)) return failure(404, `${sketch.target} has no variant "${variant}"`);
  if (!sketch.targets.includes(part)) return failure(404, `${sketch.target} has no target part "${part}"`);
  if (!load || !pictureOf || !boxOf) return failure(503, 'this server draws no pictures');

  return {
    status: 200,
    body: await diffVariant({
      product,
      sketch,
      variant,
      part,
      size: asked.url.searchParams.get('size'),
      params: asked.url.searchParams,
      pictureOf,
      boxOf,
      load,
    }),
  };
});

/**
 * `?product=&part=&state=&interaction=&base=&preset=&width=` plus the theme params of a shot: `{ box, frame }`, the box
 * around the pixels `state` in `interaction` changes against the part's `base` state at rest, `null` for none.
 */
export const stateDiffAnswer = withProduct('GET', async ({ asked, product }) => {
  const { pictureOf, boxOf } = stoppingOn(asked, asked.signal);
  const params = asked.url.searchParams;
  const [part, state, base] = ['part', 'state', 'base'].map((name) => params.get(name) ?? '');
  const width = params.get('width');

  if (!part || !state || !base) return failure(400, 'part, state and base are required');
  if (!pictureOf || !boxOf) return failure(503, 'this server draws no pictures');

  return {
    status: 200,
    body: await stateDiffOf({
      product: product.name,
      part,
      state,
      interaction: params.get('interaction'),
      base,
      preset: params.get('preset'),
      width: width === null ? null : Number(width),
      params,
      pictureOf,
      boxOf,
    }),
  };
});

/**
 * `?product=&sketch=&variants=a,b&size=`: `{ area }`, the one crop around every pixel the variants change in any state
 * against the product now, at rest, and the frame it sits in; `area` is `null` when no pixel changes.
 */
export const sketchCropAnswer = withSketch('GET', async ({ asked, product, sketch }) => {
  const variants = (asked.url.searchParams.get('variants') ?? '').split(',').filter(Boolean);
  const unknown = variants.find((variant) => !sketch.variants.includes(variant));
  const { load, pictureOf, boxOf } = asked;

  if (variants.length === 0) return failure(400, 'variants names no variant');
  if (unknown !== undefined) return failure(404, `${sketch.target} has no variant "${unknown}"`);
  if (!load || !pictureOf || !boxOf) return failure(503, 'this server draws no pictures');

  const diffs = await Promise.all(
    variants.map((variant) =>
      diffVariant({
        product,
        sketch,
        variant,
        size: asked.url.searchParams.get('size'),
        params: asked.url.searchParams,
        pictureOf,
        boxOf,
        load,
      }),
    ),
  );

  return { status: 200, body: { area: changedAreaOf(diffs) } };
});

const mergeAnswerOf = async (options: {
  asked: Asked;
  product: ResolvedProduct;
  sketch: Sketch;
  note?: string;
  pick?: Extract<SketchDecisionInput, { kind: 'pick' }>;
}) => {
  const { asked, product, sketch, note, pick } = options;
  const refused = mergeRefusalOf({
    product,
    sketch: pick ? { ...sketch, decision: { ...pick, decidedAt: new Date().toISOString() } } : sketch,
  });

  if (refused !== null) return failure(422, refused);

  const merged = await mergeInWorker({ target: asked.target, product: product.name, sketch, note, pick });

  if (Array.isArray(merged)) {
    startReadyRecheck({ target: asked.target, log: (line) => console.log(`design-explore: ${line}`) });

    return { status: 200, body: { merged } };
  }

  if (merged.findings)
    return refusal({
      status: 422,
      reason: 'check-failed',
      message: merged.reason,
      extra: { findings: merged.findings },
    });
  if (!merged.changed) return failure(422, merged.reason);

  return {
    status: 422,
    body: {
      error: merged.reason,
      changed: merged.changed,
      rebase: `${repoInvocation({ root: asked.target, subcommand: 'design' })} sketch rebase ${sketch.target} --product ${product.name} --by <model id>`,
    },
  };
};

/** POST `?product=&sketch=`, body `{ reason }`: deletes the sketch with all its variants, as `et design sketch discard` does; a missing or blank reason is refused. */
export const sketchDiscardAnswer = withSketch('POST', async ({ asked, product, sketch }) => {
  const refused = editDiscardRefusalOf(product, sketch);

  if (refused) return refusal({ status: 422, reason: 'edit-discard-refused', message: refused });

  const body = await bodyOf(asked.request);
  const given = discardReasonOf(body?.['reason']);

  if ('refusal' in given) return failure(400, given.refusal);

  const problem = discardSketch({ target: asked.target, sketch, reason: given.reason });

  return problem ? failure(422, problem) : { status: 200, body: { discarded: sketch.target } };
});

const userNameOf = (dir: string) => {
  try {
    return git(['config', 'user.name'], { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    return null;
  }
};

const directionAnswerOf = async (options: {
  asked: Asked;
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
}) => {
  const { asked, product, sketch, variant } = options;
  const chosen = await journaledAsync(
    { productDir: product.dir, root: asked.target, label: `direction of ${sketch.target}`, waitMs: MERGE_WAIT_MS },
    () => chooseDirection({ sketch, variant, origin: originOf('designer', `POST ${SKETCH_DECISION_PATH}`) }),
  );

  return typeof chosen === 'string'
    ? failure(422, chosen)
    : { status: 200, body: sketchOf({ sketch: chosen, target: asked.target }) };
};

const mergeRequestAnswerOf = (options: { asked: Asked; product: ResolvedProduct; sketch: Sketch; variant: string }) => {
  const { asked, product, sketch, variant } = options;
  const mergeable = isEditSketch(sketch) ? variant : mergeVariantOf(sketch);

  if (mergeable === null)
    return failure(
      422,
      `${sketch.target} explores ${liveVariantsOf(sketch).join(', ')} - choose a direction first; the agent works it out before its merge`,
    );
  if (variant !== mergeable) return failure(422, `${sketch.target} merges variant ${mergeable}, not ${variant}`);

  return mergeAnswerOf({
    asked,
    product,
    sketch,
    pick: { kind: 'pick', variant, ...originOf('designer', `POST ${SKETCH_DECISION_PATH}`) },
  });
};

/**
 * POST `?product=&sketch=`, body `{ kind: 'direction', variant }`, `{ kind: 'merge', variant }`,
 * `{ kind: 'discard', comment? }`, or a verdict by the designer on one variant: `{ kind: 'reject' | 'reopen', variant, reason? }`
 * or `{ kind: 'reason', variant, reason }`, or `{ kind: 'drop-sub-sketch', subSketch }` to go on without a discarded sub-sketch,
 * or `{ kind: 'seed', choice: 'work' | 'explore' }` on a sub-sketch seed, or `{ kind: 'width-pick', variant, preset }` to pick a
 * variant at one product width; the agent merges the picks. A direction is recorded and installs nothing; a merge takes the chosen direction,
 * or the only live variant, and answers with the merged parts. The others are written into sketch.json.
 */
export const sketchDecisionAnswer = withSketch('POST', async ({ asked, product, sketch }) => {
  const body = await bodyOf(asked.request);
  const kind = body?.['kind'] as StudioDecisionKind;
  const comment = textOf(body?.['comment']);
  const reason = textOf(body?.['reason']);
  const variant = textOf(body?.['variant']) ?? '';
  const studioOrigin = originOf('designer', `POST ${SKETCH_DECISION_PATH}`);

  if (!SKETCH_DECISION_KINDS.includes(kind))
    return failure(400, `kind must be one of ${SKETCH_DECISION_KINDS.join(', ')}`);
  if (kind === 'drop-sub-sketch') {
    const name = textOf(body?.['subSketch']);

    if (!name) return failure(400, 'a drop-sub-sketch needs a subSketch name');

    const dropped = dropSubSketch({ parent: sketch, name });

    return typeof dropped === 'string'
      ? failure(422, dropped)
      : { status: 200, body: sketchOf({ sketch: dropped, target: asked.target }) };
  }
  if (kind === 'seed') {
    const choice = SEED_CHOICES.find((known) => known === body?.['choice']);

    if (!choice) return failure(400, `a seed choice needs choice ${SEED_CHOICES.join(' or ')}`);

    const chosen = await journaledAsync(
      { productDir: product.dir, root: asked.target, label: `seed of ${sketch.target}`, waitMs: MERGE_WAIT_MS },
      () => chooseSeed({ sketch, choice, origin: originOf('designer', `POST ${SKETCH_DECISION_PATH}`) }),
    );

    return typeof chosen === 'string'
      ? failure(422, chosen)
      : { status: 200, body: sketchOf({ sketch: chosen, target: asked.target }) };
  }
  if (kind !== 'discard' && !variant) return failure(400, `a ${kind} needs a variant`);
  if (kind === 'reason' && !reason) return failure(400, 'a reason needs text');

  if (kind === 'width-pick') {
    const preset = textOf(body?.['preset']);

    if (!preset) return failure(400, 'a width-pick needs a preset');

    const picked = await journaledAsync(
      { productDir: product.dir, root: asked.target, label: `width pick of ${sketch.target}`, waitMs: MERGE_WAIT_MS },
      () => pickWidth({ sketch, width: preset, widths: Object.keys(product.presets), variant, origin: studioOrigin }),
    );

    return typeof picked === 'string'
      ? failure(422, picked)
      : { status: 200, body: sketchOf({ sketch: picked, target: asked.target }) };
  }
  if (kind === 'direction') return directionAnswerOf({ asked, product, sketch, variant });
  if (kind === 'merge') return mergeRequestAnswerOf({ asked, product, sketch, variant });

  const decision: SketchDecisionInput =
    kind === 'discard'
      ? { kind, ...(comment ? { comment } : {}), ...studioOrigin }
      : { kind, variant, reason: reason ?? '', by: 'designer' };

  const decided = await journaledAsync(
    { productDir: product.dir, root: asked.target, label: `pick of ${sketch.target}`, waitMs: MERGE_WAIT_MS },
    () => decideSketch({ sketch, decision }),
  );

  return typeof decided === 'string'
    ? failure(422, decided)
    : { status: 200, body: sketchOf({ sketch: decided, target: asked.target }) };
});

/** POST `?product=&sketch=`: the user's "Neue Runde", one new round that answers every open comment on the sketch. */
export const sketchRoundRequestAnswer = withSketch('POST', ({ asked, product, sketch }) => {
  const comments = commentsOnSketch({ productDir: product.dir, product: product.name, sketch }).map(({ id }) => id);
  const requested = requestRound({ sketch, comments });

  return typeof requested === 'string'
    ? failure(422, requested)
    : { status: 200, body: sketchOf({ sketch: requested, target: asked.target }) };
});

/**
 * `?product=[&part=<layer>/<name>]`: every comment with its `replies`, oldest first, each with the reason it
 * is stale or `null`, its `threadState` (`agent`, `question` or `answered`) and, once closed, its `resolved`; `userName` is
 * the `git config user.name` of the checkout, or `null`.
 */
export const commentsAnswer = withProduct('GET', ({ asked, product }) => {
  const part = asked.url.searchParams.get('part');
  const { comments, unreadable } = listComments({ productDir: product.dir, product: product.name, all: true });

  return {
    status: 200,
    body: {
      comments: comments
        .filter((comment) => !part || comment.part === part)
        .map((comment) => commentOf({ comment, target: asked.target, product })),
      unreadable: unreadable.map(({ file, problem }) => ({ file: relative(asked.target, file), problem })),
      userName: userNameOf(product.dir),
    },
  };
});

/** POST `?product=`, body `{ part, state, size, text, interaction?, point?: { x, y }, sketch?: { target, variant, whole?: true, round? } }`: writes a canvas comment. */
export const commentAnswer = withProduct('POST', async ({ asked, product }) => {
  const body = await bodyOf(asked.request);

  if (!body) return failure(400, 'the body must be a JSON object');

  const { part, state, size, text, interaction, point, sketch } = body;
  const created = createComment({
    product,
    comment: {
      part: part as string,
      state: state as string,
      size: size as CommentSize,
      text: text as string,
      ...(interaction === undefined ? {} : { interaction: interaction as string }),
      ...(point === undefined ? {} : { point: point as { x: number; y: number } }),
      ...(sketch === undefined
        ? {}
        : { sketch: sketch as { target: string; variant: string; whole?: true; round?: string } }),
    },
  });

  return typeof created === 'string'
    ? failure(422, created)
    : { status: 200, body: commentOf({ comment: created, target: asked.target, product }) };
});

/** POST `?product=`, body `{ id, note? }`: the user resolves an open or addressed comment in Studio. */
export const commentDoneAnswer = withProduct('POST', async ({ asked, product }) => {
  const body = await bodyOf(asked.request);
  const id = textOf(body?.['id']);

  if (!id) return failure(400, 'the body must be { id, note? }');

  const done = resolveComment({
    products: [{ name: product.name, dir: product.dir }],
    id,
    note: textOf(body?.['note']),
  });

  return typeof done === 'string'
    ? failure(done.startsWith('no open comment') ? 404 : 422, done)
    : { status: 200, body: { id: done.id } };
});

/**
 * POST `?product=`, body `{ id, reply? }`: the user withdraws a comment in Studio. Without `reply` it deletes the
 * comment with its thread; with `reply` (0-based) it deletes only that reply of the user.
 */
export const commentWithdrawAnswer = withProduct('POST', async ({ asked, product }) => {
  const body = await bodyOf(asked.request);
  const id = textOf(body?.['id']);
  const reply = body?.['reply'];
  const products = [{ name: product.name, dir: product.dir }];
  const replyIndex = typeof reply === 'number' && Number.isInteger(reply) && reply >= 0 ? reply : null;

  if (!id || (reply !== undefined && replyIndex === null)) return failure(400, 'the body must be { id, reply? }');

  if (replyIndex !== null) {
    const withdrawn = withdrawReply({ products, id, reply: replyIndex });

    return typeof withdrawn === 'string'
      ? failure(withdrawn.startsWith('no open comment') ? 404 : 422, withdrawn)
      : { status: 200, body: { id: withdrawn.id } };
  }

  const deleted = deleteComment({ products, id });

  return typeof deleted === 'string' ? failure(404, deleted) : { status: 200, body: { id: deleted.id } };
});

/** POST `?product=`, body `{ id, text }`: adds a reply by the user to a comment thread. Answers with the updated comment. */
export const commentReplyAnswer = withProduct('POST', async ({ asked, product }) => {
  const body = await bodyOf(asked.request);
  const id = textOf(body?.['id']);
  const text = textOf(body?.['text']);

  if (!id || !text) return failure(400, 'the body must be { id, text }');

  const replied = replyToComment({ products: [{ name: product.name, dir: product.dir }], id, by: 'user', text });

  return typeof replied === 'string'
    ? failure(replied.startsWith('no open comment') ? 404 : 422, replied)
    : { status: 200, body: commentOf({ comment: replied, target: asked.target, product }) };
});

/** `?product=`: the product's flows by name, each with its frames, its lines and what the flow rule finds in it. */
export const flowsAnswer = withProduct('GET', ({ asked, product }) => {
  const { flows, unreadable } = listFlows(product.dir);
  const problems = flowProblemsOf(product);

  return {
    status: 200,
    body: {
      flows: flows.map(({ file, ...flow }) => ({
        ...flow,
        file: relative(asked.target, file),
        problems: problems
          .filter((problem) => problem.file === file)
          .map((problem) => problemOf({ target: asked.target, problem })),
      })),
      unreadable: unreadable.map(({ file, problem }) => ({ file: relative(asked.target, file), problem })),
    },
  };
});

const noteOf = ({ note, target, product }: { note: DesignNote; target: string; product: ResolvedProduct }) => {
  const { file, ...rest } = note;

  return { ...rest, file: relative(target, file), stale: noteProblemOf({ product, note }) };
};

const changeOf = (body: Record<string, unknown>, place: 'point' | 'at') => ({
  ...(body['text'] === undefined ? {} : { text: body['text'] as string }),
  ...(body[place] === undefined ? {} : { [place]: body[place] as { x: number; y: number } | null }),
});

const missingNoteStatusOf = (problem: string) => (/^no (note|flow) |has no note /u.test(problem) ? 404 : 422);

/** `?product=`: the notes on the product's states, each with the reason its part or state is gone, or `null`. */
export const notesAnswer = withProduct('GET', ({ asked, product }) => {
  const { notes, unreadable } = listNotes(product.dir);

  return {
    status: 200,
    body: {
      notes: notes.map((note) => noteOf({ note, target: asked.target, product })),
      unreadable: unreadable.map(({ file, problem }) => ({ file: relative(asked.target, file), problem })),
    },
  };
});

/** POST `?product=`, body `{ part, state, text, point?: { x, y }, size? }`: writes a note on a state into `<product>/notes/`; a point needs its size. */
export const noteAnswer = withProduct('POST', async ({ asked, product }) => {
  const body = await bodyOf(asked.request);

  if (!body) return failure(400, 'the body must be a JSON object');

  const { part, state, text, point, size } = body;
  const created = createNote({
    product,
    note: {
      part: part as string,
      state: state as string,
      text: text as string,
      ...(point === undefined ? {} : { point: point as { x: number; y: number } }),
      ...(size === undefined ? {} : { size: size as string | number }),
    },
  });

  return typeof created === 'string'
    ? failure(422, created)
    : { status: 200, body: noteOf({ note: created, target: asked.target, product }) };
});

/** POST `?product=`, body `{ id, text?, point?: { x, y } | null, size? }`: changes a note on a state; `point: null` drops its point and size. */
export const noteChangeAnswer = withProduct('POST', async ({ asked, product }) => {
  const body = await bodyOf(asked.request);
  const id = textOf(body?.['id']);

  if (!body || !id) return failure(400, 'the body must be { id, text?, point? }');

  const change = {
    ...changeOf(body, 'point'),
    ...(body['size'] === undefined ? {} : { size: body['size'] as string | number }),
  } as NoteChange;
  const changed = changeNote({ productDir: product.dir, id, change });

  return typeof changed === 'string'
    ? failure(missingNoteStatusOf(changed), changed)
    : { status: 200, body: noteOf({ note: changed, target: asked.target, product }) };
});

/** POST `?product=`, body `{ id }`: deletes a note on a state. */
export const noteDeleteAnswer = withProduct('POST', async ({ asked, product }) => {
  const body = await bodyOf(asked.request);
  const id = textOf(body?.['id']);

  if (!id) return failure(400, 'the body must be { id }');

  const deleted = deleteNote({ productDir: product.dir, id });

  return typeof deleted === 'string' ? failure(missingNoteStatusOf(deleted), deleted) : { status: 200, body: { id } };
});

const withFlowNote = (run: (found: Found & { name: string; body: Record<string, unknown> }) => FlowNote | string) =>
  withProduct('POST', async (found) => {
    const name = found.asked.url.searchParams.get('flow');
    const body = await bodyOf(found.asked.request);

    if (!name) return failure(400, 'flow is required');
    if (!body) return failure(400, 'the body must be a JSON object');

    const answer = run({ ...found, name, body });

    return typeof answer === 'string' ? failure(missingNoteStatusOf(answer), answer) : { status: 200, body: answer };
  });

/** POST `?product=&flow=`, body `{ text, at?: { x, y } }`: adds a free note to `<product>/flows/<flow>.json`. */
export const flowNoteAnswer = withFlowNote(({ product, name, body }) =>
  addFlowNote({
    productDir: product.dir,
    name,
    note: {
      text: body['text'] as string,
      ...(body['at'] === undefined ? {} : { at: body['at'] as { x: number; y: number } }),
    },
  }),
);

/** POST `?product=&flow=`, body `{ id, text?, at?: { x, y } | null }`: changes a free note of a flow; `at: null` lets Studio place it. */
export const flowNoteChangeAnswer = withFlowNote(({ product, name, body }) =>
  changeFlowNote({
    productDir: product.dir,
    name,
    id: String(body['id'] ?? ''),
    change: changeOf(body, 'at') as FlowNoteChange,
  }),
);

/** POST `?product=&flow=`, body `{ id }`: deletes a free note of a flow. */
export const flowNoteDeleteAnswer = withFlowNote(({ product, name, body }) =>
  deleteFlowNote({ productDir: product.dir, name, id: String(body['id'] ?? '') }),
);

const inventoryAnswerOf = async ({ asked, product }: Found, part: unknown): Promise<Inventory | Answer> => {
  if (typeof part !== 'string' || part === '') return failure(400, 'part is required');
  if (!asked.inventoryOf) return failure(503, 'this server draws no inventory');

  const inventory = await asked.inventoryOf({ product, part });

  return typeof inventory === 'string' ? failure(422, inventory) : inventory;
};

const inventoryBodyOf = ({ dir: _dir, ...inventory }: Inventory) => inventory;

/** GET `?product=&part=`: the numbered controls of each rest frame of a page, and its part hash. */
export const inventoryAnswer = withProduct('GET', async (found) => {
  const inventory = await inventoryAnswerOf(found, found.asked.url.searchParams.get('part'));

  return isAnswer(inventory) ? inventory : { status: 200, body: inventoryBodyOf(inventory) };
});

/** GET `?product=`: every requested `design complete` exception with its state at the part's current hash. */
export const exceptionsAnswer = withProduct('GET', ({ product }) => ({ status: 200, body: listExceptions(product) }));

/** POST `?product=`, body `{ key, by }`: the user approves a requested exception at the part's current hash. */
export const exceptionApproveAnswer = withProduct('POST', async ({ asked, product }) => {
  const body = await bodyOf(asked.request);

  if (!body) return failure(400, 'the body must be a JSON object');

  const approved = approveException({ product, key: body['key'], by: body['by'] });

  return 'error' in approved ? failure(approved.status, approved.error) : { status: 200, body: approved };
});

const knownPartOf = (product: ResolvedProduct, part: unknown): string | Answer => {
  if (typeof part !== 'string' || part === '')
    return refusal({ status: 400, reason: 'part-missing', message: 'part is required' });

  const sketched = () =>
    listSketches({ productDir: product.dir, product: product.name }).some(
      (sketch) => typeof sketch !== 'string' && sketch.targets.includes(part),
    );

  return product.parts.some((candidate) => partKeyOf(candidate) === part) || sketched()
    ? part
    : refusal({ status: 404, reason: 'unknown-part', message: `product "${product.name}" has no part "${part}"` });
};

const drawnFindingsAnswerOf = async ({ asked, config, product }: Found, part: string) => {
  const findings = await drawnFindingsOf({ target: asked.target, config, product, parts: [part] });

  return 'unavailable' in findings ? { status: 503, error: `cannot draw ${part}: ${findings.unavailable}` } : findings;
};

/**
 * GET `?product=&part=&draw=`: the open points of one part, or of every part without `part`. Missing control
 * states need a draw: only `draw=true` with a `part` lists them, and `drawn` says whether they are in.
 * `directEdit` says whether the merged part changed outside a sketch and waits for an accept; `buildReady` whether the
 * part may be built now, or its blockers.
 */
export const openPointsAnswer = withProduct('GET', async (found) => {
  const { url } = found.asked;
  const draw = url.searchParams.get('draw');
  const asked = url.searchParams.get('part');

  if (draw !== null && draw !== 'true' && draw !== 'false') return failure(400, 'draw is true or false');
  if (asked === null) {
    if (draw === 'true') return failure(400, 'draw needs a part');

    return {
      status: 200,
      body: { drawn: false, ...(await openPointsInWorker({ product: found.product, part: null })) },
    };
  }

  const part = knownPartOf(found.product, asked);

  if (typeof part !== 'string') return part;

  const findings = draw === 'true' ? await drawnFindingsAnswerOf(found, part) : undefined;

  if (findings && 'error' in findings) return failure(findings.status, findings.error);

  const answer = await openPointsInWorker({ product: found.product, part, findings });

  return { status: 200, body: { ...answer, drawn: draw === 'true' } };
});
