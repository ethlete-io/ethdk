import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lookupLinesOf, lookupPart, sdkPartsNamedBy } from '../agent/part-lookup.mjs';
import { withCounts } from '../src/app/layout-hint.mts';
import { COLOURS_PART, foundationOf, LOGO_PART, requiredFoundationOf, SPACING_PART } from '../src/app/foundations.mts';
import { changedFixedValuesOf } from './first-part-foundations.mts';
import { clickTargetHintOf } from './click-targets.mts';
import { colourPlaceholdersOf, isOnlyPlaceholderFallback, withoutColourPlaceholders } from './colour-placeholders.mts';
import { logoColoursOf, withoutLogoColours } from './logo-colours.mts';
import { logoHasSizeHook } from './logo-size-hook.mts';
import { missingPageFoundationTokensOf, type PageFoundation, withoutPageColours } from './page-foundations.mts';
import { deadControlMessageOf, deadControlsOf } from './dead-controls.mts';
import { isSdkRule } from './sdk-base.mts';
import { sdkRebuildFindingsOf } from './sdk-rebuilds.mts';
import { type ControlPart, controlMessagesOf } from './control-parts.mts';
import { bareTagsHittingSdkOf, drawnButtonsOf } from './drawn-buttons.mts';
import { importLineOf, type MergedPart, type OpenPart, openChangesUsedBy, pieceInputsOf } from './merged-parts.mts';
import { literalColourClassesOf, literalColourClassMessageOf } from './literal-colour-classes.mts';
import { duplicateTextMessagesOf } from './duplicate-text.mts';
import { emptyImageAreaMessagesOf } from './empty-image-areas.mts';
import { looseColoursOf, ownCssUtilitiesOf, ownCssUtilityMessageOf } from './tailwind-first.mts';
import { sampleSetsOf } from './sample-sets.mts';
import { shadowedOverrideDeclarationsOf } from './sdk-override.mts';
import type { SketchJson } from './sketch-actions.mts';
import { contrastMessagesOf, surfaceLevelMessagesOf } from './surface-level-check.mts';
import { copiedExportsOf, markupOriginOf, productRootOf } from './ready-markup.mts';
import type { LayoutEntry } from './sketch-clipped.mts';
import { fixedWidthsOf } from './fixed-widths.mts';
import { galleryBoardsOf } from './gallery-board.mts';
import { unsuppliedInputsOf } from './supplied-inputs.mts';
import { ownWidthFramesOf } from './own-width-frames.mts';
import { partRecoloursOf } from './part-recolours.mts';
import { repeatedPiecesOf } from './repeated-pieces.mts';
import { elementCopiesOf } from './element-copies.mts';
import { type SdkHosts, unhostedSdkElementsOf } from './sdk-hosts.mts';
import { unsetPieceVarMessagesOf } from './unset-piece-vars.mts';
import {
  hardCodedColoursInCss,
  drawsMarkup,
  ownRadiusScaleOf,
  ownSpacingVarsOf,
  sharedStylesInSource,
  type tokenProblemsInCss,
} from './source-css.mts';
import { DEFAULT_TEXT_FLOOR_PX, smallTextHintOf } from './small-text.mts';
import { ownSectionsOf, repeatedItemHintsOf, subSketchCandidatesOf } from './sub-sketch-candidates.mts';

export type DirectionFacts = {
  key: string;
  where: string;
  source: string;
  css: string[];
  typeError: string | undefined;
  templateErrors: string[];
  unusedImports: string[];
  layout: LayoutEntry[];
  switchFailures: string[];
  switchKeys: string[];
  tokens: Omit<ReturnType<typeof tokenProblemsInCss>, 'replacements' | 'copiedUndefinedVars'> &
    Partial<Pick<ReturnType<typeof tokenProblemsInCss>, 'replacements' | 'copiedUndefinedVars'>>;
};

/** The sketch a ready pass checks; checks that read the sketch or the product folder skip without it. */
export type SketchFacts = {
  designRoot: string;
  product: string;
  sketchDir: string;
  json: SketchJson;
  themeOwner: { designRoot: string; product: string };
  files: ReadonlyMap<string, string>;
};

export type PassFacts = {
  mergedParts: MergedPart[];
  /** The parts open sketches of the product draw; the copy checks compare with them as with merged parts. */
  openParts?: OpenPart[];
  productHasTheme: boolean;
  /** False until a merged part of the product holds its colours; a logo then proposes its own. */
  productHasColours?: boolean;
  productHasSpacing: boolean;
  /** The foundations a first page proposes on its :host while the product lacks them. */
  pageFoundations?: readonly PageFoundation[];
  firstPage?: boolean;
  /** The css of a change sketch's base part; the own-css utility check leaves its declarations alone. */
  baseCss?: readonly string[];
  productScale?: Readonly<Record<string, string>>;
  /** The product's smallest text size in px; `small` layout entries under it become a hint. */
  textFloor?: number;
  piece: string | null;
  /** The inputs the part's sample wiring sets; a required piece input in it needs no switch. */
  sampleInputs?: readonly string[];
  /** The sources of the merged parts that draw this one; an input they bind needs no switch. */
  hostSources?: readonly string[];
  part?: string;
  isSdk?: boolean;
  sdkOverride?: boolean;
  /** `null` skips the SDK-only checks; an absent value keeps them. */
  base?: 'sdk' | null;
  subSketch: { isPage: boolean; known: ReadonlySet<string>; createSub: string } | null;
  verbose?: boolean;
  phoneWidth?: number;
  sdkHosts?: SdkHosts;
  controlParts?: ControlPart[];
  product?: string;
  sketch?: SketchFacts;
};

