import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  COLOURS_PART,
  FIRST_PART_FOUNDATIONS,
  RADIUS_PART,
  SPACING_PART,
  TYPOGRAPHY_PART,
} from '../src/app/foundations.mts';
import { firstPartSeedStylesOf, unsettledFirstPartFoundationsOf } from './first-part-foundations.mts';
import { coloursSeedOf, hasMergedColours, type LogoColour, pickedLogoOf, rgbOf } from './logo-colours.mts';
import { scaleVarsOfPart, SDK_SCALE_VARS } from './product-theme.mts';
import {
  emptyDirectionSource,
  type OwnWrite,
  partBoardSelectorOf,
  partHashOf,
  readJson,
  roundOf,
  type SketchJson,
  sketchDirOf,
  subdirectories,
} from './sketch-actions.mts';
import { jsonText } from './http.mts';
import { fontFamiliesOf } from './product-fonts.mts';
import { baseOfProduct } from './sdk-base.mts';
import { cssOf } from './source-css.mts';

export const PAGE_COLOUR_PREFIX = '--brand-';
const PAGE_COLOUR_ROLES = ['background', 'text', 'accent'];
const PAGE_COLOUR_DECLARATION = /--brand-[\w-]+\s*:[^;{}]*;?/gu;

const TOKENS_OF: Readonly<Record<string, readonly string[]>> = {
  [SPACING_PART]: ['--et-spacing'],
  [RADIUS_PART]: SDK_SCALE_VARS.filter((name) => name.startsWith('--et-radius-')),
  [TYPOGRAPHY_PART]: ['--et-font-family'],
  [COLOURS_PART]: PAGE_COLOUR_ROLES.map((role) => `${PAGE_COLOUR_PREFIX}${role}`),
};

/** `fonts` is set on the typography foundation: the families a direction may name in its font tokens. */
export type PageFoundation = { part: string; tokens: readonly string[]; fonts?: readonly string[] };

const STUDIO_FONTS = ['Inter'];
const FONT_KEYWORDS = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'math',
  'emoji',
  'fangsong',
]);

const openTargetsOf = (designRoot: string, product: string) =>
  subdirectories(join(designRoot, product, 'sketches')).flatMap((sketch) => {
    const file = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
    const target = existsSync(file) ? readJson<SketchJson>(file).target?.split('@')[0] : undefined;
    return target ? [target] : [];
  });

const lacksColours = (designRoot: string, product: string) =>
  baseOfProduct(designRoot, product) !== null &&
  !hasMergedColours(designRoot, product) &&
  !openTargetsOf(designRoot, product).includes(COLOURS_PART) &&
  !pickedLogoOf(designRoot, product);

/** Whether `json` is a new page of its own, not a change, a sub-sketch or an SDK sketch. */
export const isFirstPageSketch = (json: SketchJson) =>
  !!json.target?.startsWith('pages/') && !json.change && !json.parent && !json.sdkFor;

/**
 * The foundations a page of `product` proposes on its `:host` while the product lacks them: spacing, radius and
 * typography neither merged nor open, and, on the SDK base, colours while no merged part, open sketch or picked logo
 * holds them.
 */
export const pageFoundationsOf = (designRoot: string, product: string): PageFoundation[] => [
  ...unsettledFirstPartFoundationsOf(designRoot, product).map((part) => ({
    part,
    tokens: TOKENS_OF[part] ?? [],
    ...(part === TYPOGRAPHY_PART ? { fonts: [...STUDIO_FONTS, ...fontFamiliesOf(join(designRoot, product))] } : {}),
  })),
  ...(lacksColours(designRoot, product) ? [{ part: COLOURS_PART, tokens: TOKENS_OF[COLOURS_PART] ?? [] }] : []),
];

const declaredOf = (css: readonly string[]) =>
  new Map(
    [...css.join('\n').matchAll(/(--[\w-]+)\s*:\s*([^;{}]*)/gu)].map(([, name = '', value = '']) => [
      name,
      value.trim(),
    ]),
  );

