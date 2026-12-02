import { writeDesignFile } from './design-file';
import { failedText } from '../failure-line';
import { createHash } from 'crypto';
import { noVerdictLineOf } from './no-verdict';
import { mkdtempSync, realpathSync } from 'fs';
import { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join, relative } from 'path';
import { chromiumOf } from '../browser';
import { DesignConfig, readConfig } from '../design-config';
import { viteCacheOf } from '../vite-cache';
import { createDesignServer } from '../serve';
import { timedPhase } from '../phase-timing';
import { appPictureCodeOf, pixelCompareCodeOf } from '../code-hash';
import { recordCache } from '../timings';
import { WarmDraw } from '../warm-draw';
import { createPartShooter } from '../shot';
import { createDrawQueue } from '../thumb';
import { partActionFailuresOf } from './actions-command';
import { ImplementedRefusals, implementedRefusalsOf } from './implemented-proof';
import {
  AppShotCache,
  browserVersionOf,
  CachedAppShot,
  builtAppHashOf,
  cacheKeyOf,
  COMPARE_APP_SHOTS,
  COMPARE_DESIGN_SHOTS,
  createAppShotCache,
} from './compare-cache';
import { harnessStaleOf } from './harness-map';
import { productSampledPropsOf } from './harness-samples';
import { shootLiveStates } from './live-compare';
import { HarnessServer, startHarnessServer, StartHarnessServer, withHarnessUrl } from './harness-server';
import { baseCheckoutOf, baseCommitOf, gitOrNull } from './base-checkout';
import {
  compareFrameOf,
  dialogFrameOf,
  windowFrameOf,
  AppErrorsError,
  DroppedPropsError,
  harnessDriveOf,
  harnessPropsOf,
  harnessShotOf,
  boxedHarnessShotOf,
  AppFontError,
  LookMissError,
  MissingPanesError,
  UndrivableError,
} from './harness-shot';
import { CompareBoxes } from './compare-boxes';
import {
  compareLineOf,
  PixelCompare,
  paneLinesOf,
  StateCompare,
  stateCompareLinesOf,
  stateCompareOf,
  designOnlyPropsOf,
  drawsPaneBeforeOf,
  drawsSelectedOf,
  drawnSurfacesOf,
  forcedElementsOf,
  frameLooksOf,
  harnessUrlOf,
  pointerOpensOf,
  slotOnlyStatesOf,
} from './part-compare';
import { affectedPartsOf, implementedHolds, linkedTaskPartOf, markImplemented, TaskPart } from './part-task';
import { readImplemented } from './implemented-record';
import { appFilesOf } from './app-files';
import { driftSinceOf } from './drift-since';
import { repoRootOf } from './reachable-files';
import { partKeyOf, resolveProduct, ResolvedProduct } from './resolve-product';
import { inOrderAtOnce } from './in-order-at-once';
import { frozenAnimationsOf } from './frozen-animations';
import { argsOf, configOf, oneProductOf } from './sketch/cli-args';
import { missingDistOf } from './stale-dist';
import { allComparePartsOf } from './stale-parts';
import { coveredLineOf, coveringSketchOf } from './sketch/covered-diffs';
import { listSketches, parseTarget, Sketch, SketchTarget } from './sketch/sketch';
import { cachedComparePngs, COMPARE_PIXELS } from './pixel-cache';
import { Region, regionDeltaLineOf, regionDeltasOf } from './region-geometry';
import { createSystemModules, productModuleIdOf } from './system-modules';
import { drawnStateNamesOf, skippedStatesLineOf } from './unchanged-rows';

export const COMPARE_USAGE =
  'compare <layer>/<name> | --all --product <name> | --affected --product <name> [--url <app dev server url>] [--state <name>[,<name>...]] [--preset <name>] [--live [--sketch <variant>]] [--base <rev>]';

/** A state compare could not draw; `undrivable` when the app has no element to force the design's interaction on. */
/** A drawn state; a live one carries the regions both sides measured. */
export type StateShot =
  | {
      state: string;
      width?: number;
      design: Buffer;
      app: Buffer;
      regions?: { design: Region[]; app: Region[] };
      boxes?: { design: CompareBoxes; app: CompareBoxes };
    }
  | { state: string; width?: number; problem: string; undrivable?: true; missingPanes?: true; appError?: true };

/** A live app shot of one state with its measured regions, or the reason it failed. */
export type LiveAppShot = { app: Buffer; regions: Region[] } | string;

/** The app shots of a page by state name; a promise answers once another run has shot that state, or not at all. */
export type AppShots = Map<string, LiveAppShot | Promise<LiveAppShot | undefined>>;

