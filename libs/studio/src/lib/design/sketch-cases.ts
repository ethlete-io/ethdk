import { existsSync, readFileSync, rmSync } from 'fs';
import { resolve } from 'path';
import { couldNotRenderText } from './failure-line';
import { DesignConfig } from './design-config';
import { partKeyOf, ResolvedProduct } from './system/resolve-product';
import { isEditSketch } from './system/sketch/merged-parts';
import { overlaySketch } from './system/sketch/overlay';
import { ReadyFinding, ReadyFindingLines, readyFindingLinesOf } from './system/sketch/ready-findings';
import { rejectionOf, Sketch, SketchNotCase, writeSketchFile } from './system/sketch/sketch';
import {
  readSourceFiles,
  readSourceNotes,
  SourceFile,
  sourceLabelsOf,
  sourcePathOf,
  sourceStatesOf,
} from './source-labels';
import { SketchPartLoader } from './system/sketch/unchanged-states';
import { freshTargetsOf } from './system/sketch/interaction-round';
import { INTERACTIONS } from './force-interactions';
import { productModuleIdOf } from './system/system-modules';
import { loadingOn, WarmDraw } from './warm-draw';

const LEGACY_CASES_FILE = 'cases.json';

const CASE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

type LoadedPart = { states?: unknown; interactions?: unknown; widths?: unknown; controls?: unknown; render?: unknown };

const CASE_OF_INPUT: Record<string, string> = { pointer: 'hover', keyboard: 'focus' };

const INTERACTION_CASES = new Set<string>([...INTERACTIONS, ...Object.values(CASE_OF_INPUT)]);

export type CaseLines = ReadyFindingLines & { orders: string[] };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** The cases of a `--cases` comma list, or why it is no list of state names. */
export const casesOf = (value: string): string[] | string => {
  const cases = [...new Set(value.split(',').map((entry) => entry.trim()))].filter((entry) => entry !== '');
  const wrong = cases.filter((entry) => !CASE.test(entry));

  if (cases.length === 0) return '--cases needs a comma list of state names, e.g. --cases mobile,hover,long-title';
  if (wrong.length > 0)
    return `--cases takes state names in kebab case (or a width in px): ${wrong.join(', ')} is none - name the state after the case, e.g. long-title`;

  return cases;
};

/** The cases of the source design the sketch must draw a state for, from `sketch.json` or a sketch's older `cases.json`. */
export const readCases = (sketch: Pick<Sketch, 'dir' | 'cases'>): string[] => {
  if (sketch.cases !== undefined) return sketch.cases;

  const file = resolve(sketch.dir, LEGACY_CASES_FILE);

  if (!existsSync(file)) return [];

  const parsed = JSON.parse(readFileSync(file, 'utf8')) as { cases?: unknown };

  return Array.isArray(parsed.cases) ? parsed.cases.filter((entry): entry is string => typeof entry === 'string') : [];
};

/** Adds `cases` to the recorded ones in `sketch.json` and returns the sketch; no command removes a recorded case. */
export const addCases = (sketch: Sketch, cases: string[]): Sketch => {
  const edited: Sketch = { ...sketch, cases: [...new Set([...readCases(sketch), ...cases])] };

  writeSketchFile(edited, { base: sketch });
  rmSync(resolve(sketch.dir, LEGACY_CASES_FILE), { force: true });

  return edited;
};

/**
 * Why `sketch check` and `sketch ready` refuse a sketch of a product drawn from a source design (config `source`)
 * that records no cases, or null; an edit sketch is exempt.
 */
export const unrecordedCasesLineOf = (options: { product: ResolvedProduct; sketch: Sketch }): string | null => {
  const { product, sketch } = options;
  const source = product.config.source;

  if (!source || isEditSketch(sketch) || readCases(sketch).length > 0) return null;

  return (
    `${sketch.target} records no cases of the source design ${source}: run ` +
    `sketch cases ${sketch.target} <state,state> --product ${product.name} --by <model id> with every case it shows ` +
    `of this part (phone and desktop width, hover, focus, the longest text, each badge) - ready refuses until they are recorded`
  );
};

