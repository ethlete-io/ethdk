import { SKETCH_USAGE } from './usage-lines';
import { COMMAND_HELP, flagsOf, SketchCommandName, sketchUsageErrorOf, WRITES } from './sketch-usage';
import { writeDesignFile } from './system/design-file';
import { unusedInVariantOf } from './system/sketch/unused-closure';
import { ownershipOf, sdkRouteOf, sketchIntentOf } from './system/sketch/sdk-owner';
import { createHash } from 'crypto';
import { existsSync, readFileSync, realpathSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, relative, resolve } from 'path';
import { DesignConfig } from './design-config';
import { timedPhase } from './phase-timing';
import { originOf } from './system/write-origin';
import { ASSETS_FOLDER } from './system/assets';
import { addressSketchComments, commentsOnSketch } from './system/comments/comment';
import { productDirOf } from './system/product';
import { deniedLineOf } from './system/check-system';
import { Problem } from './system/problem';
import {
  ReadyFinding,
  ReadyFindingLines,
  partitionReadyFindings,
  readyFindingLinesOf,
  readyWarningLineOf,
} from './system/sketch/ready-findings';
import { partKeyOf, ResolvedProduct } from './system/resolve-product';
import { formatProblemsByVariant, formatProblemsOf, formatSketch } from './system/sketch/check-format';
import { frameBudgetWarningsOf } from './system/sketch/frame-budget';
import { pageDrawingProblemsOf } from './system/sketch/page-drawings';
import { pageSwitchProblemsOf } from './system/sketch/page-switches';
import {
  migrationLinesOf,
  migrationOf,
  migrationRefusalLinesOf,
  migrationSwitchProblemsOf,
  sortedMigrationOf,
} from './system/sketch/page-migration';
import {
  dropAtRest,
  overrideBudgetProblemOf,
  removedAtRestLineOf,
  seedOverrideAtRest,
  syncAtRestAsks,
} from './system/sketch/override-round-one';
import { clearReadyRefusal, recordReadyRefusal } from './system/sketch/ready-refusal';
import { RegionCheck, sketchRegionCheckOf } from './system/sketch/region-check';
import { agentNoteProblemOf } from './system/sketch/round-note';
import { NOTE_LANGUAGE_NAMES, noteLanguageOf, noteLanguageWarningsOf } from './system/sketch/note-language';
import {
  OPEN_PART_RULE,
  openPartImportsOf,
  openSketchProblemsOf,
  startVariantTypechecks,
  statesDroppingPartsOf,
  typecheckVariantAsync,
  variantKeyOf,
  variantProblemsOf,
  variantWarningsOf,
} from './system/sketch/check-sketches';
import { unownedInteractionStatesOf } from './system/rules/state-inner';
import {
  Args,
  argsOf,
  authorOf,
  configOf,
  isModelId,
  oneProductOf,
  productNamesOf,
  verdictByProblemOf,
} from './system/sketch/cli-args';
import {
  aktuellPlaceholderWarnings,
  identicalRenderLines,
  identicalRenders,
  sampleMarkDriftLines,
  restLikeStateWarnings,
  sketchRenderLines,
  weakStateWarnings,
  stateInnerLines,
  interactionRepeatLines,
  interactionRoundLines,
  variantChangesShown,
  variantDeclaredActions,
  variantsThatDoNotLoad,
} from './ready-shots';
import {
  autoMergeForecastLineOf,
  autoMergeForecastOf,
  changedStateCountLinesOf,
  noChangedStateLinesOf,
  variantInteractionFallbackFindingsOf,
} from './system/sketch/no-visible-change';
import { unchangedClaimLinesOf } from './system/sketch/unchanged-claim';
import { referenceLinesOf, referencePairOf, withReference } from './system/sketch/reference-look';
import { coverPartProblemOf, editCovers } from './system/sketch/covered-diffs';
import { unviewedShotLinesOf, VariantChange } from './system/sketch/viewed-shots';
import { addedDemoBackdropsOf, addedMissingStatesOf, addedUndeclaredControlsOf } from './system/complete';
import { discardLinesFor } from './system/sketch/discard-records';
import { discardReasonOf, discardSketch } from './system/sketch/discard-sketch';
import { mergeSketch } from './system/sketch/merge';
import { embedderCheckAroundMerge } from './system/sketch/merge-embedders';
import {
  editRefOf,
  standingPickOf,
  journaledMergeOf,
  MERGE_WAIT_MS,
  mergeAndRecord,
  printPortItems,
  recheckAfterMerge,
} from './system/sketch/merge-step';
import { journaled, openJournalOf } from './system/write-journal';
import { staleBaseOf, staleSketchBasesOf } from './system/sketch/stale-base';
import { notRebuildsOf, subPartKeyProblemOf, subPartsOf } from './system/sketch/sub-parts';
import { repoInvocation } from '@ethlete/cli-core/invocation';
import { editDiscardRefusalOf, editHoldsOf } from './system/sketch/edit-sketch';
import { refusingRendersOf } from './system/sketch/identical-renders';
import { holderOf, isEditSketch, MERGED_FILE, recordMerged, untilSketchOf } from './system/sketch/merged-parts';
import {
  recordSubSketch,
  SEED_CHOICE_LABELS,
  seedChoiceProblemOf,
  subSketchParentProblemOf,
  subSketchProblemOf,
  subSketchSeedOf,
} from './system/sketch/sub-sketches';
import { EDIT_OLD } from './system/sketch/edit-old-base';
import { noVerdictLineOf } from './system/no-verdict';
import { renderFindingsOf } from './system/render-findings';
import { BusyState, groupedIssueLinesOf, RenderIssue, renderIssueLineOf, renderIssuesOf } from './system/render-check';
import { mergePreviewOf, migrationCountLinesOf, migrationCountsOf } from './system/sketch/merge-preview';
import { openPointsText, PartOpenPoints } from './system/open-points';
import { instantLinesOf, sketchOpenPointsOf } from './system/read-open-points';
import { addedSkipsOf } from './system/sketch/added-skips';
import { overlaySketch } from './system/sketch/overlay';
import { prefetchSketchClassFactsOf } from './system/rules/tailwind-classes';
import { productModuleIdOf, SketchVariant } from './system/system-modules';
import { partsWithNewControlsOf } from './system/sketch/new-controls-parts';
import { unchangedStatesOf } from './system/sketch/unchanged-states';
import { rebaseAfterCommit, SketchRebases } from './system/sketch/after-merge';
import { conflictVariantOf, journaledRebaseOf, keptByPortedOf } from './system/sketch/rebase-port';
import { THEMING_TEXT } from './system/theming-text';
import { createRunDraw, loadingOn, WarmDraw } from './warm-draw';
import { sketchReviewOf, SketchReviewTools } from './sketch-review';
import { reviewsSketch } from './system/sketch/fresh-review';
import { newPartAlternativesProblemOf, variantsAlikeRefusalOf } from './system/sketch/several-variants';
import {
  addVariant,
  createSketch,
  decideSketch,
  editRound,
  addTarget,
  withOwnership,
  removeTarget,
  editVariantNote,
  findSketch,
  finishSketchReport,
  forecastedSketchOf,
  heldProblemOf,
  holdSketch,
  isNewPartSketch,
  isVariantName,
  listSketches,
  markSketchReady,
  changedSinceReadyOf,
  reopenChangedReady,
  parseTarget,
  sketchNameProblemOf,
  orphanedPickOf,
  isWithdrawnKey,
  rejectionOf,
  staleReadyRefusalOf,
  releaseSketch,
  openRoundSketchOf,
  pickWidth,
  splitWidthPicksProblemOf,
  widthPicksVerdictOf,
  removeSketchDir,
  reportSketch,
  runningRoundOf,
  sharedDirOf,
  Sketch,
  sketchSourceOf,
  SketchVariantVerdict,
  SketchVerdictBy,
  sourceFilesIn,
  variantDirOf,
  writeSketchFile,
  SKETCH_FILE,
} from './system/sketch/sketch';
import { spawnPlain } from '@ethlete/cli-core/plain-output';
import { TypecheckResult } from './typecheck';
import { hasPersonName, PERSON_NAME_REFUSAL } from './person-names';
import { LintFinding, lintFindingsAsync, lintGateLinesOf, variantLintFilesOf } from './design-lint';
import { builderPickOf } from './system/sketch/undesigned-sketch';
import {
  addCases,
  CaseLines,
  casesOf,
  dismissCase,
  missingCaseLines,
  notCaseReasonProblemOf,
  readCases,
  unrecordedCasesLineOf,
} from './sketch-cases';
import { sameStateLines } from './same-states';
import { approveWritesSync } from './system/approved-writes';

export { SKETCH_USAGE };
export { sketchFlagHelpOf, sketchUsageErrorOf } from './sketch-usage';

const RETRIES = new Set([...WRITES, 'check']);

type Printer = Pick<Console, 'log' | 'warn' | 'error'>;

type RenderedVariants = Awaited<ReturnType<typeof renderedVariantsOf>>;

type Context = {
  target: string;
  config: DesignConfig;
  args: Args;
  invocation?: string;
  noSketchHint?: string;
  warm?: WarmDraw;
  review?: SketchReviewTools;
};

const staleBasesOf = (context: Context, options: { product: ResolvedProduct; targets: Set<string> }) =>
  staleSketchBasesOf({
    ...options,
    invocation: context.invocation ?? repoInvocation({ root: context.target, subcommand: 'design' }),
  });

const fail = (message: string) => {
  console.error(message);

  return 1;
};

const goneFail = (sketch: Sketch) =>
  fail(`${sketch.target} is gone: another run merged or discarded it while this one checked it`);

const readyRefused = (
  { product, sketch, printed = [] }: { product: ResolvedProduct; sketch: Sketch; printed?: string[] },
  message: string,
) => {
  if (!existsSync(resolve(sketch.dir, SKETCH_FILE))) return goneFail(sketch);

  recordReadyRefusal({ productDir: product.dir, sketch, message: [...printed, message].join('\n') });

  return fail(message);
};

const productsWithSketchOf = (context: Context, has: (productDir: string, product: string) => boolean) =>
  Object.keys(context.config.products ?? {}).filter((name) =>
    has(productDirOf({ target: context.target, product: name }), name),
  );

/**
 * The product a sketch command works on: the one `--product` names or the only one the config declares, else the
 * only product with an open sketch on the target - or with any open sketch when the command names no target.
 */
const sketchProductOf = (context: Context): ResolvedProduct | string => {
  const { target, config, args } = context;
  const asked = args.values['--product'];
  const declared = Object.keys(config.products ?? {});

  if (asked !== undefined || declared.length < 2) return oneProductOf({ target, config, asked });

  const parsed = parseTarget(args.positional[0]);
  const holders =
    args.positional[0] === undefined
      ? productsWithSketchOf(context, (productDir, product) =>
          listSketches({ productDir, product }).some((sketch) => typeof sketch !== 'string'),
        )
      : typeof parsed === 'string'
        ? []
        : productsWithSketchOf(
            context,
            (productDir, product) => findSketch({ productDir, product, sketch: parsed }) !== null,
          );

  return oneProductOf({ target, config, asked: holders.length === 1 ? holders[0] : undefined });
};

const productAndSketchOf = (context: Context): { product: ResolvedProduct; sketch: Sketch } | string => {
  const { args } = context;
  const product = sketchProductOf(context);

  if (typeof product === 'string') return product;

  const parsed = parseTarget(args.positional[0]);

  if (typeof parsed === 'string') return parsed;

  const sketch = findSketch({ productDir: product.dir, product: product.name, sketch: parsed });

  if (sketch === null) return `NO SKETCH on ${partKeyOf(parsed)} in ${product.name}${context.noSketchHint ?? ''}`;
  if (typeof sketch === 'string') return sketch;

  return { product, sketch };
};

const withSketch = (
  context: Context,
  run: (found: { product: ResolvedProduct; sketch: Sketch }) => number | Promise<number>,
) => {
  const found = productAndSketchOf(context);

  return typeof found === 'string' ? fail(found) : run(found);
};

const partFileOf = (options: { root: string; sketch: Sketch; variant: string; part: string }) => {
  const { root, sketch, variant, part } = options;
  const name = part.split('/').pop() ?? '';

  return relative(root, resolve(sketch.dir, variant, part, `${name}.ts`));
};

const variantLineOf = (options: { root: string; sketch: Sketch; variant: string }) => {
  const { root, sketch, variant } = options;
  const files = sketch.targets.map((part) => partFileOf({ ...options, part })).join(', ');

  return `  ${variant}: ${files}  assets: ${relative(root, resolve(sketch.dir, variant, ASSETS_FOLDER))}/`;
};

const statesOf = (value: string | undefined) =>
  value
    ?.split(',')
    .map((state) => state.trim())
    .filter((state) => state !== '');

const parentSketchOf = (
  context: Context,
  asked: string,
): { parent: Sketch; parentProduct: ResolvedProduct } | string => {
  const [named, key] = asked.includes(':') ? asked.split(':', 2) : [context.args.values['--product'], asked];
  const parentProduct = oneProductOf({ target: context.target, config: context.config, asked: named });

  if (typeof parentProduct === 'string') return parentProduct;

  const parsed = parseTarget(key ?? '');

  if (typeof parsed === 'string') return parsed;

  const parent = findSketch({ productDir: parentProduct.dir, product: parentProduct.name, sketch: parsed });

  if (parent === null) return `no open sketch ${asked} - --for names the open sketch this one is a sub-sketch of`;
  if (typeof parent === 'string') return parent;

  const refused = subSketchParentProblemOf(parent);

  return refused ?? { parent, parentProduct };
};

