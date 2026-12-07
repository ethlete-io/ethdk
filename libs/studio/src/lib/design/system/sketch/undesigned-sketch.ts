import { existsSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { basename, resolve } from 'path';
import { isDeepStrictEqual } from 'util';
import { loadTypeScript, ts } from '../../lazy-typescript';
import { chromiumOf } from '../../browser';
import { DesignConfig, readConfig } from '../../design-config';
import { loadingOn } from '../../warm-draw';
import { STATE_UNDESIGNED_RULE } from '../build-ready-contract';
import { listComments } from '../comments/comment';
import { inputInitialsOf } from '../dropped-props';
import { withHarnessUrl } from '../harness-server';
import { compareFrameOf, harnessShotOf } from '../harness-shot';
import { harnessUrlOf } from '../part-compare';
import { LiveError } from '../live-compare';
import { liveBuiltShotOf } from '../live-built-shot';
import { Problem } from '../problem';
import { withProductLock } from '../product-lock';
import { partKeyOf, ResolvedPart, ResolvedProduct } from '../resolve-product';
import { productModuleIdOf } from '../system-modules';
import { angularCompilerOf, componentTemplateOf, missingStateOf, undesignedBranchesOf } from '../undesigned-branches';
import { journaled } from '../write-journal';
import { discardSketch } from './discard-sketch';
import { builtPictureModuleOf, linkedComponentOf, widthsOf } from './part-definition';
import {
  changedSinceReadyOf,
  createSketch,
  listSketches,
  markSketchReady,
  readSketch,
  readSketchReport,
  rejectionOf,
  SKETCH_FILE,
  Sketch,
  variantDirOf,
  writeSketchFile,
} from './sketch';

export const BUILT_VARIANT = 'built';

const MISSING_ROUND = 'Fehlender Zustand';
const BUILT_NOTE = 'der Stand, den der Entwickler gebaut hat (Bild der App)';
const missingNoteOf = (branch: string) =>
  `Die App zeigt ${branch}, das Design zeichnet es nicht - übernimm den gebauten Stand oder zeichne eine Variante dazu`;

/**
 * The variant the builder merges as its own pick: `built`, on a ready sketch the check opened for an undesigned app
 * branch, while nobody picked and `built` is its only live variant. A sketch a person started never has one.
 */
export const builderPickOf = (sketch: Sketch) =>
  sketch.status === 'ready' &&
  sketch.decision === undefined &&
  (sketch.undesigned?.length ?? 0) > 0 &&
  sketch.variants.filter((variant) => !rejectionOf(sketch, variant)).join() === BUILT_VARIANT
    ? BUILT_VARIANT
    : undefined;

type Missing = NonNullable<Problem['missing']>;

/** Shoots the app component of `part` in the product's harness with `props`: the developer's build of `state`. */
export type ShootBuilt = (options: {
  target: string;
  product: ResolvedProduct;
  part: string;
  state: string;
  props: Record<string, unknown>;
  branch?: string;
}) => Promise<Buffer | string | BuiltShot>;

type BuiltShot = { picture: Buffer; props: Record<string, unknown> };

const DEFAULT_EXPORT = 'export default definePart';

const partOfProblem = (product: ResolvedProduct, problem: Problem) =>
  product.parts.find(
    (part) => part.file === problem.file || problem.file.endsWith(`/${partKeyOf(part)}/${basename(part.file)}`),
  );

const openSketchesOf = (product: ResolvedProduct) =>
  listSketches({ productDir: product.dir, product: product.name }).filter(
    (sketch): sketch is Sketch => typeof sketch !== 'string' && sketch.decision === undefined,
  );

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const UNKNOWN_DEFAULT = Symbol('unknown input default');

const inputDefaultOf = (initial: ts.Expression | null | undefined): unknown => {
  if (initial === undefined) return undefined;
  if (initial === null) return UNKNOWN_DEFAULT;
  if (loadTypeScript().isStringLiteralLike(initial)) return initial.text;
  if (loadTypeScript().isNumericLiteral(initial)) return Number(initial.text);
  if (initial.kind === loadTypeScript().SyntaxKind.TrueKeyword) return true;
  if (initial.kind === loadTypeScript().SyntaxKind.FalseKeyword) return false;
  if (initial.kind === loadTypeScript().SyntaxKind.NullKeyword) return null;
  if (loadTypeScript().isIdentifier(initial) && initial.text === 'undefined') return undefined;
  if (loadTypeScript().isArrayLiteralExpression(initial) && initial.elements.length === 0) return [];

  return UNKNOWN_DEFAULT;
};

type BranchScan = { target: string; config: DesignConfig; product: ResolvedProduct };

const branchCoveredOf = async (options: BranchScan & { part: ResolvedPart; branch: string }) => {
  const { target, config, product, part, branch } = options;
  if (!existsSync(part.file)) return null;

  const design = readFileSync(part.file, 'utf8');
  const linked = linkedComponentOf(design);
  const component = linked === null ? null : resolve(target, linked);

  if (component === null || !existsSync(component)) return null;

  const compiler = await angularCompilerOf();
  if (compiler === null || !existsSync(component)) return null;

  const source = readFileSync(component, 'utf8');
  const template = componentTemplateOf(component);

  if (template === null) return null;

  const inputs = inputInitialsOf(source);
  const defaults = new Map([...inputs.values()].map(({ input, initial }) => [input, inputDefaultOf(initial)]));

  const covered = await loadingOn({ target, config }, async (server) => {
    const module = (await server
      .ssrLoadModule(productModuleIdOf({ file: part.file, product: product.name }))
      .catch(() => null)) as { default?: { states?: unknown } } | null;
    const states = module?.default?.states;

    if (!isRecord(states) || undesignedBranchesOf({ compiler, template, inputs, states }).includes(branch))
      return false;

    return Object.values(states)
      .filter(isRecord)
      .some((state) => {
        const solved = missingStateOf({ compiler, template, inputs, states: { state }, branch });

        return (
          solved !== null &&
          Object.entries(solved.props).every(([input, value]) =>
            isDeepStrictEqual(
              value,
              Object.prototype.hasOwnProperty.call(state, input) ? state[input] : defaults.get(input),
            ),
          )
        );
      });
  });

  if (!covered) return null;

  return () =>
    existsSync(part.file) &&
    readFileSync(part.file, 'utf8') === design &&
    existsSync(component) &&
    readFileSync(component, 'utf8') === source &&
    componentTemplateOf(component) === template;
};

const autoSketchFields = new Set([
  'target',
  'targets',
  'status',
  'createdAt',
  'createdBy',
  'baseline',
  'baselineTree',
  'sharedBase',
  'rounds',
  'variantInfo',
  'merge',
  'undesigned',
  'readyContent',
  'readyRules',
  'product',
  'layer',
  'name',
  'dir',
  'variants',
]);

const autoBranchOf = (sketch: Sketch) => {
  const [branch] = sketch.undesigned ?? [];
  const [round] = sketch.rounds;
  const built = sketch.variantInfo[BUILT_VARIANT];
  const { session: _roundSession, ...roundFields } = round ?? {};
  const { session: _variantSession, ...variantFields } = built ?? {};

  return branch &&
    sketch.undesigned?.length === 1 &&
    sketch.targets.length === 1 &&
    sketch.status === 'ready' &&
    sketch.variants.join() === BUILT_VARIANT &&
    sketch.readyContent?.[BUILT_VARIANT] &&
    sketch.rounds.length === 1 &&
    round?.key === 'r1' &&
    round.title === MISSING_ROUND &&
    round.note === missingNoteOf(branch) &&
    Object.keys(roundFields).length === 3 &&
    built?.round === round.key &&
    built.note === BUILT_NOTE &&
    Object.keys(variantFields).length === 2 &&
    Object.keys(sketch.variantInfo).length === 1 &&
    Object.keys(sketch).every((key) => autoSketchFields.has(key))
    ? branch
    : undefined;
};

/** Discards the untouched built-only sketches whose branches a current design state takes. */
export const closeCoveredUndesignedSketches = async (options: BranchScan & { part?: string }) => {
  const { target, product } = options;

  for (const sketch of openSketchesOf(product)) {
    const branch = autoBranchOf(sketch);
    const key = sketch.targets[0];

    if (!branch || (options.part && key !== options.part)) continue;

    const part = product.parts.find((candidate) => partKeyOf(candidate) === key);

    const coverageIsCurrent = part && (await branchCoveredOf({ ...options, part, branch }));

    if (!coverageIsCurrent) continue;

    journaled({ productDir: product.dir, root: target, label: `close covered auto-sketch ${sketch.target}` }, () =>
      withProductLock(product.dir, () => {
        const current = readSketch({ product: product.name, dir: sketch.dir });

        if (
          typeof current === 'string' ||
          current.createdAt !== sketch.createdAt ||
          current.target !== sketch.target ||
          autoBranchOf(current) !== branch ||
          current.readyContent?.[BUILT_VARIANT] !== sketch.readyContent?.[BUILT_VARIANT] ||
          changedSinceReadyOf(current).length > 0 ||
          readSketchReport({ checkout: target, sketch: current }) ||
          readdirSync(current.dir).some(
            (entry) => ![BUILT_VARIANT, SKETCH_FILE, 'shared', 'tsconfig.json'].includes(entry),
          ) ||
          !coverageIsCurrent()
        )
          return;

        const { comments, unreadable } = listComments({ productDir: product.dir, product: product.name, all: true });

        if (
          unreadable.length > 0 ||
          comments.some(({ sketch: on }) => on?.target === current.target && on.createdAt === current.createdAt)
        )
          return;

        discardSketch({ target, sketch: current, author: 'design check' });
        console.log(`undesigned state: closed ${current.target} because the design covers ${branch}`);
      }),
    );
  }
};

/** A `STATE-UNDESIGNED` hit on `part`: the app template branch no design state draws, or the design state it lacks. */
export type UndesignedHit = { part: string; branch?: string; state?: string };

const holdsUndesigned = (sketch: Sketch, hit: UndesignedHit) =>
  sketch.targets.includes(hit.part) &&
  ((hit.branch !== undefined && (sketch.undesigned ?? []).includes(hit.branch)) ||
    (hit.state !== undefined && sketch.target === `${hit.part}@${hit.state}`));

/**
 * Whether an open sketch holds the hit: one of its part that lists the branch in `undesigned`, or `<part>@<state>`
 * that draws the missing state. The hit waits for its pick (B251b).
 */
export const undesignedWaitOf = (product: ResolvedProduct) => {
  const sketches = openSketchesOf(product);

  return (hit: UndesignedHit) => sketches.some((sketch) => holdsUndesigned(sketch, hit));
};

const builtModuleOf = (picture: Buffer) => `export default 'data:image/png;base64,${picture.toString('base64')}';\n`;

const defaultExportOf = (source: string) => {
  const file = loadTypeScript().createSourceFile(
    'part.ts',
    source,
    loadTypeScript().ScriptTarget.Latest,
    false,
    loadTypeScript().ScriptKind.TS,
  );
  const exported = file.statements.find(
    (statement): statement is ts.ExportAssignment =>
      loadTypeScript().isExportAssignment(statement) && !statement.isExportEquals,
  );

  return exported && { start: exported.expression.getStart(file), end: exported.expression.end };
};

const unusedNameOf = (source: string, name: string) => {
  let candidate = name;

  for (let index = 2; new RegExp(`\\b${candidate}\\b`, 'u').test(source); index++) candidate = `${name}${index}`;

  return candidate;
};

const wrappedPartOf = (source: string, missing: Missing) => {
  const exported = defaultExportOf(source);

  if (!exported) return source;

  const key = JSON.stringify(missing.state).replace(/^"|"$/gu, "'");
  const picture = unusedNameOf(source, 'builtPicture');

  return `import ${picture} from '${builtPictureModuleOf(missing.state)}';
${source.slice(0, exported.start)}((drawn) => {
  type Props = Parameters<typeof drawn.render>[0];

  const states = { ...drawn.states, ${key}: ${JSON.stringify(missing.props)} as unknown as Props };
  const built = JSON.stringify(states[${key}]);
  const sharedInputs = Object.values(drawn.states ?? {}).some((other) => JSON.stringify(other) === built);

  return {
    ...drawn,
    states,
    describe: {
      ...(drawn as { describe?: Record<string, string> }).describe,
      ${key}: 'The look the developer built for a state the design lacked; check it against the app.',
    },
    render: (props: Props, options?: Parameters<typeof drawn.render>[1]) =>
      props === states[${key}] || (!sharedInputs && JSON.stringify(props) === built)
        ? { body: \`<img class="et-built-look" src="\${${picture}}" alt="" />\`, styles: '.et-built-look { display: block; }' }
        : drawn.render(props, options),
  };
})(${source.slice(exported.start, exported.end)})${source.slice(exported.end)}`;
};

const UNDRAWN_BRANCH_CMD = 'design check (undrawn branch)';

/**
 * Opens `<part>@<state>` for an app branch no design state draws (B251b): its one variant `built`
 * is the part with `state` declared and drawn as `picture`, the developer's build. The hit waits while it is open.
 */
export const openUndesignedSketch = (options: {
  target: string;
  product: ResolvedProduct;
  part: string;
  branch: string;
  missing: Missing;
  picture: Buffer;
  author?: string;
}): Sketch | string => {
  const { target, product, part, branch, missing, picture, author } = options;
  const resolved = product.parts.find((candidate) => partKeyOf(candidate) === part);

  if (!resolved) return `product "${product.name}" has no part "${part}"`;

  const main = readFileSync(resolved.file, 'utf8');

  if (main.split(DEFAULT_EXPORT).length !== 2)
    return `${part} does not export its part as \`${DEFAULT_EXPORT}\` once - draw ${missing.state} by hand`;

  const created = createSketch({
    product,
    sketch: { layer: resolved.layer, name: resolved.name, sketch: missing.state },
    variants: [BUILT_VARIANT],
    roundTitle: MISSING_ROUND,
    roundNote: missingNoteOf(branch),
    variantNotes: new Map([[BUILT_VARIANT, BUILT_NOTE]]),
    author,
    createdByCmd: UNDRAWN_BRANCH_CMD,
    merge: resolved.origin === 'overridden' ? 'override' : undefined,
  });

  if (typeof created === 'string') return created;

  const dir = resolve(variantDirOf(created, BUILT_VARIANT), resolved.layer, resolved.name);
  const file = resolve(dir, basename(resolved.file));

  writeFileSync(file, wrappedPartOf(readFileSync(file, 'utf8'), missing));
  writeFileSync(resolve(dir, `${missing.state}.built.ts`), builtModuleOf(picture));

  const marked: Sketch = { ...created, undesigned: [branch] };

  writeSketchFile(marked, { base: created });

  const ready = markSketchReady({ checkout: target, sketch: marked, author });

  return typeof ready === 'string' ? marked : ready;
};

/** The problems without the `STATE-UNDESIGNED` hits an open sketch of their part holds: they wait for its pick. */
export const withoutWaitingUndesigned = (product: ResolvedProduct, problems: Problem[]) => {
  if (!problems.some((problem) => problem.rule === STATE_UNDESIGNED_RULE)) return problems;

  const waits = undesignedWaitOf(product);

  return problems.filter((problem) => {
    const part = problem.rule === STATE_UNDESIGNED_RULE ? partOfProblem(product, problem) : undefined;

    return !part || !waits({ part: partKeyOf(part), branch: problem.at ?? '' });
  });
};

/** Opens the sketch of the built look for each `STATE-UNDESIGNED` hit no open sketch holds yet, shooting the app once per hit. */
export const openUndesignedSketches = async (options: {
  target: string;
  product: ResolvedProduct;
  problems: Problem[];
  shoot: ShootBuilt;
  log: (line: string) => void;
}) => {
  const { target, product, log } = options;

  for (const problem of options.problems) {
    if (problem.rule !== STATE_UNDESIGNED_RULE) continue;

    const resolved = partOfProblem(product, problem);
    const branch = problem.at ?? '';

    if (!resolved) continue;

    const part = partKeyOf(resolved);

    if (undesignedWaitOf(product)({ part, branch })) continue;
    if (!problem.missing) {
      log(`undesigned state: ${part} ${branch} - no input props take it, draw its sketch by hand`);
      continue;
    }

    const shot = await options.shoot({
      target,
      product,
      part,
      state: problem.missing.state,
      props: problem.missing.props,
      branch,
    });

    if (typeof shot === 'string') {
      log(`undesigned state: ${part} ${branch} - the app picture failed: ${shot}`);
      continue;
    }

    const { picture, props } = Buffer.isBuffer(shot) ? { picture: shot, props: problem.missing.props } : shot;
    const missing = { ...problem.missing, props };

    const coverageIsCurrent = await branchCoveredOf({
      target,
      config: readConfig(target) ?? {},
      product,
      part: resolved,
      branch,
    });

    if (coverageIsCurrent?.()) {
      log(`undesigned state: skipped ${part} ${branch} because the design now covers it`);
      continue;
    }

    const opened = openUndesignedSketch({ target, product, part, branch, missing, picture });

    log(
      typeof opened === 'string'
        ? `undesigned state: ${part} ${branch} - ${opened}`
        : `undesigned state: opened ${opened.target} with the built look as variant ${BUILT_VARIANT}`,
    );
  }
};

export const shootBuiltState: ShootBuilt = async ({ target, product, part, state, props, branch }) => {
  const frame = compareFrameOf({ presets: product.presets, part, preset: null });

  if (typeof frame === 'string') return frame;

  const source = product.parts.find((candidate) => partKeyOf(candidate) === part)?.source;
  const width = frame.size === null && source !== undefined ? (widthsOf(source)?.[0] ?? null) : null;
  const loaded = await chromiumOf(target);

  if (!loaded) return 'the app picture needs playwright or playwright-core in the checkout';

  const browser = await loaded.chromium.launch();

  try {
    return await withHarnessUrl({
      target,
      product,
      url: undefined,
      run: async (url) => {
        const live =
          branch === undefined
            ? null
            : await liveBuiltShotOf({ target, product, browser, url, part, branch, props }).catch((error: unknown) => {
                if (error instanceof LiveError) return null;
                throw error;
              });
        const shown = live?.props ?? props;
        const picture = await harnessShotOf({
          browser,
          url: harnessUrlOf({ url, part, state, props: shown, layout: frame.layout }),
          size: frame.size,
          width,
          appBackdrop: true,
        });

        return { picture, props: shown };
      },
    });
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  } finally {
    await browser.close();
  }
};
