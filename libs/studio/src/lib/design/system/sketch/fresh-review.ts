import { partKeyOf, ResolvedProduct } from '../resolve-product';
import { isReviewVerdict, ReviewContext, ReviewFinding, ReviewVerdict, SketchFreshReview } from './fresh-review-record';
import { NOTE_LANGUAGE_NAMES } from './note-language';
import { REVIEWER_PROMPT } from './reviewer-prompt';
import { isEditSketch } from './merged-parts';
import { drawnPartsOf } from './drawn-parts';
import { drawnPartInputsOf } from './part-inputs';
import { openRoundSketchOf, rejectionOf, runningRoundOf, Sketch } from './sketch';

/** One picture the reviewer gets: which part it draws, as which sketch variant (`null`: as merged), its label and how many states. */
export type ReviewShotAsk = {
  label: string;
  part: string;
  sketch: { of: Sketch; variant: string } | null;
  states: number;
  required?: boolean;
};

const VARIANT_STATES = 3;

/** A picture written for the reviewer: its file name in the review folder and what it shows. */
export type ReviewShot = { file: string; label: string };

export type ReviewerRun = { code: number | null; stdout: string; stderr: string; timedOut: boolean };

/** Runs the reviewer in `dir`, which holds only the shots, with `prompt` on stdin; never reads the sketch's source. */
export type ReviewerCommand = (input: {
  dir: string;
  prompt: string;
  schema: string;
  model: string;
  timeoutMs: number;
}) => Promise<ReviewerRun>;

export const REVIEWER_MODEL = 'opus';

export const REVIEW_TIMEOUT_MS = 10 * 60_000;

const CONTEXT_SHOTS = 8;

const LAYER_ORDER = ['pages', 'elements', 'components'];

const FINDING_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['text', 'inMerged'],
  properties: { text: { type: 'string' }, inMerged: { type: 'boolean' } },
};

export const REVIEW_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  required: ['elements', 'fits', 'fit', 'differs', 'trivial', 'otherLanguage', 'mixed', 'empty'],
  properties: {
    elements: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['variant', 'element', 'job', 'follows', 'imitates', 'inMerged'],
        properties: {
          variant: { type: 'string' },
          element: { type: 'string' },
          job: { type: 'string' },
          follows: { type: ['string', 'null'] },
          imitates: { type: ['string', 'null'] },
          inMerged: { type: 'boolean' },
        },
      },
    },
    fits: { type: 'boolean' },
    fit: { type: 'string' },
    differs: { type: 'string' },
    trivial: { type: 'boolean' },
    otherLanguage: { type: 'array', items: FINDING_SCHEMA },
    mixed: { type: 'array', items: FINDING_SCHEMA },
    empty: { type: 'boolean' },
  },
});

/** A sketch `sketch ready` hands to a fresh reviewer: every sketch but the direct edit of a merged part. */
export const reviewsSketch = (sketch: Pick<Sketch, 'target' | 'layer' | 'name'>) => !isEditSketch(sketch);

const liveVariantsOf = (sketch: Sketch) =>
  openRoundSketchOf(sketch).variants.filter((variant) => !rejectionOf(sketch, variant));

/** One shot ask per target of each live variant of the running round. */
export const variantShotAsksOf = (sketch: Sketch): ReviewShotAsk[] =>
  liveVariantsOf(sketch).flatMap((variant) =>
    sketch.targets.map((part) => ({
      label: `variant ${variant}${sketch.targets.length > 1 ? ` ${part}` : ''}`,
      part,
      sketch: { of: sketch, variant },
      states: VARIANT_STATES,
      required: true,
    })),
  );

/** The sketch's targets the product already has merged: the sketch changes them, so the reviewer sees them before. */
export const mergedTargetsOf = ({ product, sketch }: { product: ResolvedProduct; sketch: Sketch }) =>
  sketch.targets.filter((target) => product.parts.some((part) => partKeyOf(part) === target));

const shownVariantOf = (sketch: Sketch) => {
  const live = liveVariantsOf(sketch);

  return sketch.recommended && live.includes(sketch.recommended) ? sketch.recommended : (live[0] ?? null);
};

/**
 * The screens the reviewer sees beside the variants: the product's own merged pages, elements and components, else
 * its other open sketches and its own foundations, else none - the brief alone.
 */