export type ReadyFinding = { message: string; severity: 'block' | 'hint'; deferredThemeContrast?: true };

/** The checks that report a copy of another part; ready never folds their hints into the known ones. */
export const COPY_CHECKS: ReadonlySet<string> = new Set(['repeated-piece', 'copied-merged-markup', 'element-copy']);

type CheckFindings = (string | ReadyFinding)[];

export type ReadyCheck = { id: string } & (
  | { run: (direction: DirectionFacts, pass: PassFacts) => CheckFindings }
  | { runPass: (directions: readonly DirectionFacts[], pass: PassFacts) => CheckFindings }
);

const LAYOUT_HINTS = {
  scroll: 'am Rand eines Scroll-Bereichs angeschnitten, ganz lesbar erst nach Scrollen',
  ellipsis: 'mit … gekürzt',
  spill: 'Text läuft über die eigene Box',
} as const;

export const LAYOUT_HINT_TITLES = Object.values(LAYOUT_HINTS);

const CLIPPED_LABEL_LIMIT = 3;

const FONT_TOKENS = ['--et-font-family', '--et-font-family-heading'];

const ACTION_LAYERS = new Set(['components', 'elements', 'pages']);

const hintOf = (message: string): ReadyFinding => ({ message, severity: 'hint' });

const labelsOf = (layout: LayoutEntry[], kind: LayoutEntry['kind']) =>
  layout.filter((entry) => entry.kind === kind).map(({ label }) => label);

const subSketchHintsOf = (
  directions: readonly DirectionFacts[],
  { subSketch, mergedParts, part }: PassFacts,
): ReadyFinding[] => {
  if (!subSketch) return [];

  const candidates = new Map<string, string[]>();
  for (const { key, source } of directions) {
    for (const name of subSketchCandidatesOf(source, subSketch)) {
      const keys = candidates.get(name) ?? [];
      keys.push(key);
      candidates.set(name, keys);
    }
  }
  const classes = [...candidates].map(([name, keys]) => `.${name} (${keys.join(', ')})`);
  const repeats: ReadyFinding[] = candidates.size
    ? [{ message: `Kandidaten für Unterskizzen: ${classes.join(', ')}`, severity: 'hint' }]
    : [];

  const items = repeatedItemHintsOf(directions, {
    known: new Set([...subSketch.known, ...candidates.keys()]),
    createSub: subSketch.createSub,
    others: mergedParts
      .filter((merged) => merged.part !== part)
      .map((merged) => ({ part: merged.part, source: readFileSync(merged.file, 'utf8') })),
  }).map((message) => ({ message, severity: 'hint' as const }));

  return [...repeats, ...items, ...ownSectionHintsOf(directions, subSketch, candidates)];
};

const ownSectionHintsOf = (
  directions: readonly DirectionFacts[],
  subSketch: NonNullable<PassFacts['subSketch']>,
  repeats: ReadonlyMap<string, string[]>,
): ReadyFinding[] => {
  if (!subSketch.isPage) return [];

  const sections = new Map<string, { keys: string[]; content: string[] }>();
  for (const { key, source } of directions) {
    for (const { name, content } of ownSectionsOf(source, subSketch.known)) {
      if (repeats.has(name)) continue;
      const entry = sections.get(name) ?? { keys: [], content };
      if (!entry.keys.includes(key)) entry.keys.push(key);
      sections.set(name, entry);
    }
  }
  if (!sections.size) return [];

  return [...sections].map(([name, { keys, content }]) => ({
    message:
      `Eigenes Markup der Seite außerhalb ihrer Teile: .${name} (${keys.join(', ')}` +
      `${content.length ? `: ${content.join(', ')}` : ''}) - Kandidat für ein eigenes Teil: ${subSketch.createSub} --name ${name}; ` +
      'passende Teile gehören dort als Unterteile hinein.',
    severity: 'hint' as const,
  }));
};

const NAMED_CLASS_EXPORT = /^export\s+class\s+\w+/mu;

