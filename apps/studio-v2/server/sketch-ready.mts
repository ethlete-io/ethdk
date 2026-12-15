import { existsSync, readFileSync } from 'node:fs';
import { jsonText } from './http.mts';
import { hasMergedColours } from './logo-colours.mts';
import { join, relative } from 'node:path';
import {
  changeSkipsModeChoice,
  mergedNamesOf,
  mergedPartsOf,
  mergedPartUsersOf,
  namedPieceIn,
  openPartsOf,
  usedPieceOf,
} from './merged-parts.mts';
import { switchesOfSource } from './page-drawings.mts';
import { partSamplesOf } from './product-samples.mts';
import { productWidthsOf } from './product-widths.mts';
import {
  SDK_SCALE_VARS,
  declaredVarsOf,
  exportsThemes,
  productScaleVarsOf,
  productThemeEntriesOf,
  type ThemeVars,
} from './product-theme.mts';
import { baseOfProduct } from './sdk-base.mts';
import { installedSdkVarsOf } from './sdk-override.mts';
import { isFirstPageSketch, pageFoundationsOf } from './page-foundations.mts';
import { COPY_CHECKS, type DirectionFacts, READY_CHECKS, runReadyChecks } from './ready-checks.mts';
import { textFloorOf } from './small-text.mts';
import { hintsByDirectionOf } from './ready-direction-hints.mts';
import { sdkControlPartsOf } from '../agent/part-lookup.mjs';
import { sdkHostsOf } from './sdk-hosts.mts';
import type { LayoutEntry } from './sketch-clipped.mts';
import {
  type OwnWrite,
  type SketchJson,
  comparingTextOf,
  isComparing,
  designRootOf,
  directionKeysOf,
  lastRoundOf,
  mergedPartOfSketch,
  readJson,
  roundOf,
  SDK_PRODUCT,
  sketchDirOf,
  partHashOf,
} from './sketch-actions.mts';
import { cssLinesOf, cssOf, tokenProblemsInCss } from './source-css.mts';

export const tokenProblemsOf = (
  source: string,
  theme: ThemeVars | null,
  unchangedLines: ReadonlySet<string> = new Set(),
) => tokenProblemsInCss(cssOf(source), theme, unchangedLines);

const switchKeysOf = (source: string) => {
  try {
    return Object.keys(switchesOfSource(source) ?? {});
  } catch {
    return [];
  }
};

const productDeclaredVarsOf = (designRoot: string, product: string) =>
  declaredVarsOf(
    mergedNamesOf(designRoot, product)
      .filter(({ part, file }) => part.startsWith('foundations/') && existsSync(file))
      .flatMap(({ file }) => cssOf(readFileSync(file, 'utf8')))
      .join('\n'),
  );

const baseSourcesOf = (designRoot: string, product: string, json: SketchJson) => {
  const mergedFileOf = (part: string | undefined) =>
    mergedNamesOf(designRoot, product).find((entry) => entry.part === part)?.file;
  const parent = json.parent;

  return [
    mergedFileOf(json.target?.split('@')[0]),
    parent && join(sketchDirOf(designRoot, product, parent.sketch), parent.direction, 'direction.component.ts'),
    parent && mergedFileOf(mergedPartOfSketch(designRoot, product, parent.sketch)?.part),
  ].flatMap((file) => (file && existsSync(file) ? [readFileSync(file, 'utf8')] : []));
};

export const readyKeysOf = (sketchDir: string, json: SketchJson) => {
  const lastRound = lastRoundOf(json);
  const keys = directionKeysOf(sketchDir, json).filter((key) => roundOf(json, key) === lastRound);
  const picked = json.direction?.variant;

  return picked && keys.includes(picked) ? [picked] : keys;
};

const STATEMENT_START = /^\s*((?:export\s+)?(?:const|let|var|function|type|interface|enum)\s+[\w$]+)/;

const misplacedStatementOf = (source: string, decoratorLine: number) => {
  const after = source.split('\n').slice(decoratorLine);
  const classLine = after.findIndex((line) => /^\s*(?:export\s+)?class\s/.test(line));

  return after
    .slice(0, classLine === -1 ? undefined : classLine)
    .map((line) => STATEMENT_START.exec(line)?.[1])
    .find(Boolean);
};