export type ShootStates = (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  part: string;
  url: string;
  only: readonly string[] | null;
  preset?: string | null;
  sketch?: string | null;
  /** Draws the app even for a state compare cannot check against its design: one that differs only inside slots, or sends props the app has no input for. Marks its `slot()` regions as filled by the app. */
  appOnly?: boolean;
  /** The folder of the built harness app `url` serves; without it no app picture is cached. */
  appRoot?: string | null;
  /** Called once the design pictures are drawn and kept, before the app pictures. */
  onDesignShots?: () => void;
  /** Live app shots by state, shared between calls: a state found here is not shot again, a new one is added. */
  appShots?: AppShots;
  /** Draws on the run's design server and queue, which it leaves open, instead of starting its own. */
  warm?: WarmDraw;
}) => Promise<{ states: Record<string, unknown>; shots: StateShot[]; skipped?: string[]; waiting?: string[] } | string>;

export type ComparePart = (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  part: string;
  url: string;
  only: readonly string[] | null;
  preset?: string | null;
  sketch?: string | null;
  appRoot?: string | null;
  shoot?: ShootStates;
  onDesignShots?: () => void;
  sketches?: readonly Sketch[];
}) => Promise<{ green: boolean; states: Record<string, unknown> } | string>;

/** @internal How many states compare shoots at once, design and app pictures alike. */
export const COMPARE_SHOTS_AT_ONCE = 8;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

type AppShot =
  { app: Buffer; boxes?: CompareBoxes } | { problem: string; undrivable?: true; missingPanes?: true; appError?: true };

/** @internal The failed state a harness shot's error stands for; rethrows any error that fails the whole compare. */
export const appShotProblemOf = (error: unknown): AppShot => {
  if (error instanceof MissingPanesError) return { problem: error.message, missingPanes: true };
  if (error instanceof AppErrorsError) return { problem: error.message, appError: true };
  if (error instanceof DroppedPropsError || error instanceof LookMissError || error instanceof AppFontError)
    return { problem: error.message };
  if (error instanceof UndrivableError) return { problem: error.message, undrivable: true };

  throw error;
};

/**
 * @internal Shoots the app picture of each state that has a design, at most `COMPARE_SHOTS_AT_ONCE` at once, and returns
 * the shots in state order; a state whose pointer open is a string aborts with it before any shot.
 */
export const appShotsOf = async <TDesign extends { png: Buffer; boxes?: CompareBoxes }, TOpen>(options: {
  states: string[];
  designs: ReadonlyMap<string, TDesign | undefined>;
  opens: Readonly<Record<string, TOpen | string | undefined>>;
  slotOnly: ReadonlyMap<string, string>;
  shoot: (shot: { state: string; design: TDesign; open: TOpen | undefined }) => Promise<AppShot>;
}): Promise<StateShot[] | string> => {
  const { designs, opens, slotOnly } = options;
  const states = options.states.filter((state) => designs.get(state));
  const aborting = states.map((state) => opens[state]).find((open) => typeof open === 'string');

  if (typeof aborting === 'string') return aborting;

  return inOrderAtOnce({
    items: states,
    limit: COMPARE_SHOTS_AT_ONCE,
    run: async (state): Promise<StateShot> => {
      const design = designs.get(state) as TDesign;
      const base = slotOnly.get(state);

      if (base !== undefined)
        return {
          state,
          problem: `draws like ${base} once compare empties its slots - it differs from ${base} only inside slot() regions, so compare cannot check it`,
        };

      const app = await options.shoot({ state, design, open: opens[state] as TOpen | undefined });

      if (!('app' in app)) return { state, ...app };

      const { boxes, ...shot } = app;

      return {
        state,
        design: design.png,
        ...shot,
        ...(boxes && design.boxes ? { boxes: { design: design.boxes, app: boxes } } : {}),
      };
    },
  });
};

/** The widths a non-page part is compared at: every valid one its design declares, `[null]` to fit its content. */
export const compareWidthsOf = (options: { part: string; widths: unknown }): (number | null)[] => {
  const declared = Array.isArray(options.widths)
    ? options.widths.filter(
        (width): width is number => typeof width === 'number' && Number.isInteger(width) && width > 0,
      )
    : [];

  return options.part.startsWith('pages/') || declared.length === 0 ? [null] : [...new Set(declared)];
};

type DesignServer = Awaited<ReturnType<typeof createDesignServer>>;

type HarnessShot = Omit<Parameters<typeof harnessShotOf>[0], 'browser' | 'phase' | 'timeout'>;

