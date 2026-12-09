import { copiedExportsOf, importLineOf, type MergedPart } from './merged-parts.mts';
import { hardCodedColoursInCss, sharedStylesInSource, type tokenProblemsInCss } from './source-css.mts';

export type DirectionFacts = {
  key: string;
  where: string;
  source: string;
  css: string[];
  typeError: string | undefined;
  clipped: string[];
  switchFailures: string[];
  tokens: ReturnType<typeof tokenProblemsInCss>;
};

export type PassFacts = {
  mergedParts: MergedPart[];
  productHasTheme: boolean;
};

export type ReadyCheck = {
  id: string;
  run: (direction: DirectionFacts, pass: PassFacts) => string[];
};

export const READY_CHECKS: readonly ReadyCheck[] = [
  {
    id: 'type-error',
    run: ({ key, typeError }) => (typeError ? [`Richtung ${key}: Typfehler ${typeError}`] : []),
  },
  {
    id: 'clipped',
    run: ({ key, clipped }) =>
      clipped.length ? [`Richtung ${key}: im Studio abgeschnitten: ${clipped.join(', ')} - gib dem Inhalt Platz.`] : [],
  },
  {
    id: 'switch-failure',
    run: ({ key, switchFailures }) => switchFailures.map((failure) => `Richtung ${key}: Schalter ${failure}`),
  },
  {
    id: 'shared-styles',
    run: ({ key, source, css }) => {
      const shared = sharedStylesInSource(source, css);

      return shared.length
        ? [`Richtung ${key}: ${shared.join(', ')} teilt Stile mit den anderen Richtungen - lass es weg.`]
        : [];
    },
  },
  {
    id: 'hard-coded-colour',
    run: ({ key, css }) => {
      const colours = hardCodedColoursInCss(css);

      return colours.length ? [`Richtung ${key}: feste Farben ${colours.join(', ')} - nimm Theme-Tokens.`] : [];
    },
  },
  {
    id: 'copied-merged-markup',
    run: ({ key, source }, { mergedParts }) =>
      copiedExportsOf(source, mergedParts).map(
        ({ part, partExport }) =>
          (partExport.isDefault
            ? `Richtung ${key}: kopiert das Markup des gemergten Teils ${part.part} - importiere ihn statt der Kopie: `
            : `Richtung ${key}: kopiert das Markup von ${partExport.name} aus dem gemergten Teil ${part.part} - ` +
              'importiere es statt der Kopie: ') + importLineOf(part, partExport),
      ),
  },
  {
    id: 'undefined-token',
    run: ({ key, where, tokens }, { productHasTheme }) =>
      tokens.undefinedVars.length
        ? [
            `Richtung ${key}: ${tokens.undefinedVars.join(', ')} in ${where} ist im Theme des Produkts nicht definiert` +
              (productHasTheme
                ? '.'
                : ' - kein gemergter Teil exportiert Themes (colorThemes: ColorTheme[] und surfaceThemes: SurfaceTheme[] ' +
                  'aus @ethlete/core, oder export const themes).'),
          ]
        : [],
  },
  {
    id: 'colour-channel',
    run: ({ key, where, tokens }) =>
      tokens.channelVars.length
        ? [`Richtung ${key}: ${tokens.channelVars.join(', ')} in ${where} sind Farbkanäle - nur in rgb(var(...)).`]
        : [],
  },
];

export const runReadyChecks = (
  directions: readonly DirectionFacts[],
  pass: PassFacts,
  checks: readonly ReadyCheck[] = READY_CHECKS,
) => directions.flatMap((direction) => checks.flatMap((check) => check.run(direction, pass)));