export const reviewContextOf = (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  openSketches: Sketch[];
}): { context: ReviewContext; asks: ReviewShotAsk[] } => {
  const { product, sketch } = options;
  const own = product.parts.filter((part) => part.origin !== 'base' && !sketch.targets.includes(partKeyOf(part)));
  const merged = LAYER_ORDER.flatMap((layer) => own.filter((part) => part.layer === layer)).slice(0, CONTEXT_SHOTS);
  const before = mergedTargetsOf({ product, sketch }).map((part) => ({
    label: `merged ${part}, before this sketch`,
    part,
    sketch: null,
    states: VARIANT_STATES,
  }));

  if (merged.length > 0 || before.length > 0)
    return {
      context: 'parts',
      asks: [
        ...before,
        ...merged.map((part) => ({
          label: `merged ${partKeyOf(part)}`,
          part: partKeyOf(part),
          sketch: null,
          states: 1,
        })),
      ],
    };

  const sketches = options.openSketches.flatMap((open) => {
    const variant = open.target === sketch.target ? null : shownVariantOf(open);

    return variant
      ? [
          {
            label: `open sketch ${open.target} variant ${variant}`,
            part: open.targets[0] ?? open.target,
            sketch: { of: open, variant },
            states: 1,
          },
        ]
      : [];
  });
  const foundations = own
    .filter((part) => part.layer === 'foundations')
    .map((part) => ({ label: `foundation ${partKeyOf(part)}`, part: partKeyOf(part), sketch: null, states: 1 }));
  const asks = [...sketches, ...foundations].slice(0, CONTEXT_SHOTS);

  return asks.length > 0 ? { context: 'sketches', asks } : { context: 'brief', asks: [] };
};

/** The reviewer's prompt: the fixed instructions, the task brief, the parts the product has, and the shot files. */
export const reviewPromptOf = (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  context: ReviewContext;
  shots: ReviewShot[];
}) => {
  const { product, sketch, context, shots } = options;
  const round = runningRoundOf(sketch);
  const parts = [...new Set([...product.parts.map(partKeyOf), ...sketch.targets])].sort();

  return [
    REVIEWER_PROMPT,
    '',
    '## Task brief',
    '',
    `Product: ${product.name}`,
    ...(product.config.noteLanguage ? [`UI language: ${NOTE_LANGUAGE_NAMES[product.config.noteLanguage]}`] : []),
    `Sketch target: ${sketch.targets.join(', ')}`,
    `Variants: ${liveVariantsOf(sketch).join(', ')}`,
    `Round: ${round.title}`,
    ...(round.note ? [`Brief: ${round.note}`] : []),
    ...(sketch.cases && sketch.cases.length > 0 ? [`Cases: ${sketch.cases.join(', ')}`] : []),
    '',
    '## Parts the product has',
    '',
    ...parts.map((part) => `- ${part}`),
    '',
    '## Shots',
    '',
    context === 'brief'
      ? 'The product has no other screens yet: judge the variants against the brief alone and answer fits: true.'
      : `Context shots are ${context === 'parts' ? "the product's merged parts" : "the product's open sketches and foundations"}.`,
    ...(mergedTargetsOf({ product, sketch }).length > 0
      ? [
          'This sketch changes a merged part. The shots labelled "before this sketch" show that part as merged now.',
          'Set inMerged: true on an element or finding that already shows the same way in those before shots.',
        ]
      : ['There are no before shots: set every inMerged to false.']),
    '',
    ...shots.map((shot) => `- ${shot.file}: ${shot.label}`),
  ].join('\n');
};

/** The reviewer's verdict from its `claude -p --output-format json` output, or why it is not one. */
export const parsedReviewOf = (stdout: string): ReviewVerdict | string => {
  let outer: unknown;

  try {
    outer = JSON.parse(stdout);
  } catch {
    return `the reviewer printed no JSON: ${stdout.trim().slice(0, 200) || '(nothing)'}`;
  }

  if (typeof outer !== 'object' || outer === null) return 'the reviewer printed no JSON object';

  const result = outer as Record<string, unknown>;
  const text = result['result'];

  if (result['is_error'] === true) return `the reviewer failed: ${String(text ?? '').slice(0, 200)}`;

  let verdict: unknown = result['structured_output'];

  if (verdict === undefined && typeof text === 'string') {
    try {
      verdict = JSON.parse(text);
    } catch {
      return `the reviewer answered no verdict JSON: ${text.trim().slice(0, 200)}`;
    }
  }

  if (!isReviewVerdict(verdict)) return 'the reviewer answered a verdict that does not match its schema';
  if (verdict.elements.length === 0) return 'the reviewer named no visible element';

  return verdict;
};

const unnamed = (text: string) => text.trim() === '' || /^(?:none|n\/a|-|no job)$/iu.test(text.trim());

/**
 * Why ready refuses on the verdict: elements without a job, parts the product lacks or imitates, a misfit, mixed
 * languages, one role drawn in different ways, a mostly empty frame, trivially differing variants.
 */