const sha256Of = (text: string) => createHash('sha256').update(text).digest('hex');

/**
 * @internal The disk cache key of an app picture: `salt` (the app picture code and the browser version), the hash of the built app,
 * and every option the shot is drawn with but the harness origin, whose port changes from run to run.
 */
export const appShotKeyOf = (options: { salt: string; app: string; shot: HarnessShot }) => {
  const { url, opened, props, ...rest } = options.shot;
  const { pathname, search } = new URL(url);

  return cacheKeyOf([
    options.salt,
    options.app,
    `${pathname}${search}`,
    opened ? { control: opened.control, markup: sha256Of(opened.markup) } : null,
    props ? { sent: props.sent ?? null, designOnly: [...props.designOnly].sort() } : null,
    rest,
  ]);
};

/** @internal The disk caches of one compare: design pictures by the files they are drawn from, app pictures by `appShotKeyOf`. */
export const compareCachesOf = (options: {
  target: string;
  server: DesignServer;
  browser: string;
  appRoot: string | null;
}) => {
  const { target, server, appRoot } = options;
  const salt = `${appPictureCodeOf()} ${options.browser}`;

  return {
    design: server.shotStore(viteCacheOf(target, COMPARE_DESIGN_SHOTS), options.browser),
    app: appRoot
      ? {
          salt,
          built: timedPhase('compare-app-hash', () => builtAppHashOf(appRoot)),
          cache: createAppShotCache(viteCacheOf(target, COMPARE_APP_SHOTS)),
        }
      : null,
  };
};

/** @internal The app picture of `shot` from `cache`, or drawn by `draw` and kept there; without a cache always drawn. */
export const cachedAppShotOf = async (options: {
  cache: { salt: string; built: string; cache: AppShotCache } | null;
  shot: HarnessShot;
  draw: () => Promise<CachedAppShot>;
}) => {
  const { cache } = options;
  const key = cache ? appShotKeyOf({ salt: cache.salt, app: cache.built, shot: options.shot }) : null;
  const kept = key && cache ? cache.cache.read(key) : null;

  recordCache(!!kept);

  if (kept) return kept;

  const drawn = await options.draw();

  if (key) cache?.cache.write(key, drawn);

  return drawn;
};

/** A listening design server and a draw queue that outlive one compare; the owner closes them. */

const ownDraw = async (target: string, config: DesignConfig) => {
  const server = await createDesignServer({ target, config, listen: true, port: 0 });

  try {
    await timedPhase('compare-design-server', () => server.listen());
  } catch (error) {
    await server.close();

    throw error;
  }

  return server;
};

