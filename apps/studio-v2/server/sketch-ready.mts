import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { coloursIn, withoutVarFallbacks } from './colour.mts';
import { cssBlocksOf, declarationValueOf } from './css-source.mts';
import { changeSkipsModeChoice, copiedExportsOf, importLineOf, mergedPartsOf } from './merged-parts.mts';
import { declaredVarsOf, exportsThemes, productThemeEntriesOf, type ThemeVars } from './product-theme.mts';
import {
  type ActionResult,
  type OwnWrite,
  type SketchJson,
  designRootOf,
  directionKeysOf,
  lastRoundOf,
  readJson,
  roundOf,
  sketchDirOf,
} from './sketch-actions.mts';

const inlineCssOf = (template: string): string[] => {
  const css: string[] = [];
  const tags = /<!--[\s\S]*?-->|<style\b[^>]*>([\s\S]*?)<\/style\s*>|<[a-z][\w-]*(?:[^>"']|"[^"]*"|'[^']*')*>/giu;
  const attributes = /\s+([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;

  for (const [tag, styleBlock] of template.matchAll(tags)) {
    if (styleBlock !== undefined) css.push(styleBlock);
    else if (!tag.startsWith('<!--')) {
      for (const [, name, doubleQuoted, singleQuoted, unquoted] of tag.matchAll(attributes)) {
        const value = doubleQuoted ?? singleQuoted ?? unquoted;

        if (name?.toLowerCase() === 'style' && value !== undefined) css.push(value);
      }
    }
  }

  return css;
};

const cssOf = (source: string): string[] => {
  const tokens = [
    ...source.matchAll(
      /(\/\/[^\r\n]*|\/\*[\s\S]*?\*\/)|`((?:\\[\s\S]|[^`\\])*)`|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[\w$]+|\S/gu,
    ),
  ].filter((token) => token[1] === undefined);
  const css: string[] = [];

  for (let index = 0; index < tokens.length; index++) {
    const key = tokens[index]?.[0];

    if ((key !== 'styles' && key !== 'template') || tokens[index + 1]?.[0] !== ':') continue;

    const value = index + 2;
    const literal = tokens[value]?.[2];

    if (key === 'template' && literal !== undefined) css.push(...inlineCssOf(literal));
    if (key === 'styles' && literal !== undefined) css.push(literal);
    if (key === 'styles' && tokens[value]?.[0] === '[') {
      for (let entry = value + 1; entry < tokens.length; entry += 2) {
        const style = tokens[entry]?.[2];

        if (style === undefined) break;
        css.push(style);
        if (tokens[entry + 1]?.[0] !== ',') break;
      }
    }
  }

  return css;
};

const wholeColoursIn = (value: string) => {
  let from = 0;

  return coloursIn(value).map((colour) => {
    if (!colour.endsWith('(')) return colour;
    const start = value.indexOf(colour, from);
    const close = value.indexOf(')', start);
    from = close === -1 ? start + colour.length : close;

    return close === -1 ? colour : value.slice(start, close + 1);
  });
};

export const hardCodedColoursOf = (source: string): string[] => [
  ...new Set(
    cssOf(source).flatMap((css) =>
      cssBlocksOf(css).declarations.flatMap((declaration) =>
        wholeColoursIn(withoutVarFallbacks(declarationValueOf(declaration) ?? '')),
      ),
    ),
  ),
];

export const sharedStylesOf = (source: string): string[] => {
  const encapsulation = /\bencapsulation\s*:\s*([\w.]+)/u.exec(source)?.[1];

  return [
    ...(encapsulation && encapsulation !== 'ViewEncapsulation.Emulated' ? [`encapsulation ${encapsulation}`] : []),
    ...(cssOf(source).some((css) => css.includes('::ng-deep')) ? ['::ng-deep'] : []),
  ];
};

export const tokenProblemsOf = (source: string, theme: ThemeVars | null) => {
  const css = cssOf(source).join('\n');
  const own = declaredVarsOf(css);
  const undefinedVars = new Set<string>();
  const channelVars = new Set<string>();

  for (const { 1: name = '', index } of css.matchAll(/var\(\s*(--et-[\w-]+)/gu)) {
    if (own.has(name)) continue;
    if (!theme?.defined.has(name)) undefinedVars.add(name);
    else if (theme.channels.has(name) && !/(?:rgba?|hsla?)\(\s*$/u.test(css.slice(0, index))) channelVars.add(name);
  }

  return { undefinedVars: [...undefinedVars], channelVars: [...channelVars] };
};

export const readyKeysOf = (sketchDir: string, json: SketchJson) => {
  const lastRound = lastRoundOf(json);
  const keys = directionKeysOf(sketchDir, json).filter((key) => roundOf(json, key) === lastRound);
  const picked = json.direction?.variant;

  return picked && keys.includes(picked) ? [picked] : keys;
};

export const markReady = (options: {
  designRoot: string;
  product: string;
  sketch: string;
  isRed: (direction: string) => boolean;
  clippedOf: (direction: string) => string[];
  switchFailuresOf: (direction: string) => string[];
  typeErrorsOf: (files: string[]) => Map<string, string>;
  themeVars: ThemeVars;
  write: OwnWrite;
}): ActionResult => {
  const sketchDir = sketchDirOf(options.designRoot, options.product, options.sketch);
  const file = join(sketchDir, 'sketch.json');

  if (!existsSync(file)) return { ok: false, reason: 'Diesen Sketch gibt es nicht.' };

  const json = readJson<SketchJson>(file);
  const reasons: string[] = [];
  const entries = new Map<string, string>();

  if (
    json.change?.notes.length &&
    !json.mode &&
    !changeSkipsModeChoice(options.designRoot, options.product, json.change.part)
  ) {
    return {
      ok: false,
      reason:
        'Tom wählt erst den Weg (So ausarbeiten oder Erst 3 Richtungen): zeichne noch nichts fertig, ' +
        'lass wait laufen, es gibt seine Wahl aus.',
    };
  }

  for (const key of readyKeysOf(sketchDir, json)) {
    const sourceFile = join(sketchDir, key, 'direction.component.ts');

    if (options.isRed(key) || !existsSync(sourceFile)) {
      return { ok: false, reason: `Richtung ${key} lässt sich nicht übersetzen.` };
    }

    entries.set(key, sourceFile);
  }

  const typeErrors = options.typeErrorsOf([...entries.values()]);
  const themeOwner = json.sdkFor
    ? { designRoot: designRootOf(json.sdkFor.project), product: json.sdkFor.product }
    : options;
  const productHasTheme = productThemeEntriesOf(themeOwner.designRoot, themeOwner.product).length > 0;
  const ownPart = json.target?.split('@')[0];
  const parts = mergedPartsOf(options.designRoot, options.product).filter(({ part }) => part !== ownPart);

  for (const [key, sourceFile] of entries) {
    const typeError = typeErrors.get(sourceFile);
    const source = readFileSync(sourceFile, 'utf8');
    const colours = hardCodedColoursOf(source);
    const shared = sharedStylesOf(source);

    if (typeError) reasons.push(`Richtung ${key}: Typfehler ${typeError}`);
    const clipped = options.clippedOf(key);
    if (clipped.length)
      reasons.push(`Richtung ${key}: im Studio abgeschnitten: ${clipped.join(', ')} - gib dem Inhalt Platz.`);
    for (const failure of options.switchFailuresOf(key)) reasons.push(`Richtung ${key}: Schalter ${failure}`);
    if (shared.length)
      reasons.push(`Richtung ${key}: ${shared.join(', ')} teilt Stile mit den anderen Richtungen - lass es weg.`);
    if (colours.length) reasons.push(`Richtung ${key}: feste Farben ${colours.join(', ')} - nimm Theme-Tokens.`);
    for (const { part, partExport } of copiedExportsOf(source, parts))
      reasons.push(
        (partExport.isDefault
          ? `Richtung ${key}: kopiert das Markup des gemergten Teils ${part.part} - importiere ihn statt der Kopie: `
          : `Richtung ${key}: kopiert das Markup von ${partExport.name} aus dem gemergten Teil ${part.part} - ` +
            'importiere es statt der Kopie: ') + importLineOf(part, partExport),
      );

    const tokens = tokenProblemsOf(source, productHasTheme || exportsThemes(source) ? options.themeVars : null);
    const where = relative(options.designRoot, sourceFile);

    if (tokens.undefinedVars.length)
      reasons.push(
        `Richtung ${key}: ${tokens.undefinedVars.join(', ')} in ${where} ist im Theme des Produkts nicht definiert` +
          (productHasTheme
            ? '.'
            : ' - kein gemergter Teil exportiert Themes (colorThemes: ColorTheme[] und surfaceThemes: SurfaceTheme[] ' +
              'aus @ethlete/core, oder export const themes).'),
      );
    if (tokens.channelVars.length)
      reasons.push(
        `Richtung ${key}: ${tokens.channelVars.join(', ')} in ${where} sind Farbkanäle - nur in rgb(var(...)).`,
      );
  }

  if (reasons.length) return { ok: false, reason: reasons.join('\n') };

  options.write(file, JSON.stringify({ ...readJson<SketchJson>(file), status: 'ready' }, null, 2) + '\n');

  return { ok: true };
};