export const reviewRefusalsOf = (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  context: ReviewContext;
  verdict: ReviewVerdict;
}): { refusals: string[]; warnings: string[]; alike: string[] } => {
  const { product, sketch, context, verdict } = options;
  const live = liveVariantsOf(sketch);
  const known = new Set([...product.parts.map(partKeyOf), ...sketch.targets]);
  const changes = mergedTargetsOf({ product, sketch }).length > 0;
  const refusals: string[] = [];
  const warnings: string[] = [];
  const drawnByVariant = new Map<string, Set<string>>();
  const drawnParts = (variant: string) => {
    if (!drawnByVariant.has(variant)) drawnByVariant.set(variant, drawnPartsOf(sketch, variant));

    return drawnByVariant.get(variant) as Set<string>;
  };
  const inputsByVariant = new Map<string, Set<string>>();
  const partInputs = (variant: string) => {
    if (!inputsByVariant.has(variant)) inputsByVariant.set(variant, drawnPartInputsOf({ product, sketch, variant }));

    return inputsByVariant.get(variant) as Set<string>;
  };
  const isPartInput = (text: string) => live.some((variant) => partInputs(variant).has(text.trim().toLowerCase()));
  const found = (inMerged: boolean | undefined, line: string) =>
    (changes && inMerged === true ? warnings : refusals).push(line);
  const findingsOf = (findings: ReviewFinding[] | undefined, inMerged: boolean) =>
    (findings ?? [])
      .map((finding) => (typeof finding === 'string' ? { text: finding, inMerged: false } : finding))
      .filter((finding) => (changes && finding.inMerged) === inMerged)
      .map((finding) => finding.text);

  for (const element of verdict.elements) {
    const where = `${sketch.target} variant ${element.variant}: ${element.element}`;

    if (!live.includes(element.variant)) refusals.push(`${where} is in a variant the sketch does not draw`);
    if (unnamed(element.job)) found(element.inMerged, `${where} has no job - drop it or give it one`);
    if (element.follows !== null && !unnamed(element.follows) && !known.has(element.follows.trim()))
      found(
        element.inMerged,
        `${where} follows ${element.follows}, a part ${product.name} lacks - draw from its parts`,
      );
    if (element.imitates && !unnamed(element.imitates) && !drawnParts(element.variant).has(element.imitates.trim()))
      found(element.inMerged, `${where} imitates ${element.imitates.trim()} - draw it as that part`);
  }

  if (context !== 'brief' && !verdict.fits)
    refusals.push(`${sketch.target} does not fit next to the existing screens: ${verdict.fit}`);
  for (const inMerged of [false, true]) {
    const texts = findingsOf(verdict.otherLanguage, inMerged).filter((text) => !isPartInput(text));

    if (texts.length > 0)
      (inMerged ? warnings : refusals).push(
        `${sketch.target} mixes languages: ${texts.map((text) => `"${text}"`).join(', ')} - write every text in the product's language`,
      );
    for (const group of findingsOf(verdict.mixed, inMerged))
      (inMerged ? warnings : refusals).push(`${sketch.target} draws one role in different ways: ${group}`);
  }
  if (verdict.empty)
    refusals.push(`${sketch.target} leaves most of a frame empty - let the content use the space or shrink the frame`);

  const alike =
    live.length > 1 && verdict.trivial ? [`${sketch.target} variants differ only trivially: ${verdict.differs}`] : [];

  return { refusals, warnings, alike };
};

/** Runs the reviewer once on the written shots; a failure, a timeout or an unparsable answer is a refusal. */
export const freshReviewOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  by: string | null;
  context: ReviewContext;
  dir: string;
  shots: ReviewShot[];
  command: ReviewerCommand;
  timeoutMs?: number;
}): Promise<{ review: SketchFreshReview; alike: string[] }> => {
  const { product, sketch, by, context, dir, shots, command } = options;
  const recorded = (
    verdict: ReviewVerdict | null,
    { refusals, warnings = [] }: { refusals: string[]; warnings?: string[] },
  ): SketchFreshReview => ({
    by,
    reviewer: REVIEWER_MODEL,
    context,
    verdict,
    refusals,
    ...(warnings.length > 0 ? { warnings } : {}),
    at: new Date().toISOString(),
  });
  const failed = (reason: string) => ({
    review: recorded(null, { refusals: [`${sketch.target} was not reviewed: ${reason}`] }),
    alike: [],
  });
  let run: ReviewerRun;

  try {
    run = await command({
      dir,
      prompt: reviewPromptOf({ product, sketch, context, shots }),
      schema: REVIEW_SCHEMA,
      model: REVIEWER_MODEL,
      timeoutMs: options.timeoutMs ?? REVIEW_TIMEOUT_MS,
    });
  } catch (error) {
    return failed(`the reviewer did not start (${error instanceof Error ? error.message : String(error)})`);
  }

  if (run.timedOut)
    return failed(`the reviewer timed out after ${Math.round((options.timeoutMs ?? REVIEW_TIMEOUT_MS) / 1000)}s`);
  if (run.code !== 0)
    return failed(
      `the reviewer exited with ${run.code ?? 'a signal'}: ${(run.stderr || run.stdout).trim().slice(0, 200)}`,
    );

  const verdict = parsedReviewOf(run.stdout);

  if (typeof verdict === 'string') return failed(verdict);

  const { refusals, warnings, alike } = reviewRefusalsOf({ product, sketch, context, verdict });

  return { review: recorded(verdict, { refusals: [...refusals, ...alike], warnings }), alike };
};