const opened = (context: Context) => {
  const { target, config, args } = context;
  const product = oneProductOf({ target, config, asked: args.values['--product'] });

  if (typeof product === 'string') return fail(product);

  const [parsed, ...others] = (args.positional.length > 0 ? args.positional : [undefined]).map(parseTarget);
  const unknown = [parsed, ...others].find((entry) => typeof entry === 'string');

  if (typeof unknown === 'string') return fail(unknown);
  if (parsed === undefined || typeof parsed === 'string') return fail(SKETCH_USAGE[0] ?? '');

  const name = args.values['--name'];
  const nameProblem = name === undefined ? null : sketchNameProblemOf(name);

  if (nameProblem) return fail(nameProblem);

  const named = name === undefined ? parsed : parseTarget(`${parsed.layer}/${parsed.name}@${name}`);

  if (typeof named === 'string') return fail(named);

  const asked = args.values['--like'];
  const forParent = args.values['--for'] === undefined ? null : parentSketchOf(context, args.values['--for']);

  if (typeof forParent === 'string') return fail(forParent);
  if (forParent && ![forParent.parentProduct.dir, forParent.parentProduct.base?.dir].includes(product.dir))
    return fail(
      `a sub-sketch of ${forParent.parentProduct.name}:${forParent.parent.target} opens in ${forParent.parentProduct.name} or its base, not in ${product.name}`,
    );

  const variantsAsked = (args.values['--variants'] ?? '').split(',').filter((variant) => variant !== '');

  if (forParent && (variantsAsked.length > 1 || asked !== undefined))
    return fail(
      `a sub-sketch starts as one seed with the look of ${forParent.parent.target}'s chosen direction - drop ${variantsAsked.length > 1 ? '--variants' : '--like'}; the user then picks "${SEED_CHOICE_LABELS.work}" or "${SEED_CHOICE_LABELS.explore}"`,
    );

  const variants = forParent && variantsAsked.length === 0 ? ['a'] : variantsAsked;
  const notes = variantNotesOf(args.repeated['--variant-note'] ?? [], variants);

  if (typeof notes === 'string') return fail(notes);

  if (args.values['--round'] !== undefined && (args.values['--note'] ?? '').trim() === '')
    return fail(`--round needs --note "<what the round shows>" - sketch ready refuses a round without a note`);

  const noteLanguage = product.config.noteLanguage;
  const written = noteLanguage === undefined ? null : noteLanguageOf(args.values['--note'] ?? '');

  if (noteLanguage !== undefined && written !== null && written !== noteLanguage)
    return fail(
      `--note reads as ${NOTE_LANGUAGE_NAMES[written]}, but this product's notes are ${NOTE_LANGUAGE_NAMES[noteLanguage]}: write the note in ${NOTE_LANGUAGE_NAMES[noteLanguage]}`,
    );

  const like = asked === undefined ? undefined : sketchSourceOf({ product, like: asked });

  if (typeof like === 'string') return fail(like);

  const keys = [named, ...others].flatMap((entry) => (typeof entry === 'string' ? [] : [partKeyOf(entry)]));
  const seeded = forParent
    ? subSketchSeedOf({
        ...forParent,
        childProduct: product,
        child: named,
        isNew: isNewPartSketch(product, keys),
      })
    : null;

  if (typeof seeded === 'string') return fail(seeded);

  const cases = args.values['--cases'] === undefined ? [] : casesOf(args.values['--cases']);

  if (typeof cases === 'string') return fail(cases);

  const stated = sketchIntentOf(args);

  if (typeof stated === 'string') return fail(stated);

  const override = stated.intent === 'override';
  const intoBase = stated.intent === 'into-base';
  const route = sdkRouteOf({
    product,
    keys,
    ...stated,
    invocation: context.invocation ?? repoInvocation({ root: context.target, subcommand: 'design' }),
    variants: args.values['--variants'] || 'a,b,c',
  });

  if ('refusal' in route) return fail(route.refusal);

  const budget =
    override && variants.length > 1
      ? overrideBudgetProblemOf({ variants, asks: statesOf(args.values['--asks']) ?? [] })
      : null;

  if (budget !== null) return fail(budget);

  const fresh = createSketch({
    product,
    sketch: named,
    others: others.filter((entry) => typeof entry !== 'string'),
    variants,
    roundTitle: args.values['--round'],
    roundNote: args.values['--note'],
    roundAsks: statesOf(args.values['--asks']),
    author: authorOf(args) ?? undefined,
    like: seeded?.like ?? like,
    variantNotes: notes,
    merge: override ? 'override' : intoBase ? 'into-base' : undefined,
    ownership: ownershipOf({ ...stated, parts: keys }),
    seed: seeded?.seed,
  });

  if (typeof fresh === 'string') return fail(fresh);

  const sketch = cases.length > 0 ? addCases(fresh, cases) : fresh;
  const parentOf = forParent ? recordSubSketch({ ...forParent, child: sketch, childProduct: product }) : null;

  if (typeof parentOf === 'string') return fail(parentOf);

  seedOverrideAtRest(sketch, statesOf(args.values['--asks']) ?? []);
  formatSketch({ target, sketch, variants: sketch.variants });
  route.notes.forEach((line) => console.log(line));
  console.log(
    `${sketch.targets.join(', ')} in progress: ${relative(target, sketch.dir)} with ${sketch.variants.join(', ')}`,
  );

  for (const variant of sketch.variants) console.log(variantLineOf({ root: target, sketch, variant }));

  const shared = sourceFilesIn(sharedDirOf(sketch));

  if (shared.length > 0) {
    console.log(`  shared by every variant, imported as @shared/<path>; edit it here, not in a copy:`);
    shared.forEach((file) => console.log(`    ${relative(target, file)}`));
  }

  if (parentOf) console.log(`${parentOf.target} waits until ${sketch.target} merged`);

  discardLinesFor({ productDir: resolve(sketch.dir, '..', '..'), keys: sketch.targets ?? [sketch.target] }).forEach(
    (line) => console.log(line),
  );

  const awaiting = seedChoiceProblemOf(sketch);

  (awaiting ? [awaiting, ...seedStepsOf(sketch)] : nextStepsOf(sketch, product)).forEach((line) => console.log(line));

  return 0;
};

const created = async (context: Context) => {
  const code = opened(context);

  if (code !== 0) return code;

  const found = productAndSketchOf({ ...context, args: { ...context.args, positional: [openedTargetOf(context)] } });

  if (typeof found === 'string') return fail(found);

  const migration = await migrationOf({ ...context, product: found.product, targets: found.sketch.targets });

  if (migration.length > 0) {
    writeSketchFile({ ...found.sketch, migration }, { base: found.sketch });
    migrationLinesOf({ ...found.sketch, migration }).forEach((line) => console.log(line));
  }

  if (!context.args.flags.has('--ready')) return 0;

  const again = { ...context, args: { ...context.args, positional: [found.sketch.target] } };

  const readyCode = await readied(again);

  return readyCode === 0
    ? 0
    : fail(`${found.sketch.target} is still in progress: sketch ready refused - fix it, then run sketch ready`);
};

const openedTargetOf = ({ args }: Context) => {
  const [first] = args.positional;
  const name = args.values['--name'];

  return name === undefined ? (first ?? '') : `${first}@${name}`;
};

const noteLanguageLineOf = (product: ResolvedProduct) =>
  product.config.noteLanguage === undefined
    ? []
    : [
        `  write every round and variant note in ${NOTE_LANGUAGE_NAMES[product.config.noteLanguage]}: that is the product's UI language`,
      ];

const seedStepsOf = (sketch: Sketch) => {
  const at = `${sketch.target} --product ${sketch.product}`;
  const variant = sketch.variants[0] ?? 'a';

  return [
    'Next, once sketch list shows the choice:',
    `  "${SEED_CHOICE_LABELS.work}": work variant ${variant} out in every state the part needs, then sketch ready ${at} --by <model id>; the user merges it with its own click`,
    `  "${SEED_CHOICE_LABELS.explore}": sketch variant ${at} b,c --from ${variant} --by <model id>, draw 3 clearly different directions (${variant} may stay one), then sketch ready; the user chooses one`,
  ];
};

const nextStepsOf = (sketch: Sketch, productSource: ResolvedProduct) => {
  const product = productSource.name;
  const at = `${sketch.target} --product ${product}`;
  const first = sketch.variants[0] ?? '<key>';
  const running = runningRoundOf(sketch);

  return [
    'Next:',
    `  sketch report ${at} --variant ${first} --by <model id> "<what you draw>"   while you draw a variant`,
    ...(running.note.trim() === ''
      ? [
          `  sketch round ${sketch.target} ${running.key} --product ${product} --note "<what the round shows>" --by <model id>`,
        ]
      : []),
    '  before ready, draw a state per case the old design or the brief shows of this part: pressed, desktop and phone width, scrolled or hidden, without an image, the longest text, each badge and kind of item - name the state after the case',
    ...(readCases(sketch).length > 0
      ? [`  cases ready refuses to go without: ${readCases(sketch).join(', ')}`]
      : [
          `  sketch cases ${at} <state,state> --by <model id>   record those cases first: ready then refuses a variant without a state per case${productSource.config.source ? ', and refuses this sketch until they are recorded' : ''}`,
        ]),
    `  sketch check ${at}`,
    ...noteLanguageLineOf(productSource),
    `  shot ${sketch.targets[0]} --states --variants --product ${product}   look at it: ready refuses a pixel diff without a viewed shot`,
    `  sketch ready ${at} --by <model id>`,
    `  sketch report ${at} --variant ${first} --by <model id> --done              after ready, once you stop drawing a variant; no report runs yet, so none is needed now`,
    `  a shared JSON file ready wrote (merged.json): commit it with \`et design commit-hunks <file> --part ${sketch.targets[0]}\`, never as a whole file another session also edits`,
    THEMING_TEXT,
  ];
};

const variantNotesOf = (pairs: string[], variants: string[]): Map<string, string> | string => {
  const notes = new Map<string, string>();

  for (const pair of pairs) {
    const split = pair.indexOf('=');
    const variant = pair.slice(0, split);

    if (split < 1 || !variants.includes(variant))
      return `--variant-note needs <variant>=<text> with one of ${variants.join(', ') || 'the --variants'}; got "${pair}"`;

    notes.set(variant, pair.slice(split + 1).trim());
  }

  return notes;
};

const casesRecorded = (context: Context) =>
  withSketch(context, ({ sketch }) => {
    const asked = context.args.positional[1];
    const cases = asked === undefined ? [] : casesOf(asked);

    if (typeof cases === 'string') return fail(cases);

    const label = context.args.values['--not'];
    const reasonProblem = label === undefined ? null : notCaseReasonProblemOf(context.args.values['--reason']);

    if (reasonProblem) return fail(reasonProblem);

    const recorded = cases.length > 0 ? addCases(sketch, cases) : sketch;
    const dismissed =
      label === undefined
        ? recorded
        : dismissCase(recorded, {
            value: label,
            reason: context.args.values['--reason'] ?? '',
            by: authorOf(context.args) ?? '',
          });

    if (typeof dismissed === 'string') return fail(dismissed);

    if (label !== undefined)
      console.log(
        `${sketch.target} does not show the source label ${label.trim()}: ${context.args.values['--reason']?.trim()}`,
      );

    const all = readCases(dismissed);

    console.log(
      all.length > 0
        ? `${sketch.target} cases: ${all.join(', ')} - ready refuses a variant without a state per case`
        : `${sketch.target} records no cases: sketch cases ${sketch.target} <state,state> --by <model id>`,
    );

    return 0;
  });

const VARIANT_USAGE =
  'usage: sketch variant <layer>/<name> <variant>[,<variant>…] --from <variant> [--round <title> --note <why the running round lost> [--round-note <what the new round shows>] [--asks <state,state>]]';

const varied = (context: Context) =>
  withSketch(
    {
      ...context,
      noSketchHint: ` - start one with: sketch new ${context.args.positional[0] ?? '<layer>/<name>'} --variants a,b,c --round "<title>"`,
    },
    ({ sketch }) => {
      const { positional, values } = context.args;
      const variant = positional[1];
      const from = values['--from'];
      const title = values['--round'];
      const lostNote = values['--note'];
      const roundNote = values['--round-note'];

      if (
        positional.length !== 2 ||
        !variant ||
        !from ||
        (title === undefined) !== (lostNote === undefined) ||
        (title === undefined && roundNote !== undefined)
      )
        return fail(VARIANT_USAGE);

      const awaiting = seedChoiceProblemOf(sketch);

      if (awaiting !== null) return fail(awaiting);

      const open =
        title === undefined
          ? commentsOnSketch({ productDir: resolve(sketch.dir, '..', '..'), product: sketch.product, sketch })
          : [];

      if (open.length > 0)
        return fail(
          [
            `${sketch.target} has ${open.length} open comment(s) - a variant that answers them starts a new round:`,
            ...open.map((comment) => `  ${comment.id} on ${comment.sketch?.variant ?? ''}: ${comment.text}`),
            `sketch variant ${sketch.target} ${variant} --from <variant> --round "<title>" --note "<why the running round lost>" --round-note "<what the new round shows>"`,
            `if the variant answers none of them, close each first with: inbox done <id> --note <text>`,
          ].join('\n'),
        );

      const variants = variant.split(',').filter((name) => name !== '');
      const taken = variants.find(
        (name, index) =>
          (sketch.variants.includes(name) && !isWithdrawnKey(sketch, name)) || variants.indexOf(name) !== index,
      );

      const invalid = variants.find((name) => !isVariantName(name));

      if (invalid !== undefined)
        return fail(`"${invalid}" is no variant name - use lower case letters, digits and dashes, and not "shared"`);
      if (taken !== undefined) return fail(`${sketch.target} already has a variant "${taken}"`);

      let added = sketch;

      for (const [index, name] of variants.entries()) {
        const next = addVariant({
          sketch: added,
          variant: name,
          from,
          author: authorOf(context.args) ?? undefined,
          ...(index === 0 && title !== undefined && lostNote !== undefined
            ? { round: { title, lostNote, note: roundNote, asks: statesOf(values['--asks']) } }
            : {}),
        });

        if (typeof next === 'string') return fail(next);

        added = next;
      }

      const round = added.rounds.find((entry) => entry.key === added.variantInfo[variants[0] ?? '']?.round);

      const previous = title === undefined ? undefined : added.rounds[added.rounds.length - 2];

      if (previous) console.log(`why round ${previous.key} ${previous.title} lost: ${previous.lost ?? ''}`);

      if (title !== undefined) dropAtRest(added, variants);

      formatSketch({ target: context.target, sketch: added, variants });

      for (const name of variants) {
        console.log(`${added.target} in progress: variant ${name} from ${from} in round ${round?.key ?? ''}`);
        console.log(variantLineOf({ root: context.target, sketch: added, variant: name }));
        if (rejectionOf(added, from)?.status === 'withdrawn') console.log(`  ${name}: from withdrawn ${from}`);
      }

      if (title !== undefined && round?.note === '')
        console.log(
          `round ${round.key} has no note yet - sketch ready needs one: sketch round ${added.target} ${round.key} --note "<what the round shows>" --by <model id>`,
        );

      if (title === undefined) return 0;

      const addressed = addressSketchComments({
        sketch,
        variant: from,
        ...(sketch.roundRequest ? { ids: sketch.roundRequest.comments } : {}),
        reason: 'round',
        author: authorOf(context.args) ?? undefined,
        note: lostNote,
        round: round?.key,
      });

      if (addressed.length > 0)
        console.log(
          `addressed ${addressed.length} comment(s) ${sketch.roundRequest ? 'of the requested new round' : `on variant ${from}`} in round ${round?.key ?? ''}: ${addressed.map(({ id }) => id).join(', ')}`,
        );

      return 0;
    },
  );

const seedListingOf = ({ seed }: Sketch) =>
  seed
    ? `, seed of ${seed.product ? `${seed.product}:` : ''}${seed.parent} direction ${seed.variant}: ${seed.choice ? `"${SEED_CHOICE_LABELS[seed.choice]}"` : "waits for the user's choice"}`
    : '';

