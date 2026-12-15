import { swapMergedColourRoles } from './merged-colour-swap.mts';
import { removeFontsUnusedSince, usedFontPathsOf } from './product-assets.mts';
import { mergePickedPageFoundations } from './page-foundations.mts';
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename, dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EnvironmentModuleNode, Plugin, ViteDevServer } from 'vite';
import {
  addressedNotesOf,
  chooseSubSketchMode,
  wayOpenOf,
  designRootOf,
  directionKeysOf,
  discardSketch,
  awaitedBlocksOf,
  awaitedBlocksText,
  isChildOfOpenSketch,
  isLayoutV2Sketch,
  isMidWriteError,
  lastCombinedDirectionOf,
  lastNoteOf,
  mergeSketch,
  mergedPartOfSketch,
  type NoteFile,
  type NoteOn,
  notesOf,
  openNotesOf,
  openPartNotesOf,
  ownLookOf,
  parentHostOf,
  pickAxes,
  pickDirection,
  readJson,
  roundOf,
  roundPicksOf,
  settleBaseCaseChange,
  SDK_MERGED_DIR,
  SDK_PRODUCT,
  sdkRootOf,
  type SketchJson,
  sketchDirOf,
  type SubSketchMode,
  startRound,
  subdirectories,
  writeFileMaking,
  writeNote,
  writePartNote,
  type ActionResult,
  mergedDirectionOf,
  freshDrawnProblemsOf,
} from './sketch-actions.mts';
import type { ThemeUse } from '../src/app/axis-rows.mts';
import type { NoteSummary, SketchScope } from '../src/app/sketch.types.ts';
import { placedThemesOf, scopedThemeUseOf, themeUseOf } from './theme-use.mts';
import { placedColorPairsOf } from './placed-color-pairs.mts';
import type { PlacedColorPair } from '@ethlete/studio/theme-contrast';
import {
  agentScriptOf,
  removeOldDesignTools,
  toolIsInside,
  writeAgentLauncher,
  writeAgentLine,
} from './agent-line.mts';
import { DONE_STEP, drawnDirectionsOf, sketchProgress, type SketchProgressTracker } from './sketch-progress.mts';
import {
  productScaleVarsOf,
  productThemeImportsOf,
  type ChangedParts,
  scaleVarsOfPart,
  themeCssModuleOf,
  themeVarsOf,
} from './product-theme.mts';
import {
  childQueryOf,
  hostedChildExportOf,
  mergedPartFileOf,
  importedPieceOf,
  partSourceOf,
  mergedPartUsersOf,
  namedPieceIn,
  partParentsOf,
  mergedSdkFileOf,
  partImportPathOf,
  sdkImportPathOf,
  sketchPartOf,
  withSketchPartTags,
} from './merged-parts.mts';
import { systemImportFileOf } from './system-imports.mts';
import { reportLateWrites } from './late-writes.mts';
import { iconOverridesOf, withIconFoundation } from './icon-foundation.mts';
import {
  sdkComponentIdOf,
  sdkComponentModuleOf,
  sdkComponentViewsReading,
  withSdkComponents,
} from './sdk-components.mts';
import { isFolderName, sendJson } from './http.mts';
import { SAMPLE_DATA_DIR } from './product-samples.mts';

type IconOverride = { name: string; svg: string };
import { layoutEntriesOf, layoutOf, recordLayout, recordSwitchFailures, switchFailuresOf } from './sketch-clipped.mts';
import { markReady } from './sketch-ready.mts';
import { startTypeErrorsOf, templateCheckOf, typeErrorsOf, writeEditorTsconfig } from './sketch-typecheck.mts';
import { forgetStudioUrl, recordStudioUrl } from './cell-picture.mts';
import { isPrivateStudio } from './running-studio.mts';
import { type CaseFingerprints, takeSketchCases, untilCompared } from './sketch-recheck.mts';
import {
  beforeFolderOf,
  beforeMergeOf,
  checkedPartsOf,
  markAdaptationSeen,
  markUsersChecking,
} from './sketch-checking.mts';
import { productWidthsOf, type ProductWidth } from './product-widths.mts';
import { layoutTicksHandler } from './layout-ticks-route.mts';
import { rebuildUsersOf } from './sketch-users.mts';
import { requiredFoundationOf } from '../src/app/foundations.mts';
import { tokenUsersOf } from './token-users.mts';
import { packageRebuildHostOf, type PackageRebuild } from './sketch-host.mts';
import { inputNamesOf } from './part-rebuild.mts';
import { spacingFactorsOf } from './spacing-factors.mts';
import { baseOfProduct } from './sdk-base.mts';
import type { SdkDeviation } from './sdk-deviations.mts';
import { configuredSurfaceLevelMinDeltaEOf } from './surface-level-threshold.mts';
import { cssOf } from './source-css.mts';
import { spacingTokenFactorsOf } from '../src/app/foundation-board.mts';
import { typeScaleOf, type TypeScale } from '../src/app/foundation-example.mts';
import { appendViewLog, viewLogFileOf } from './view-log.mts';

export const DIRECTION_ENTRY = 'direction.component.ts';