const controlCasesOf = (part: LoadedPart) =>
  (isRecord(part.controls) ? Object.values(part.controls) : [])
    .flatMap((control) => (isRecord(control) && Array.isArray(control['input']) ? control['input'] : []))
    .flatMap((input) => (typeof input === 'string' && CASE_OF_INPUT[input] ? [CASE_OF_INPUT[input]] : []));

const coversCase = ({ part, presets }: { part: LoadedPart; presets: string[] | null }, entry: string) => {
  const states = isRecord(part.states) ? Object.keys(part.states) : [];

  return (
    states.some((state) => state === entry || state.startsWith(`${entry}-`) || state.endsWith(`-${entry}`)) ||
    (Array.isArray(part.interactions) && part.interactions.includes(entry)) ||
    (Array.isArray(part.widths) && part.widths.some((width) => String(width) === entry)) ||
    (presets ?? []).includes(entry)
  );
};

const DEFERRING =
  /\b(later|next (round|step|version|iteration)|future|follow[- ]?up|for now|not yet|todo|tbd|sp(ä|ae)ter|n(ä|ae)chste[nrs]? (runde|schritt|version)|folgt|kommt noch|vorerst|erstmal|noch nicht|irgendwann|eventually|(round|runde) ?\d+|r\d+)\b/iu;

/** Why `reason` cannot dismiss a source label: empty, or it defers the label instead of saying why the product does not show it. */
export const notCaseReasonProblemOf = (reason: string | undefined): string | null => {
  const text = reason?.trim() ?? '';

  if (text === '') return '--not needs --reason <why the product does not show this label>';
  if (DEFERRING.test(text))
    return `--reason "${text}" defers the label: a source label never waits for a later round - draw it, or say why the product does not show it`;

  return null;
};

/** Records `value` as a source label the product does not show, with why and who; replaces an earlier dismissal of it. */
export const dismissCase = (
  sketch: Sketch,
  dismissal: Omit<SketchNotCase, 'at'> & { at?: string },
): Sketch | string => {
  const problem = notCaseReasonProblemOf(dismissal.reason);

  if (problem) return problem;

  const value = dismissal.value.trim();
  const entry = {
    value,
    reason: dismissal.reason.trim(),
    by: dismissal.by,
    at: dismissal.at ?? new Date().toISOString(),
  };
  const kept = (sketch.notCases ?? []).filter((dismissed) => dismissed.value.toLowerCase() !== value.toLowerCase());
  const edited: Sketch = { ...sketch, notCases: [...kept, entry] };

  writeSketchFile(edited, { base: sketch });

  return edited;
};

const textsOfMarkup = (markup: string) =>
  markup
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/giu, '<>')
    .split(/<[^>]*>/u)
    .map((text) =>
      text
        .replace(/&nbsp;/gu, ' ')
        .replace(/&amp;/gu, '&')
        .replace(/\s+/gu, ' ')
        .trim()
        .toLowerCase(),
    )
    .filter(Boolean);

/** The text nodes every state of `part` draws, or null when the part has no `render` that writes markup. */
const drawnTextsOf = async (part: LoadedPart): Promise<string[] | null> => {
  if (typeof part.render !== 'function' || !isRecord(part.states)) return null;

  const render = part.render as (props: unknown) => unknown;
  const texts: string[] = [];
  let drew = false;

  for (const props of Object.values(part.states)) {
    const drawn = await Promise.resolve()
      .then(() => render(props))
      .catch(() => null);
    const body = isRecord(drawn) ? drawn['body'] : drawn;

    if (typeof body !== 'string') continue;

    drew = true;
    texts.push(...textsOfMarkup(body));
  }

  return drew ? texts : null;
};

const drawsLabel = (texts: string[], label: string) => texts.includes(label.replace(/\s+/gu, ' ').trim().toLowerCase());

const switchedOf = (states: Record<string, unknown>[]) =>
  [...new Set(states.flatMap((state) => Object.keys(state).filter((key) => state[key] === true)))].filter((key) =>
    states.some((state) => !(key in state)),
  );

/**
 * What breaks the base case of a part: its first state switches on a boolean prop that another state leaves out. A prop
 * another state sets to `false` is on by default and stays allowed.
 */