const familiesOf = (stack: string) =>
  stack
    .split(',')
    .map((family) => family.trim().replace(/^(['"])(.*)\1$/u, '$2'))
    .filter((family) => family && !FONT_KEYWORDS.has(family.toLowerCase()) && !/^var\(/u.test(family));

/**
 * The tokens of `foundations` the css of a direction does not declare, the colour roles that are no #rrggbb, and the
 * font families a font token names that neither Studio nor the product loads.
 */
export const missingPageFoundationTokensOf = (css: readonly string[], foundations: readonly PageFoundation[]) => {
  const declared = declaredOf(css);
  const tokens = foundations.flatMap(({ tokens: wanted }) => wanted);
  const unavailable = foundations.flatMap(({ tokens: wanted, fonts }) =>
    fonts
      ? wanted.flatMap((token) =>
          familiesOf(declared.get(token) ?? '')
            .filter((family) => !fonts.some((known) => known.toLowerCase() === family.toLowerCase()))
            .map((family) => ({ token, family, fonts })),
        )
      : [],
  );

  return {
    unavailable,
    missing: tokens.filter((token) => !declared.get(token)),
    unreadable: tokens.filter((token) => {
      const value = declared.get(token);
      return token.startsWith(PAGE_COLOUR_PREFIX) && !!value && !rgbOf(value);
    }),
  };
};

export const withoutPageColours = (css: string) => css.replace(PAGE_COLOUR_DECLARATION, '');

const pageColoursOf = (css: readonly string[]): LogoColour[] =>
  [...declaredOf(css)].flatMap(([name, value]) =>
    name.startsWith(PAGE_COLOUR_PREFIX)
      ? [{ name: name.slice(PAGE_COLOUR_PREFIX.length), value, rgb: rgbOf(value) }]
      : [],
  );

/**
 * Merges the foundations the picked direction of a first page proposes, each foundation the product still lacks and
 * the direction declares in full; returns the parts it merged.
 */
export const mergePickedPageFoundations = (options: {
  designRoot: string;
  product: string;
  sketch: string;
  write: OwnWrite;
}): string[] => {
  const sketchDir = sketchDirOf(options.designRoot, options.product, options.sketch);
  const sketchFile = join(sketchDir, 'sketch.json');
  if (!existsSync(sketchFile)) return [];
  const json = readJson<SketchJson>(sketchFile);
  const variant = json.direction?.variant;
  if (!variant || !isFirstPageSketch(json)) return [];
  const entry = join(sketchDir, variant, 'direction.component.ts');
  if (!existsSync(entry)) return [];

  const css = cssOf(readFileSync(entry, 'utf8'));
  const scale = scaleVarsOfPart(entry);
  const colours = pageColoursOf(css);
  const productDir = join(options.designRoot, options.product);
  const mergedFile = join(productDir, 'merged.json');
  const merged = existsSync(mergedFile) ? readJson<Record<string, unknown>>(mergedFile) : {};
  const at = new Date().toISOString();
  const done: string[] = [];

  for (const { part } of pageFoundationsOf(options.designRoot, options.product)) {
    const selector = partBoardSelectorOf(options.product, part);
    const tokens = FIRST_PART_FOUNDATIONS.find((entry) => entry.part === part)?.tokens;
    const values = tokens ? Object.fromEntries(Object.entries(scale).filter(([name]) => tokens.test(name))) : {};
    const complete = !missingPageFoundationTokensOf(css, [{ part, tokens: TOKENS_OF[part] ?? [] }]).missing.length;
    if (!complete) continue;
    const source =
      part === COLOURS_PART
        ? coloursSeedOf(selector, colours)
        : emptyDirectionSource(selector, firstPartSeedStylesOf({ part, values }), false);
    const partDir = join(productDir, part);
    mkdirSync(partDir, { recursive: true });
    writeFileSync(join(partDir, 'direction.component.ts'), source);
    merged[part] = {
      hash: partHashOf(partDir),
      variant: 'a',
      round: 'r1',
      decidedBy: 'user',
      at,
      from: { sketch: options.sketch, direction: variant, round: roundOf(json, variant) },
    };
    done.push(part);
  }
  if (done.length) options.write(mergedFile, jsonText(merged));

  return done;
};