/** `shootStates` drawing on `warm`, or on a design server and Chromium of its own when there is none. */
export const shootStatesWith =
  (warm?: WarmDraw): ShootStates =>
  async ({ target, config, product, part, url, only, preset, appOnly, appRoot, onDesignShots }) => {
    const frame = compareFrameOf({ presets: product.presets, part, preset: preset ?? null });

    if (typeof frame === 'string') return frame;

    const browser = await chromiumOf(target);

    if (!browser) return 'compare needs playwright or playwright-core in the checkout';

    const queue = warm ? warm.queue() : createDrawQueue({ target });
    let server: DesignServer | undefined;
    let shooter: ReturnType<typeof createPartShooter> | undefined;

    try {
      server = warm
        ? await timedPhase('compare-design-server', () => warm.server(config))
        : await ownDraw(target, config);

      const { port } = server.httpServer?.address() as AddressInfo;
      const system = createSystemModules({ target, config });
      const caches = compareCachesOf({
        target,
        server,
        browser: browserVersionOf(browser.from),
        appRoot: appRoot ?? null,
      });

      shooter = createPartShooter({ target, base: `http://localhost:${port}`, system, queue, store: caches.design });

      const resolved = product.parts.find((candidate) => partKeyOf(candidate) === part);
      const file = resolved?.file ?? '';
      const module = (await server.ssrLoadModule(productModuleIdOf({ file, product: product.name }))) as {
        default?: { states?: unknown; controls?: unknown; widths?: unknown; viewports?: unknown };
      };
      const widths = compareWidthsOf({ part, widths: module.default?.widths });
      const loaded = module.default?.states;
      const drawn = new Set(await drawnStateNamesOf(module.default, resolved?.cssSource ?? null));
      const declared = loaded && typeof loaded === 'object' && !Array.isArray(loaded) ? Object.entries(loaded) : [];
      const states = Object.fromEntries(declared.filter(([state]) => drawn.has(state)));
      const skipped = declared.flatMap(([state]) => (drawn.has(state) ? [] : [state]));

      const unshown = only?.find((state) => skipped.includes(state));

      if (unshown !== undefined)
        return `${part} does not draw "${unshown}": it is an interaction state of a row of unchanged SDK controls`;

      const unknown = only?.find((state) => !(state in states));

      if (unknown !== undefined)
        return `${part} has no state "${unknown}" - its states: ${Object.keys(states).join(', ')}`;

      const controls = module.default?.controls;
      const pictures = shooter;
      const shootAt = async (width: number | null): Promise<StateShot[] | string> => {
        const designs = new Map<string, Awaited<ReturnType<typeof pictures.pictureOf>>>();
        const pictureOf = (state: string, emptySlots: boolean) =>
          pictures.pictureOf({
            product: product.name,
            part,
            state,
            preset: frame.preset,
            width,
            sketch: null,
            interaction: null,
            bare: true,
            emptySlots,
            checker: true,
            keepWidth: width !== null,
            params: new URLSearchParams(),
          });

        const slotOnly = await timedPhase('compare-design-shots', async () => {
          const drawn = await inOrderAtOnce({
            items: Object.keys(states),
            limit: COMPARE_SHOTS_AT_ONCE,
            run: (state) => pictureOf(state, true),
          });

          drawn.forEach((design, at) => designs.set(Object.keys(states)[at] ?? '', design));

          const slotted = [...designs.values()].some((design) => design?.markup?.includes('data-et-projected'));

          return slotted
            ? await slotOnlyStatesOf({
                states: Object.keys(states),
                emptied: new Map([...designs].flatMap(([state, design]) => (design ? [[state, design.png]] : []))),
                full: async (state) => (await pictureOf(state, false))?.png ?? null,
              })
            : new Map<string, string>();
        });

        onDesignShots?.();

        const opens = pointerOpensOf({
          states,
          controls,
          drawn: Object.fromEntries(
            [...designs].map(([state, design]) => [state, drawnSurfacesOf(design.markup ?? '')]),
          ),
        });
        const sampled = productSampledPropsOf({ target, product, part });
        const forcing = new Set(
          [...designs].flatMap(([state, design]) => (forcedElementsOf(design?.markup ?? '').length > 0 ? [state] : [])),
        );

        const unshot = await timedPhase('compare-app-shots', () =>
          appShotsOf({
            states: Object.keys(states).filter((state) => only === null || only.includes(state)),
            designs,
            opens,
            slotOnly: appOnly ? new Map() : slotOnly,
            shoot: ({ state, design, open }) => {
              const sent = harnessPropsOf({ states, state, open });
              const drive = harnessDriveOf({ markup: design.markup ?? '', open });
              const { forced } = drive;
              const looks = frameLooksOf(design.markup ?? '');
              const shot: HarnessShot = {
                url: harnessUrlOf({
                  url,
                  part,
                  state,
                  props: sent,
                  layout: frame.layout,
                }),
                size:
                  frame.size ??
                  windowFrameOf({ viewports: module.default?.viewports, state, png: design.png }) ??
                  dialogFrameOf({ markup: design.markup ?? '', png: design.png, open }),
                width,
                ...drive,
                ...(looks.length > 0 ? { looks } : {}),
                ...(appOnly
                  ? { markSlots: true }
                  : {
                      props: {
                        sent,
                        designOnly: new Set([
                          ...designOnlyPropsOf({
                            states,
                            opens,
                            state,
                            forced: forced.map(({ interaction }) => interaction),
                            forcing,
                            selected: drawsSelectedOf(design.markup ?? ''),
                          }),
                          ...sampled,
                        ]),
                      },
                    }),
                roomAbove:
                  (design.marks.find((mark) => mark.parts.includes(part))?.y ?? 0) > 0 ||
                  drawsPaneBeforeOf(design.markup ?? ''),
                frozen: frozenAnimationsOf(design.markup ?? ''),
                ...(design.ambient ? { ambient: design.ambient } : {}),
              };

              return cachedAppShotOf({
                cache: caches.app,
                shot,
                draw: () =>
                  timedPhase(`compare-app-shot ${state}`, () =>
                    queue.run((browser) =>
                      boxedHarnessShotOf({ ...shot, browser, phase: `compare-app-shot ${state}` }).then(
                        ({ png, boxes }) => ({
                          app: png,
                          ...(boxes ? { boxes } : {}),
                        }),
                      ),
                    ),
                  ),
              }).catch(appShotProblemOf);
            },
          }),
        );

        return unshot;
      };

      const shots: StateShot[] = [];

      for (const width of widths) {
        const at = await shootAt(width);

        if (typeof at === 'string') return at;

        shots.push(...(width !== null && widths.length > 1 ? at.map((shot) => ({ ...shot, width })) : at));
      }

      return { states, shots, skipped };
    } catch (error) {
      return messageOf(error);
    } finally {
      if (!warm)
        await timedPhase('compare-close', async () => {
          await shooter?.close();
          await queue.close();
          await server?.close();
        });
    }
  };