const baseCaseProblemOf = (part: LoadedPart) => {
  const states = isRecord(part.states)
    ? Object.entries(part.states).flatMap(([name, props]) => (isRecord(props) ? [{ name, props }] : []))
    : [];
  const [base] = states;
  const on = base
    ? switchedOf(states.map(({ props }) => props)).filter((condition) => base.props[condition] === true)
    : [];

  return base && on.length > 0
    ? {
        line:
          `the base case (first state) switches on ${on.join(', ')} - every conditional prop is off in the base case, ` +
          'draw it in a state of its own',
        states: [
          base.name,
          ...states.filter(({ props }) => on.some((condition) => !(condition in props))).map(({ name }) => name),
        ],
      }
    : null;
};

/**
 * One line per live variant that draws no state for a recorded case of the source design. A target covers a case
 * with a state named after it (alone, or as the first or last word, `hover` in `danger-hover`), an interaction, a
 * width or, on a page, a preset of that name. A control the part declares adds `hover` for pointer and `focus` for
 * keyboard input to the recorded cases. Each source label in `labels` (see `sourceLabelsOf`) that no state of the
 * variant writes as a text of its own (a badge `4K`, not `2 Staffeln · 4K`), and that `sketch cases --not` did not
 * dismiss, is missing too. A variant whose target fails to load is left to the load check. A variant of the first round of a new part draws only rest: an interaction case
 * (hover, focus, ...) is no refusal there, and while the sketch is in that round an order for round 2.
 */
const caseFindingsOf = async (options: {
  product: ResolvedProduct;
  sketch: Sketch;
  load: SketchPartLoader;
  labels?: string[];
  states?: string[];
}): Promise<{ findings: ReadyFinding[]; orders: string[] }> => {
  const { product, sketch, load } = options;
  const dismissed = new Set((sketch.notCases ?? []).map((entry) => entry.value.toLowerCase()));
  const cases = [
    ...new Set([
      ...readCases(sketch),
      ...(options.states ?? []).filter((state) => !dismissed.has(state.toLowerCase())),
    ]),
  ];
  const labels = (options.labels ?? []).filter((label) => !dismissed.has(label.toLowerCase()));
  const firstRound = sketch.rounds[0]?.key;
  const restRoundOf = (variant: string) =>
    freshTargetsOf({ product, sketch }).length > 0 && sketch.variantInfo[variant]?.round === firstRound;
  const findings: ReadyFinding[] = [];
  const ordered = new Set<string>();

  for (const variant of sketch.variants.filter((entry) => !rejectionOf(sketch, entry))) {
    const parts: { part: LoadedPart; target: string; presets: string[] | null }[] = [];

    for (const target of sketch.targets) {
      const drawn = overlaySketch({ product, sketch, variant }).parts.find((part) => partKeyOf(part) === target);
      const loaded = drawn
        ? (
            (await load({
              file: drawn.file,
              product: product.name,
              sketch: { target: sketch.target, variant },
            }).catch(() => null)) as { default?: unknown } | null
          )?.default
        : undefined;

      if (isRecord(loaded))
        parts.push({ part: loaded, target, presets: drawn?.layer === 'pages' ? Object.keys(product.presets) : null });
    }

    if (parts.length === 0) continue;

    for (const { part, target } of parts) {
      const problem = baseCaseProblemOf(part);

      if (problem)
        findings.push({
          line: `${sketch.target} ${variant}: ${problem.line}`,
          scope: { part: target, variants: [variant], states: problem.states },
        });
    }

    if (cases.length === 0 && labels.length === 0) continue;

    const shown = [
      ...new Set([
        ...cases,
        ...parts.flatMap(({ part }) => controlCasesOf(part)).filter((entry) => !dismissed.has(entry.toLowerCase())),
      ]),
    ];
    const deferred = restRoundOf(variant) ? shown.filter((entry) => INTERACTION_CASES.has(entry)) : [];
    const required = shown.filter((entry) => !deferred.includes(entry));

    deferred.forEach((entry) => ordered.add(entry));

    const missing = required.filter((entry) => !parts.some((drawn) => coversCase(drawn, entry)));

    if (missing.length > 0)
      findings.push({
        line:
          `${sketch.target} ${variant}: no state draws ${missing.join(', ')}, which the source design shows - ` +
          'draw a state named after each case; a case never waits for a later round',
      });

    const texts = labels.length > 0 ? await Promise.all(parts.map(({ part }) => drawnTextsOf(part))) : [];
    const drew = texts.some((text) => text !== null);
    const drawn = texts.flatMap((text) => text ?? []);
    const unshown = drew ? labels.filter((label) => !drawsLabel(drawn, label)) : [];

    if (unshown.length > 0)
      findings.push({
        line:
          `${sketch.target} ${variant}: no state shows the label ${unshown.join(', ')}, which the source design shows ` +
          `in this part - draw a state with each, or dismiss one the product does not show: sketch cases ` +
          `${sketch.target} --not <label> --reason <why the product does not show it> --by <model id>`,
      });
  }

  const orders =
    ordered.size === 0 || sketch.rounds.length > 1
      ? []
      : [
          `ROUND-2-ORDER ${sketch.target}: ${[...ordered].join(', ')} of the source design wait for round 2 - the ` +
            `first round of a new part draws only rest; once the user picks a base variant, open round 2 from it with ` +
            `\`sketch variant ${sketch.target} <key> --from <picked> --round <title> --note <why>\` and draw them there`,
        ];

  return { findings, orders };
};