const blockHintsOf = ({ designRoot, product, json }: SketchFacts): ReadyFinding[] => {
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

const fileFindingsOf = (
  files: ReadonlyMap<string, string>,
  messagesOf: (file: string) => string[],
  severity: ReadyFinding['severity'],
): ReadyFinding[] =>
  [...files].flatMap(([key, file]) =>
    messagesOf(file).map((message): ReadyFinding => ({ severity, message: `Richtung ${key}: ${message}` })),
  );

const UNKNOWN_SDK_EXPORT = /^.*?'"@ethlete\/components"' has no exported member named '(\w+)'/u;

const unknownSdkExportFixOf = (typeError: string, sketch: SketchFacts | undefined) => {
  const wrong = UNKNOWN_SDK_EXPORT.exec(typeError)?.[1];
  if (!wrong || !sketch) return '';

  const part = wrong
    .replace(/(?:Component|Directive|Module)$/u, '')
    .replace(/([a-z0-9])([A-Z])/gu, '$1-$2')
    .toLowerCase();
  const names = [
    ...new Set(
      sdkPartsNamedBy(sketch.designRoot, sketch.product, part).hits.flatMap(({ className }) => className ?? []),
    ),
  ];

  return names.length
    ? ` - der SDK-Export heißt ${names.join(' oder ')}: ersetze ${wrong} im Import und überall im Code mit dem ` +
        'Edit-Tool (replace_all), nicht mit sed.'
    : '';
};

export const READY_CHECKS: readonly ReadyCheck[] = [
  {
    id: 'type-error',
    run: ({ key, typeError }, { sketch }) =>
      typeError ? [`Richtung ${key}: Typfehler ${typeError}${unknownSdkExportFixOf(typeError, sketch)}`] : [],
  },
  {
    id: 'input-binding',
    run: ({ key, templateErrors }) =>
      templateErrors.map(
        (error) =>
          `Richtung ${key}: Vorlage ${error} - binde jeden Eingang im Typ, den das Stück erwartet.` +
          (/\bInputType\b/u.test(error)
            ? ' et-input nimmt nur Texttypen (text, email, password, tel, url, search): für Datum, Uhrzeit oder ' +
              'Zahl such mit lookup das passende Feld (z. B. lookup date, lookup time) und nimm dessen Komponente.'
            : ''),
      ),
  },
  {
    id: 'layout',
    run: ({ key, layout }, { verbose = true }) => {
      const cut = withCounts(labelsOf(layout, 'cut'));
      const omitted = verbose ? 0 : Math.max(0, cut.length - CLIPPED_LABEL_LIMIT);
      const cutSummary = omitted
        ? `${cut.slice(0, CLIPPED_LABEL_LIMIT).join(', ')} +${omitted} more (--verbose)`
        : cut.join(', ');
      const hints = (['scroll', 'ellipsis', 'spill'] as const).flatMap((kind) => {
        const labels = labelsOf(layout, kind);
        const advice =
          kind === 'scroll'
            ? ' - so gewollt, wenn der Streifen scrollen soll; sonst gib den Einträgen Platz (Umbruch, kürzere Texte).'
            : kind === 'ellipsis'
              ? ' - gib dem Label Platz (Umbruch oder breiteres Feld). Bleibt es offen, notiere es vor dem Merge.'
              : '';

        return labels.length
          ? [
              {
                message: `Richtung ${key}: ${LAYOUT_HINTS[kind]}: ${labels.join(', ')}${advice}`,
                severity: 'hint' as const,
              },
            ]
          : [];
      });

      return [
        ...(cut.length
          ? [
              `Richtung ${key}: im Studio abgeschnitten: ${cutSummary} - gib dem Inhalt Platz: verkleinere das Element bei dieser Breite oder lass den abschneidenden Container wachsen.`,
            ]
          : []),
        ...hints,
      ];
    },
  },
  {
    id: 'fixed-width',
    run: ({ key, where, source }, { part, phoneWidth }) =>
      phoneWidth && ACTION_LAYERS.has(part?.split('/')[0] ?? '')
        ? fixedWidthsOf(source, phoneWidth)
            .map(
              ({ line, selector, declaration }) =>
                `Richtung ${key}: feste Breite in ${where}:${line}: ${selector} { ${declaration} } ist breiter als die ` +
                `Phone-Breite ${phoneWidth}px - am Telefon läuft die Richtung über. Zeichne eine Phone-Fassung: ` +
                'Breite aus dem Platz (width: 100% oder max-width), Raster mit Umbruch (@container-Regel oder ' +
                'repeat(auto-fit, minmax(…, 1fr))).',
            )
            .map(hintOf)
        : [],
  },
  {
    id: 'own-width-frames',
    run: ({ key, where, source }, { part }) =>
      ACTION_LAYERS.has(part?.split('/')[0] ?? '')
        ? ownWidthFramesOf(source)
            .map(({ tag, copies }) => {
              const places = copies
                .map(({ line, label, width }) =>
                  [`${where}:${line}`, label && `„${label}“`, width && `${width}px`].filter(Boolean).join(' '),
                )
                .join(', ');

              return (
                `Richtung ${key}: zeichnet <${tag}> ${copies.length}-mal in eigenen Rahmen für verschiedene Breiten ` +
                `(${places}). Eine Richtung rendert ihr Teil genau einmal; Studio zeigt es selbst in Phone- und ` +
                'Desktop-Breite. Zeichne das Teil einmal, mit Umbruch über @container oder @media, und lösche die ' +
                'eigenen Rahmen und Beschriftungen.'
              );
            })
            .map(hintOf)
        : [],
  },
  {
    id: 'contrast',
    run: ({ key, layout }, { productHasColours }) => {
      const blocking: string[] = [];
      const deferred = new Set<string>();

      for (const { kind, label, colourTheme } of layout) {
        if (kind !== 'contrast') continue;
        if (productHasColours === false && colourTheme) deferred.add(`${label} (${colourTheme})`);
        else blocking.push(label);
      }

      const findings: CheckFindings = [];
      if (blocking.length)
        findings.push(
          `Richtung ${key}: Kontrast unter WCAG AA: ${blocking.join(', ')} - nimm eine Textfarbe aus den ` +
            'Flächen-Tokens des Produkts (Text, gedämpft, dezent) statt eigener Farbe oder opacity.',
        );
      if (deferred.size)
        findings.push({
          severity: 'hint',
          deferredThemeContrast: true,
          message:
            `Richtung ${key}: Kontrast unter WCAG AA: ${[...deferred].join(', ')}. ` +
            'Theme-Klasse beibehalten. Studio prüft den Kontrast nach dem Farben-Merge erneut.',
        });

      return findings;
    },
  },
  {
    id: 'faded-text',
    run: ({ key, layout }) => {
      const faded = labelsOf(layout, 'faded');

      return faded.length
        ? [
            `Richtung ${key}: Text per opacity gedämpft: ${faded.join(', ')} - nimm die gedämpfte oder dezente ` +
              'Textfarbe des Produkts statt opacity.',
          ]
        : [];
    },
  },
  {
    id: 'small-text',
    run: ({ key, layout }, { textFloor = DEFAULT_TEXT_FLOOR_PX }) => {
      const hint = smallTextHintOf(layout, textFloor);

      return hint ? [hintOf(`Richtung ${key}: ${hint}`)] : [];
    },
  },
  {
    id: 'overpaint',
    run: ({ key, layout }) => {
      const overpaints = [...new Set(labelsOf(layout, 'overpaint'))];

      return overpaints.length
        ? [
            {
              message:
                `Richtung ${key}: Deko malt über Text einer anderen Sektion: ${overpaints.join('; ')} - halte sie in ` +
                'ihrer Sektion (Maske, Rand oder overflow) oder lege den Text darüber, wenn es so gewollt ist.',
              severity: 'hint' as const,
            },
          ]
        : [];
    },
  },
  {
    id: 'switch-failure',
    run: ({ key, source, switchFailures, switchKeys }, { piece, sampleInputs, hostSources }) => {
      const unset = piece
        ? unsuppliedInputsOf(
            source,
            piece,
            pieceInputsOf(source, piece)
              .filter(({ isRequired }) => isRequired)
              .map(({ name }) => name),
            { switchKeys, sampleInputs, hostSources },
          )
        : [];

      return [
        ...switchFailures.map((failure) => `Richtung ${key}: ${failure}`),
        ...(unset.length
          ? [
              `Richtung ${key}: ${piece} braucht ${unset.join(', ')}, kein Schalter setzt es - allein zeigt die Zelle ` +
                `einen Fehler. Gib ${unset.join(', ')} einen Standardwert oder einen Schalter.`,
            ]
          : []),
      ];
    },
  },
  {
    id: 'sub-sketch-candidate',
    runPass: subSketchHintsOf,
  },
  {
    id: 'gallery-board',
    run: ({ key, source, switchKeys }) =>
      galleryBoardsOf(source, switchKeys).map(({ tag, count, inputs }) => ({
        message:
          `Richtung ${key}: das Brett zeichnet <${tag}> ${count}× mit festem ${inputs.join(', ')} - ein Fall zeigt ` +
          `das Teil einmal: zeichne es einmal mit ${inputs.map((input) => `[${input}]="${input}()"`).join(' ')}, ` +
          'Studio schaltet die Zustände.',
        severity: 'hint' as const,
      })),
  },
  {
    id: 'repeated-piece',
    run: ({ key, source }, { mergedParts, openParts = [] }) => [
      ...repeatedPiecesOf(source, mergedParts).map(({ name, part }) => ({
        message:
          `Richtung ${key}: .${name} ist gestaltet wie in ${part} - dasselbe Stück in zwei Teilen ist ein Kandidat ` +
          `für ein eigenes Teil (elements/${name}): zeichne es einmal und importiere es in beiden. ` +
          `Der Look ist schon gewählt, also eine Richtung: create --product <product> --layer elements --name ${name} ` +
          '--directions a (drei Richtungen nur, wenn der Nutzer Alternativen will).',
        severity: 'hint' as const,
      })),
      ...openParts.flatMap((open) =>
        repeatedPiecesOf(source, [open]).map(({ name, part }) => {
          const piece = open.exports.find(({ isDefault }) => !isDefault);

          return {
            message:
              `Richtung ${key}: .${name} ist gestaltet wie in ${part} (offene Skizze ${open.sketch}) - dasselbe Stück ` +
              'ist zweimal gezeichnet. ' +
              (piece
                ? `Importiere es statt der Kopie: ${importLineOf(open, piece)}; `
                : `Zeichne es einmal als eigenes Teil (elements/${name}) und importiere es in beiden; `) +
              'ein offenes Teil lässt sich schon importieren.',
            severity: 'hint' as const,
          };
        }),
      ),
    ],
  },
  {
    id: 'element-copy',
    run: ({ key, source }, { part, mergedParts, openParts = [] }) => {
      if (!part || part.startsWith('foundations/')) return [];
      const elements = [...mergedParts, ...openParts].filter(
        (other) => other.part.startsWith('elements/') && other.part !== part,
      );
      if (!elements.length) return [];
      const byPart = new Map(elements.map((element) => [element.part, element]));

      return elementCopiesOf([
        { part, source },
        ...elements.map((element) => ({ part: element.part, source: readFileSync(element.file, 'utf8') })),
      ])
        .filter((copy) => copy.part === part)
        .map(({ element, selector }) => {
          const found = byPart.get(element);
          const piece = found?.exports.find(({ isDefault }) => !isDefault);

          return {
            message:
              `Richtung ${key}: ${selector} kopiert den Look von ${element} - importiere ihn statt der Kopie` +
              (found && piece ? `: ${importLineOf(found, piece)}` : '.'),
            severity: 'hint' as const,
          };
        });
    },
  },
  {
    id: 'unused-sdk-import',
    run: ({ key, unusedImports, source }) =>
      unusedImports
        .filter((name) =>
          new RegExp(`import\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from\\s*['"]@ethlete/components`, 'u').test(source),
        )
        .map((name) => ({
          message: `Richtung ${key}: ${name} ist importiert, aber die Vorlage nutzt es nicht - nimm den Import heraus.`,
          severity: 'hint' as const,
        })),
  },
  {
    id: 'font-tokens',
    run: ({ key, css }, { part }) => {
      if (!part || !requiredFoundationOf(part)?.fontTokens) return [];

      const missing = FONT_TOKENS.filter((name) => !css.some((rule) => new RegExp(`${name}\\s*:`, 'u').test(rule)));

      return missing.length
        ? [
            `Richtung ${key}: ${missing.join(' und ')} fehlt auf :host - setze dort die Schriften des Produkts ` +
              '(Fließtext und Überschriften) und nutze sie per var(); Studio gibt sie an jede Zelle weiter.',
          ]
        : [];
    },
  },
  {
    id: 'fixed-foundation-value',
    run: ({ key, css }, { productScale, part, product }) =>
      productScale && part && !part.startsWith('foundations/')
        ? changedFixedValuesOf(css, productScale)
            .map(
              ({ name, value, fixed, foundation }) =>
                `Richtung ${key}: ${name}: ${value} weicht von ${foundation} ab (${fixed}); die Werte sind fest - ` +
                `nimm var(${name}). Braucht der Teil andere Werte, öffne die Änderung der Grundlage: ` +
                `edit --product ${product ?? '<product>'} --part ${foundation} (Vorher/Nachher für jeden Verwender); ` +
                `wait öffnet sie, sobald die Richtung gewählt ist.`,
            )
            .map(hintOf)
        : [],
  },
  {
    id: 'own-spacing-var',
    run: ({ key, css }, { productHasSpacing }) =>
      productHasSpacing
        ? ownSpacingVarsOf(css).map((name) => ({
            message: `Richtung ${key}: ${name} ist eine eigene Abstands-Basis - nimm calc(var(--et-spacing) * n).`,
            severity: 'hint' as const,
          }))
        : [],
  },
  {
    id: 'drawn-foundation-scale',
    run: ({ key, where, source, css }, { part }) => {
      if (!part || !requiredFoundationOf(part)?.drawsNothing) return [];
      const steps = part === SPACING_PART ? ownRadiusScaleOf(source, css) : [];

      return [
        ...(drawsMarkup(source)
          ? [
              `Richtung ${key} (${where}): zeichnet eine eigene Skala in der Vorlage - ${part} gibt nur seine Werte ` +
                'und einen Satz, das Bild ist Studios Grundlagen-Tafel. Setz template: `` und lass in styles nur ' +
                ':host { ... } mit den Werten.',
            ]
          : []),
        ...(steps.length
          ? [
              `Richtung ${key} (${where}): zeichnet eine eigene Radius-Skala (${steps.join(', ')}) - Abstand und ` +
                'Radius sind getrennte Grundlagen, ein Abstands-Teil zeigt nur seine Abstände. Nimm die ' +
                '--et-radius-*-Werte heraus; die Radien gehören in foundations/radius.',
            ]
          : []),
      ].map(hintOf);
    },
  },
  {
    id: 'drawn-button',
    run: ({ key, source }) =>
      drawnButtonsOf(source).map(({ name, tag }) => ({
        message: `Richtung ${key}: .${name} auf <${tag}> ist ein nachgemalter Button - nimm <button et-button> oder <a et-button>.`,
        severity: 'hint' as const,
      })),
  },
  {
    id: 'hand-built-control',
    run: ({ key, source }, { controlParts }) =>
      controlParts
        ? controlMessagesOf(key, source, controlParts).map((message) => ({ message, severity: 'hint' as const }))
        : [],
  },
  {
    id: 'sdk-host',
    run: ({ key, source }, { sdkHosts }) =>
      sdkHosts
        ? unhostedSdkElementsOf(source, sdkHosts)
            .map(
              ({ tag, host }) =>
                `Richtung ${key}: <${tag}> steht außerhalb von <${host}> - das SDK zeichnet Rahmen und Zustände dieses ` +
                `Felds nur dort. Setze es hinein: <${host}><${tag} … /></${host}>.`,
            )
            .map(hintOf)
        : [],
  },
  {
    id: 'part-recolour',
    run: ({ key, source, css }, { mergedParts, product = '<product>' }) =>
      partRecoloursOf(source, css, mergedParts)
        .map(
          ({ part, where }) =>
            `Richtung ${key}: färbt den gemergten Teil ${part} um (${where.join('; ')}) - das Aussehen eines Teils gehört ` +
            'in den Teil, hier nur platzieren und skalieren. Nimm das Umfärben zurück; soll der Teil anders aussehen: ' +
            `Änderungs-Skizze von ${part} (edit --product ${product} --part ${part}).`,
        )
        .map(hintOf),
  },
  {
    id: 'literal-colour-class',
    run: ({ key, source }) => {
      const classes = literalColourClassesOf(source);

      return classes.length ? [literalColourClassMessageOf(key, classes)] : [];
    },
  },
  {
    id: 'own-css-utility',
    run: ({ key, css }, { baseCss }) => {
      const found = ownCssUtilitiesOf(css, baseCss);

      return found.length ? [ownCssUtilityMessageOf(key, found)] : [];
    },
  },
  {
    id: 'unset-piece-var',
    run: ({ key, source }) => unsetPieceVarMessagesOf(key, source).map(hintOf),
  },
  {
    id: 'click-targets',
    run: ({ key, source }, { subSketch }) => {
      const hint = subSketch && !subSketch.isPage ? clickTargetHintOf(source) : null;

      return hint
        ? [
            {
              message:
                `Richtung ${key}: mehrere bedienbare Elemente - Kandidaten für Unterteile: ${hint}. Ein Teil mit ` +
                'genau einem bedienbaren Element zeigt Hover, Fokus und gedrückt in Studio von selbst.',
              severity: 'hint' as const,
            },
          ]
        : [];
    },
  },
  {
    id: 'dead-control',
    run: ({ key, source }, { part, isSdk }) =>
      !isSdk && ACTION_LAYERS.has(part?.split('/')[0] ?? '')
        ? deadControlsOf(source).map((control) => hintOf(deadControlMessageOf(key, control)))
        : [],
  },
  {
    id: 'bare-tag-hits-sdk',
    run: ({ key, source, css }) =>
      bareTagsHittingSdkOf(source, css).map((tag) => ({
        message: `Richtung ${key}: ${tag} { color } trifft auch <${tag} et-button> - schreib ${tag}:not([et-button]).`,
        severity: 'hint' as const,
      })),
  },
  {
    id: 'shared-styles',
    run: ({ key, source, css }, { sdkOverride }) => {
      const shared = sharedStylesInSource(source, css).filter(
        (style) => !sdkOverride || !style.startsWith('encapsulation '),
      );

      return shared.length
        ? [
            {
              message: `Richtung ${key}: ${shared.join(', ')} teilt Stile mit den anderen Richtungen - lass es weg.`,
              severity: 'hint' as const,
            },
          ]
        : [];
    },
  },
  {
    id: 'token-lint',
    run: (
      { key, where, source, css, tokens },
      { base, productHasTheme, productHasColours = true, part, pageFoundations, firstPage },
    ) => {
      const styles = css.join('\n');
      const ownLogoColours = !productHasColours && !!foundationOf(part)?.ownColours;
      const proposesColours =
        !!pageFoundations?.some((entry) => entry.part === COLOURS_PART) || (!productHasColours && !!firstPage);
      const checked = ownLogoColours
        ? css.map(withoutLogoColours)
        : proposesColours
          ? css.map(withoutPageColours)
          : css;
      const colours = [...new Set([...hardCodedColoursInCss(checked), ...looseColoursOf(source, checked)])];
      const undefinedVars = tokens.undefinedVars.filter((token) => !isOnlyPlaceholderFallback(styles, token));
      const copiedVars = (tokens.copiedUndefinedVars ?? []).filter(
        (token) => !isOnlyPlaceholderFallback(styles, token),
      );
      const withReplacement = (token: string) =>
        tokens.replacements?.[token] ? `${token} (Ersatz: ${tokens.replacements[token]})` : token;

      return [
        ...(colours.length ? [`Richtung ${key}: feste Farben ${colours.join(', ')} - nimm Theme-Tokens.`] : []),
        ...(undefinedVars.length
          ? [
              `Richtung ${key}: ${undefinedVars.map(withReplacement).join(', ')} in ${where} ist im Theme des Produkts nicht definiert` +
                (base === null
                  ? ' - deklariere es in der Farb-Foundation des Produkts.'
                  : productHasTheme
                    ? '.'
                    : ' - kein gemergter Teil exportiert Themes (colorThemes: ColorTheme[] und surfaceThemes: SurfaceTheme[] ' +
                      'aus @ethlete/core, oder export const themes).'),
            ]
          : []),
        ...(copiedVars.length
          ? [
              {
                message:
                  `Richtung ${key}: ${copiedVars.map(withReplacement).join(', ')} in ${where} ist im Theme des Produkts nicht definiert ` +
                  '(aus dem Parent oder gemergten Teil kopiert, die Zeile zeichnet still falsch).',
                severity: 'hint' as const,
              },
            ]
          : []),
      ];
    },
  },
  {
    id: 'page-foundations',
    run: ({ key, css }, { pageFoundations, product }) => {
      if (!pageFoundations?.length) return [];
      const { missing, unreadable, unavailable } = missingPageFoundationTokensOf(css, pageFoundations);

      return [
        ...(missing.length
          ? [
              `Richtung ${key}: die erste Seite schlägt die Grundlagen vor, die dem Produkt fehlen ` +
                `(${pageFoundations.map(({ part }) => part).join(', ')}); auf :host fehlt ${missing.join(', ')}. ` +
                'Deklariere sie dort und zeichne damit per var(); nach der Wahl legt Studio die Grundlagen daraus an.',
            ]
          : []),
        ...(unreadable.length ? [`Richtung ${key}: ${unreadable.join(', ')} braucht eine Farbe als #rrggbb.`] : []),
        ...unavailable.map(
          ({ token, family, fonts }) =>
            `Richtung ${key}: ${token} nennt die Schrift ${family}, die weder Studio noch das Produkt lädt; ` +
            `die Zelle zeigt sie in einer anderen Schrift. Nimm eine geladene (${fonts.join(', ')}) oder hole ` +
            `eine neue: font --product ${product ?? '<product>'} --family "${family}".`,
        ),
      ];
    },
  },
  {
    id: 'logo-colours',
    run: ({ key, css }, { productHasColours = true, part }) => {
      if (productHasColours || !foundationOf(part)?.ownColours) return [];
      const styles = css.join('\n');
      const colours = logoColoursOf(styles);
      const unreadable = colours.filter(({ rgb }) => !rgb).map(({ name }) => `--logo-${name}`);

      return [
        ...colourPlaceholdersOf(styles).map(
          ({ token, role }) =>
            `Richtung ${key}: ${token} ist ein Farbplatzhalter - das Logo schlägt eigene Farben vor: ` +
            `deklariere --logo-* auf :host (Rolle ${role}).`,
        ),
        ...(colours.length
          ? []
          : [
              `Richtung ${key}: das Logo schlägt keine eigenen Farben vor - deklariere --logo-background, ` +
                '--logo-text und --logo-accent auf :host und zeichne damit.',
            ]),
        ...(unreadable.length ? [`Richtung ${key}: ${unreadable.join(', ')} braucht eine Farbe als #rrggbb.`] : []),
      ].map(hintOf);
    },
  },
  {
    id: 'sdk-theming',
    run: ({ key, where, css, tokens }, { productHasTheme, productHasColours = true, part }) => {
      const styles = css.join('\n');
      const placeholders =
        !productHasColours && foundationOf(part)?.ownColours
          ? []
          : productHasTheme
            ? colourPlaceholdersOf(styles).map(
                ({ token, role }) =>
                  `Richtung ${key}: ${token} ist ein Farbplatzhalter - nimm ein Produkt-Token für die Rolle ${role}.`,
              )
            : colourPlaceholdersOf(withoutColourPlaceholders(styles)).map(
                ({ token, neutral }) =>
                  `Richtung ${key}: ${token} braucht die neutrale SDK-Farbe: var(${token}, var(${neutral})).`,
              );
      const channelVars = tokens.channelVars.filter((token) => !isOnlyPlaceholderFallback(styles, token));

      return [
        ...placeholders,
        ...(channelVars.length
          ? [`Richtung ${key}: ${channelVars.join(', ')} in ${where} sind Farbkanäle - nur in rgb(var(...)).`]
          : []),
      ].map(hintOf);
    },
  },
  {
    id: 'copied-merged-markup',
    runPass: (directions, { mergedParts, openParts = [], sketch }) => {
      const first = directions[0];
      const parts = [...mergedParts, ...openParts];
      const root = sketch ?? (mergedParts[0] && productRootOf(mergedParts[0]));
      if (!first || !parts.length || !root) return [];

      const origin = markupOriginOf(first.where, root);
      return directions.flatMap(({ key, source }) =>
        copiedExportsOf({ source, parts, origin }).map(({ part, partExport }) => {
          const kind = 'sketch' in part ? 'offenen' : 'gemergten';
          const where = 'sketch' in part ? ` (Skizze ${part.sketch})` : '';

          return {
            message:
              (partExport.isDefault
                ? `Richtung ${key}: kopiert das Markup des ${kind} Teils ${part.part}${where} - importiere ihn statt der Kopie: `
                : `Richtung ${key}: kopiert das Markup von ${partExport.name} aus dem ${kind} Teil ${part.part}${where} - ` +
                  'importiere es statt der Kopie: ') + importLineOf(part, partExport),
            severity: 'hint' as const,
          };
        }),
      );
    },
  },
  {
    id: 'page-blocks',
    runPass: (_, { sketch }) => (sketch ? blockHintsOf(sketch) : []),
  },
  {
    id: 'sdk-rebuild',
    runPass: sdkRebuildFindingsOf,
  },
  {
    id: 'logo-piece',
    runPass: (directions, { part }) =>
      part === LOGO_PART
        ? directions.flatMap(({ key, source }): ReadyFinding[] => [
            ...(NAMED_CLASS_EXPORT.test(source)
              ? []
              : [
                  {
                    message:
                      `Richtung ${key}: Das Logo exportiert kein benanntes Stück (z. B. export class LogoMark); ` +
                      'Teile nutzen es über @design/foundations/logo.',
                    severity: 'hint' as const,
                  },
                ]),
            ...(logoHasSizeHook(source)
              ? []
              : [
                  {
                    message:
                      `Richtung ${key}: Das Logo hat keine Größe zum Setzen - Teile müssten es mit zoom verkleinern. ` +
                      'Gib dem Stück ein size-Input oder lass :host die Höhe vom Container übernehmen (height: 100%), ' +
                      'damit ein Kopfbereich es ohne zoom setzt.',
                    severity: 'hint' as const,
                  },
                ]),
          ])
        : [],
  },
  {
    id: 'shadowed-override',
    runPass: (directions, { sketch }) => {
      const className = sketch?.json.change?.override?.className;
      if (!sketch || !className) return [];

      return directions.flatMap(({ key, source }) =>
        shadowedOverrideDeclarationsOf(join(sketch.designRoot, '..', '..'), className, source).map(
          ({ shown, own, winner }) => ({
            severity: 'hint' as const,
            message: `Richtung ${key}: \`${own}\` in ${shown} wirkt nicht, weil weiter unten in derselben Regel \`${winner}\` steht. Ändere diese Deklaration, statt eine davor einzufügen.`,
          }),
        ),
      );
    },
  },
  {
    id: 'surface-levels',
    runPass: (_, { sketch, base }) =>
      sketch && base !== null
        ? fileFindingsOf(
            sketch.files,
            (file) => surfaceLevelMessagesOf(sketch.themeOwner.designRoot, sketch.themeOwner.product, file),
            'block',
          )
        : [],
  },
  {
    id: 'empty-image',
    runPass: (directions, { sketch, part }) => {
      const sets = sketch ? sampleSetsOf(sketch.designRoot, sketch.product) : [];
      if (!sketch || !sets.length) return [];

      return directions.flatMap(({ key, source }) =>
        emptyImageAreaMessagesOf(source, { product: sketch.product, part: part ?? '<layer>/<name>', sets }).map(
          (message): ReadyFinding => ({ severity: 'hint', message: `Richtung ${key}: ${message}` }),
        ),
      );
    },
  },
  {
    id: 'duplicate-text',
    runPass: (directions) =>
      directions.flatMap(({ key, source }) =>
        duplicateTextMessagesOf(source).map((message): ReadyFinding => ({
          severity: 'hint',
          message: `Richtung ${key}: ${message}`,
        })),
      ),
  },
  {
    id: 'theme-contrast',
    runPass: (_, { sketch }) => (sketch ? fileFindingsOf(sketch.files, contrastMessagesOf, 'block') : []),
  },
  {
    id: 'open-change',
    runPass: (directions, { sketch, part }) =>
      sketch
        ? directions.flatMap(({ key, where }) =>
            openChangesUsedBy(sketch.designRoot, sketch.product, join(sketch.designRoot, where), part).map(
              ({ part: changed, sketch: changeSketch }) => ({
                message:
                  `Richtung ${key} nutzt die offene Änderung von ${changed} (Skizze ${changeSketch}) und ist gegen sie geprüft: ` +
                  `der Nutzer merged ${changeSketch} vor dieser Skizze, wann er will. Dräng ihn nicht zum Merge.`,
                severity: 'hint' as const,
              }),
            ),
          )
        : [],
  },
];

export const runReadyChecks = (
  directions: readonly DirectionFacts[],
  pass: PassFacts,
  checks: readonly ReadyCheck[] = READY_CHECKS,
): ReadyFinding[] => {
  const active = pass.base === null ? checks.filter(({ id }) => !isSdkRule(id)) : checks;

  return [
    ...directions.flatMap((direction) => active.flatMap((check) => ('run' in check ? check.run(direction, pass) : []))),
    ...active.flatMap((check) => ('runPass' in check ? check.runPass(directions, pass) : [])),
  ].map((finding) => (typeof finding === 'string' ? { message: finding, severity: 'block' } : finding));
};