/** Draws each state of a part, or the `only` ones, as its design frame and as the app's harness page, in one Chromium. */
export const shootStates: ShootStates = shootStatesWith();

const fileNameOf = (state: string) => state.replace(/[^\w.-]/g, '-');

/** Compares the design and app pictures of each state at 0 px, prints a line per state, and keeps the pictures of each failing one in a temp folder. */
export const comparePart = async (
  options: Parameters<ComparePart>[0] & { quiet?: boolean },
): Promise<{ green: boolean; states: Record<string, unknown>; failing: string[] } | string> => {
  const shot = await timedPhase('compare-states', () => (options.shoot ?? shootStates)(options));

  if (typeof shot === 'string') return shot;
  if (shot.shots.length === 0 && !shot.waiting?.length) return `${options.part} has no states to compare`;

  const { states, shots } = shot;
  const log = options.quiet ? () => undefined : (line: string) => console.log(line);
  const skippedLine = skippedStatesLineOf(shot.skipped ?? []);

  if (skippedLine !== null) log(skippedLine);
  if (shot.waiting?.length)
    log(
      `${shot.waiting.join(', ')} wait${shot.waiting.length === 1 ? 's' : ''} for the open sketch of the missing design state`,
    );

  const sketches =
    options.sketches ??
    listSketches({ productDir: options.product.dir, product: options.product.name }).filter(
      (sketch): sketch is Sketch => typeof sketch !== 'string',
    );

  return timedPhase('compare-pixels', () => {
    let dir: string | null = null;
    const cache = { dir: viteCacheOf(options.target, COMPARE_PIXELS), salt: pixelCompareCodeOf() };

    const failing: string[] = [];

    for (const stateShot of shots) {
      const { state: plain, width } = stateShot;
      const state = width === undefined ? plain : `${plain} @${width}px`;

      if ('problem' in stateShot) {
        log(`${state} ${failedText(stateShot.problem)}`);
        failing.push(state);
        continue;
      }

      const compare = (pictures: { design: Buffer; app: Buffer }) => {
        const compared = cachedComparePngs({ ...cache, ...pictures });

        recordCache(compared.hit);

        return compared.result;
      };
      let boxed: StateCompare | null;
      let result: PixelCompare;

      try {
        boxed = stateShot.boxes
          ? stateCompareOf({ design: stateShot.design, app: stateShot.app, boxes: stateShot.boxes, compare })
          : null;
        result = boxed ? boxed.root.result : compare(stateShot);
      } catch (error) {
        return `the pictures of ${state} cannot be compared: ${messageOf(error)}`;
      }

      const { design, app } = boxed?.root ?? stateShot;
      const lines = boxed ? stateCompareLinesOf(state, boxed) : [compareLineOf(state, result)];
      const panesOk = !boxed || paneLinesOf(state, boxed).length === 0;
      const regionLines = stateShot.regions ? regionDeltasOf(stateShot.regions).map(regionDeltaLineOf) : [];
      const logRegions = () => regionLines.forEach((regionLine) => log(`  ${regionLine}`));

      if (result.kind === 'ok' && panesOk && regionLines.length === 0) {
        lines.forEach(log);
        continue;
      }

      const covering = panesOk ? coveringSketchOf({ sketches, part: options.part, state: plain, result }) : null;

      if (covering !== null) {
        log(coveredLineOf(compareLineOf(state, result), covering));
        logRegions();
        continue;
      }

      lines.forEach(log);
      logRegions();
      failing.push(state);

      if (options.quiet) continue;

      dir ??= mkdtempSync(join(tmpdir(), 'et-design-compare-'));
      writeDesignFile(join(dir, `${fileNameOf(state)}.design.png`), design);
      writeDesignFile(join(dir, `${fileNameOf(state)}.app.png`), app);
      if (result.kind !== 'ok') writeDesignFile(join(dir, `${fileNameOf(state)}.diff.png`), result.diff);

      boxed?.panes.forEach((pane, at) => {
        const name = `${fileNameOf(state)}.pane-${at + 1}`;

        writeDesignFile(join(dir as string, `${name}.design.png`), pane.design);
        writeDesignFile(join(dir as string, `${name}.app.png`), pane.app);
        if (pane.result.kind !== 'ok') writeDesignFile(join(dir as string, `${name}.diff.png`), pane.result.diff);
      });
    }

    if (dir !== null) log(`pictures: ${dir}`);

    return { green: failing.length === 0, states, failing };
  });
};