export type DirectionSummary = {
  key: string;
  round: string | null;
  note: string | null;
  description: string | null;
  cost: string | null;
  readyHints?: string[];
  drawnProblems?: string[];
  entry: string | null;
  host?: { entry: string; query: string };
  users?: { part: string; host: { entry: string; query: string } }[];
  piece?: string | null;
  revision: number;
  themes: string[];
  themeUse?: ThemeUse;
  scale: Record<string, string>;
  iconOverrides?: IconOverride[];
};
export type { NoteSummary };
export type SketchSummary = {
  product: string;
  id: string;
  target: string | null;
  status: string | null;
  rounds: { key: string; title: string | null }[];
  directions: DirectionSummary[];
  widths: ProductWidth[];
  containers: { user: string; width: number | null }[];
  productWidths: number[];
  unchangedUsers: string[];
  picked: string | null;
  picks: Record<string, string>;
  widthPicks: Record<string, string>;
  combined: string | null;
  roundOpen: boolean;
  merges: string | null;
  scope: SketchScope | null;
  rebuildUsers?: { part: string; before: DirectionSummary; after: DirectionSummary }[];
  adapted: { changed: string[]; before: string } | null;
  axes: NonNullable<SketchJson['axes']> | null;
  parent: { sketch: string; direction: string; target: string | null; ofOpenSketch: boolean } | null;
  mode: SubSketchMode | null;
  wayOpen: boolean;
  change: {
    part: string;
    title: string | null;
    entry: string | null;
    notes: string[];
    parts: { part: string; direction: string }[];
  } | null;
  waitsFor: { product: string; sketch: string } | null;
  awaits: string | null;
  /** The merged parts a checking sketch is compared against, oldest first. */
  checkingFor: string[];
  notes: NoteSummary[];
  addressedNotes: NoteSummary[];
  lastNote: string | null;
  discarded: { name: string; reason: string }[];
  progress: string[];
  drawing: string[];
};
export type PartSummary = {
  product: string;
  part: string;
  variant: string | null;
  /** The round the merged direction was drawn in; absent for a merge that stored none. */
  round?: string;
  entry: string;
  themes: string[];
  themeUse?: ThemeUse;
  scale: Record<string, string>;
  /** The scale values a foundations part declares itself. */
  ownScale?: Record<string, string>;
  spacingFactors?: number[];
  surfaceLevelMinDeltaE?: unknown;
  base?: 'sdk' | null;
  typeScale?: TypeScale;
  notes: NoteSummary[];
  changedAt: string | null;
  discarded: { name: string; reason: string }[];
  parent: string | null;
  widths: ProductWidth[];
  inherited?: boolean;
  iconOverrides?: { name: string; svg: string }[];
  /** The SDK component an inherited `components/<name>` shows, with the merged parts that use it. */
  sdk?: { className: string; selector: string; users: string[] };
  /** A merged override of an SDK class: its reason and `-`/`+` lines against the installed SDK, null when unreadable. */
  override?: { className: string; reason: string; diff: string[] | null };
  /** Every deviation of the product from the SDK: rules on an SDK class in its foundations and overridden components. */
  deviations?: SdkDeviation[];
};
export type DesignSummary = { products: string[]; sketches: SketchSummary[]; parts: PartSummary[] };

type CellLook = { themes: string[]; scale: Record<string, string>; iconOverrides: IconOverride[] };

const cellLookOf = (designRoot: string, product: string, changed?: ChangedParts): CellLook => ({
  themes: productThemeImportsOf(designRoot, product, changed),
  scale: productScaleVarsOf(designRoot, product, changed),
  iconOverrides: iconOverridesOf(designRoot, product),
});

// A file another process removes or rewrites mid-read drops its sketch or product until the next change event.
const skippingMidWrite = <T,>(read: () => T, skipped: T): T => {
  try {
    return read();
  } catch (error) {
    if (isMidWriteError(error)) return skipped;
    throw error;
  }
};

const sketchIdsOf = (designRoot: string, product: string) => {
  const sketchesRoot = join(designRoot, product, 'sketches');

  return subdirectories(sketchesRoot).filter((id) =>
    skippingMidWrite(
      () => existsSync(join(sketchesRoot, id, 'sketch.json')) && isLayoutV2Sketch(join(sketchesRoot, id)),
      false,
    ),
  );
};

const foundationScaleOf = (entry: string) => {
  const ownScale = scaleVarsOfPart(entry);
  const source = readFileSync(entry, 'utf8');
  const css = cssOf(source);
  const spacingFactors =
    ownScale['--et-spacing'] !== undefined
      ? (spacingTokenFactorsOf(css.join('\n')) ?? spacingFactorsOf(source))
      : undefined;
  const typeScale = typeScaleOf(css);

  return { ownScale, spacingFactors, ...(typeScale.steps.length ? { typeScale } : {}) };
};

const partsOf = (designRoot: string, product: string): PartSummary[] => {
  const file = join(designRoot, product, 'merged.json');

  if (!existsSync(file)) return [];

  const { themes, scale, iconOverrides } = cellLookOf(designRoot, product);
  const merged = Object.entries(
    readJson<
      Record<
        string,
        | string
        | {
            variant?: string;
            round?: string;
            changedAt?: string;
            discarded?: { name: string; reason: string }[];
            parent?: string;
          }
      >
    >(file),
  );
  const parents = partParentsOf(
    new Map(merged.map(([part, value]) => [part, typeof value === 'string' ? null : (value.parent ?? null)])),
    mergedPartUsersOf(designRoot, product),
  );
  const placedOf = placedThemesOf(designRoot, product);
  let colorPairs: PlacedColorPair[] | undefined;

  return merged.flatMap(([part, value]) => {
    const entry = join(designRoot, product, part, DIRECTION_ENTRY);
    const notes = openPartNotesOf(designRoot, product, part).map(({ id, note }) => ({
      id,
      text: note.text,
      round: null,
      direction: null,
      point: null,
      width: null,
      addressed: null,
    }));

    return existsSync(entry)
      ? [
          {
            product,
            part,
            variant: typeof value === 'string' ? null : (value.variant ?? null),
            ...(typeof value !== 'string' && value.round ? { round: value.round } : {}),
            entry,
            themes,
            themeUse: themeUseOf(placedOf(part), readFileSync(entry, 'utf8')),
            scale,
            iconOverrides,
            notes,
            changedAt: typeof value === 'string' ? null : (value.changedAt ?? null),
            discarded:
              typeof value === 'string' ? [] : (value.discarded ?? []).map(({ name, reason }) => ({ name, reason })),
            parent: parents.get(part) ?? null,
            widths: part.startsWith('pages/') ? productWidthsOf(designRoot, product) : [],
            ...(part.startsWith('foundations/')
              ? {
                  ...foundationScaleOf(entry),
                  placedColorPairs: (colorPairs ??= placedColorPairsOf(designRoot, product)),
                  surfaceLevelMinDeltaE: configuredSurfaceLevelMinDeltaEOf(designRoot, product),
                  base: product === SDK_PRODUCT ? 'sdk' : baseOfProduct(designRoot, product),
                }
              : {}),
          },
        ]
      : [];
  });
};

const parentOf = (designRoot: string, product: string, child: SketchJson, link: NonNullable<SketchJson['parent']>) => {
  const file = join(sketchDirOf(designRoot, product, link.sketch), 'sketch.json');
  const parent = existsSync(file) ? readJson<SketchJson>(file) : null;

  return {
    ...link,
    target: parent ? (parent.target ?? null) : (mergedPartOfSketch(designRoot, product, link.sketch)?.part ?? null),
    ofOpenSketch: !!parent && isChildOfOpenSketch(child, parent),
  };
};