export const caseLinesOf = async (options: Parameters<typeof caseFindingsOf>[0]) => {
  const { findings, orders } = await caseFindingsOf(options);

  return { ...(await readyFindingLinesOf({ ...options, findings })), orders };
};

export const missingCaseLinesOf = async (options: Parameters<typeof caseLinesOf>[0]): Promise<string[]> =>
  (await caseLinesOf(options)).refusals;

const sourceFiles = new Map<string, SourceFile[]>();
const sourceNotes = new Map<string, SourceFile[]>();

const sourceOf = (options: {
  target: string;
  product: ResolvedProduct;
  sketch: Sketch;
}): { files: SourceFile[]; notes: SourceFile[]; name: string } | null => {
  const source = options.product.config.source;

  if (!source || isEditSketch(options.sketch)) return null;

  const path = sourcePathOf(source, options.target);
  const files = sourceFiles.get(path) ?? readSourceFiles(path);
  const notes = sourceNotes.get(path) ?? readSourceNotes(path);

  sourceFiles.set(path, files);
  sourceNotes.set(path, notes);

  return { files, notes, name: options.sketch.target.split('/').pop() ?? '' };
};

/** The source labels of the sketch's target on a product with a `source`; an edit sketch and a product without one have none. */
const sourceLabelsForSketch = (options: { target: string; product: ResolvedProduct; sketch: Sketch }): string[] => {
  const source = sourceOf(options);

  return source ? sourceLabelsOf(source) : [];
};

/** The states the source styles for the sketch's target (see `sourceStatesOf`), none on an edit sketch or without a `source`. */
const sourceStatesForSketch = (options: { target: string; product: ResolvedProduct; sketch: Sketch }): string[] => {
  const source = sourceOf(options);

  return source ? sourceStatesOf({ ...source, layoutPart: options.sketch.target.startsWith('elements/') }) : [];
};

/** Loads each target of each live variant on a render server; see `caseLinesOf`. */
export const missingCaseLines = async (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  sketch: Sketch;
  warm?: WarmDraw;
}): Promise<CaseLines> => {
  const labels = sourceLabelsForSketch(options);
  const states = sourceStatesForSketch(options);

  try {
    return await loadingOn(options, (server) =>
      caseLinesOf({
        product: options.product,
        sketch: options.sketch,
        labels,
        states,
        load: ({ file, product, sketch }) => server.ssrLoadModule(productModuleIdOf({ file, product, sketch })),
      }),
    );
  } catch (error) {
    return {
      refusals: [couldNotRenderText(options.sketch.target, error instanceof Error ? error.message : String(error))],
      orders: [],
      warnings: [],
    };
  }
};