const listed = (context: Context) => {
  const names = productNamesOf({ config: context.config, asked: context.args.values['--product'] });

  if (typeof names === 'string') return fail(names);

  const sketches = names.flatMap((name) =>
    listSketches({ productDir: productDirOf({ target: context.target, product: name }), product: name }),
  );
  const unreadable = sketches.filter((sketch): sketch is string => typeof sketch === 'string');
  const open = sketches.filter((sketch): sketch is Sketch => typeof sketch !== 'string');

  unreadable.forEach((problem) => console.error(problem));

  if (context.args.flags.has('--json')) {
    console.log(
      JSON.stringify(
        open.map(({ dir, ...sketch }) => ({ ...sketch, dir: relative(context.target, dir) })),
        null,
        2,
      ),
    );
  } else {
    for (const sketch of open) {
      const decided = sketch.decision
        ? sketch.decision.kind === 'pick'
          ? `, picked ${sketch.decision.variant}`
          : ', discard asked'
        : '';
      const rejected = sketch.variants.filter(
        (variant) => rejectionOf(sketch, variant)?.status !== 'withdrawn' && rejectionOf(sketch, variant),
      );
      const withdrawnKeys = sketch.variants.filter((variant) => rejectionOf(sketch, variant)?.status === 'withdrawn');

      const extra = sketch.targets.slice(1);

      console.log(
        `${sketch.product}  ${sketch.target}${extra.length > 0 ? ` (+ ${extra.join(', ')})` : ''}  ${sketch.status}  ${sketch.variants.join(', ')}${decided}${rejected.length > 0 ? `, rejected ${rejected.join(', ')}` : ''}${withdrawnKeys.length > 0 ? `, withdrawn ${withdrawnKeys.join(', ')}` : ''}${sketch.hold ? `, held until: ${sketch.hold.until}` : ''}${sketch.recheck ? `, prüft: ${sketch.recheck.why}` : ''}${seedListingOf(sketch)}`,
      );

      for (const round of sketch.rounds) {
        const variants = sketch.variants.filter((variant) => sketch.variantInfo[variant]?.round === round.key);

        console.log(
          `  ${round.key}  ${round.title}  ${variants.join(', ')}${round.note === '' ? '' : `  - ${round.note}`}${round.lost ? `  - lost: ${round.lost}` : ''}`,
        );
      }
    }

    if (open.length === 0) console.log('no open sketch');
  }

  return unreadable.length > 0 ? 1 : 0;
};

const reported = (context: Context) =>
  withSketch(context, ({ sketch }) => {
    const message = context.args.positional.slice(1).join(' ');
    const variant = context.args.values['--variant'];
    const author = authorOf(context.args);
    const done = context.args.flags.has('--done');

    if ((message === '' && !done) || !variant || !author)
      return fail(
        `usage: sketch report <layer>/<name> --variant <key> --by <model id> (<text> | --done) [--reopen] [--product <name>] - --product is needed when config.json declares more than one product`,
      );

    if (done) {
      const notReady = roundNoteRefusalOf(sketch) === null ? roundNotReadyProblemOf(sketch) : null;

      if (notReady !== null) return fail(notReady);

      finishSketchReport({ checkout: context.target, sketch, variant });
      console.log(`${sketch.target} variant ${variant} marked done`);

      return 0;
    }

    const reported = reportSketch({
      checkout: context.target,
      sketch,
      variant,
      author,
      message,
      reopen: context.args.flags.has('--reopen'),
    });

    if (typeof reported === 'string') return fail(reported);

    console.log(
      `reported on ${sketch.target} variant ${variant}: ${message}${sketch.status === 'ready' ? ' - back in progress, mark it ready again when done' : ''}`,
    );
    discardLinesFor({ productDir: resolve(sketch.dir, '..', '..'), keys: sketch.targets ?? [sketch.target] }).forEach(
      (line) => console.log(line),
    );

    return 0;
  });

const ROUND_USAGE =
  'usage: sketch round <layer>/<name> <round> [--title <text>] [--note <text>] [--drops <state,state>] [--asks <state,state>] --by <model id>';

const roundEdited = (context: Context) =>
  withSketch(context, ({ sketch }) => {
    const { positional, values } = context.args;
    const round = positional[1];

    if (positional.length !== 2 || !round) return fail(ROUND_USAGE);

    const edited = editRound({
      sketch,
      round,
      title: values['--title'],
      note: values['--note'],
      drops: statesOf(values['--drops']),
      asks: statesOf(values['--asks']),
    });

    if (typeof edited === 'string') return fail(edited);

    const asks = statesOf(values['--asks']);

    if (asks) syncAtRestAsks(edited, { round, asks });

    const entry = edited.rounds.find((candidate) => candidate.key === round);

    console.log(
      `${edited.target} round ${round}: ${entry?.title ?? ''}${entry?.note ? ` - ${entry.note}` : ''}${entry?.lost ? ` - lost: ${entry.lost}` : ''}${entry?.drops ? ` - drops ${entry.drops.join(', ')}` : ''}${entry?.asks ? ` - asks ${entry.asks.join(', ')}` : ''}`,
    );

    return 0;
  });

const noteEdited = (context: Context) =>
  withSketch(context, ({ sketch }) => {
    const round = context.args.values['--round'];

    if (round !== undefined) {
      const roundNote = context.args.positional.slice(1).join(' ').trim();

      if (roundNote === '') return fail('usage: sketch note <layer>/<name> --round <round> <text> --by <model id>');

      const first = roundNote.split(/\s+/u)[0] ?? '';

      if (sketch.variants.includes(first))
        return fail(
          `a round note that starts with variant ${first} reads as its note: write it with sketch note ${sketch.target} ${first} <text>`,
        );

      const reworded = editRound({ sketch, round, note: roundNote });

      if (typeof reworded === 'string') return fail(reworded);

      console.log(`${reworded.target} round ${round}: ${roundNote}`);

      return 0;
    }

    const [, variant, ...words] = context.args.positional;
    const note = words.join(' ').trim();

    if (!variant || note === '') return fail(`usage: ${SKETCH_USAGE.find((line) => line.startsWith('sketch note '))}`);

    const edited = editVariantNote({ sketch, variant, note });

    if (typeof edited === 'string') return fail(edited);

    console.log(`${edited.target} variant ${variant}: ${note}`);

    return 0;
  });

const coversEdited = (context: Context) =>
  withSketch(context, ({ sketch }) => {
    const covers = context.args.positional.slice(1);
    const partProblem = coverPartProblemOf({ sketch, covers });

    if (partProblem !== null) {
      console.error(partProblem);

      return 2;
    }

    const edited = editCovers({ sketch, covers });

    if (typeof edited === 'string') return fail(edited);

    console.log(
      (edited.covers ?? []).length === 0
        ? `${edited.target} covers no compare DIFF`
        : `${edited.target} covers the compare DIFFs of ${(edited.covers ?? []).join(', ')} while it is open`,
    );

    return 0;
  });

const targetRemoved = (context: Context) => {
  const usage = `usage: ${SKETCH_USAGE.find((line) => line.startsWith('sketch target remove'))}`;
  const rest = context.args.positional.slice(1);
  const [, part] = rest;

  if (rest.length !== 2 || !part) return fail(usage);

  const parsed = parseTarget(part);

  if (typeof parsed === 'string') return fail(parsed);

  return withSketch({ ...context, args: { ...context.args, positional: rest } }, ({ sketch }) => {
    const removed = removeTarget({ sketch, part: parsed });

    if (typeof removed === 'string') return fail(removed);

    formatSketch({ target: context.target, sketch: removed, variants: removed.variants });
    console.log(`${removed.target} now targets ${removed.targets.join(', ')}`);

    return 0;
  });
};

const targetAdded = (context: Context) => {
  const [action, ...rest] = context.args.positional;
  const [, part] = rest;
  const usage = `usage: ${SKETCH_USAGE.find((line) => line.startsWith('sketch target '))}`;

  if (action === 'remove') return targetRemoved(context);
  if (action !== 'add' || rest.length !== 2 || !part) return fail(usage);

  const parsed = parseTarget(part);

  if (typeof parsed === 'string') return fail(parsed);

  const stated = sketchIntentOf(context.args);

  if (typeof stated === 'string') return fail(stated);

  return withSketch({ ...context, args: { ...context.args, positional: rest } }, ({ product, sketch }) => {
    const asked = stated.intent === 'override' || stated.intent === 'into-base' ? stated.intent : undefined;

    if (asked && sketch.merge !== asked)
      return fail(`--${asked} on target add needs a sketch opened with --${asked}: ${sketch.target} is not`);

    const key = partKeyOf(parsed);
    const intent = stated.intent ?? (sketch.merge === 'into-base' ? 'into-base' : undefined);
    const route = sdkRouteOf({
      product,
      keys: [key],
      intent,
      reason: stated.reason,
      invocation: context.invocation ?? repoInvocation({ root: context.target, subcommand: 'design' }),
      variants: sketch.variants.join(','),
    });
    const added = addTarget({
      product,
      sketch,
      part: parsed,
      author: authorOf(context.args) ?? undefined,
      ownership: ownershipOf({ ...stated, parts: [key] }),
      admits: () => ('refusal' in route ? route.refusal : null),
    });

    if (typeof added === 'string') return fail(added);

    formatSketch({ target: context.target, sketch: added, variants: added.variants });
    if ('notes' in route) route.notes.forEach((line) => console.log(line));
    console.log(`${added.target} now targets ${added.targets.join(', ')}`);

    return 0;
  });
};

const readyLockOf = (sketch: Sketch) =>
  resolve(tmpdir(), `et-sketch-ready-${createHash('sha256').update(sketch.dir).digest('hex').slice(0, 16)}.lock`);

const isRunning = (pid: number) => {
  try {
    process.kill(pid, 0);

    return true;
  } catch {
    return false;
  }
};

const lockedReady = (sketch: Sketch) => {
  const lock = readyLockOf(sketch);
  const holder = Number(contentOf(lock));

  if (holder > 0 && isRunning(holder)) return null;

  writeDesignFile(lock, String(process.pid));

  return () => rmSync(lock, { force: true });
};

const reportedReopen = (sketch: Sketch, reopen: boolean) => {
  const reopened = reopenChangedReady(sketch, { reopen });

  if (!reopened || typeof reopened === 'string') return reopened ?? sketch;

  if (reopened.changed.length === 0)
    console.log(`${sketch.target} is ready; its files equal the commit that recorded their hashes - hashed them again`);
  else console.log(`${sketch.target} was ready; ${reopened.changed.join(', ')} changed since - back to in progress`);

  return reopened.sketch;
};

const readied = (context: Context) => {
  const found = productAndSketchOf(context);

  if (typeof found === 'string') return fail(found);

  const hold = heldProblemOf(found.sketch);

  if (hold !== null) return fail(hold);

  const waiting = subSketchProblemOf(found.sketch) ?? seedChoiceProblemOf(found.sketch);

  if (waiting !== null) return fail(waiting);

  const reopened = reportedReopen(found.sketch, context.args.flags.has('--reopen'));

  if (typeof reopened === 'string') return readyRefused(found, reopened);

  const current = { product: found.product, sketch: reopened };
  const alternatives = newPartAlternativesProblemOf(current);

  if (alternatives !== null) return readyRefused(current, alternatives);

  const openParts = [
    ...new Set(
      reopened.variants
        .filter((variant) => !rejectionOf(reopened, variant))
        .flatMap((variant) => openPartImportsOf({ ...current, variant }).map((problem) => problem.message)),
    ),
  ];

  if (openParts.length > 0) return readyRefused(current, openParts.join('\n'));

  const dropping = statesDroppingPartsOf(current.product, [reopened]);

  return dropping.length === 0
    ? gatedAndReady(context, { ...current, unowned: new Map() })
    : unownedInteractionStatesOf({
        target: context.target,
        config: context.config,
        product: current.product,
        parts: dropping,
        warm: context.warm,
      }).then((unowned) => gatedAndReady(context, { ...current, unowned }));
};

const gatedAndReady = async (
  context: Context,
  gated: { product: ResolvedProduct; sketch: Sketch; unowned: ReadonlyMap<string, readonly string[]> },
) => {
  const current = { product: gated.product, sketch: gated.sketch };
  const run = context.warm
    ? { warm: { ...context.warm, perRun: true }, close: async () => undefined }
    : createRunDraw(context.target);
  const live = current.sketch.variants.filter((variant) => !rejectionOf(current.sketch, variant));
  const typechecks = startVariantTypechecks({
    entries: live.map((variant) => ({ sketch: current.sketch, variant })),
    limit: TYPECHECKS_AT_ONCE,
    run: ({ sketch, variant }) =>
      typecheckVariantAsync({ target: context.target, product: current.product, sketch, variant }),
  });
  const files = variantLintFilesOf(current.sketch, live);
  const linting = started(lintFindingsAsync({ target: context.target, files }));
  const drawing = startedRenderCheckOf({ ...context, warm: run.warm }, current);
  let unlock: (() => void) | null = null;

  try {
    const refused = await gateRefusalOf({ ...context, warm: run.warm }, { ...gated, typechecks, files, linting });

    if (refused !== null) return refused;

    unlock = lockedReady(current.sketch);

    if (!unlock) return fail(`another sketch ready run on ${current.sketch.target} is going - wait for it`);

    drawing.release();

    const code = await renderedAndReady({ ...context, warm: run.warm }, { ...current, rendered: drawing.rendered });

    if (code === 0) clearReadyRefusal({ productDir: current.product.dir, sketch: current.sketch });

    return code;
  } finally {
    drawing.abort();
    await Promise.allSettled([drawing.rendered, linting, ...typechecks.values()]);
    unlock?.();
    await run.close();
  }
};

const startedRenderCheckOf = (context: Context, { product, sketch }: { product: ResolvedProduct; sketch: Sketch }) => {
  const held: [keyof Printer, unknown[]][] = [];
  let released = false;
  const printed =
    (stream: keyof Printer) =>
    (...args: unknown[]) =>
      released ? console[stream](...args) : held.push([stream, args]);
  const controller = new AbortController();
  const rendered = started(
    timedPhase('render-check', () =>
      renderedVariantsOf({
        target: context.target,
        config: context.config,
        product,
        entries: openRoundSketchOf(sketch)
          .variants.filter((variant) => !rejectionOf(sketch, variant))
          .map((variant) => ({ sketch, variant })),
        drawn: false,
        warm: context.warm,
        print: { log: printed('log'), warn: printed('warn'), error: printed('error') },
        signal: controller.signal,
      }),
    ),
  );

  return {
    rendered,
    release: () => {
      released = true;
      held.splice(0).forEach(([stream, args]) => console[stream](...args));
    },
    abort: () => {
      if (!released) controller.abort();
    },
  };
};

const gateRefusalOf = async (
  context: Context,
  gated: ReadyGates & { files: string[]; linting: Promise<LintFinding[] | null | undefined> },
) => {
  const current = { product: gated.product, sketch: gated.sketch };
  const reopened = current.sketch;
  const refused = await timedPhase('gates', () => readyRefusalOf(context, gated));

  if (refused !== null) return refused;

  const findings = await timedPhase('lint', () => gated.linting);
  const unlinted = lintGateLinesOf({
    target: context.target,
    productDir: current.product.dir,
    files: gated.files,
    ...(findings === undefined ? {} : { findings }),
  });

  return unlinted.length > 0
    ? readyRefused(current, `${unlinted.join('\n')}\n${reopened.target} adds lint warnings - fix them before ready`)
    : null;
};

const renderedAndReady = async (
  context: Context,
  found: { product: ResolvedProduct; sketch: Sketch; rendered: Promise<RenderedVariants> },
) => {
  const checks = startedChecksOf(context, found);

  try {
    return await checkedRenderAndReady(context, { ...found, checks });
  } finally {
    await Promise.allSettled(Object.values(checks));
  }
};