const awaitedOf = (designRoot: string, product: string, id: string, json: SketchJson) => {
  const awaited = awaitedBlocksOf(designRoot, product, id, json);

  return awaited ? awaitedBlocksText(awaited) : null;
};

const showsAPage = (designRoot: string, product: string, json: SketchJson) =>
  !!json.target?.startsWith('pages/') ||
  !!(json.parent && parentOf(designRoot, product, json, json.parent).target?.startsWith('pages/'));

const hostEntryOf = (designRoot: string, product: string, json: SketchJson) =>
  parentHostOf(designRoot, product, json)?.entry ?? null;

/** The merged parts that import the changed part, each with the entry that renders a direction inside it. */
const changeUsersOf = (
  designRoot: string,
  product: string,
  json: SketchJson,
  usersByPart: () => Map<string, string[]>,
) => {
  if (!json.change || json.target !== json.change.part) return [];

  const users = [
    ...new Set([
      ...(usersByPart().get(json.change.part) ?? []),
      ...tokenUsersOf(designRoot, product, json.change.part),
    ]),
  ];

  return users.flatMap((part) => {
    const entry = join(designRoot, product, part, DIRECTION_ENTRY);

    return existsSync(entry) ? [{ part, entry }] : [];
  });
};

const summaryOfNote = ({ id, note }: { id: string; note: NoteFile }): NoteSummary => ({
  id,
  text: note.text,
  round: note.sketch?.round ?? null,
  direction: note.sketch?.round ? null : (note.sketch?.variant ?? null),
  point: note.point ?? null,
  width: note.width ?? null,
  addressed: note.addressed ? { by: note.addressed.by, reason: note.addressed.reason } : null,
});

const pieceOf = (users: { entry: string }[], part: string, partSource: string) =>
  users.reduce<string | null>((found, user) => found ?? importedPieceOf(user.entry, part, partSource), null);

const changeOf = (designRoot: string, product: string, change: NonNullable<SketchJson['change']>) => {
  const entry = join(designRoot, product, change.part, DIRECTION_ENTRY);
  const texts = new Map(notesOf(designRoot, product).map(({ id, note }) => [id, note.text]));

  return {
    part: change.part,
    title: change.title ?? null,
    entry: existsSync(entry) ? entry : null,
    notes: change.notes.flatMap((id) => texts.get(id) ?? []),
    parts: change.parts ?? [],
  };
};

const CHOICE_STEP = 'wartet auf deine Wahl';

const SDK_STEP = 'wartet auf das SDK';

const importsRebuiltPart = (source: string, imported: string) =>
  source.includes(`'${imported}'`) || source.includes(`"${imported}"`);

const packageRebuildOf = (target: string, afterEntry: string): PackageRebuild | null => {
  const look = ownLookOf(afterEntry);

  return look?.selector
    ? {
        tag: `et-${target.split('/')[1]}`,
        selector: look.selector,
        inputs: inputNamesOf(look.source),
        imported: sdkImportPathOf(target),
      }
    : null;
};

const rendersRebuildInPlace = (source: string, target: string, afterEntry: string) => {
  const rebuild = packageRebuildOf(target, afterEntry);

  return importsRebuiltPart(source, sdkImportPathOf(target)) || (!!rebuild && !!packageRebuildHostOf(source, rebuild));
};

const rebuildPairsOf = (designRoot: string, product: string, sketch: string, json: SketchJson, look: CellLook) => {
  const { scope, target } = json;

  if (!scope?.consumer || !target || json.status !== 'ready') return [];

  return rebuildUsersOf(designRoot, product, sketch).map(({ part, entry, afterEntry, revision }) => {
    const before = { key: part, round: null, note: null, description: null, cost: null, entry, revision: 0, ...look };
    const query = new URLSearchParams({ rebuildPreview: `${product}/${sketch}`, revision: String(revision) });
    const hosted = rendersRebuildInPlace(ownLookOf(entry)?.source ?? '', target, afterEntry);

    return {
      part,
      before,
      after: {
        ...before,
        entry: afterEntry,
        revision,
        ...(hosted ? { host: { entry, query: `${query}&lang.ts` } } : {}),
      },
    };
  });
};

const adaptedOf = (sketchRoot: string, json: SketchJson, merges: string | null) => {
  if (json.status !== 'checking' || !json.recheck?.adaptedAt || !merges) return null;

  const before = join(sketchRoot, beforeFolderOf(merges), DIRECTION_ENTRY);

  return existsSync(before) ? { changed: json.recheck.changed, before } : null;
};

const waitsForChoice = (json: SketchJson) =>
  !!json.change?.notes.length && !json.mode && !json.waitsFor && json.status !== 'ready';