const compileReasonOf = (
  where: string,
  sourceFile: string,
  compileError: string,
  options: { typeErrorsOf: (files: string[]) => Map<string, string> },
) => {
  const typeError = options.typeErrorsOf([sourceFile]).get(sourceFile);

  if (!typeError) return `${where}: ${compileError}`;

  const decoratorLine = /^in Zeile (\d+): Decorators are not valid here/.exec(typeError)?.[1];
  const statement = decoratorLine && misplacedStatementOf(readFileSync(sourceFile, 'utf8'), Number(decoratorLine));
  const fix = statement
    ? ` Zwischen @Component(...) und der Klasse steht eine andere Anweisung - setz ${statement} über @Component.`
    : '';

  return `${where} ${typeError}${fix}`;
};

const comparingReasonOf = (json: SketchJson) =>
  `${comparingTextOf(json)}: bleibt sein Bild unverändert, ist er von selbst wieder bereit. Ändere nichts, lass ` +
  'wait laufen: gibt es eine Anpassung aus, arbeite sie ab, dann ready.';

const userStepOf = (json: SketchJson) =>
  JSON.stringify([json.rounds?.length, json.roundRequest, json.mode, json.direction, json.status]);

/** A ready refusal, or the hints the ready pass found without blocking. */
export type ReadyResult =
  { ok: true; hints: string[]; knownHints?: string[] } | { ok: false; reason: string; hints?: string[] };

const withDrawnProblems = (
  sketchDir: string,
  variantInfo: SketchJson['variantInfo'],
  problems: Map<string, string[]>,
) => {
  const kept = { ...variantInfo };

  for (const [key, drawn] of problems) {
    const info = { ...kept[key] };
    delete info.drawnProblems;
    delete info.drawnProblemsHash;

    if (drawn.length)
      kept[key] = { ...info, drawnProblems: drawn, drawnProblemsHash: partHashOf(join(sketchDir, key)) };
    else if (kept[key]?.drawnProblems) {
      if (Object.keys(info).length) kept[key] = info;
      else delete kept[key];
    }
  }

  return kept;
};