const checkedRenderAndReady = async (
  context: Context,
  {
    checks,
    rendered: rendering,
    ...found
  }: { product: ResolvedProduct; sketch: Sketch; checks: ReadyChecks; rendered: Promise<RenderedVariants> },
) => {
  const { product, sketch } = found;
  const rendered = await rendering;

  if ('issues' in rendered && rendered.noVerdict) return 1;

  if ('issues' in rendered && rendered.issues.length > 0)
    return readyRefused(
      { ...found, printed: groupedIssueLinesOf(rendered.issues) },
      `${sketch.target} has problems - fix them before ready`,
    );

  const busyAdded = 'issues' in rendered ? openPointLinesOf({ product, sketch, busy: rendered.busy ?? [] }).added : [];

  if (busyAdded.length > 0)
    return readyRefused(found, `${busyAdded.join('\n')}\n${sketch.target} adds open points - close them before ready`);

  return loadedAndReady(context, { ...found, checks });
};

const loadedAndReady = async (
  context: Context,
  { product, sketch, checks }: { product: ResolvedProduct; sketch: Sketch; checks: ReadyChecks },
) => {
  const checked = openRoundSketchOf(sketch);
  const unloaded = await timedPhase('load', () =>
    unloadedLinesOf({ target: context.target, config: context.config, product, sketch: checked, warm: context.warm }),
  );

  if (unloaded.length > 0)
    return readyRefused(
      { product, sketch },
      `${unloaded.join('\n')}\n${sketch.target} does not load - fix it before ready`,
    );

  return checkedAndReady(context, { product, sketch, checked, checks });
};

const startedChecksOf = (
  context: Context,
  { product, sketch }: { product: ResolvedProduct; sketch: Sketch },
): ReadyChecks => {
  const checked = openRoundSketchOf(sketch);
  const shots = { target: context.target, config: context.config, product, sketch: checked, warm: context.warm };
  return {
    drifts: started(timedPhase('mark-drift', () => sampleMarkDriftLines(shots))),
    inner: started(timedPhase('state-inner', () => stateInnerLines(shots))),
    rounded: started(timedPhase('interaction-round', () => interactionRoundLines(shots))),
    repeated: started(timedPhase('interaction-repeat', () => interactionRepeatLines(shots))),
    identical: started(
      timedPhase('identical', async () => {
        if (!isEditSketch(checked)) {
          const warnings: string[] = [];
          const refusals = await identicalRenderLines({ ...shots, onWarning: (line) => warnings.push(line) });

          return { refusals, warnings };
        }

        const renders = await identicalRenders(shots);

        if (editHoldsOf(checked, renders)) return null;

        return readyLinesOf({ ...shots, findings: refusingRendersOf(checked, renders) });
      }),
    ),
    uncovered: started(timedPhase('cases', () => missingCaseLines(shots))),
    alike: started(timedPhase('same-states', () => sameStateLines(shots))),
    weak: started(timedPhase('weak-states', () => weakStateWarnings(shots))),
    undeclared: started(timedPhase('undeclared', () => undeclaredLinesOf(shots))),
    missing: started(timedPhase('missing-states', () => missingStateLinesOf(shots))),
    backdrops: started(timedPhase('demo-backdrop', () => demoBackdropLinesOf(shots))),
    regions: started(
      targetsInProduct({ product, sketch })
        ? timedPhase('region-check', () =>
            sketchRegionCheckOf({
              target: context.target,
              config: context.config,
              product,
              sketch: checked,
              start: context.warm?.harness,
              ...(context.warm ? { warm: context.warm } : {}),
            }),
          )
        : Promise.resolve(null),
    ),
    changes: started(
      comparesVariantChanges({ product, sketch })
        ? timedPhase('changes-shot', () => variantChangesShown(shots))
        : Promise.resolve(null),
    ),
  };
};

type ReadyChecks = {
  drifts: Promise<ReadyFindingLines>;
  inner: Promise<ReadyFindingLines>;
  rounded: Promise<ReadyFindingLines>;
  repeated: Promise<ReadyFindingLines>;
  identical: Promise<ReadyFindingLines | null>;
  uncovered: Promise<CaseLines>;
  alike: Promise<ReadyFindingLines>;
  weak: Promise<string[]>;
  undeclared: Promise<ReadyFindingLines | string>;
  missing: Promise<ReadyFindingLines | string>;
  backdrops: Promise<ReadyFindingLines | string>;
  regions: Promise<RegionCheck | null>;
  changes: Promise<VariantChange[] | string | null>;
};

const started = <T>(check: Promise<T>) => {
  check.catch(() => undefined);

  return check;
};

const checkedAndReady = async (
  context: Context,
  {
    product,
    sketch,
    checked,
    checks,
  }: {
    product: ResolvedProduct;
    sketch: Sketch;
    checked: Sketch;
    checks: ReadyChecks;
  },
) => {
  const drifts = reportReadyFindings(await checks.drifts);

  if (drifts.length > 0)
    return readyRefused(
      { product, sketch },
      `${drifts.join('\n')}\n${sketch.target} draws one sample with different marks - align them before ready`,
    );

  const inner = reportReadyFindings(await checks.inner);

  if (inner.length > 0)
    return readyRefused(
      { product, sketch },
      `${inner.join('\n')}\n${sketch.target} draws a state of an inner part - move it into that part before ready`,
    );

  const rounded = reportReadyFindings(await checks.rounded);

  if (rounded.length > 0)
    return readyRefused(
      { product, sketch },
      [
        ...rounded,
        ...(await checks.uncovered).orders,
        `${sketch.target} draws the wrong states for its round - fix them before ready`,
      ].join('\n'),
    );

  const repeated = reportReadyFindings(await checks.repeated);

  if (repeated.length > 0)
    return readyRefused(
      { product, sketch },
      `${repeated.join('\n')}\n${sketch.target} draws the interactions of a content row - draw that row only at rest before ready`,
    );

  const identical = await checks.identical;

  if (identical === null) return heldEdit(context, { product, sketch });

  const uncovered = await checks.uncovered;
  const missingCases = reportReadyFindings(uncovered);

  if (missingCases.length > 0)
    return readyRefused(
      { product, sketch },
      [
        ...missingCases,
        ...uncovered.orders,
        `${sketch.target} lacks a state for a case of the source design - draw it before ready`,
      ].join('\n'),
    );

  uncovered.orders.forEach((order) => console.log(order));

  const alike = reportReadyFindings(await checks.alike);

  if (alike.length > 0)
    return readyRefused(
      { product, sketch },
      `${alike.join('\n')}\n${sketch.target} draws states alike - fix them before ready`,
    );

  const identicalRefusal = variantsAlikeRefusalOf(sketch.target, reportReadyFindings(identical));

  if (identicalRefusal) return readyRefused({ product, sketch }, identicalRefusal);

  (await checks.weak).forEach((warning) => console.warn(warning));

  const undeclaredCheck = await checks.undeclared;

  if (typeof undeclaredCheck === 'string') return readyRefused({ product, sketch }, undeclaredCheck);

  const undeclared = reportReadyFindings(undeclaredCheck);

  if (undeclared.length > 0)
    return readyRefused(
      { product, sketch },
      `${undeclared.join('\n')}\n${sketch.target} draws controls no controls entry declares - declare them before ready`,
    );

  const missingCheck = await checks.missing;

  if (typeof missingCheck === 'string') return readyRefused({ product, sketch }, missingCheck);

  const missing = reportReadyFindings(missingCheck);

  if (missing.length > 0)
    return readyRefused(
      { product, sketch },
      `${missing.join('\n')}\n${sketch.target} drops a control state a completeness rule requires - draw it before ready`,
    );

  const backdropsCheck = await checks.backdrops;

  if (typeof backdropsCheck === 'string') return readyRefused({ product, sketch }, backdropsCheck);

  const backdrops = reportReadyFindings(backdropsCheck);

  if (backdrops.length > 0) return readyRefused({ product, sketch }, `${backdrops.join('\n')}\n${DEMO_BACKDROP_LINE}`);

  const compared = await checks.changes;
  const fallbacks = Array.isArray(compared)
    ? reportReadyFindings(
        await readyLinesOf({
          ...context,
          product,
          sketch: checked,
          findings: variantInteractionFallbackFindingsOf(compared),
        }),
      )
    : [];

  if (fallbacks.length > 0) return readyRefused({ product, sketch }, fallbacks.join('\n'));

  const changes = targetsInProduct({ product, sketch }) ? compared : null;
  const forecast = autoMergeForecastOf(changes);

  console.log(autoMergeForecastLineOf(forecast));
  recordAutoMergeForecast({ sketch, forecast });

  const unchangedVariants = Array.isArray(changes)
    ? noChangedStateLinesOf({
        sketch: checked,
        changes,
        noVisibleChange: context.args.flags.has('--no-visible-change'),
      })
    : [];

  if (unchangedVariants.length > 0)
    return readyRefused(
      { product, sketch },
      `${unchangedVariants.join('\n')}\n${sketch.target} draws a variant with no changed state - draw it before ready`,
    );

  const claims = Array.isArray(changes) ? unchangedClaimLinesOf({ sketch: checked, changes }) : [];

  if (claims.length > 0)
    return readyRefused(
      { product, sketch },
      `${claims.join('\n')}\n${sketch.target} draws a variant that says it is unchanged but is not - fix it before ready`,
    );

  const unviewed = Array.isArray(changes)
    ? unviewedShotLinesOf({
        target: context.target,
        invocation: context.invocation ?? repoInvocation({ root: context.target, subcommand: 'design' }),
        sketch,
        changes,
      })
    : [];

  if (unviewed.length > 0)
    return readyRefused(
      { product, sketch },
      `${unviewed.join('\n')}\n${sketch.target} draws a pixel diff - view its shot before ready`,
    );

  const regions = await checks.regions;

  regions?.notes.forEach((note) => console.log(`region check not run: ${note}`));

  const regionRefusals = regions
    ? reportReadyFindings(await readyLinesOf({ ...context, product, sketch: checked, findings: regions.findings }))
    : [];

  if (regionRefusals.length > 0)
    return readyRefused(
      { product, sketch },
      `${regionRefusals.join('\n')}\n${sketch.target} draws a region it does not claim elsewhere than the app - keep it where the app draws it, or hold its part in the variant, before ready`,
    );

  if (!existsSync(resolve(sketch.dir, SKETCH_FILE))) return goneFail(sketch);

  const reviewRefusal = reviewsSketch(sketch)
    ? await timedPhase('review', () =>
        sketchReviewOf({
          target: context.target,
          config: context.config,
          product,
          sketch,
          by: authorOf(context.args),
          warm: context.warm,
          ...context.review,
        }),
      )
    : null;

  if (reviewRefusal) return readyRefused({ product, sketch }, reviewRefusal);

  const readyActions = await timedPhase('actions', () =>
    variantDeclaredActions({ target: context.target, config: context.config, product, sketch, warm: context.warm }),
  );

  return timedPhase('auto-merge', () => autoMerged({ context, product, sketch, changes, readyActions }));
};

const heldEdit = (context: Context, { product, sketch }: { product: ResolvedProduct; sketch: Sketch }) => {
  const part = partKeyOf(sketch);

  discardSketch({ target: context.target, sketch, author: authorOf(context.args) ?? undefined });
  recordMerged({ product, parts: [part] });
  console.log(
    `HELD ${product.name} ${part}: changed outside a sketch, every state draws as before - closed ${sketch.target}`,
  );

  return 0;
};

const targetsInProduct = ({ product, sketch }: { product: ResolvedProduct; sketch: Sketch }) =>
  sketch.targets.every((key) => product.parts.some((part) => partKeyOf(part) === key));

const comparesVariantChanges = ({ product, sketch }: { product: ResolvedProduct; sketch: Sketch }) =>
  targetsInProduct({ product, sketch }) ||
  product.parts.some((part) => part.origin === 'base' && sketch.targets.includes(partKeyOf(part)));

/**
 * Marks `sketch` ready (a ready one stays as it is) and, with `hold`, records why it waits for the user's merge, as one
 * journaled step: a kill leaves `sketch.json` as it was or as it ends.
 */
export const journaledReadyOf = (options: {
  target: string;
  product: ResolvedProduct;
  sketch: Sketch;
  author?: string;
  hold?: string;
  readyActions?: Sketch['readyActions'];
}): Sketch | string => {
  const { target, product, sketch, author, hold, readyActions } = options;

  return journaled(
    { productDir: product.dir, root: target, label: `ready of ${sketch.target}`, waitMs: MERGE_WAIT_MS },
    () => {
      const ready =
        sketch.status === 'ready' ? sketch : markSketchReady({ checkout: target, sketch, author, readyActions });

      if (typeof ready === 'string' || hold === undefined) return ready;

      const held: Sketch = { ...ready, mergeHold: { reason: hold, at: new Date().toISOString() } };

      writeSketchFile(held, { base: ready });

      return held;
    },
  );
};

const gitIn = (target: string, ...args: string[]) => spawnPlain(['git', ...args], { cwd: target });

const mergeDirsOf = (product: ResolvedProduct) => [product.dir, ...(product.base ? [product.base.dir] : [])];

const cleanBesideSketch = (options: { target: string; product: ResolvedProduct; sketch: Sketch }) => {
  const status = gitIn(
    options.target,
    'status',
    '--porcelain',
    '-z',
    '--untracked-files=all',
    '--',
    ...mergeDirsOf(options.product),
  );
  const root = gitIn(options.target, 'rev-parse', '--show-toplevel');

  if (status.status !== 0 || root.status !== 0) return false;

  const top = root.stdout.trim();
  const sketchDir = realpathSync(options.sketch.dir);

  return status.stdout
    .split('\0')
    .filter((entry) => /^.. /.test(entry))
    .every((entry) => resolve(top, entry.slice(3)).startsWith(`${sketchDir}/`));
};

const committedMerge = (options: { target: string; product: ResolvedProduct; sketch: Sketch }): string | null => {
  const dirs = mergeDirsOf(options.product);
  const subject = `feat(repo): Merge ${options.sketch.target}, no visible change`;
  const top = gitIn(options.target, 'rev-parse', '--show-toplevel');
  const head = gitIn(options.target, 'rev-parse', 'HEAD');

  if (top.status === 0 && head.status === 0)
    openJournalOf()?.markCommit({
      top: realpathSync(top.stdout.trim()),
      head: head.stdout.trim(),
      subject,
      paths: dirs,
    });

  approveWritesSync(options.target, dirs);

  const added = gitIn(options.target, 'add', '--all', '--', ...dirs);
  const committed = added.status === 0 ? gitIn(options.target, 'commit', '-m', subject, '--', ...dirs) : added;

  if (committed.status === 0) return null;

  gitIn(options.target, 'reset', '--quiet', '--', ...dirs);

  return (committed.stderr || committed.stdout).trim() || `git exited with ${committed.status}`;
};

const recordAutoMergeForecast = ({ sketch, forecast }: { sketch: Sketch; forecast: true | string }) => {
  if (!existsSync(resolve(sketch.dir, SKETCH_FILE))) return;

  const forecasted = forecastedSketchOf(sketch, forecast);
  const { autoMergeForecast: before } = sketch;
  const { autoMergeForecast: after } = forecasted;

  if (
    before?.merges === after?.merges &&
    before?.reason === after?.reason &&
    JSON.stringify(before?.contents) === JSON.stringify(after?.contents)
  )
    return;

  writeSketchFile(forecasted, { base: sketch, sets: ['autoMergeForecast'] });
};

