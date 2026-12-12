import { existsSync, readFileSync } from 'node:fs';
import { hasMergedColours } from './logo-colours.mts';
import { lookupLinesOf, lookupPart } from '../agent/part-lookup.mjs';
import { join, relative } from 'node:path';
import {
  changeSkipsModeChoice,
  mergedNamesOf,
  mergedPartsOf,
  namedPieceIn,
  openChangesUsedBy,
  usedPieceOf,
} from './merged-parts.mts';
import { switchesOfSource } from './page-drawings.mts';
import { productWidthsOf } from './product-widths.mts';
import {
  SDK_SCALE_VARS,
  declaredVarsOf,
  exportsThemes,
  productScaleVarsOf,
  productThemeEntriesOf,
  type ThemeVars,
} from './product-theme.mts';
import { baseOf } from './sdk-base.mts';
import { installedSdkVarsOf, shadowedOverrideDeclarationsOf } from './sdk-override.mts';
import { type DirectionFacts, type ReadyFinding, runReadyChecks } from './ready-checks.mts';
import { hintsByDirectionOf } from './ready-direction-hints.mts';
import { sdkControlPartsOf } from '../agent/part-lookup.mjs';
import { sdkHostsOf } from './sdk-hosts.mts';
import type { LayoutEntry } from './sketch-clipped.mts';
import {
  type OwnWrite,
  type SketchJson,
  designRootOf,
  directionKeysOf,
  lastRoundOf,
  mergedPartOfSketch,
  readJson,
  roundOf,
  SDK_PRODUCT,
  sketchDirOf,
} from './sketch-actions.mts';
import { duplicateTextMessagesOf } from './duplicate-text.mts';
import { emptyImageAreaMessagesOf } from './empty-image-areas.mts';
import { sampleSetsOf } from './sample-sets.mts';
import { contrastMessagesOf, inheritedContrastMessagesOf, surfaceLevelMessagesOf } from './surface-level-check.mts';
import { renderedTonalOf } from './rendered-tonal.mts';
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