export const markReady = (options: {
  designRoot: string;
  product: string;
  sketch: string;
  verbose?: boolean;
  compileErrorOf: (direction: string) => string | null;
  layoutOf: (direction: string) => LayoutEntry[];
  switchFailuresOf: (direction: string) => string[];
  drawnProblemsOf?: (direction: string) => string[];
  pictureFailure?: string | null;
  typeErrorsOf: (files: string[]) => Map<string, string>;
  /** Starts the type check so it runs during the template check; without it `typeErrorsOf` runs first. */
  startTypeErrorsOf?: (files: string[]) => () => Map<string, string>;
  templateCheckOf: (files: string[]) => { errors: Map<string, string[]>; unusedImports: Map<string, string[]> };
  themeVars: ThemeVars;
  write: OwnWrite;
}): ReadyResult => {
  const sketchDir = sketchDirOf(options.designRoot, options.product, options.sketch);
  const file = join(sketchDir, 'sketch.json');

  if (!existsSync(file)) return { ok: false, reason: 'Diesen Sketch gibt es nicht.' };

  const json = readJson<SketchJson>(file);
  const entries = new Map<string, string>();

  if (json.roundRequest) {
    const round = lastRoundOf(json);

    return {
      ok: false,
      reason:
        `Runde ${round} ist noch offen: zeichne ihre Richtungen fertig, bestätige sie mit ` +
        `addressed --product ${options.product} --sketch ${options.sketch} --round ${round}, dann ready.`,
    };
  }

  if (isComparing(json)) return { ok: false, reason: comparingReasonOf(json) };

  if (
    json.change?.notes.length &&
    !json.mode &&
    !changeSkipsModeChoice(options.designRoot, options.product, json.change.part)
  ) {
    return {
      ok: false,
      reason:
        'Der Nutzer wählt erst den Weg (So ausarbeiten oder Erst 3 Richtungen): zeichne noch nichts fertig, ' +
        'lass wait laufen, es gibt die Wahl des Nutzers aus.',
    };
  }

  for (const key of readyKeysOf(sketchDir, json)) {
    const sourceFile = join(sketchDir, key, 'direction.component.ts');

    const where = relative(options.designRoot, sourceFile);

    if (!existsSync(sourceFile)) {
      return { ok: false, reason: `Richtung ${key} lässt sich nicht übersetzen: ${where} fehlt.` };
    }

    const compileError = options.compileErrorOf(key);

    if (compileError !== null) {
      return {
        ok: false,
        reason: `Richtung ${key} lässt sich nicht übersetzen: ${compileReasonOf(where, sourceFile, compileError, options)}`,
      };
    }

    entries.set(key, sourceFile);
  }

  const files = [...entries.values()];
  const collectTypeErrors = options.startTypeErrorsOf?.(files) ?? (() => options.typeErrorsOf(files));
  const { errors: templateErrors, unusedImports } = options.templateCheckOf(files);
  const typeErrors = collectTypeErrors();
  const themeOwner = json.sdkFor
    ? { designRoot: designRootOf(json.sdkFor.project), product: json.sdkFor.product }
    : options;
  const base = SDK_PRODUCT === themeOwner.product ? 'sdk' : baseOfProduct(themeOwner.designRoot, themeOwner.product);
  const productVars: ThemeVars | null =
    base === null ? { defined: productDeclaredVarsOf(options.designRoot, options.product), channels: new Set() } : null;
  const productHasTheme = productThemeEntriesOf(themeOwner.designRoot, themeOwner.product).length > 0;
  const productScale = productScaleVarsOf(themeOwner.designRoot, themeOwner.product);
  const productHasSpacing = '--et-spacing' in productScale;
  const baseVars = [
    ...SDK_SCALE_VARS,
    ...Object.keys(productScaleVarsOf(themeOwner.designRoot, themeOwner.product)),
    ...(base === 'sdk' ? installedSdkVarsOf(join(themeOwner.designRoot, '..', '..')) : []),
  ];
  const withScale = (theme: ThemeVars | null): ThemeVars => ({
    defined: new Set([...(theme?.defined ?? []), ...baseVars]),
    channels: theme?.channels ?? new Set(),
  });
  const ownPart = json.target?.split('@')[0];
  const parts = mergedPartsOf(options.designRoot, options.product).filter(({ part }) => part !== ownPart);
  const baseSources = baseSourcesOf(options.designRoot, options.product, json);
  const baseCss = baseSources.flatMap(cssOf);
  const unchangedLines = new Set(baseSources.flatMap(cssLinesOf));

  const drawnProblems = new Map([...entries.keys()].map((key) => [key, options.drawnProblemsOf?.(key) ?? []]));
  const directions = [...entries].map(([key, sourceFile]): DirectionFacts => {
    const source = readFileSync(sourceFile, 'utf8');
    const css = cssOf(source);

    return {
      key,
      where: relative(options.designRoot, sourceFile),
      source,
      css,
      typeError: typeErrors.get(sourceFile),
      templateErrors: templateErrors.get(sourceFile) ?? [],
      unusedImports: unusedImports.get(sourceFile) ?? [],
      layout: options.layoutOf(key),
      switchFailures: [...options.switchFailuresOf(key), ...(drawnProblems.get(key) ?? [])],
      switchKeys: switchKeysOf(source),
      tokens: tokenProblemsInCss(
        css,
        withScale(productVars ?? (productHasTheme || exportsThemes(source) ? options.themeVars : null)),
        unchangedLines,
        productVars ? `--${options.product}-` : undefined,
      ),
    };
  });
  const piece =
    json.change && json.target === json.change.part
      ? usedPieceOf(options.designRoot, options.product, json.change.part)
      : json.parent && existsSync(join(sketchDir, 'a', 'direction.component.ts'))
        ? (namedPieceIn(join(sketchDir, 'a', 'direction.component.ts'))?.name ?? null)
        : null;
  const [layer = '', ownName = ''] = (ownPart ?? '').split('/');
  const blockNames = (json.blocks ?? []).map((block) => block.split('/')[1] ?? block);
  const subSketch =
    layer === 'pages' || layer === 'components' || json.parent
      ? {
          isPage: layer === 'pages' && !json.parent,
          known: new Set([ownName, ...blockNames, ...parts.map(({ part }) => part.split('/')[1] ?? part)]),
          createSub: `create --product ${options.product} --parent ${options.sketch} --layer components`,
        }
      : null;
  const pass = {
    mergedParts: parts,
    openParts: openPartsOf(options.designRoot, options.product, options.sketch).filter(({ part }) => part !== ownPart),
    productHasTheme,
    productHasColours: hasMergedColours(themeOwner.designRoot, themeOwner.product),
    productHasSpacing,
    pageFoundations: isFirstPageSketch(json) ? pageFoundationsOf(options.designRoot, options.product) : [],
    firstPage: isFirstPageSketch(json),
    productScale,
    textFloor: textFloorOf(themeOwner.designRoot, themeOwner.product),
    baseCss,
    piece,
    sampleInputs: ownPart
      ? partSamplesOf(options.designRoot, options.product, ownPart).inputs.map(({ input }) => input)
      : [],
    hostSources: ownPart
      ? (mergedPartUsersOf(options.designRoot, options.product).get(ownPart) ?? []).flatMap((user) => {
          const file = join(options.designRoot, options.product, user, 'direction.component.ts');

          return existsSync(file) ? [readFileSync(file, 'utf8')] : [];
        })
      : [],
    part: ownPart,
    isSdk: options.product === SDK_PRODUCT,
    sdkOverride: Boolean(json.change?.override),
    base,
    subSketch,
    verbose: options.verbose,
    phoneWidth: Math.min(...productWidthsOf(options.designRoot, options.product).map(({ width }) => width)),
    sdkHosts: base === 'sdk' ? sdkHostsOf(options.designRoot) : undefined,
    controlParts: base === 'sdk' ? sdkControlPartsOf(options.designRoot) : undefined,
    product: options.product,
    sketch: {
      designRoot: options.designRoot,
      product: options.product,
      sketchDir,
      json,
      themeOwner,
      files: entries,
    },
  };
  const findings = runReadyChecks(
    directions,
    pass,
    READY_CHECKS.filter(({ id }) => !COPY_CHECKS.has(id)),
  );
  const copyFindings = runReadyChecks(
    directions,
    pass,
    READY_CHECKS.filter(({ id }) => COPY_CHECKS.has(id)),
  );
  findings.push(...copyFindings);
  const blocks = findings.filter(({ severity }) => severity === 'block').map(({ message }) => message);
  if (options.pictureFailure) blocks.push(options.pictureFailure);

  if (blocks.length) {
    const refusedHints = [
      ...new Set(findings.filter(({ severity }) => severity !== 'block').map(({ message }) => message)),
    ];

    if (options.drawnProblemsOf) {
      const refused = readJson<SketchJson>(file);
      const kept = withDrawnProblems(sketchDir, refused.variantInfo, drawnProblems);

      if (JSON.stringify(kept) !== JSON.stringify(refused.variantInfo ?? {}))
        options.write(file, jsonText({ ...refused, variantInfo: kept }));
    }

    return { ok: false, reason: blocks.join('\n'), ...(refusedHints.length ? { hints: refusedHints } : {}) };
  }

  const current = readJson<SketchJson & { readyHints?: string[] }>(file);

  if (userStepOf(current) !== userStepOf(json)) {
    return {
      ok: false,
      reason:
        'Während ready prüfte, hat der Nutzer eine Runde gestartet oder gewählt: lass wait laufen, ' +
        'arbeite ab, was es ausgibt, dann ready.',
    };
  }

  if (isComparing(current)) return { ok: false, reason: comparingReasonOf(current) };

  const now = new Date().toISOString();
  const marked =
    current.status === 'checking'
      ? {
          ...current,
          recheck: { ...(current.recheck ?? { changed: [], unresolved: [], checkedAt: now }), adaptedAt: now },
        }
      : { ...current, status: 'ready', readyAt: now };

  const hints = [...new Set(findings.map(({ message }) => message))];
  const previous = new Set(current.readyHints);
  const copies = new Set(copyFindings.map(({ message }) => message));
  const knownHints = hints.filter((hint) => previous.has(hint) && !copies.has(hint));
  const readyHints = [...new Set([...previous, ...hints])];
  const byDirection = hintsByDirectionOf(findings);
  const variantInfo = options.drawnProblemsOf
    ? withDrawnProblems(sketchDir, marked.variantInfo, new Map([...entries.keys()].map((key) => [key, []])))
    : { ...marked.variantInfo };

  for (const key of entries.keys()) {
    const own = byDirection.get(key);

    if (own || variantInfo[key]?.readyHints) variantInfo[key] = { ...variantInfo[key], readyHints: own };
  }

  const updated = {
    ...marked,
    deferredThemeContrast: findings.some(({ deferredThemeContrast }) => deferredThemeContrast) ? true : undefined,
    variantInfo: Object.keys(variantInfo).length ? variantInfo : undefined,
    ...(readyHints.length ? { readyHints } : {}),
  };
  options.write(file, jsonText(updated));

  return { ok: true, hints, ...(knownHints.length ? { knownHints } : {}) };
};