const autoMerged = (options: {
  context: Context;
  product: ResolvedProduct;
  sketch: Sketch;
  changes: VariantChange[] | string | null;
  readyActions?: Sketch['readyActions'];
}) => {
  const { context, product, changes, readyActions } = options;
  const again = options.sketch.status === 'ready';
  const author = authorOf(context.args) ?? undefined;
  const noChange = autoMergeForecastOf(changes);
  const sketch = journaledReadyOf({
    target: context.target,
    product,
    sketch: options.sketch,
    author,
    readyActions,
    ...(noChange === true ? {} : { hold: noChange }),
  });

  if (typeof sketch === 'string') return fail(sketch);
  if (!again) console.log(`${sketch.target} is ready`);

  for (const variant of sketch.variants.filter((candidate) => !rejectionOf(sketch, candidate))) {
    const { shared } = mergePreviewOf({ product, sketch, variant });

    if (shared.length > 0) console.log(`variant ${variant}: a shared/ edit reaches ${shared.join(', ')}`);
  }

  if (noChange !== true) {
    console.log(`auto-merge skipped: ${noChange}`);

    if (again) console.log(`${sketch.target} is still ready`);

    return 0;
  }

  return mergedUnchanged({ target: context.target, config: context.config, author, product, sketch });
};

export const mergedUnchanged = (options: {
  target: string;
  config: DesignConfig;
  author?: string;
  product: ResolvedProduct;
  sketch: Sketch;
}) => {
  const { target, config, author, product, sketch } = options;
  const variant = sketch.variants.find((candidate) => !rejectionOf(sketch, candidate)) ?? '';
  const commit = cleanBesideSketch({ target, product, sketch });
  const decision = { kind: 'pick' as const, variant, ...originOf(author ?? '') };
  const written = sharedFilesOf(product);
  const before = written.map((file) => contentOf(file));
  let committed = false;
  let undecided: string | null = null;
  const result = journaledMergeOf({
    target,
    product,
    sketch: { ...sketch, decision: { ...decision, decidedAt: new Date().toISOString() } },
    merge: () => {
      const decided = decideSketch({ sketch, decision });

      if (typeof decided === 'string') {
        undecided = decided;

        return { reason: decided };
      }

      return mergeSketch({
        target,
        config,
        product,
        sketch: decided,
        author,
        decidedBy: 'auto: no visible change',
        deferRebase: true,
      });
    },
    finish: () => {
      if (!commit) return null;

      const refused = committedMerge({ target, product, sketch });

      committed = refused === null;

      return refused;
    },
  });

  if (undecided !== null) return fail(undecided);

  if (!Array.isArray(result)) {
    writeSketchFile(
      {
        ...sketch,
        mergeHold: {
          reason: result.reason,
          at: new Date().toISOString(),
          ...(result.dirty ? { dirty: result.dirty } : {}),
        },
      },
      { base: sketch },
    );
    console.warn(`${sketch.target} shows no visible change but did not merge: ${result.reason}`);

    return 0;
  }

  console.log(`No visible change in any state: merged ${sketch.targets.join(', ')} automatically.`);

  if (!committed)
    approveWritesSync(
      target,
      sketch.targets.map((part) => resolve(holderOf({ product, part }).dir, part)),
    );

  if (committed) {
    console.log(`Committed: feat(repo): Merge ${sketch.target}, no visible change`);

    return 0;
  }

  commitHunksLines({
    target,
    files: written.filter((file, index) => contentOf(file) !== before[index]),
    parts: sketch.targets,
  }).forEach((line) => console.log(line));

  return 0;
};

const stillDirtyOf = (options: { target: string; dirty: string[] }) => {
  const status = gitIn(options.target, 'status', '--porcelain', '--untracked-files=all', '--', ...options.dirty);

  return status.status !== 0 || status.stdout.trim() !== '';
};

/**
 * Merges every ready sketch whose automatic merge uncommitted files refused, once those files are committed or
 * reverted; `except` is a sketch target to leave alone.
 */
export const retriedHeldMerges = (options: {
  target: string;
  config: DesignConfig;
  author?: string;
  except?: string;
}) => {
  const { target, config, author, except } = options;

  for (const name of Object.keys(config.products ?? {})) {
    const productDir = productDirOf({ target, product: name });
    const held = listSketches({ productDir, product: name }).filter(
      (sketch): sketch is Sketch =>
        typeof sketch !== 'string' &&
        sketch.status === 'ready' &&
        !!sketch.mergeHold?.dirty &&
        sketch.target !== except &&
        !stillDirtyOf({ target, dirty: sketch.mergeHold.dirty }),
    );

    if (held.length === 0) continue;

    const product = oneProductOf({ target, config, asked: name });

    if (typeof product === 'string') continue;

    for (const sketch of held) {
      console.log(`${sketch.target}: the uncommitted edits that held its automatic merge are gone - merging it now`);
      mergedUnchanged({ target, config, author, product, sketch });
    }
  }
};

const contentOf = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : null);

const sharedFilesOf = (product: ResolvedProduct) => [
  resolve(product.dir, MERGED_FILE),
  ...(product.base ? [resolve(product.base.dir, MERGED_FILE)] : []),
];

const commitHunksLines = ({ target, files, parts }: { target: string; files: string[]; parts: string[] }) =>
  files.length === 0
    ? []
    : [
        'Shared files written; commit only the hunks of this sketch, never the whole file another session also edits:',
        ...files.map(
          (file) =>
            `  et design commit-hunks ${relative(target, file)} ${parts.map((part) => `--part ${part}`).join(' ')}`,
        ),
      ];

const noteProblemsBefore = ({
  target,
  sketch,
  variant,
  before,
}: {
  target: string;
  sketch: Sketch;
  variant: string;
  before: Problem[];
}) =>
  before.forEach((problem) =>
    console.warn(
      `NOTE ${sketch.target} ${variant}: ${problem.rule} ${relative(target, problem.file)}: ${problem.message} (there before)`,
    ),
  );

const reportReadyFindings = ({ refusals, warnings }: ReadyFindingLines) => {
  warnings.forEach((warning) => console.warn(warning));

  return refusals;
};

const readyLinesOf = (options: VariantGapsOptions & { findings: ReadyFinding[] }) =>
  readyFindingLinesOf({
    ...options,
    load: (entry) => loadingOn(options, (server) => server.ssrLoadModule(productModuleIdOf(entry))),
  });

const variantProblemLinesOf = (options: VariantGapsOptions & { variant: string; problems: Problem[] }) => {
  const { variant, problems, target, product, sketch } = options;
  const overlaid = problems.some(({ states }) => states?.length) ? overlaySketch({ product, sketch, variant }) : null;

  return readyLinesOf({
    ...options,
    findings: problems.map((problem) => {
      const line = `${sketch.target} ${variant}: ${problem.rule} ${relative(target, problem.file)}: ${problem.message}`;
      const resolved = overlaid?.parts.find((part) => part.file === problem.file);
      const part = problem.part ?? (resolved ? partKeyOf(resolved) : null);

      return part && problem.states?.length
        ? { line, scope: { part, variants: [variant], states: problem.states } }
        : { line };
    }),
  });
};

const variantGateProblemsOf = async (options: {
  target: string;
  config: DesignConfig;
  warm?: WarmDraw;
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
  problems: Problem[];
  formatProblems?: Problem[];
}): Promise<Problem[]> => [
  ...options.problems,
  ...(await pageDrawingProblemsOf(options)),
  ...(await pageSwitchProblemsOf(options)),
  ...(await migrationSwitchProblemsOf(options)),
  ...(options.formatProblems ?? formatProblemsOf(options)),
  ...unusedInVariantOf(options),
];

const busyOfVariant = (busy: BusyState[], sketch: SketchVariant) =>
  busy
    .filter((entry) => entry.sketch?.target === sketch.target && entry.sketch.variant === sketch.variant)
    .map(({ part, state }) => ({ part, state }));

const openPointLinesOf = ({
  product,
  sketch,
  busy = [],
}: {
  product: ResolvedProduct;
  sketch: Sketch;
  busy?: BusyState[];
}) => {
  const pointLinesOf = (variant: string, list: PartOpenPoints[]) =>
    openPointsText(product.name, list)
      .slice(1)
      .map((line) => `${sketch.target} ${variant}: ${line.trim()}`);
  const points = sketch.variants
    .filter((variant) => !rejectionOf(sketch, variant))
    .map((variant) => ({
      variant,
      ...sketchOpenPointsOf({
        merged: product,
        variant: overlaySketch({ product, sketch, variant }),
        targets: sketch.targets,
        busy: { merged: [], variant: busyOfVariant(busy, { target: sketch.target, variant }) },
      }),
    }));

  return {
    added: points.flatMap(({ variant, added }) => pointLinesOf(variant, added)),
    inherited: points.flatMap(({ variant, inherited }) => pointLinesOf(variant, inherited)),
  };
};

const addedSkipLinesOf = ({ product, sketch }: { product: ResolvedProduct; sketch: Sketch }) =>
  addedSkipsOf({ product, sketch }).map(
    ({ variant, part, classes }) =>
      `${sketch.target} ${variant}: new data-et-skip="${classes}" in ${part} - it silences a check, the pick shows it`,
  );

const roundNoteRefusalOf = (sketch: Sketch): string | null => {
  const running = runningRoundOf(sketch);

  if (running.note.trim() === '')
    return `${sketch.target} round ${running.key} has no note - set it with: sketch round ${sketch.target} ${running.key} --note "<what the round shows>" --by <model id>`;

  const agentNote = agentNoteProblemOf(running.note);

  return agentNote === null
    ? null
    : `${sketch.target} round ${running.key} note ${agentNote}: the user reads the round note as the column head. Say what the round shows, and keep messages to agents in the chat: sketch round ${sketch.target} ${running.key} --note "<what the round shows>" --by <model id>`;
};

const roundNotReadyProblemOf = (sketch: Sketch): string | null =>
  sketch.status === 'ready' || sketch.hold
    ? null
    : `ROUND-NOT-READY ${sketch.target}: round ${runningRoundOf(sketch).key} is drawn but still in progress - run \`design sketch ready ${sketch.target}\``;

const unloadedLinesOf = async (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  sketch: Sketch;
  warm?: WarmDraw;
}) => (await variantsThatDoNotLoad(options)).map((line) => `${options.sketch.target} ${line}`);

type VariantGapsOptions = {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  sketch: Sketch;
  warm?: WarmDraw;
};

type GapSource = {
  addedOf: typeof addedUndeclaredControlsOf | typeof addedDemoBackdropsOf;
  partsOf?: (variant: string, changed: string[]) => Promise<string[]>;
};

const addedGapLinesOf = async (
  options: VariantGapsOptions,
  { addedOf, partsOf = async (_, changed) => changed }: GapSource,
): Promise<ReadyFindingLines | string> => {
  const { sketch } = options;
  const findings: ReadyFinding[] = [];

  for (const variant of sketch.variants.filter((name) => !rejectionOf(sketch, name))) {
    const { changed } = mergePreviewOf({ product: options.product, sketch, variant });
    const parts = await partsOf(variant, changed);

    if (parts.length === 0) continue;

    const added = await addedOf({ ...options, sketch: { target: sketch.target, variant }, parts });

    if ('unavailable' in added) return added.unavailable;

    findings.push(...added.findings);
  }

  return readyLinesOf({ ...options, findings });
};

export const undeclaredLinesOf = (options: VariantGapsOptions) =>
  addedGapLinesOf(options, {
    addedOf: addedUndeclaredControlsOf,
    partsOf: (variant, changed) =>
      loadingOn(options, (server) =>
        partsWithNewControlsOf({
          product: options.product,
          sketch: options.sketch,
          variant,
          parts: changed,
          load: ({ file, product, sketch }) => server.ssrLoadModule(productModuleIdOf({ file, product, sketch })),
        }),
      ),
  });

const missingStateLinesOf = (options: VariantGapsOptions) =>
  addedGapLinesOf(options, { addedOf: addedMissingStatesOf });

export const demoBackdropLinesOf = (options: VariantGapsOptions) =>
  addedGapLinesOf(options, { addedOf: addedDemoBackdropsOf });

const baseCommitOf = (options: { context: Context; product: ResolvedProduct; sketch: Sketch }) => {
  const { context, product, sketch } = options;
  const dirs = (staleBaseOf({ product, sketch }) ?? []).flatMap((key) => {
    const part = product.parts.find((candidate) => partKeyOf(candidate) === key);

    return part ? [dirname(part.file)] : [];
  });

  if (dirs.length === 0) return null;

  const log = spawnPlain(['git', 'log', '-1', '--format=%h', '--', ...dirs], { cwd: context.target });

  return log.status === 0 && log.stdout.trim() ? log.stdout.trim() : null;
};

type ReadyGates = {
  product: ResolvedProduct;
  sketch: Sketch;
  unowned: ReadonlyMap<string, readonly string[]>;
  typechecks: ReadonlyMap<string, Promise<TypecheckResult>>;
};