const sketchesOf = (
  designRoot: string,
  product: string,
  lookOf: (json: SketchJson, sketchRoot: string) => CellLook,
  progress?: SketchProgressTracker,
) => {
  let usersByPart: Map<string, string[]> | null = null;
  const usersOf = () => (usersByPart ??= mergedPartUsersOf(designRoot, product));
  let placedByPart: ReturnType<typeof placedThemesOf> | null = null;
  const placedOf = (part: string | undefined) => {
    placedByPart ??= placedThemesOf(designRoot, product);

    return part ? placedByPart(part) : placedByPart('');
  };
  const themeUseIn = (json: SketchJson, entry: string) => {
    const source = existsSync(entry) ? readFileSync(entry, 'utf8') : '';

    return json.scope
      ? scopedThemeUseOf([json.scope.theme, ...json.scope.forms.map(({ theme }) => theme)], source)
      : themeUseOf(placedOf(json.change?.part ?? json.target ?? undefined), source);
  };

  const summaryOf = (id: string): SketchSummary => {
    const sketchRoot = sketchDirOf(designRoot, product, id);
    const json = readJson<SketchJson>(join(sketchRoot, 'sketch.json'));
    const state = progress?.stateOf(product, id);

    const notes = openNotesOf(designRoot, product, json);
    const look = lookOf(json, sketchRoot);
    const rebuildUsers = rebuildPairsOf(designRoot, product, id, json, look);
    const hostEntry = hostEntryOf(designRoot, product, json);
    const users = changeUsersOf(designRoot, product, json, usersOf);
    const piece =
      json.change && users.length
        ? pieceOf(users, json.change.part, partSourceOf(designRoot, product, json.change.part))
        : null;
    const done = json.status === 'ready' && !state?.drawsAfterReady;
    const drawing = json.status === 'ready' && state?.drawsAfterReady ? drawnDirectionsOf(state.steps) : [];
    const merges = mergedDirectionOf(sketchRoot, json) ?? null;
    const directionKeys = directionKeysOf(sketchRoot, json);

    return {
      product,
      id,
      target: json.target ?? null,
      status: json.status ?? null,
      rounds: (json.rounds ?? [{ key: roundOf(json, ''), title: null }]).map((round) => ({
        key: round.key,
        title: round.title ?? null,
      })),
      directions: directionKeys.map((key) => {
        const entry = join(sketchRoot, key, DIRECTION_ENTRY);

        return {
          key,
          round: roundOf(json, key),
          from: json.variantInfo?.[key]?.from ?? null,
          note: json.variantInfo?.[key]?.note ?? null,
          description: json.variantInfo?.[key]?.description ?? null,
          cost: json.variantInfo?.[key]?.cost ?? null,
          readyHints: json.variantInfo?.[key]?.readyHints ?? [],
          drawnProblems: freshDrawnProblemsOf(sketchRoot, key, json),
          entry: existsSync(entry) ? entry : null,
          ...(hostEntry ? { host: { entry: hostEntry, query: childQueryOf(id, key), parent: true } } : {}),
          ...(users.length
            ? {
                users: users.map((user) => ({
                  part: user.part,
                  host: { entry: user.entry, query: childQueryOf(id, key) },
                })),
                piece,
              }
            : json.parent && existsSync(entry)
              ? { piece: namedPieceIn(entry)?.name ?? null }
              : {}),
          revision: state?.revisionOf(key) ?? 0,
          ...look,
          ...(users.length && existsSync(entry) && requiredFoundationOf(json.change?.part ?? '')
            ? { scale: { ...look.scale, ...scaleVarsOfPart(entry) } }
            : {}),
          themeUse: themeUseIn(json, entry),
        };
      }),
      widths: showsAPage(designRoot, product, json) ? productWidthsOf(designRoot, product) : [],
      containers: json.change?.containers ?? [],
      productWidths: productWidthsOf(designRoot, product).map(({ width }) => width),
      unchangedUsers: json.unchangedUsers ?? [],
      picked: json.direction?.variant ?? null,
      picks: roundPicksOf(json),
      widthPicks: json.widthPicks ?? {},
      combined: json.roundRequest ? null : (lastCombinedDirectionOf(json) ?? null),
      roundOpen: Boolean(json.roundRequest),
      merges,
      adapted: adaptedOf(sketchRoot, json, merges),
      scope: json.scope ?? null,
      ...(rebuildUsers.length ? { rebuildUsers } : {}),
      axes: json.axes ?? null,
      parent: json.parent ? parentOf(designRoot, product, json, json.parent) : null,
      mode: json.mode ?? null,
      wayOpen: wayOpenOf(json),
      change: json.change ? changeOf(designRoot, product, json.change) : null,
      waitsFor: json.waitsFor ?? null,
      awaits: awaitedOf(designRoot, product, id, json),
      checkingFor: json.status === 'checking' ? checkedPartsOf(json).map(({ part }) => part) : [],
      notes: notes.map(summaryOfNote),
      addressedNotes: addressedNotesOf(designRoot, product, json).map((entry) => {
        const summary = summaryOfNote(entry);
        const round = entry.note.addressed?.round;
        if (summary.addressed?.reason === 'round' && round) {
          summary.addressed.openedRound = {
            key: round,
            directions: directionKeys.filter((key) => roundOf(json, key) === round),
          };
        }

        return summary;
      }),
      lastNote: lastNoteOf(designRoot, product, json),
      discarded: (json.discarded ?? []).map(({ name, reason }) => ({ name, reason })),
      drawing,
      progress: waitsForChoice(json)
        ? [CHOICE_STEP]
        : json.waitsFor && json.status !== 'ready'
          ? [SDK_STEP]
          : done
            ? [...(state?.steps ?? []), DONE_STEP]
            : (state?.steps ?? []),
    };
  };

  return sketchIdsOf(designRoot, product).flatMap((id) => skippingMidWrite(() => [summaryOf(id)], []));
};

/** With `sdkRoot`, product `sdk` is the v2 sketches of that checkout; its v1 parts and `merged.json` stay unread. */
export const readDesign = (
  projectRoot: string,
  progress?: SketchProgressTracker,
  sdkRoot: string | null = null,
  sdkProgress: SketchProgressTracker | undefined = progress,
): DesignSummary => {
  const designRoot = designRootOf(projectRoot);
  const products = subdirectories(designRoot).filter((product) => !sdkRoot || product !== SDK_PRODUCT);
  const sdkSketches = sdkRoot
    ? skippingMidWrite(
        () =>
          sketchesOf(
            designRootOf(sdkRoot),
            SDK_PRODUCT,
            (json) => {
              if (json.sdkFor) return cellLookOf(designRoot, json.sdkFor.product);
              const consumer = json.scope?.consumer;

              return consumer
                ? cellLookOf(designRootOf(consumer.project), consumer.product)
                : { themes: [], scale: {}, iconOverrides: [] };
            },
            sdkProgress,
          ),
        [],
      )
    : [];

  const configFile = join(designRoot, 'config.json');
  const configured = skippingMidWrite(
    () =>
      existsSync(configFile)
        ? Object.keys(readJson<{ products?: Record<string, unknown> }>(configFile).products ?? {})
        : [],
    [],
  );

  return {
    products: [...new Set([...products, ...configured])].filter((product) => !sdkRoot || product !== SDK_PRODUCT),
    sketches: [
      ...products.flatMap((product) =>
        skippingMidWrite(
          () =>
            sketchesOf(
              designRoot,
              product,
              (json, sketchRoot) =>
                cellLookOf(
                  designRoot,
                  product,
                  json.change?.parts ? { sketchRoot, parts: json.change.parts } : undefined,
                ),
              progress,
            ),
          [],
        ),
      ),
      ...sdkSketches,
    ],
    parts: products.flatMap((product) =>
      skippingMidWrite(() => {
        const options = { designRoot, product, look: cellLookOf(designRoot, product) };

        return withSdkComponents(withIconFoundation(partsOf(designRoot, product), options), options);
      }, []),
    ),
  };
};