/**
 * Runs the action check of an affected part whose compare is green, on the same harness, and records the part as
 * implemented again when every action works; a part whose design moved since its record needs `task --verify`.
 */
const recordAffected = async (options: {
  target: string;
  config: DesignConfig;
  product: ResolvedProduct;
  task: TaskPart;
  states: Record<string, unknown>;
  url: string | undefined;
  harness: string;
  appRoot: string | null;
  actions: typeof partActionFailuresOf;
  refusals: ImplementedRefusals;
}): Promise<{ ok: boolean; line: string }> => {
  const { product, task } = options;

  if (!implementedHolds(readImplemented(task.dir)[task.part]?.hash, task))
    return { ok: false, line: `${task.part}: its design changed since it was implemented - run task --verify` };

  const refusals = await options.refusals({ root: repoRootOf(product), component: task.component });

  if (refusals.length > 0) {
    refusals.forEach((line) => console.error(line));

    return { ok: false, line: `${task.part}: ${refusals.length} refusal(s), so nothing was recorded` };
  }

  const missed = await timedPhase('compare-actions', () =>
    options.actions({
      target: options.target,
      config: options.config,
      product,
      part: task.part,
      url: options.url,
      harness: options.harness,
      appRoot: options.appRoot,
      onNote: (line) => console.log(line),
    }),
  );

  if (!Array.isArray(missed))
    return { ok: false, line: `${task.part} not recorded - ${noVerdictLineOf('actions', missed)}` };

  if (missed.length > 0) {
    missed.forEach((line) => console.error(line));

    return { ok: false, line: `${task.part}: ${missed.length} action(s) missed, so nothing was recorded` };
  }

  const implemented = markImplemented({
    product,
    part: task.part,
    states: options.states,
    app: appFilesOf({ root: repoRootOf(product), component: task.component }),
  });

  return typeof implemented === 'string'
    ? { ok: false, line: implemented }
    : { ok: true, line: `recorded ${task.part} as compared (${implemented.at})` };
};

/** The summary line of a compare whose action check could not run: a skipped check never passes. */
const baseOf = (options: { target: string; rev: string }) => {
  const root = gitOrNull(options.target, ['rev-parse', '--show-toplevel'])?.trim();

  if (!root) return `${options.target} is not a git checkout - --base needs one`;

  const commit = baseCommitOf({ root, base: options.rev });

  return /^[0-9a-f]{40}$/.test(commit) ? { root, commit } : commit;
};

type BaseHarness = { short: string; server: HarnessServer | null; stop: () => Promise<void> };

const startBaseHarness = async (options: {
  target: string;
  product: ResolvedProduct;
  root: string;
  commit: string;
  start: StartHarnessServer;
}): Promise<BaseHarness> => {
  const short = options.commit.slice(0, 9);
  const checkout = baseCheckoutOf({ root: options.root, commit: options.commit });
  const target = join(checkout.dir, relative(options.root, realpathSync(options.target)));
  const entry = readConfig(target)?.products?.[options.product.name];

  process.env['NX_DAEMON'] ??= 'false';

  const server = entry
    ? await timedPhase('harness-start', () =>
        options.start({ target, product: resolveProduct({ target, name: options.product.name, config: entry }) }),
      )
    : `no product "${options.product.name}"`;

  if (typeof server === 'string') console.log(`base ${short}: ${server} - every failure counts as new`);
  else console.log(`started the base harness app (${short}) on ${server.url}`);

  return {
    short,
    server: typeof server === 'string' ? null : server,
    stop: async () => {
      if (typeof server !== 'string') await server.stop();

      checkout.release();
    },
  };
};

/** One line with the counts of failing states new at HEAD and fixed since the base, then one line per such state. */
export const baseChangeLinesOf = (options: {
  short: string;
  head: Map<string, string[]>;
  base: Map<string, string[]>;
}) => {
  const parts = [...options.head];
  const fresh = parts.flatMap(([part, failing]) =>
    failing.filter((state) => !options.base.get(part)?.includes(state)).map((state) => `NEW ${part} ${state}`),
  );
  const fixed = parts.flatMap(([part, failing]) =>
    (options.base.get(part) ?? []).filter((state) => !failing.includes(state)).map((state) => `FIXED ${part} ${state}`),
  );

  return [`vs ${options.short}: ${fresh.length} new failure(s), ${fixed.length} fixed`, ...fresh, ...fixed];
};