const readyRefusalOf = async (
  context: Context,
  { product, sketch, unowned, typechecks }: ReadyGates,
): Promise<number | null> => {
  const lineOf = (variant: string, problem: Problem) =>
    `${sketch.target} ${variant}: ${problem.rule} ${relative(context.target, problem.file)}: ${problem.message}`;
  const stale = staleBasesOf(context, { product, targets: new Set([sketch.target]) });

  if (stale.length > 0) {
    const commit = baseCommitOf({ context, product, sketch });

    return readyRefused(
      { product, sketch },
      `${stale.map((problem) => problem.line).join('\n')}\n${sketch.target} is stale${commit ? ` (base changed in ${commit})` : ''} - rebase it before ready`,
    );
  }

  const unsorted = migrationRefusalLinesOf({ product, sketch });

  if (unsorted.length > 0)
    return readyRefused(
      { product, sketch },
      `${unsorted.join('\n')}\n${sketch.target} migrates a page with more than one drawing - sort every drawing before ready`,
    );

  const found = variantProblemsOf({ product, sketch, unowned });

  found.forEach((entry) => noteProblemsBefore({ target: context.target, ...entry }));

  const live = found.filter(({ variant }) => !rejectionOf(sketch, variant));
  const gateProblems = (
    await Promise.all(
      live.map(async ({ variant, problems }) =>
        variantProblemLinesOf({
          ...context,
          product,
          sketch,
          variant,
          problems: await variantGateProblemsOf({ ...context, product, sketch, variant, problems }),
        }).then(reportReadyFindings),
      ),
    )
  ).flat();
  const problems =
    gateProblems.length > 0
      ? gateProblems
      : (
          await Promise.all(
            live.map(async ({ variant }) => {
              const typed = await timedPhase(
                `tsc ${variant}`,
                () =>
                  typechecks.get(variantKeyOf(sketch.target, variant)) ??
                  typecheckVariantAsync({ target: context.target, product, sketch, variant }),
              );
              const typeProblems: Problem[] =
                typed.kind === 'failed'
                  ? [{ rule: 'TYPE-ERROR', file: sketch.dir, message: `\n${typed.output}` }]
                  : typed.kind === 'unavailable'
                    ? [{ rule: 'NO-TYPE-CHECKER', file: sketch.dir, message: typed.message }]
                    : [];

              return typeProblems.map((problem) => lineOf(variant, problem));
            }),
          )
        ).flat();

  sketch.variants.forEach((variant) =>
    variantWarningsOf({ target: context.target, product, sketch, variant }).forEach((warning) =>
      console.warn(`${sketch.target} ${variant}: ${warning}`),
    ),
  );

  if (problems.length > 0)
    return readyRefused(
      { product, sketch },
      `${problems.join('\n')}\n${sketch.target} has problems - fix them before ready`,
    );

  const { added, inherited } = openPointLinesOf({ product, sketch });

  inherited.forEach((line) => console.log(`NOTE ${line} (inherited from the merged part)`));
  addedSkipLinesOf({ product, sketch }).forEach((line) => console.log(`NOTE ${line}`));

  sketch.variants
    .filter((variant) => !rejectionOf(sketch, variant))
    .forEach((variant) =>
      instantLinesOf(overlaySketch({ product, sketch, variant }), sketch.targets).forEach((line) =>
        console.log(`NOTE ${sketch.target} ${variant}: ${line}`),
      ),
    );

  if (added.length > 0)
    return readyRefused(
      { product, sketch },
      `${added.join('\n')}\n${sketch.target} adds open points - close them before ready`,
    );

  const unrecorded = unrecordedCasesLineOf({ product, sketch });

  if (unrecorded !== null) return readyRefused({ product, sketch }, unrecorded);

  const unkept = referenceLinesOf({ sketch, productDir: product.dir });

  if (unkept.length > 0) return readyRefused({ product, sketch }, unkept.join('\n'));

  const removedWrap = removedAtRestLineOf(sketch);

  if (removedWrap !== null) return readyRefused({ product, sketch }, removedWrap);

  const noNote = roundNoteRefusalOf(sketch);

  return noNote === null ? null : readyRefused({ product, sketch }, noNote);
};

const rebased = (context: Context) =>
  withSketch(context, ({ product, sketch }) => {
    const named = context.args.repeated['--ported'] ?? [];
    const unknown = named.filter((variant) => !sketch.variants.includes(variant));

    if (unknown.length > 0) return fail(`${sketch.target} has no variant ${unknown.join(', ')}`);

    const orphan = orphanedPickOf(sketch, product.name);
    const keep =
      named.length > 0 || (sketch.decision?.kind === 'pick' && !orphan) ? keptByPortedOf(sketch, named) : undefined;
    const { ported, conflicts, rebased, withdrawn } = journaledRebaseOf({
      target: context.target,
      product,
      sketch,
      keepConflicts: keep,
      ported: named,
    });

    if (!rebased) {
      const open = conflicts.filter((line) => !keep?.(conflictVariantOf(line)));
      const variants = [...new Set(open.map(conflictVariantOf))];

      return fail(
        `${open.join('\n')}\n${sketch.target} not rebased - port these by hand, then run ${context.invocation ?? repoInvocation({ root: context.target, subcommand: 'design' })} sketch rebase ${sketch.target} ${[...new Set([...named, ...variants])].map((variant) => `--ported ${variant}`).join(' ')} --product ${product.name} --by <model id>`,
      );
    }

    conflicts.forEach((line) =>
      console.log(`KEPT ${line} (${named.includes(conflictVariantOf(line)) ? 'ported by hand' : 'not merged'})`),
    );
    ported.forEach(({ variant, file, how }) => console.log(`PORTED ${variant}: ${file} (${how})`));

    if (orphan)
      console.log(
        `DROPPED the pick of variant ${orphan.variant} by ${orphan.by} from ${orphan.decidedAt}: no commit holds its merge`,
      );

    console.log(`${sketch.target} now compares with the product as it is`);

    const pick = rebased.decision?.kind === 'pick' ? rebased.decision.variant : null;
    const pickKept =
      pick !== null && ported.some(({ variant }) => variant === pick) && staleReadyRefusalOf(rebased) === null;

    if (pickKept)
      console.log(`${sketch.target} stays picked and ready - the port took only product changes into ${pick}`);

    if (withdrawn && withdrawn.length > 0) withdrawn.forEach((line) => console.log(line));
    else if (!pickKept && (ported.length > 0 || named.length > 0) && sketch.status === 'ready')
      console.log(
        rebased.readyContent !== sketch.readyContent
          ? `${sketch.target} stays ready - ${named.length > 0 ? `${named.join(', ')} ported by hand` : 'the port changed only its shared/ copies'}`
          : `variants changed - run sketch ready ${sketch.target} to check them again`,
      );

    return 0;
  });

const committedFilesOf = (target: string, commit: string) => {
  const run = spawnPlain(['git', 'diff-tree', '--root', '--no-commit-id', '--name-only', '-r', commit], {
    cwd: target,
  });

  return run.status === 0 ? run.stdout.split('\n').filter(Boolean) : null;
};

const rebasedAfterCommit = (context: Context) => {
  const commit = context.args.values['--commit'];
  const names = productNamesOf({ config: context.config, asked: context.args.values['--product'] });

  if (commit === undefined) return fail('usage: sketch rebase-open --commit <rev> [--product <name>] [--json]');
  if (typeof names === 'string') return fail(names);

  const files = committedFilesOf(context.target, commit);

  if (files === null) return fail(`git cannot list the files of ${commit}`);

  const all: SketchRebases = { lines: [], dirs: [] };

  for (const name of names) {
    const product = oneProductOf({ target: context.target, config: context.config, asked: name });

    if (typeof product === 'string') return fail(product);

    const { lines, dirs } = rebaseAfterCommit({ target: context.target, product, commit, files });

    all.lines.push(...lines);
    all.dirs.push(...dirs);
  }

  if (context.args.flags.has('--json')) console.log(JSON.stringify(all));
  else all.lines.forEach((line) => console.log(line));

  return 0;
};

const held = (context: Context) =>
  withSketch(context, ({ product, sketch }) => {
    const asked = context.args.values['--until-sketch'];
    const untilSketch =
      asked === undefined
        ? undefined
        : untilSketchOf({ productDir: product.dir, product: product.name, target: asked, base: product.base });
    const until = context.args.values['--until'] ?? (untilSketch ? `the sketch ${asked}` : undefined);

    if (context.args.positional.length !== 1 || until === undefined)
      return fail(
        `usage: sketch hold <layer>/<name> (--until <what the change waits on> | --until-sketch <sketch, as [<base>:]<layer>/<name>[@<sketch>]>) --by <model id> [--product <name>]`,
      );
    if (typeof untilSketch === 'string') return fail(untilSketch);

    const wasReady = sketch.status === 'ready';
    const holding = holdSketch({ sketch, until, untilSketch, by: authorOf(context.args) ?? '' });

    if (typeof holding === 'string') return fail(holding);

    console.log(
      `${holding.target} is held until: ${holding.hold?.until ?? ''}${wasReady ? ' - back in progress, out of the merge queue' : ''}`,
    );

    return 0;
  });

const released = (context: Context) =>
  withSketch(context, ({ sketch }) => {
    const freed = releaseSketch({ sketch });

    if (typeof freed === 'string') return fail(freed);

    console.log(`${freed.target} is no longer held - mark it ready once the change is in`);

    return 0;
  });

export const beforeLinesOf = ({ sketches, before }: { sketches: Sketch[]; before: RenderIssue[] }) =>
  [...new Set(sketches)].flatMap((sketch) =>
    groupedIssueLinesOf(
      before
        .filter((issue) => sketch.targets.includes(issue.part))
        .map((issue) => ({ ...issue, sketch: { target: sketch.target, variant: 'before' } })),
    ),
  );

const unchangedAffectedOf = (options: {
  target: string;
  config: DesignConfig;
  warm: WarmDraw;
  product: ResolvedProduct;
  sketch: Sketch;
  variant: string;
  affected: string[];
}) =>
  loadingOn(options, async (server) =>
    Object.fromEntries(
      await Promise.all(
        options.affected.map(
          async (part) =>
            [
              part,
              await unchangedStatesOf({
                ...options,
                part,
                load: ({ file, product, sketch }) => server.ssrLoadModule(productModuleIdOf({ file, product, sketch })),
              }),
            ] as const,
        ),
      ),
    ),
  );

const unbaselinedIssuesOf = (options: {
  target: string;
  product: ResolvedProduct;
  issues: RenderIssue[];
  print: Printer;
}) => {
  const { target, product, issues, print } = options;
  const found = renderFindingsOf({ target, resolved: [product], issues });
  const kept = new Set(found.issues);

  found.baselineLines.forEach((line) => print.log(line));

  return issues.filter((issue) => kept.has(issue) || found.isInBase(issue));
};

export const renderedVariantsOf = async ({
  target,
  config,
  product,
  entries,
  drawn,
  warm,
  drawOn,
  print = console,
  signal,
}: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  entries: { sketch: Sketch; variant: string }[];
  drawn: boolean;
  warm?: WarmDraw;
  drawOn?: WarmDraw;
  print?: Printer;
  signal?: AbortSignal;
}) => {
  const jobs = await Promise.all(
    entries.map(async ({ sketch, variant }) => {
      const preview = mergePreviewOf({ product, sketch, variant });
      const compared = drawn ? preview.affected : [...preview.changed, ...preview.affected];

      return {
        product: product.name,
        sketch: { target: sketch.target, variant },
        parts: [...preview.changed, ...preview.affected],
        unchanged: warm
          ? await unchangedAffectedOf({ target, config, warm, product, sketch, variant, affected: compared })
          : {},
      };
    }),
  );
  for (const { sketch, unchanged } of jobs)
    for (const [part, states] of Object.entries(unchanged).filter(([, states]) => states.length > 0))
      print.log(
        `NOTE ${sketch.target} ${sketch.variant}: ${part} draws ${states.length} state${states.length === 1 ? '' : 's'} as merged, not inspected`,
      );

  const drawnIssues = await renderIssuesOf({
    target,
    config,
    warm: drawOn ?? warm,
    jobs,
    cached: true,
    signal,
    onProgress: (line) => print.error(line),
    before: [...new Set(entries.flatMap(({ sketch }) => sketch.targets))].map((part) => ({
      product: product.name,
      part,
    })),
  });

  const isEditOldIssue = (issue: RenderIssue) =>
    !issue.undrawn &&
    issue.sketch?.variant === EDIT_OLD &&
    entries.some(
      ({ sketch, variant }) => variant === EDIT_OLD && isEditSketch(sketch) && sketch.target === issue.sketch?.target,
    );
  const unbaselined =
    'unavailable' in drawnIssues ? [] : unbaselinedIssuesOf({ target, product, issues: drawnIssues.issues, print });
  const issues = unbaselined.filter((issue) => !isEditOldIssue(issue));
  const inherited = new Set<RenderIssue>();

  for (const sketch of new Set(entries.map((entry) => entry.sketch))) {
    const findings = issues.flatMap((issue) => {
      if (issue.undrawn || issue.sketch?.target !== sketch.target || !sketch.targets.includes(issue.part)) return [];

      const states = issue.states ?? (issue.state === '-' ? [] : [issue.state]);

      return [{ issue, scope: { part: issue.part, variants: [issue.sketch.variant], states } }];
    });

    if (findings.length === 0) continue;

    const { warnings } = await partitionReadyFindings({
      product,
      sketch,
      findings,
      load: (entry) =>
        loadingOn({ target, config, warm: drawOn ?? warm }, (server) => server.ssrLoadModule(productModuleIdOf(entry))),
    });

    warnings.forEach(({ issue }) => inherited.add(issue));
    groupedIssueLinesOf(warnings.map(({ issue }) => issue)).forEach((line) =>
      print.warn(readyWarningLineOf(sketch, line)),
    );
  }

  const rendered =
    'unavailable' in drawnIssues
      ? drawnIssues
      : { ...drawnIssues, issues: issues.filter((issue) => !inherited.has(issue)) };

  groupedIssueLinesOf(unbaselined.filter(isEditOldIssue)).forEach((line) => print.log(`NOTE ${line} (there before)`));

  if ('unavailable' in rendered) print.log(`RENDER CHECK SKIPPED - ${rendered.unavailable}`);
  else {
    for (const { sketch, part, state, size } of drawn ? rendered.drawn : []) {
      const rules = [
        ...new Set(
          rendered.issues
            .filter(
              (issue) =>
                issue.sketch?.target === sketch?.target &&
                issue.sketch?.variant === sketch?.variant &&
                issue.part === part &&
                issue.state === state &&
                issue.size === size,
            )
            .map((issue) => issue.rule),
        ),
      ];

      print.log(
        `${sketch?.target ?? ''} ${sketch?.variant ?? ''}: ${part} ${state} at ${size} ${rules.join(' ') || 'ok'}`,
      );
    }

    if (drawn)
      rendered.grids.forEach(({ sketch, part, line }) =>
        print.log(`${sketch?.target ?? ''} ${sketch?.variant ?? ''}: ${part} ${line}`),
      );
    rendered.warnings.forEach((issue) =>
      print.warn(`${issue.sketch?.target ?? ''} ${issue.sketch?.variant ?? ''}: WARNING ${renderIssueLineOf(issue)}`),
    );
    const { noVerdict } = rendered;

    if (noVerdict)
      [...new Set(entries.map((entry) => entry.sketch.target))].forEach((sketchTarget) =>
        print.error(noVerdictLineOf(sketchTarget, noVerdict)),
      );
    else groupedIssueLinesOf(rendered.issues).forEach((line) => print.error(line));

    beforeLinesOf({ sketches: entries.map((entry) => entry.sketch), before: rendered.before ?? [] }).forEach((line) =>
      print.log(line),
    );
  }

  return rendered;
};

const variantChangeProblems = async (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  sketch: Sketch;
  warm?: WarmDraw;
  args: Args;
}) => {
  const { args, ...shots } = options;

  if (!comparesVariantChanges(shots)) return { refusals: [], errors: [] };

  const changes = await variantChangesShown(shots);

  if (!Array.isArray(changes)) return { refusals: [], errors: [] };

  const errors = reportReadyFindings(
    await readyLinesOf({ ...shots, findings: variantInteractionFallbackFindingsOf(changes) }),
  );

  if (!targetsInProduct(shots)) return { refusals: [], errors };

  changedStateCountLinesOf({ sketch: shots.sketch, changes }).forEach((line) => console.log(line));

  return {
    refusals: [
      ...noChangedStateLinesOf({
        sketch: shots.sketch,
        changes,
        noVisibleChange: args.flags.has('--no-visible-change'),
      }),
      ...unchangedClaimLinesOf({ sketch: shots.sketch, changes }),
    ],
    errors,
  };
};

const TYPECHECKS_AT_ONCE = 4;

