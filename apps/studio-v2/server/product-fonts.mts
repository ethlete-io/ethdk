import { existsSync, readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import type { Plugin } from 'vite';

export type FontFace = { family: string; weight: number; style: 'normal' | 'italic'; format: string };

const FORMATS: Record<string, string> = { '.woff2': 'woff2', '.woff': 'woff', '.ttf': 'truetype', '.otf': 'opentype' };
const NAMED_WEIGHTS: Record<string, number> = {
  thin: 100,
  hairline: 100,
  extralight: 200,
  ultralight: 200,
  light: 300,
  regular: 400,
  book: 400,
  medium: 500,
  semibold: 600,
  demibold: 600,
  bold: 700,
  extrabold: 800,
  ultrabold: 800,
  black: 900,
  heavy: 900,
};
const SUFFIX = new RegExp(`^([1-9]00|${Object.keys(NAMED_WEIGHTS).join('|')})?(italic|normal)?$`, 'u');

/**
 * The face a font file declares, read from its name: the family words, then an optional weight (`100`-`900` or a name
 * like `Bold`) and an optional `italic`/`normal`. `PlayfairDisplay-Bold.woff2` is "Playfair Display" 700 normal,
 * `source-sans-3-600-italic.woff2` is "Source Sans 3" 600 italic. Returns null for a file that is no web font.
 */
export const fontFaceOf = (fileName: string): FontFace | null => {
  const format = FORMATS[extname(fileName).toLowerCase()];

  if (!format) return null;

  const words = fileName
    .slice(0, -extname(fileName).length)
    .split(/[-_\s]+/u)
    .filter(Boolean);
  let weight = 400;
  let style: FontFace['style'] = 'normal';

  for (let suffixes = 0; suffixes < 2 && words.length > 1; suffixes++) {
    const match = SUFFIX.exec(words.at(-1)?.toLowerCase() ?? '');

    if (!match || (!match[1] && !match[2])) break;
    if (match[1]) weight = Number(match[1]) || (NAMED_WEIGHTS[match[1]] ?? weight);
    if (match[2] === 'italic') style = 'italic';
    words.pop();
  }

  const family = words
    .flatMap((word) => word.split(/(?<=[a-z])(?=[A-Z])/u))
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

  return family ? { family, weight, style, format } : null;
};

const fontsDirOf = (productDir: string) => join(productDir, 'assets', 'fonts');

/** Every web font file in `<productDir>/assets/fonts/` with the face its name declares. */
export const fontFilesOf = (productDir: string): (FontFace & { file: string })[] => {
  const dir = fontsDirOf(productDir);

  if (!existsSync(dir)) return [];

  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const face = fontFaceOf(name);

      return face ? [{ ...face, file: join(dir, name) }] : [];
    });
};

/** The font families a product ships in `<productDir>/assets/fonts/`, sorted and without duplicates. */
export const fontFamiliesOf = (productDir: string) =>
  [...new Set(fontFilesOf(productDir).map(({ family }) => family))].sort();

const urlOf = (file: string) => `/@fs${file.split('/').map(encodeURIComponent).join('/')}`;

/** One `@font-face` rule per font file of every product under the design root. */
export const productFontCss = (designRoot: string) =>
  (existsSync(designRoot) ? readdirSync(designRoot).sort() : [])
    .filter((product) => statSync(join(designRoot, product)).isDirectory())
    .flatMap((product) => fontFilesOf(join(designRoot, product)))
    .map(
      ({ family, weight, style, format, file }) =>
        `@font-face { font-family: ${JSON.stringify(family)}; font-weight: ${weight}; font-style: ${style}; ` +
        `font-display: block; src: url(${JSON.stringify(urlOf(file))}) format(${JSON.stringify(format)}); }`,
    )
    .join('\n');

export const productFonts = (projectRoot: string): Plugin => ({
  name: 'studio-v2-product-fonts',
  transformIndexHtml() {
    const css = productFontCss(join(projectRoot, '.ethlete', 'design'));

    return css ? [{ tag: 'style', attrs: { 'data-product-fonts': '' }, children: css, injectTo: 'head' }] : [];
  },
});