type ActionBody = {
  product?: string;
  sketch?: string;
  text?: string;
  round?: string;
  direction?: string;
  point?: { x: number; y: number };
  width?: string;
  elements?: string[];
  cell?: string;
  failures?: string[];
  fingerprints?: unknown;
  mode?: string;
  part?: string;
  reason?: string;
  rows?: string;
  columns?: string;
};

const isFingerprints = (value: unknown): value is CaseFingerprints =>
  !!value &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  Object.values(value).every((fingerprint) => fingerprint === null || typeof fingerprint === 'string');

const bodyOf = (req: IncomingMessage) =>
  new Promise<ActionBody>((resolve, reject) => {
    let text = '';

    req.on('data', (chunk: Buffer) => (text += chunk.toString('utf8')));
    req.on('end', () => {
      try {
        resolve(JSON.parse(text || '{}') as ActionBody);
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });

const compilesWith = (server: ViteDevServer) => async (file: string) => {
  for (const module of server.moduleGraph.getModulesByFile(file) ?? []) server.moduleGraph.invalidateModule(module);

  try {
    await server.transformRequest(`/@fs${file}`);

    return true;
  } catch {
    return false;
  }
};

export const DIRECTION_CHANGED_EVENT = 'studio:direction-changed';

const directionFolderOf = (designRoot: string, file: string) => {
  const [product, area, id, direction, ...rest] = relative(designRoot, file).split(sep);

  if (area !== 'sketches') return product && area && id && direction ? join(designRoot, product, area, id) : null;

  return product && id && direction && rest.length > 0 ? join(designRoot, product, area, id, direction) : null;
};

export const sampleProductFolderOf = (designRoot: string, file: string) => {
  const [product, area] = relative(designRoot, file).split(sep);

  return product && area === SAMPLE_DATA_DIR ? join(designRoot, product) : null;
};

const withDesignImporters = (designRoot: string, modules: EnvironmentModuleNode[]) => {
  const found = new Set<EnvironmentModuleNode>();
  const visit = (module: EnvironmentModuleNode) => {
    if (found.has(module) || !module.file?.startsWith(designRoot)) return;
    found.add(module);
    for (const importer of module.importers) visit(importer);
  };

  for (const module of modules) visit(module);

  return [...found];
};

const importersOfMovedSketchPart = (designRoot: string, file: string, modules: Iterable<EnvironmentModuleNode>) => {
  const target = basename(file) === 'sketch.json' && existsSync(file) ? readJson<SketchJson>(file).target : null;

  if (!target) return [];

  const sketchDir = dirname(file);
  const importPath = partImportPathOf(target);

  const isDirectionEntry = (path: string | null) =>
    !!path && dirname(dirname(path)) === sketchDir && basename(path) === DIRECTION_ENTRY;

  return [...modules].flatMap((module) =>
    isDirectionEntry(module.file)
      ? [...module.importers].filter(
          (importer) =>
            !!importer.id &&
            !importer.file?.startsWith(`${sketchDir}${sep}`) &&
            mergedPartFileOf(designRoot, importPath, importer.id) !== module.file,
        )
      : [],
  );
};

/**
 * Keeps @oxc-angular/vite from reloading the page for a design file: it sends `full-reload` for every class-body
 * edit of a component. The sketch store re-creates the one cell instead.
 */
export const withoutDesignReloads = (plugins: Plugin[], projectRoot: string, sdkRoot: string | null = null) => {
  const designRoots = [projectRoot, ...(sdkRoot ? [sdkRoot] : [])].map((root) => `${designRootOf(root)}${sep}`);

  for (const plugin of plugins) {
    const hook = plugin.handleHotUpdate;

    if (typeof hook !== 'function') continue;

    plugin.handleHotUpdate = function (ctx) {
      if (!designRoots.some((root) => ctx.file.startsWith(root))) return hook.call(this, ctx);

      const ws = new Proxy(ctx.server.ws, {
        get: (target, key) => (key === 'send' ? () => undefined : Reflect.get(target, key)),
      });
      const server = new Proxy(ctx.server, { get: (target, key) => (key === 'ws' ? ws : Reflect.get(target, key)) });

      return Promise.resolve(hook.call(this, { ...ctx, server })).then(() => []);
    };
  }

  return plugins;
};

const rebuildPreviewOf = (projectRoot: string, sdkRoot: string | null, importer: string | undefined) => {
  const [entry, query] = importer?.split('?') ?? [];
  if (!entry || !query) return null;

  const params = new URLSearchParams(query);
  const [product, sketch] = (params.get('rebuildPreview') ?? '').split('/');
  if (!product || !sketch || !isFolderName(product) || !isFolderName(sketch)) return null;

  const designRoot = designRootOf(product === SDK_PRODUCT && sdkRoot ? sdkRoot : projectRoot);
  const user = rebuildUsersOf(designRoot, product, sketch).find(
    (user) => user.entry === entry && String(user.revision) === params.get('revision'),
  );
  if (!user) return null;

  const target = readJson<SketchJson>(join(sketchDirOf(designRoot, product, sketch), 'sketch.json')).target;

  return target ? { target, afterEntry: user.afterEntry } : null;
};

/** Runs before the Angular compiler: a host's template must name the board of the sketch direction its import resolves to. */
export const sketchPartHosts = (projectRoot: string, sdkRoot = sdkRootOf()): Plugin => ({
  name: 'studio-v2-sketch-part-hosts',
  enforce: 'pre',
  transform: {
    order: 'pre',
    filter: { id: /\.ts(?:\?.*)?$/u, code: /@design(?:-sdk)?\/|\bet-/u },
    handler(code, id) {
      const designRoot = designRootOf(projectRoot);
      if (!id.startsWith(`${designRoot}${sep}`)) return null;

      const tagged = withSketchPartTags(designRoot, code, id);
      const child = hostedChildExportOf(designRoot, code, id);
      const rebuild = rebuildPreviewOf(projectRoot, sdkRoot, id);

      if (rebuild && importsRebuiltPart(code, sdkImportPathOf(rebuild.target))) {
        const tag = `et-${rebuild.target.split('/')[1]}`;
        const selector = ownLookOf(rebuild.afterEntry)?.selector;
        const host = tagged ?? code;
        const preview = selector
          ? host.replace(/(<\/?)([\w.-]+)(?=[\s/>])/gu, (match, opening: string, name: string) =>
              name === tag ? `${opening}${selector}` : match,
            )
          : host;

        return { code: `${preview}\nexport * as ɵhostedChild from '${sdkImportPathOf(rebuild.target)}';\n`, map: null };
      }

      const packaged = rebuild && packageRebuildOf(rebuild.target, rebuild.afterEntry);
      const placed = packaged && packageRebuildHostOf(tagged ?? code, packaged);
      if (placed) return { code: placed, map: null };

      return tagged === null && child === null ? null : { code: `${tagged ?? code}${child ?? ''}`, map: null };
    },
  },
});

/** The source each inherited SDK view module was last loaded with: an unchanged source sends no change event. */
const sdkViewSources = new Map<string, string>();

export const sketchStore = (projectRoot: string, sdkRoot: string | null = null): Plugin => ({
  name: 'studio-v2-sketch-store',
  config: async (config) => {
    const { searchForWorkspaceRoot } = await import('vite');

    return {
      server: {
        fs: {
          allow: [searchForWorkspaceRoot(config.root ?? process.cwd()), projectRoot, ...(sdkRoot ? [sdkRoot] : [])],
        },
      },
    };
  },
  /**
   * No design file takes Vite's HMR path: a direction module has no importer, so Vite would reload the page for it.
   * The cell of a changed direction re-imports it on the event instead.
   */
  resolveId: {
    // Must run before Vite's resolver: the product's editor tsconfig.json maps @design/* to one fixed direction.
    order: 'pre',
    handler(id, importer, options) {
      const sdkComponent = sdkComponentIdOf(designRootOf(projectRoot), id);
      if (sdkComponent) return sdkComponent;
      if (id.startsWith('@design-sdk/')) {
        const rebuild = rebuildPreviewOf(projectRoot, sdkRoot, importer);
        if (rebuild && id === sdkImportPathOf(rebuild.target)) return rebuild.afterEntry;
      }
      const sketchPart = sketchPartOf(designRootOf(projectRoot), id, importer);

      // The dependency scan cannot load an id with a query; a failed scan reloads every open cell mid-import.
      if (sketchPart && (options as { scan?: boolean } | undefined)?.scan) return sketchPart.file;
      if (sketchPart) return `${sketchPart.file}?studio-v=${Math.trunc(statSync(sketchPart.file).mtimeMs)}&lang.ts`;

      return (
        systemImportFileOf([projectRoot, ...(sdkRoot ? [sdkRoot] : [])].map(designRootOf), id, importer) ??
        mergedPartFileOf(designRootOf(projectRoot), id, importer) ??
        (sdkRoot ? mergedSdkFileOf(join(designRootOf(sdkRoot), SDK_PRODUCT, SDK_MERGED_DIR), id) : null)
      );
    },
  },
  load(id) {
    const source = sdkComponentModuleOf(designRootOf(projectRoot), id);
    if (source) sdkViewSources.set(id, source);

    return source;
  },
  hotUpdate: {
    order: 'post',
    handler({ type, file, modules, timestamp }) {
      const designRoot = [projectRoot, ...(sdkRoot ? [sdkRoot] : [])]
        .map(designRootOf)
        .find((root) => file.startsWith(`${root}${sep}`));

      if (!designRoot) return undefined;

      if (this.environment.name !== 'client') return [];

      const deleted = type === 'delete';
      const changed = withDesignImporters(designRoot, [
        ...modules,
        ...(this.environment.moduleGraph.getModulesByFile(file) ?? []),
        ...(deleted
          ? []
          : importersOfMovedSketchPart(designRoot, file, this.environment.moduleGraph.idToModuleMap.values())),
      ]);
      const sdkViews = sdkComponentViewsReading(designRoot, file);
      const sdkViewModules = sdkViews
        ? [...this.environment.moduleGraph.idToModuleMap.values()].filter(
            ({ id }) =>
              !!id &&
              sdkViews.owns(id) &&
              sdkComponentModuleOf(designRootOf(projectRoot), id) !== sdkViewSources.get(id),
          )
        : [];
      const deletedFolder = deleted ? directionFolderOf(designRoot, file) : null;
      // A deleted direction gets no event: its cell would fetch it again and get a 404. Its importers re-import.
      const folders = new Set(
        [...(deleted ? [] : [file]), ...changed.map((module) => module.file ?? '')].flatMap((path) => {
          const folder = directionFolderOf(designRoot, path);

          return folder && folder !== deletedFolder && (!deleted || existsSync(path)) ? [folder] : [];
        }),
      );

      if (sdkViews && sdkViewModules.length) folders.add(sdkViews.folder);
      const sampleFolder = sampleProductFolderOf(designRoot, file);
      if (sampleFolder) folders.add(sampleFolder);
      if (!folders.size) return [];

      for (const module of [...changed, ...sdkViewModules])
        this.environment.moduleGraph.invalidateModule(module, new Set(), timestamp, true);
      appendViewLog(viewLogFileOf(designRootOf(projectRoot)), [
        { at: Date.now(), kind: 'hmr', file, from: 'server', folders: [...folders] },
      ]);
      for (const folder of folders)
        this.environment.hot.send({ type: 'custom', event: DIRECTION_CHANGED_EVENT, data: { folder } });

      return [];
    },
  },
  configureServer(server) {
    const privateRender = isPrivateStudio();
    if (!privateRender) {
      writeAgentLauncher(projectRoot, undefined, sdkRoot ?? undefined);
      writeAgentLine(projectRoot);
      if (!toolIsInside(projectRoot, agentScriptOf())) removeOldDesignTools(projectRoot);
    }
    const designRoot = designRootOf(projectRoot);
    const sdkDesignRoot = sdkRoot ? designRootOf(sdkRoot) : null;
    const progress = sketchProgress({ designRoot, compiles: compilesWith(server) });
    const sdkProgress = sdkDesignRoot
      ? sketchProgress({ designRoot: sdkDesignRoot, compiles: compilesWith(server) })
      : null;
    const isUnder = (root: string, file: string) => file.startsWith(`${root}${sep}`);
    const isSdkFile = (file: string) => !!sdkDesignRoot && isUnder(join(sdkDesignRoot, SDK_PRODUCT), file);
    const isDesignFile = (file: string) => isUnder(designRoot, file) || isSdkFile(file);
    const progressOfFile = (file: string) => (isSdkFile(file) && sdkProgress) || progress;
    const isSdk = (product: string) => product === SDK_PRODUCT && !!sdkDesignRoot;
    const rootOf = (product: string) => (isSdk(product) && sdkDesignRoot) || designRoot;
    const progressOf = (product: string) => (isSdk(product) && sdkProgress) || progress;
    const listeners = new Set<ServerResponse>();
    let pending: ReturnType<typeof setTimeout> | null = null;

    // The old Studio writes the same tsconfig.json files in the checkout that holds this tool.
    const productDirs = () =>
      privateRender || toolIsInside(projectRoot, agentScriptOf())
        ? []
        : subdirectories(designRoot)
            .map((product) => join(designRoot, product))
            .filter((dir) => existsSync(join(dir, 'sketches')) || existsSync(join(dir, 'merged.json')));
    const isEditorTsconfig = (file: string) => productDirs().some((dir) => file === join(dir, 'tsconfig.json'));
    const writeEditorTsconfigs = () => {
      for (const dir of productDirs()) writeEditorTsconfig(dir);
    };
    // A design file caught mid-write by another process does not parse; its next change event reads it again.
    const skipMidWrite = (work: () => void) => {
      try {
        work();
      } catch {
        return;
      }
    };

    writeEditorTsconfigs();

    const announce = () => {
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => {
        pending = null;
        skipMidWrite(writeEditorTsconfigs);
        for (const res of listeners) res.write('data: changed\n\n');
      }, 50);
    };

    const stopSessionWatches = [progress, ...(sdkProgress ? [sdkProgress] : [])].map((tracker) =>
      tracker.watchSession(announce),
    );
    server.httpServer?.on('close', () => stopSessionWatches.forEach((stop) => stop()));

    const write = (file: string, content: string | Buffer) => {
      progressOfFile(file).own(file, content);
      writeFileMaking(file, content);
    };

    for (const product of subdirectories(designRoot))
      for (const id of sketchIdsOf(designRoot, product))
        progress.know(product, id, join(sketchDirOf(designRoot, product, id), 'sketch.json'));
    if (sdkDesignRoot && sdkProgress)
      for (const id of sketchIdsOf(sdkDesignRoot, SDK_PRODUCT))
        sdkProgress.know(SDK_PRODUCT, id, join(sketchDirOf(sdkDesignRoot, SDK_PRODUCT, id), 'sketch.json'));

    server.httpServer?.on('listening', () => recordStudioUrl(designRoot, server.httpServer?.address() ?? null));
    server.httpServer?.on('close', () => forgetStudioUrl(designRoot));

    server.watcher.add([designRoot, ...(sdkDesignRoot ? [join(sdkDesignRoot, SDK_PRODUCT)] : [])]);
    reportLateWrites(server.watcher, isDesignFile);

    const settle = (designRoot: string, product: string, sketch: string) =>
      skipMidWrite(() => settleBaseCaseChange({ designRoot, product, sketch, write }));

    const settleChanges = (root: string, product: string) => {
      for (const id of sketchIdsOf(root, product)) settle(root, product, id);
    };

    if (!privateRender) for (const product of subdirectories(designRoot)) settleChanges(designRoot, product);

    const settleChangeOf = (file: string) => {
      const match = /([^\\/]+)[\\/]sketches[\\/]([^\\/]+)[\\/]sketch\.json$/u.exec(file);
      const root = isSdkFile(file) ? sdkDesignRoot : designRoot;

      if (match?.[1] && match[2] && root) settle(root, match[1], match[2]);
    };

    let queue = Promise.resolve();

    const onFile = (file: string) => {
      if (!isDesignFile(file) || file.endsWith('.tmp') || isEditorTsconfig(file)) return;
      if (!privateRender) settleChangeOf(file);
      queue = queue
        .then(() =>
          progressOfFile(file)
            .changed(file)
            .catch(() => undefined),
        )
        .finally(announce);
    };

    server.watcher.on('add', onFile);
    server.watcher.on('change', onFile);
    server.watcher.on('unlink', (file) => isDesignFile(file) && announce());
    server.watcher.on('unlinkDir', onFile);

    server.middlewares.use('/api/design', (_req, res) =>
      sendJson(res, 200, readDesign(projectRoot, progress, sdkRoot, sdkProgress ?? progress)),
    );

    server.middlewares.use('/api/events', (req, res) => {
      res.setHeader('content-type', 'text/event-stream');
      res.setHeader('cache-control', 'no-cache');
      res.write(': open\n\n');
      listeners.add(res);
      req.on('close', () => listeners.delete(res));
    });

    const themeVars = themeVarsOf(themeCssModuleOf(projectRoot, fileURLToPath(new URL('../../..', import.meta.url))));

    themeVars.catch(() => undefined);

    const action = (
      route: string,
      run: (body: ActionBody & { product: string; sketch: string }) => ActionResult | Promise<ActionResult>,
    ) =>
      server.middlewares.use(route, (req, res, next) => {
        if (req.method !== 'POST') return next();

        bodyOf(req)
          .then(
            ({ product, sketch, ...body }) =>
              product && sketch && isFolderName(product) && isFolderName(sketch)
                ? run({ ...body, product, sketch })
                : { ok: false as const, reason: 'Produkt und Sketch fehlen.' },
            () => null,
          )
          .then(
            (result) => {
              if (!result) return sendJson(res, 400, { ok: false, reason: 'Ungültige Anfrage.' });

              announce();
              sendJson(res, result.ok ? 200 : 409, result);
            },
            (error: unknown) => sendJson(res, 500, { ok: false, reason: String(error) }),
          );
      });

    server.middlewares.use('/api/layout', (req, res, next) => {
      if (req.method !== 'POST') return next();

      bodyOf(req).then(
        ({ product, sketch, direction, cell, elements }) => {
          if (!product || !sketch || !direction || !isFolderName(product) || !isFolderName(sketch))
            return sendJson(res, 400, { ok: false, reason: 'Ungültige Anfrage.' });

          const at = typeof cell === 'string' && isFolderName(cell) ? `${direction}@${cell}` : direction;
          recordLayout(rootOf(product), product, sketch, at, layoutEntriesOf(elements));
          sendJson(res, 200, { ok: true });
        },
        () => sendJson(res, 400, { ok: false, reason: 'Ungültige Anfrage.' }),
      );
    });

    server.middlewares.use('/api/switches', (req, res, next) => {
      if (req.method !== 'POST') return next();

      bodyOf(req).then(
        ({ product, sketch, direction, failures }) => {
          if (!product || !sketch || !direction || !isFolderName(product) || !isFolderName(sketch))
            return sendJson(res, 400, { ok: false, reason: 'Ungültige Anfrage.' });

          recordSwitchFailures(
            rootOf(product),
            product,
            sketch,
            direction,
            Array.isArray(failures) ? failures.map(String) : [],
          );
          sendJson(res, 200, { ok: true });
        },
        () => sendJson(res, 400, { ok: false, reason: 'Ungültige Anfrage.' }),
      );
    });

    server.middlewares.use('/api/sketch-cases', (req, res, next) => {
      if (req.method !== 'POST') return next();

      bodyOf(req).then(
        ({ product, sketch, fingerprints }) => {
          if (!product || !sketch || !isFolderName(product) || !isFolderName(sketch) || !isFingerprints(fingerprints))
            return sendJson(res, 400, { ok: false, reason: 'Ungültige Anfrage.' });

          sendJson(res, 200, { ok: true, ...takeSketchCases(rootOf(product), product, sketch, fingerprints) });
        },
        () => sendJson(res, 400, { ok: false, reason: 'Ungültige Anfrage.' }),
      );
    });

    server.middlewares.use('/api/layout-ticks', layoutTicksHandler(rootOf));

    action('/api/note', ({ product, sketch, text, round, direction, point, width }) => {
      const on: NoteOn | null = round
        ? { round }
        : direction
          ? { direction, ...(point ? { point } : {}), ...(width ? { width } : {}) }
          : null;

      return on
        ? writeNote({ designRoot: rootOf(product), product, sketch, on, text: text ?? '', write })
        : { ok: false, reason: 'Die Notiz braucht eine Runde oder eine Richtung.' };
    });
    server.middlewares.use('/api/part-note', (req, res, next) => {
      if (req.method !== 'POST') return next();

      bodyOf(req).then(
        ({ product, part, text }) => {
          if (!product || !part || !isFolderName(product) || !/^[\w.-]+\/[\w.-]+$/u.test(part))
            return sendJson(res, 400, { ok: false, reason: 'Ungültige Anfrage.' });

          const result = writePartNote({ designRoot, product, part, text: text ?? '', write });

          announce();
          sendJson(res, result.ok ? 200 : 409, result);
        },
        () => sendJson(res, 400, { ok: false, reason: 'Ungültige Anfrage.' }),
      );
    });
    action('/api/round', ({ product, sketch }) => startRound({ designRoot: rootOf(product), product, sketch, write }));
    action('/api/pick', ({ product, sketch, direction, width }) => {
      const result = pickDirection({
        designRoot: rootOf(product),
        product,
        sketch,
        direction: direction ?? '',
        ...(width ? { width } : {}),
        write,
      });
      if (result.ok) mergePickedPageFoundations({ designRoot: rootOf(product), product, sketch, write });

      return result;
    });
    action('/api/axes', ({ product, sketch, rows, columns }) =>
      pickAxes({ designRoot: rootOf(product), product, sketch, rows: rows ?? '', columns: columns ?? '', write }),
    );
    action('/api/sub-sketch-mode', ({ product, sketch, mode }) =>
      chooseSubSketchMode({ designRoot: rootOf(product), product, sketch, mode: mode ?? '', write }),
    );
    action('/api/merge', async ({ product, sketch }) => {
      const designRoot = rootOf(product);
      await untilCompared(designRoot, product, sketch);
      const sketchFile = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
      const json = existsSync(sketchFile) ? readJson<SketchJson>(sketchFile) : undefined;
      const changedParts = json?.change?.parts?.map((entry) => entry.part) ?? [];
      const part = changedParts.length ? undefined : json?.target?.split('@')[0];
      const pending = part ? beforeMergeOf(designRoot, product, sketch) : null;
      const fontsBefore = usedFontPathsOf(designRoot, product);
      const result = mergeSketch({
        designRoot,
        product,
        sketch,
        isRed: (direction) => progressOf(product).stateOf(product, sketch).isRed(direction),
        write,
      });

      if (result.ok && product !== SDK_PRODUCT)
        for (const merged of part ? [part] : changedParts)
          swapMergedColourRoles({ designRoot, product, part: merged, write });

      if (result.ok && part) {
        try {
          markUsersChecking(designRoot, product, part, write, pending, json?.parent?.sketch);
        } catch (error) {
          const hints = [`Merge geschrieben. Prüfen der nutzenden Skizzen fehlgeschlagen: ${String(error)}`];

          try {
            if (pending) rmSync(join(pending.before, '..'), { recursive: true, force: true });
          } catch (cleanupError) {
            hints.push(`Temporäre Merge-Dateien konnten nicht entfernt werden: ${String(cleanupError)}`);
          }

          return { ok: true, hints };
        }
      } else if (pending) rmSync(join(pending.before, '..'), { recursive: true, force: true });
      if (result.ok) for (const changed of changedParts) markUsersChecking(designRoot, product, changed, write);
      if (result.ok) removeFontsUnusedSince(designRoot, product, fontsBefore);

      return result;
    });
    action('/api/adaptation-seen', ({ product, sketch }) =>
      markAdaptationSeen(rootOf(product), product, sketch, write),
    );
    action('/api/discard', ({ product, sketch, reason }) =>
      discardSketch({
        designRoot: rootOf(product),
        product,
        sketch,
        reason: typeof reason === 'string' ? reason : '',
        write,
      }),
    );
    action('/api/ready', async ({ product, sketch }) =>
      markReady({
        designRoot: rootOf(product),
        product,
        sketch,
        compileErrorOf: (direction) =>
          progressOf(product).stateOf(product, sketch).isRed(direction) ? 'Der Compiler meldet einen Fehler.' : null,
        layoutOf: (direction) => layoutOf(rootOf(product), product, sketch, direction),
        switchFailuresOf: (direction) => switchFailuresOf(rootOf(product), product, sketch, direction),
        typeErrorsOf,
        startTypeErrorsOf,
        templateCheckOf,
        themeVars: await themeVars,
        write,
      }),
    );
  },
});