const checked = async (context: Context) => {
  const product = sketchProductOf(context);

  if (typeof product === 'string') return fail(product);

  const run = context.warm
    ? { warm: { ...context.warm, perRun: true }, close: async () => undefined }
    : createRunDraw(context.target);

  const startServer = () => {
    if (!context.warm && !context.args.flags.has('--fix')) run.warm.server(context.config).catch(() => undefined);
  };

  try {
    return await checkedVariants({ ...context, product, shots: run.warm, startServer });
  } finally {
    await run.close();
  }
};

const DEMO_BACKDROP_LINE =
  'the sketch frame edge is the design edge: draw the part itself, with no stage or backdrop wrapper around it';

const CHECK_FAILED_LINE =
  'sketch check failed: fix each problem above in the variant files (a TYPE-ERROR or a missing export is yours to fix too), then draw every variant of the sketch - a variant left as the stub `sketch new` wrote is not done and sketch ready refuses it. Report a tool fault only when a refusal is not caused by your files.';

const checkedVariants = async (
  context: Context & { product: ResolvedProduct; shots: WarmDraw; startServer: () => void },
) => {
  const { target, args, product, startServer } = context;
  const asked = args.positional[0];
  const isSkipped = ({ sketch, variant }: { sketch: Sketch; variant: string }) => Boolean(rejectionOf(sketch, variant));
  const sketches = listSketches({ productDir: product.dir, product: product.name }).filter(
    (sketch): sketch is Sketch => typeof sketch !== 'string' && (asked === undefined || sketch.target === asked),
  );
  const variants = sketches.flatMap((sketch) => sketch.variants.map((variant) => ({ sketch, variant })));
  const entries = args.flags.has('--fix')
    ? []
    : variants.filter((entry) => !isSkipped(entry) && openPartImportsOf({ product, ...entry }).length === 0);
  const typechecks = startVariantTypechecks({
    entries,
    limit: TYPECHECKS_AT_ONCE,
    run: ({ sketch, variant }) => typecheckVariantAsync({ target, product, sketch, variant }),
  });
  const formatting =
    entries.length > 0 ? formatProblemsByVariant({ target, entries }).catch(() => undefined) : undefined;

  startServer();
  const unowned = await timedPhase('unowned-states', () =>
    unownedInteractionStatesOf({
      target,
      config: context.config,
      product,
      warm: context.shots,
      parts: statesDroppingPartsOf(product, sketches),
    }),
  );
  const {
    unreadable,
    variants: named,
    leftovers,
  } = await timedPhase('gates', async () => {
    await prefetchSketchClassFactsOf([
      product,
      ...variants.map(({ sketch, variant }) => overlaySketch({ product, sketch, variant })),
    ]);

    return openSketchProblemsOf(product, { target: asked, unowned });
  });

  if (asked !== undefined && named.length === 0) return fail(`NO SKETCH on ${asked} in ${product.name}`);

  const chosen = named.filter((entry) => !isSkipped(entry));

  named
    .filter(isSkipped)
    .forEach(({ sketch, variant }) =>
      console.log(
        `NOTE ${sketch.target} ${variant}: ${rejectionOf(sketch, variant)?.status === 'withdrawn' ? 'withdrawn' : 'rejected'}, not checked`,
      ),
    );

  if (args.flags.has('--fix'))
    new Set(chosen.map((entry) => entry.sketch)).forEach((sketch) =>
      formatSketch({ target, sketch, variants: sketch.variants }),
    );

  let failed = asked === undefined && unreadable.length > 0;
  let typeBroken = false;

  if (asked === undefined)
    leftovers.forEach((folder) => {
      removeSketchDir(folder);
      console.log(`NOTE ${relative(target, folder)}: holds only tsconfig files, removed`);
    });

  if (asked === undefined)
    unreadable.forEach((problem) =>
      console.error(`${problem.rule} ${relative(target, problem.file)}: ${problem.message}`),
    );

  new Set(chosen.map((entry) => entry.sketch)).forEach((sketch) => {
    const changed = changedSinceReadyOf(sketch);

    if (changed.length > 0)
      console.warn(
        `READY-STALE ${sketch.target}: ${changed.join(', ')} changed since sketch ready judged it - run \`et design sketch ready ${sketch.target} --product ${product.name}\` to judge it again`,
      );

    if (product.config.noteLanguage)
      noteLanguageWarningsOf(sketch, product.config.noteLanguage).forEach((warning) => console.warn(warning));

    if (sketch.hold) console.warn(`HELD ${sketch.target}: until ${sketch.hold.until}`);
  });

  const stale = staleBasesOf(context, { product, targets: new Set(chosen.map((entry) => entry.sketch.target)) });

  stale.forEach((problem) => console.error(problem.line));
  failed ||= stale.length > 0;

  const formatByDir = await formatting;

  for (const { sketch, variant, problems, before } of chosen) {
    const typed: TypecheckResult = problems.some((problem) => problem.rule === OPEN_PART_RULE)
      ? { kind: 'ok' }
      : await timedPhase(
          `tsc ${variant}`,
          () =>
            typechecks.get(variantKeyOf(sketch.target, variant)) ??
            typecheckVariantAsync({ target, product, sketch, variant }),
        );

    noteProblemsBefore({ target, sketch, variant, before });

    variantWarningsOf({ target, product, sketch, variant }).forEach((warning) =>
      console.warn(`${sketch.target} ${variant}: ${warning}`),
    );

    const all = [
      ...(await variantGateProblemsOf({
        target,
        config: context.config,
        warm: context.shots,
        product,
        sketch,
        variant,
        problems,
        formatProblems: formatByDir?.get(variantDirOf(sketch, variant)),
      })),
      ...(typed.kind === 'failed' ? [{ rule: 'TYPE-ERROR', file: sketch.dir, message: `\n${typed.output}` }] : []),
      ...(typed.kind === 'unavailable' ? [{ rule: 'NO-TYPE-CHECKER', file: sketch.dir, message: typed.message }] : []),
    ];

    const findings = await variantProblemLinesOf({
      ...context,
      warm: context.shots,
      product,
      sketch,
      variant,
      problems: all,
    });
    const refusals = reportReadyFindings(findings);

    refusals.forEach((line) => console.error(line));
    failed ||= refusals.length > 0;
    typeBroken ||= typed.kind !== 'ok';
  }

  if (failed) console.error(CHECK_FAILED_LINE);

  return checkedShots({ ...context, chosen, failed, typeBroken, stale });
};

const checkedShots = async (
  context: Context & {
    product: ResolvedProduct;
    chosen: { sketch: Sketch; variant: string }[];
    failed: boolean;
    typeBroken: boolean;
    stale: ReturnType<typeof staleBasesOf>;
    shots: WarmDraw;
  },
) => {
  const { target, config, product, chosen, failed, typeBroken, stale, shots } = context;

  if (!failed)
    for (const sketch of new Set(chosen.map((entry) => entry.sketch)))
      (
        await timedPhase('aktuell', () => aktuellPlaceholderWarnings({ target, config, product, sketch, warm: shots }))
      ).forEach((warning) => console.warn(warning));

  const rendered = failed
    ? null
    : await timedPhase('render-check', () =>
        renderedVariantsOf({
          target,
          config,
          product,
          entries: chosen,
          drawn: true,
          warm: context.warm,
          drawOn: context.warm ? undefined : shots,
        }),
      );
  const busy = rendered !== null && 'issues' in rendered ? (rendered.busy ?? []) : [];

  if (rendered !== null && 'issues' in rendered)
    frameBudgetWarningsOf({
      drawn: rendered.drawn,
      targets: [...new Set(chosen.map((entry) => entry.sketch))].map((sketch) => ({
        target: sketch.target,
        part: sketch.targets[0] ?? sketch.target,
      })),
    }).forEach((warning) => console.warn(warning));

  let refused = 0;
  let notReady = false;
  const refuse = (lines: string[]) => {
    lines.forEach((line) => console.warn(`ready will refuse: ${line}`));
    refused += lines.length;
  };

  for (const sketch of new Set(chosen.map((entry) => entry.sketch))) {
    const unloaded = await timedPhase('load', () => unloadedLinesOf({ target, config, product, sketch, warm: shots }));

    const before = refused;

    refuse([
      ...unloaded,
      ...openPointLinesOf({ product, sketch, busy }).added,
      ...[roundNoteRefusalOf(sketch) ?? []].flat(),
      ...[removedAtRestLineOf(sketch) ?? []].flat(),
      ...[unrecordedCasesLineOf({ product, sketch }) ?? []].flat(),
      ...referenceLinesOf({ sketch, productDir: product.dir }),
    ]);

    if (!typeBroken) {
      const renders = await timedPhase('identical', () =>
        sketchRenderLines({ target, config, product, sketch, warm: shots }),
      );

      refuse(
        unloaded.length > 0 ? renders.refusals.filter((line) => !line.includes('was not compared')) : renders.refusals,
      );
      renders.warnings.forEach((warning) => console.warn(warning));
    }

    if (!failed && unloaded.length === 0) {
      const options = { target, config, product, sketch, warm: shots };
      const check = async (phase: string, linesOf: (shots: typeof options) => Promise<ReadyFindingLines>) =>
        refuse(reportReadyFindings(await timedPhase(phase, () => linesOf(options))));

      await check('mark-drift', sampleMarkDriftLines);

      const cases = await timedPhase('cases', () => missingCaseLines(options));

      refuse(reportReadyFindings(cases));
      cases.orders.forEach((order) => console.log(order));
      await check('same-states', sameStateLines);

      const backdrops = await timedPhase('demo-backdrop', () => demoBackdropLinesOf(options));

      refuse(typeof backdrops === 'string' ? [backdrops] : reportReadyFindings(backdrops));
      await check('state-inner', stateInnerLines);
      await check('interaction-round', interactionRoundLines);
      await check('interaction-repeat', interactionRepeatLines);
      (
        await timedPhase('rest-like', () => restLikeStateWarnings({ target, config, product, sketch, warm: shots }))
      ).forEach((warning) => console.warn(warning));
      const { refusals, errors } = await timedPhase('changes-shot', () =>
        variantChangeProblems({ product, sketch, target, config, warm: shots, args: context.args }),
      );
      refuse(refusals);
      errors.forEach((line) => console.error(line));
      notReady ||= errors.length > 0;
    }

    if (!failed && refused === before) {
      const problem = roundNotReadyProblemOf(sketch);

      if (problem !== null) {
        console.error(problem);
        notReady = true;
      }
    }
  }

  const staleSince =
    rendered === null
      ? []
      : staleBasesOf(context, { product, targets: new Set(chosen.map((entry) => entry.sketch.target)) }).filter(
          (problem) => !stale.some((before) => before.line === problem.line),
        );

  staleSince.forEach((problem) => console.error(problem.line));

  const denied = [...new Set(shots.takeDeniedIds?.() ?? [])];

  denied.forEach((id) => console.error(deniedLineOf(id)));

  if (failed || staleSince.length > 0 || denied.length > 0) return 1;

  if (rendered !== null && 'issues' in rendered && (rendered.noVerdict || rendered.issues.length > 0)) return 1;

  if (notReady) return 1;

  console.log(refused > 0 ? `check ok - ready will refuse ${refused} (see above)` : 'ok');

  return 0;
};

const previewed = (context: Context) =>
  withSketch(context, ({ product, sketch }) => {
    const variant = context.args.positional[1];

    if (!variant || !sketch.variants.includes(variant))
      return fail(`${sketch.target} has no variant "${variant ?? ''}" - it has ${sketch.variants.join(', ')}`);

    const preview = mergePreviewOf({ product, sketch, variant });
    const migration = migrationCountsOf(sketch);

    if (context.args.flags.has('--json')) {
      console.log(JSON.stringify(migration.length > 0 ? { ...preview, migration } : preview, null, 2));
    } else {
      migrationCountLinesOf(sketch).forEach((line) => console.log(line));
      console.log(`changes: ${preview.changed.join(', ')}`);

      if (preview.shared.length > 0) console.log(`a shared/ edit reaches: ${preview.shared.join(', ')}`);

      console.log(`shows: ${preview.affected.join(', ') || 'no other element or page'}`);
    }

    return 0;
  });

const picked = (context: Context) =>
  withSketch(context, async ({ product, sketch }) => {
    const { '--variant': picked, '--mandate': mandate, '--preset': width } = context.args.values;
    const author = authorOf(context.args);
    const words = mandate?.trim() ?? '';

    if (context.args.positional.length !== 1 || !picked || !author)
      return fail(
        `usage: sketch pick <layer>/<name> --variant <key> [--preset <name>] [--mandate <the quoted chat text that tells you to pick>] --by <model id> [--product <name>] - ${COMMAND_HELP['pick']}`,
      );
    if (!isModelId(author)) return fail(`--by "${author}" is not a model id: a pick here is the agent's own`);
    if (hasPersonName(words)) return fail(`--mandate ${PERSON_NAME_REFUSAL}`);

    let variant = picked;

    if (width !== undefined) {
      const widths = Object.keys(product.presets);
      const recorded = pickWidth({ sketch, width, widths, variant: picked, origin: originOf(author) });

      if (typeof recorded === 'string') return fail(recorded);

      const verdict = widthPicksVerdictOf(recorded, widths);

      if (verdict.kind === 'open') {
        console.log(
          `picked ${picked} at ${width} for ${sketch.target}; still without a pick: ${verdict.missing.join(', ')}`,
        );

        return 0;
      }
      if (verdict.kind === 'split') return fail(splitWidthPicksProblemOf(sketch.target, verdict.widthsOf));

      variant = verdict.variant;
    }

    const pick = {
      kind: 'pick' as const,
      variant,
      agentPick: true as const,
      ...(words ? { comment: words } : {}),
      ...originOf(author),
    };

    const afterMerge = await embedderCheckAroundMerge({
      target: context.target,
      config: context.config,
      product,
      sketch,
      variant,
    });
    const result = timedPhase('merge', () =>
      mergeAndRecord({
        target: context.target,
        config: context.config,
        product,
        sketch,
        by: author,
        decidedBy: author,
        pick,
      }),
    );

    if (typeof result === 'string') return fail(result);

    await afterMerge();
    console.log(
      `picked and merged ${sketch.target} variant ${result.variant} into ${product.name}: ${result.parts.join(', ')}`,
    );
    await printPortItems({ target: context.target, config: context.config, product, parts: result.parts });
    await recheckAfterMerge({ target: context.target, product });

    return 0;
  });

const mergeArgumentsRefusalOf = ({ sketch, extra, note }: { sketch: Sketch; extra: string[]; note?: string }) => {
  const [variant] = extra;
  const kept = note?.trim() ? ` --note ${JSON.stringify(note.trim())}` : '';

  if (extra.length !== 1 || variant === undefined || !sketch.variants.includes(variant))
    return `sketch merge takes one <layer>/<name>, not also "${extra.join(' ')}" - it merges the variant the user picked`;

  return [
    `sketch merge takes no variant argument ("${variant}"): it merges the variant the user picked in Studio.${kept ? ` Nothing merged, so${kept} was not noted.` : ''} Instead:`,
    `  pick ${variant} yourself (pick merges it and takes no --note): sketch pick ${sketch.target} --variant ${variant} --by <model id>`,
    `  or merge ${variant} as a plan allows, with the note: sketch merge ${sketch.target} --variant ${variant} --allowed-by <plan ref>${kept || ' --note <reason>'} --by <model id>`,
  ].join('\n');
};