const baseOfProduct = (designRoot: string, product: string) => {
  const file = join(designRoot, 'config.json');

  return baseOf(
    existsSync(file) ? readJson<{ products?: Record<string, { base?: string }> }>(file).products?.[product] : null,
  );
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

const blockHintsOf = (designRoot: string, product: string, json: SketchJson): ReadyFinding[] => {
  if (!json.target?.startsWith('pages/') || json.parent || json.change) return [];
  if (json.blocks === undefined)
    return [
      {
        message:
          'Die Seite hat keine Blockliste: nenne jeden sichtbaren Block mit ready --blocks <layer>/<name>,... ' +
          '(oder none) und schlag jeden mit lookup nach.',
        severity: 'hint',
      },
    ];

  return json.blocks.map((block) => {
    const name = block.split('/')[1] ?? block;
    const found = lookupPart(designRoot, product, name);
    const line =
      found.kind === 'missing' && found.catalog.length
        ? `${block}: missing: no SDK name match (lookup ${name} lists the SDK catalog)`
        : (lookupLinesOf(found, block)[0] ?? block);

    return { message: `Block ${line}`, severity: 'hint' };
  });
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

const userStepOf = (json: SketchJson) =>
  JSON.stringify([json.rounds?.length, json.roundRequest, json.mode, json.direction, json.status]);

/** A ready refusal, or the hints the ready pass found without blocking. */
export type ReadyResult =
  { ok: true; hints: string[]; knownHints?: string[] } | { ok: false; reason: string; hints?: string[] };

const openChangeHintsOf = (
  options: { designRoot: string; product: string },
  directions: readonly { key: string; where: string }[],
  ownPart: string | undefined,
) =>
  directions.flatMap(({ key, where }) =>
    openChangesUsedBy(options.designRoot, options.product, join(options.designRoot, where), ownPart).map(
      ({ part, sketch }) =>
        `Richtung ${key} nutzt die offene Änderung von ${part} (Skizze ${sketch}) und ist gegen sie geprüft: ` +
        `der Nutzer merged ${sketch} vor dieser Skizze, wann er will. Dräng ihn nicht zum Merge.`,
    ),
  );

const NAMED_CLASS_EXPORT = /^export\s+class\s+\w+/mu;

export const inheritedContrastHintsOf = (
  productDir: string,
  directions: Pick<DirectionFacts, 'key' | 'source'>[],
): ReadyFinding[] => {
  const lines = new Map<string, string[]>();

  for (const { key, source } of directions) {
    const rendered = renderedTonalOf(source);
    if (!rendered) continue;

    for (const message of inheritedContrastMessagesOf(productDir, rendered))
      lines.set(message, [...(lines.get(message) ?? []), key]);
  }

  return [...lines].map(([message, keys]): ReadyFinding => ({
    severity: 'hint',
    message: `Richtung ${keys.join(', ')}: ${message}${keys.length > 1 ? ` (${keys.length}x)` : ''}`,
  }));
};

const logoPieceHintsOf = (ownPart: string | undefined, directions: DirectionFacts[]): ReadyFinding[] =>
  ownPart === 'foundations/logo'
    ? directions
        .filter(({ source }) => !NAMED_CLASS_EXPORT.test(source))
        .map(({ key }) => ({
          message:
            `Richtung ${key}: Das Logo exportiert kein benanntes Stück (z. B. export class LogoMark); ` +
            'Teile nutzen es über @design/foundations/logo.',
          severity: 'hint' as const,
        }))
    : [];

const shadowedOverrideFindingsOf = (designRoot: string, sketchDir: string, json: SketchJson): ReadyFinding[] => {
  const className = json.change?.override?.className;
  if (!className) return [];

  return readyKeysOf(sketchDir, json).flatMap((key) =>
    shadowedOverrideDeclarationsOf(
      join(designRoot, '..', '..'),
      className,
      readFileSync(join(sketchDir, key, 'direction.component.ts'), 'utf8'),
    ).map(({ shown, own, winner }) => ({
      severity: 'hint' as const,
      message: `Richtung ${key}: \`${own}\` in ${shown} wirkt nicht, weil weiter unten in derselben Regel \`${winner}\` steht. Ändere diese Deklaration, statt eine davor einzufügen.`,
    })),
  );
};

const emptyImageFindingsOf = (
  options: { designRoot: string; product: string },
  entries: ReadonlyMap<string, string>,
  part: string,
): ReadyFinding[] => {
  const sets = sampleSetsOf(options.designRoot, options.product);

  return sets.length
    ? [...entries].flatMap(([key, sourceFile]) =>
        emptyImageAreaMessagesOf(readFileSync(sourceFile, 'utf8'), { product: options.product, part, sets }).map(
          (message): ReadyFinding => ({ severity: 'block', message: `Richtung ${key}: ${message}` }),
        ),
      )
    : [];
};

const duplicateTextFindingsOf = (entries: ReadonlyMap<string, string>): ReadyFinding[] =>
  [...entries].flatMap(([key, sourceFile]) =>
    duplicateTextMessagesOf(readFileSync(sourceFile, 'utf8')).map((message): ReadyFinding => ({
      severity: 'hint',
      message: `Richtung ${key}: ${message}`,
    })),
  );

export const markReady = (options: {
  designRoot: string;
  product: string;
  sketch: string;
  verbose?: boolean;
  compileErrorOf: (direction: string) => string | null;
  layoutOf: (direction: string) => LayoutEntry[];
  switchFailuresOf: (direction: string) => string[];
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
  const unchangedLines = new Set(baseSourcesOf(options.designRoot, options.product, json).flatMap(cssLinesOf));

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
      switchFailures: options.switchFailuresOf(key),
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
    layer === 'pages' || layer === 'components'
      ? {
          isPage: layer === 'pages',
          known: new Set([ownName, ...blockNames, ...parts.map(({ part }) => part.split('/')[1] ?? part)]),
          createSub: `create --product ${options.product} --parent ${options.sketch} --layer components`,
        }
      : null;
  const findings = [
    ...runReadyChecks(directions, {
      mergedParts: parts,
      productHasTheme,
      productHasColours: hasMergedColours(themeOwner.designRoot, themeOwner.product),
      productHasSpacing,
      productScale,
      piece,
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
    }),
    ...blockHintsOf(options.designRoot, options.product, json),
    ...logoPieceHintsOf(ownPart, directions),
    ...inheritedContrastHintsOf(join(themeOwner.designRoot, themeOwner.product), directions),
    ...shadowedOverrideFindingsOf(options.designRoot, sketchDir, json),
    ...(base === null
      ? []
      : [...entries].flatMap(([key, sourceFile]) =>
          surfaceLevelMessagesOf(themeOwner.designRoot, themeOwner.product, sourceFile).map(
            (message): ReadyFinding => ({ severity: 'block', message: `Richtung ${key}: ${message}` }),
          ),
        )),
    ...emptyImageFindingsOf(options, entries, ownPart ?? '<layer>/<name>'),
    ...duplicateTextFindingsOf(entries),
    ...[...entries].flatMap(([key, sourceFile]) =>
      contrastMessagesOf(sourceFile).map((message): ReadyFinding => ({
        severity: 'block',
        message: `Richtung ${key}: ${message}`,
      })),
    ),
  ];
  const blocks = findings.filter(({ severity }) => severity === 'block').map(({ message }) => message);

  if (blocks.length) {
    const refusedHints = [
      ...new Set([
        ...findings.filter(({ severity }) => severity !== 'block').map(({ message }) => message),
        ...openChangeHintsOf(options, directions, ownPart),
      ]),
    ];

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

  const marked =
    current.status === 'checking' && current.recheck
      ? { ...current, recheck: { ...current.recheck, adaptedAt: new Date().toISOString() } }
      : { ...current, status: 'ready', readyAt: new Date().toISOString() };

  const hints = [
    ...new Set([...findings.map(({ message }) => message), ...openChangeHintsOf(options, directions, ownPart)]),
  ];
  const previous = new Set(current.readyHints);
  const knownHints = hints.filter((hint) => previous.has(hint));
  const readyHints = [...new Set([...previous, ...hints])];
  const byDirection = hintsByDirectionOf(findings);
  const variantInfo = { ...marked.variantInfo };

  for (const key of entries.keys()) {
    const own = byDirection.get(key);

    if (own || variantInfo[key]?.readyHints) variantInfo[key] = { ...variantInfo[key], readyHints: own };
  }

  const updated = {
    ...marked,
    ...(Object.keys(variantInfo).length ? { variantInfo } : {}),
    ...(readyHints.length ? { readyHints } : {}),
  };
  options.write(file, JSON.stringify(updated, null, 2) + '\n');

  return { ok: true, hints, ...(knownHints.length ? { knownHints } : {}) };
};