export const ACTIONS_NOT_CHECKED = failedText('actions: not checked, so no action counts as working');

const statesAskedOf = (values: string[] | undefined) =>
  values === undefined
    ? null
    : [...new Set(values.flatMap((value) => value.split(',')).map((state) => state.trim()))].filter(Boolean);

/**
 * `et design compare --all` compares every implemented part, done or not, and fails on any deviation or part it cannot
 * compare; it first lists each implemented part that is not done and why. A foundation has nothing to compare.
 * `et design compare --affected` compares, on one harness, every implemented part whose app files changed since its
 * record, runs its action check and records each part that passes both.
 * `--base <rev>` also compares each part with the harness app built at `rev`, against HEAD's design, and lists the
 * failing states new at HEAD and those fixed since `rev`; the exit code stays HEAD's.
 * `et design compare <layer>/<name> …` compares each state of a part with the app's harness page of its component;
 * with `--live` each live state of a page with the app's real page on the fixed sample of `harness.live`.
 * `--state` limits it to the named states: a comma-separated list, a repeated flag, or both.
 */
export const designCompare = async (options: {
  target: string;
  argv: string[];
  invocation: string;
  shoot?: ShootStates;
  start?: StartHarnessServer;
  actions?: typeof partActionFailuresOf;
  refusals?: ImplementedRefusals;
}) => {
  const { target, invocation } = options;
  const args = argsOf(options.argv, {
    values: ['--product', '--url', '--state', '--preset', '--sketch', '--base'],
    switches: ['--all', '--affected', '--live'],
  });
  const many = typeof args !== 'string' && (args.flags.has('--all') || args.flags.has('--affected'));

  if (typeof args === 'string' || args.positional.length !== (many ? 0 : 1)) {
    if (typeof args === 'string') console.error(args);

    console.error(`usage: ${invocation} ${COMPARE_USAGE}`);

    return 2;
  }

  const config = configOf(target);
  const all = args.flags.has('--all');
  const affected = args.flags.has('--affected');
  const parsed = many ? null : parseTarget(args.positional[0]);

  if (typeof config === 'string' || typeof parsed === 'string') {
    console.error(typeof config === 'string' ? config : parsed);

    return 1;
  }

  const product = oneProductOf({ target, config, asked: args.values['--product'] });

  if (typeof product === 'string') {
    console.error(product);

    return 1;
  }

  const live = args.flags.has('--live');
  const only = statesAskedOf(args.repeated['--state']);

  if (only?.length === 0) {
    console.error('--state needs a state name');

    return 2;
  }

  if (args.values['--sketch'] !== undefined && !live) {
    console.error('--sketch compares live states only: pass --live');

    return 2;
  }

  if (args.values['--base'] !== undefined && live) {
    console.error('--base compares harness states only: pass no --live');

    return 2;
  }

  if (all && affected) {
    console.error('pass --all or --affected, not both');

    return 2;
  }

  if (many && (live || args.values['--state'] !== undefined || args.values['--preset'] !== undefined)) {
    console.error(
      `${all ? '--all' : '--affected'} compares every state of each part: pass no part, --state, --preset or --live`,
    );

    return 2;
  }

  const missing = missingDistOf({ target, config });

  if (missing.length > 0) {
    missing.forEach((line) => console.error(line));

    return 1;
  }

  const base = args.values['--base'] === undefined ? null : baseOf({ target, rev: args.values['--base'] });

  if (typeof base === 'string') {
    console.error(base);

    return 1;
  }

  const changedFiles = new Map(affected ? affectedPartsOf(product).map(({ part, files }) => [part, files]) : []);
  const allParts = all ? allComparePartsOf(product) : null;

  allParts?.notDone.forEach(({ part, reason }) => console.log(`not done: ${part} (${reason})`));

  const keys = allParts ? allParts.parts : affected ? [...changedFiles.keys()] : [partKeyOf(parsed as SketchTarget)];

  if (affected && keys.length === 0) {
    console.log(`${product.name}: no implemented part changed since its compare`);

    return 0;
  }

  if (affected) console.log(`affected: ${keys.join(', ')}`);

  if (!many && parsed?.layer === 'foundations' && product.parts.some((part) => partKeyOf(part) === keys[0])) {
    console.log(`${keys[0]}: foundation, nothing to compare`);

    return 0;
  }

  if (all && keys.length === 0) {
    console.log(`${product.name}: no implemented parts to compare`);

    return 0;
  }

  const tasks = keys.map((key) => linkedTaskPartOf({ product, part: key }));
  const refusal = tasks.every((task) => typeof task !== 'string') && !live ? harnessStaleOf({ target, product }) : null;

  if (refusal !== null) {
    console.error(refusal);

    return 1;
  }

  let failed = 0;
  const pending = tasks.flatMap((task) => (typeof task === 'string' ? [] : [task]));

  for (const task of tasks) {
    if (typeof task !== 'string') continue;

    console.error(many ? `${task} - cannot be compared` : task);
    failed++;
  }

  if (pending.length === 0) return 1;

  const baseHarness =
    base === null
      ? null
      : await startBaseHarness({ target, product, ...base, start: options.start ?? startHarnessServer });
  const headFailing = new Map<string, string[]>();
  const baseFailing = new Map<string, string[]>();
  const compared = await withHarnessUrl({
    target,
    product,
    url: args.values['--url'],
    start: options.start,
    run: async (url, root) => {
      const notes: string[] = [];
      let designsShot = (): void => undefined;
      const designsDrawn = new Promise<void>((resolve) => (designsShot = resolve));
      const actions =
        many || live
          ? null
          : timedPhase('compare-actions', () =>
              (options.actions ?? partActionFailuresOf)({
                target,
                config,
                product,
                part: keys[0] ?? '',
                url: args.values['--url'],
                harness: url,
                appRoot: root,
                designsDrawn,
                only,
                onNote: (line) => notes.push(line),
              }),
            ).then(
              (missed) => ({ missed }),
              (error: unknown) => ({ error }),
            );

      for (const task of pending) {
        if (all) console.log(`== ${task.part}`);
        if (affected) console.log(`== ${task.part} (changed: ${(changedFiles.get(task.part) ?? []).join(', ')})`);

        const result = await comparePart({
          target,
          config,
          product,
          part: task.part,
          url,
          only,
          preset: args.values['--preset'] ?? null,
          sketch: args.values['--sketch'] ?? null,
          appRoot: root,
          shoot: options.shoot ?? (live ? shootLiveStates : undefined),
          onDesignShots: designsShot,
        });

        designsShot();
        headFailing.set(task.part, typeof result === 'string' ? ['*'] : result.failing);

        if (baseHarness?.server) {
          const was = await comparePart({
            target,
            config,
            product,
            part: task.part,
            url: baseHarness.server.url,
            only,
            preset: args.values['--preset'] ?? null,
            appRoot: baseHarness.server.root ?? null,
            shoot: options.shoot,
            quiet: true,
          });

          baseFailing.set(task.part, typeof was === 'string' ? ['*'] : was.failing);
        }

        if (typeof result === 'string') {
          console.error(result);
          failed++;
        } else if (!result.green) {
          failed++;
          driftSinceOf({
            root: repoRootOf(product),
            record: readImplemented(task.dir)[task.part],
            files: Object.keys(appFilesOf({ root: repoRootOf(product), component: task.component })),
          }).forEach((line) => console.log(line));
        } else if (affected) {
          const recorded = await recordAffected({
            target,
            config,
            product,
            task,
            states: result.states,
            url: args.values['--url'],
            harness: url,
            appRoot: root,
            actions: options.actions ?? partActionFailuresOf,
            refusals: options.refusals ?? implementedRefusalsOf,
          });

          console[recorded.ok ? 'log' : 'error'](recorded.line);

          if (!recorded.ok) failed++;
        }
      }

      if (baseHarness)
        baseChangeLinesOf({ short: baseHarness.short, head: headFailing, base: baseFailing }).forEach((line) =>
          console.log(line),
        );

      if (actions === null) return { failed, missed: null };

      const settled = await actions;

      notes.forEach((line) => console.log(line));

      if ('error' in settled) throw settled.error;

      return { failed, missed: settled.missed };
    },
  }).finally(() => baseHarness?.stop());

  if (typeof compared === 'string') {
    console.error(compared);

    return 1;
  }

  const { missed } = compared;

  if (missed === null) return compared.failed === 0 ? 0 : 1;

  if (!Array.isArray(missed)) {
    console.error(noVerdictLineOf('actions', missed));
    console.log(ACTIONS_NOT_CHECKED);

    return 1;
  }

  missed.forEach((line) => console.error(line));
  console.log(
    missed.length === 0
      ? 'every declared action works'
      : `${missed.length} action${missed.length === 1 ? '' : 's'} missed`,
  );

  return compared.failed === 0 && missed.length === 0 ? 0 : 1;
};