const merged = (context: Context) =>
  withSketch(context, ({ product, sketch }) => {
    const { '--note': note, '--variant': flagVariant, '--allowed-by': planRef } = context.args.values;

    const replaceNote = context.args.flags.has('--replace-note');

    if (context.args.positional.length > 1)
      return fail(mergeArgumentsRefusalOf({ sketch, extra: context.args.positional.slice(1), note }));
    if (replaceNote && (note ?? '').trim() === '') return fail('--replace-note needs --note <the new part note>');
    if ((flagVariant === undefined) !== (planRef === undefined))
      return fail(
        '--variant and --allowed-by go together: name the only live variant and the plan that allows the merge',
      );

    const by = authorOf(context.args) ?? undefined;
    const allowed =
      flagVariant !== undefined && planRef !== undefined && standingPickOf(sketch) === undefined
        ? { variant: flagVariant, planRef, editRef: editRefOf({ target: context.target, sketch, planRef }) }
        : undefined;
    if (sketch.decision?.kind === 'pick' && sketch.decision.by && sketch.decision.by !== 'designer')
      console.log(
        `REUSED the pick of variant ${sketch.decision.variant} by ${sketch.decision.by} from ${sketch.decision.decidedAt}, recorded before this merge`,
      );

    const readyBuilderPick =
      by && isModelId(by) && sketch.status === 'ready' && sketch.decision === undefined
        ? sketch.variants.filter((variant) => !rejectionOf(sketch, variant))
        : [];
    const builderPick =
      allowed || standingPickOf(sketch) !== undefined
        ? undefined
        : (builderPickOf(sketch) ?? (readyBuilderPick.length === 1 ? readyBuilderPick[0] : undefined));
    const builder = by ? `builder: ${by}` : 'builder';

    if (builderPick)
      console.log(
        `BUILDER MERGE of variant ${builderPick}: ${sketch.target} is ready and its only live variant, merged by ${by ?? 'the builder'} for the human to review in Studio`,
      );

    const mergeNow = async () => {
      const afterMerge = await embedderCheckAroundMerge({
        target: context.target,
        config: context.config,
        product,
        sketch,
        variant: allowed?.variant ?? standingPickOf(sketch) ?? builderPick,
      });
      const result = timedPhase('merge', () =>
        mergeAndRecord({
          target: context.target,
          config: context.config,
          product,
          sketch,
          note,
          replaceNote,
          by,
          allowed,
          ...(builderPick
            ? {
                pick: { kind: 'pick' as const, variant: builderPick, agentPick: true as const, ...originOf(builder) },
                decidedBy: builder,
              }
            : {}),
        }),
      );

      if (typeof result === 'string') return fail(result);

      await afterMerge();
      console.log(`merged ${sketch.target} variant ${result.variant} into ${product.name}: ${result.parts.join(', ')}`);
      await printPortItems({ target: context.target, config: context.config, product, parts: result.parts });
      await recheckAfterMerge({ target: context.target, product });

      return 0;
    };

    return mergeNow();
  });

const discarded = (context: Context) =>
  withSketch(context, ({ product, sketch }) => {
    const refused = editDiscardRefusalOf(product, sketch);

    if (refused) return fail(refused);

    const asked = discardReasonOf(context.args.values['--reason']);

    if ('refusal' in asked) return fail(asked.refusal);

    const problem = discardSketch({
      target: context.target,
      sketch,
      author: authorOf(context.args) ?? undefined,
      reason: asked.reason,
    });

    if (problem) return fail(problem);

    console.log(`discarded the sketch on ${sketch.target}`);

    return 0;
  });

const verdictOriginOf = (by: SketchVerdictBy, of: SketchVerdictBy | undefined) =>
  of && of !== by ? ` (reason by the ${of})` : '';

/** The verdicts a variant had, oldest first, and whether it is rejected now. */
export const verdictLinesOf = (sketch: Sketch, variant: string) => {
  const history = sketch.rejections?.[variant] ?? [];
  const lines = history.flatMap((rejection) => [
    `  ${rejection.status === 'withdrawn' ? `withdrawn by ${rejection.withdrawnBy ?? 'the agent'}` : `rejected by the ${rejection.by}`} at ${rejection.decidedAt}${verdictOriginOf(rejection.by, rejection.reasonBy)}${rejection.reason ? `: ${rejection.reason}` : ''}`,
    ...(rejection.reopened
      ? [
          `  reopened by the ${rejection.reopened.by} at ${rejection.reopened.decidedAt}${rejection.reopened.reason ? `: ${rejection.reopened.reason}` : ''}`,
        ]
      : []),
  ]);

  return [
    `${sketch.target} variant ${variant}: ${rejectionOf(sketch, variant) ? (rejectionOf(sketch, variant)?.status === 'withdrawn' ? 'withdrawn' : 'rejected') : 'live'}`,
    ...lines,
  ];
};

const judged = (kind: 'reject' | 'reopen') => (context: Context) =>
  withSketch(context, ({ sketch }) => {
    const { positional, values } = context.args;
    const variant = values['--variant'];
    const reason = values['--reason']?.trim() || undefined;
    const author = authorOf(context.args) ?? '';
    const by: SketchVerdictBy = author === 'designer' ? 'designer' : 'agent';

    if (positional.length !== 1 || !variant)
      return fail(`usage: ${SKETCH_USAGE.find((line) => line.startsWith(`sketch ${kind} `))}`);
    if (kind === 'reject' && by !== 'designer')
      return fail('only the designer can reject a variant - redraw it if it looks alike');

    const invalid = verdictByProblemOf(author);

    if (invalid) return fail(invalid);

    const decision: SketchVariantVerdict =
      kind === 'reject' && reason && rejectionOf(sketch, variant)
        ? { kind: 'reason', variant, reason, by }
        : { kind, variant, ...(reason ? { reason } : {}), by };
    const decided = decideSketch({ sketch, decision });

    if (typeof decided === 'string') return fail(decided);

    verdictLinesOf(decided, variant).forEach((line) => console.log(line));

    return 0;
  });

const recommended = (context: Context) =>
  withSketch(context, ({ sketch }) => {
    const variant = context.args.values['--variant'];

    if (context.args.positional.length !== 1 || !variant)
      return fail('usage: sketch recommend <layer>/<name> --variant <key> --by <model id> [--product <name>]');
    if (!sketch.variants.includes(variant))
      return fail(`${sketch.target} has no variant "${variant}" - it has ${sketch.variants.join(', ')}`);
    if (rejectionOf(sketch, variant))
      return fail(`${sketch.target} variant ${variant} is rejected - recommend a live one`);

    writeSketchFile({ ...sketch, recommended: variant }, { base: sketch });
    console.log(
      `${sketch.target} recommends variant ${variant}: a sketch that imports a new part of it draws variant ${variant} until the user picks`,
    );

    return 0;
  });

const subPartsMarked = (context: Context) =>
  withSketch(context, ({ product, sketch }) => {
    const variant = context.args.values['--variant'];
    const [, list, difference] = context.args.positional;
    const of = context.args.values['--not-rebuild-of'];
    const usage = `usage: ${SKETCH_USAGE.find((line) => line.startsWith('sketch sub-part '))}`;

    if (context.args.positional.length !== (of ? 3 : 2) || !list || !variant) return fail(usage);
    if (of && (!/^[a-z0-9-]+:[a-z0-9][a-z0-9-]*$/u.test(of) || !difference?.trim() || list.includes(',')))
      return fail(
        `--not-rebuild-of names one sub-part, the existing part as <holder>:<name> and the difference\n${usage}`,
      );
    if (!sketch.variants.includes(variant))
      return fail(`${sketch.target} has no variant "${variant}" - it has ${sketch.variants.join(', ')}`);

    const keys = [...new Set(list.split(',').map((key) => key.trim()))].filter(Boolean);
    const states = of !== undefined && keys.length === 1 && sketch.targets.includes(keys[0] ?? '');
    const invalid = states ? [] : keys.flatMap((key) => subPartKeyProblemOf({ targets: sketch.targets, key }) ?? []);

    if (invalid.length > 0) return fail(invalid.join('\n'));

    const stated = sketchIntentOf(context.args);

    if (typeof stated === 'string') return fail(stated);

    const adds = !states && !context.args.flags.has('--remove');
    const route = adds
      ? sdkRouteOf({
          product,
          keys,
          ...stated,
          invocation: context.invocation ?? repoInvocation({ root: context.target, subcommand: 'design' }),
          variants: 'a,b,c',
        })
      : { notes: [] };

    if ('refusal' in route) return fail(route.refusal);

    const ownership = adds ? ownershipOf({ ...stated, parts: keys }) : undefined;
    const had = subPartsOf(sketch, variant);
    const subParts = states
      ? had
      : context.args.flags.has('--remove')
        ? had.filter((key) => !keys.includes(key))
        : [...new Set([...had, ...keys])].sort();
    const notRebuilds = [
      ...notRebuildsOf(sketch, variant).filter(
        (entry) =>
          (subParts.includes(entry.part) || sketch.targets.includes(entry.part)) && !(of && keys.includes(entry.part)),
      ),
      ...(of && difference && !context.args.flags.has('--remove')
        ? [{ part: keys[0] ?? '', of, difference: difference.trim() }]
        : []),
    ];
    const info = {
      ...sketch.variantInfo[variant],
      subParts: subParts.length > 0 ? subParts : undefined,
      notRebuilds: notRebuilds.length > 0 ? notRebuilds : undefined,
    };

    const changed = JSON.stringify([had, notRebuildsOf(sketch, variant)]) !== JSON.stringify([subParts, notRebuilds]);
    const { readyContent: _readyContent, mergeHold: _mergeHold, ...unready } = sketch;
    const reopened = changed && sketch.status === 'ready';
    const marked: Sketch = {
      ...(reopened ? { ...unready, status: 'in progress' as const } : sketch),
      variantInfo: { ...sketch.variantInfo, [variant]: info },
      ...(ownership ? { ownership: withOwnership(sketch.ownership, ownership) } : {}),
    };

    writeSketchFile(marked, { base: sketch });
    if (reopened) console.log(`${sketch.target} was ready; its sub-part marks changed - back to in progress`);
    route.notes.forEach((line) => console.log(line));
    console.log(
      subParts.length > 0
        ? `${sketch.target} variant ${variant} marks the sub-parts ${subParts.join(', ')}`
        : `${sketch.target} variant ${variant} marks no sub-part`,
    );
    for (const entry of notRebuilds) console.log(`  ${entry.part} is not ${entry.of}: ${entry.difference}`);

    return 0;
  });

const migrated = (context: Context) =>
  withSketch(context, ({ sketch }) => {
    const [, drawing, ...words] = context.args.positional;

    if (!drawing) return fail(`usage: ${SKETCH_USAGE.find((line) => line.startsWith('sketch migrate '))}`);

    const migration = sortedMigrationOf({ sketch, drawing, words });

    if (typeof migration === 'string') return fail(migration);

    const changed = JSON.stringify(migration) !== JSON.stringify(sketch.migration);
    const { readyContent: _readyContent, mergeHold: _mergeHold, ...unready } = sketch;
    const reopened = changed && sketch.status === 'ready';

    writeSketchFile(
      { ...(reopened ? { ...unready, status: 'in progress' as const } : sketch), migration },
      { base: sketch },
    );
    if (reopened) console.log(`${sketch.target} was ready; its migration list changed - back to in progress`);
    migrationLinesOf({ ...sketch, migration }).forEach((line) => console.log(line));

    return 0;
  });

const referenceRecorded = (context: Context) =>
  withSketch(context, ({ product, sketch }) => {
    const pair = context.args.positional[1];
    const keeps = context.args.values['--keeps'];
    const why = context.args.values['--departs']?.trim();
    const image = pair === undefined ? undefined : referencePairOf({ pair, productDir: product.dir });

    if (typeof image === 'string') return fail(image);
    if (keeps !== undefined && !sketch.variants.includes(keeps))
      return fail(`${sketch.target} has no variant "${keeps}" - it has ${sketch.variants.join(', ')}`);
    if (why === '')
      return fail('--departs needs <what the user asked> - the words that ask to leave the reference look');
    if (image === undefined && keeps === undefined && why === undefined && !sketch.reference)
      return fail(
        `${sketch.target} records no reference look: sketch reference ${sketch.target} <state>=<image> --by <model id>`,
      );

    const round = runningRoundOf(sketch).key;
    const reference =
      image === undefined && keeps === undefined && why === undefined
        ? sketch.reference
        : withReference({
            reference: sketch.reference,
            change: { image, keeps, departs: why === undefined ? undefined : { round, why } },
            by: authorOf(context.args) ?? '',
          });

    if (reference !== sketch.reference) writeSketchFile({ ...sketch, reference }, { base: sketch });
    if (reference && Object.keys(reference.images).length === 0)
      return fail(
        `${sketch.target} names no reference picture yet: sketch reference ${sketch.target} <state>=<image> --by <model id>`,
      );

    console.log(
      `${sketch.target} reference look: ${Object.entries(reference?.images ?? {})
        .map(([state, path]) => `${state}=${path}`)
        .join(
          ', ',
        )}; kept by ${reference?.keeps?.join(', ') || 'no variant'}${reference?.departs?.[round] ? `; round ${round} departs: ${reference.departs[round]}` : ''}`,
    );

    return 0;
  });

const COMMANDS: Record<SketchCommandName, (context: Context) => number | Promise<number>> = {
  new: created,
  cases: casesRecorded,
  reference: referenceRecorded,
  variant: varied,
  round: roundEdited,
  note: noteEdited,
  covers: coversEdited,
  list: listed,
  report: reported,
  ready: readied,
  hold: held,
  release: released,
  check: checked,
  preview: previewed,
  rebase: rebased,
  'rebase-open': rebasedAfterCommit,
  pick: picked,
  merge: merged,
  discard: discarded,
  target: targetAdded,
  reject: judged('reject'),
  reopen: judged('reopen'),
  recommend: recommended,
  'sub-part': subPartsMarked,
  migrate: migrated,
};

/**
 * `et design sketch <command> …` opens, adds variants to, reports on, readies, checks, previews, rebases, picks, merges and
 * discards sketches, and rejects and reopens their variants.
 */

export const designSketch = (options: {
  target: string;
  argv: string[];
  invocation: string;
  warm?: WarmDraw;
  review?: SketchReviewTools;
}) => {
  const { target, argv, invocation, warm, review } = options;
  const [command = '', ...rest] = argv;
  const run = (COMMANDS as Partial<Record<string, (context: Context) => number | Promise<number>>>)[command];
  const usageError = sketchUsageErrorOf(argv, invocation);
  const args = argsOf(rest, flagsOf(command));

  if (usageError || !run || typeof args === 'string') {
    for (const line of usageError ?? []) console.error(line);

    return 2;
  }

  const config = configOf(target);

  if (typeof config === 'string') return fail(config);

  if (RETRIES.has(command)) {
    const named = parseTarget(args.positional[0] ?? '');

    retriedHeldMerges({
      target,
      config,
      author: authorOf(args) ?? undefined,
      except: typeof named === 'string' ? undefined : partKeyOf(named),
    });
  }

  return run({ target, config, args, invocation, warm, review });
};
