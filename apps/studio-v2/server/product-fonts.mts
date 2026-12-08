import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, sep } from 'node:path';
import type { Plugin, ViteDevServer } from 'vite';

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

const FONTSOURCE_API = 'https://api.fontsource.org/v1/fonts';
const OPEN_LICENCES = /^(OFL|Apache|MIT)/iu;

type FontsourceMeta = {
  family: string;
  license: string;
  subsets: string[];
  weights: number[];
  styles: string[];
  variants: Record<string, Record<string, Record<string, { url: { woff2?: string } }>>>;
};

type FetchLike = (
  url: string,
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; arrayBuffer(): Promise<ArrayBuffer> }>;

/**
 * Downloads the latin woff2 files of an open-licence (OFL, Apache, MIT) Fontsource family into
 * `<productDir>/assets/fonts/<family>-<weight>-<style>.woff2` and returns the written paths. Throws for a family
 * Fontsource does not list, a licence that is not open, or a weight/style the family lacks.
 */
export const fetchFontsourceFamily = async (options: {
  productDir: string;
  family: string;
  weights?: number[];
  styles?: string[];
  fetchFn?: FetchLike;
}) => {
  const { productDir, family, weights = [400, 700], styles = ['normal'], fetchFn = fetch as FetchLike } = options;
  const id = family.trim().toLowerCase().replace(/\s+/gu, '-');
  const metaResponse = await fetchFn(`${FONTSOURCE_API}/${encodeURIComponent(id)}`);

  if (metaResponse.status === 404) throw new Error(`Fontsource does not list the family "${family}".`);
  if (!metaResponse.ok) throw new Error(`Fontsource metadata for "${family}" failed with HTTP ${metaResponse.status}.`);

  const meta = (await metaResponse.json()) as FontsourceMeta;

  if (!OPEN_LICENCES.test(meta.license ?? ''))
    throw new Error(`"${meta.family}" is licensed ${meta.license || 'unknown'}, not OFL, Apache or MIT: not fetched.`);

  const urls = weights.flatMap((weight) =>
    styles.map((style) => {
      const url = meta.variants[String(weight)]?.[style]?.['latin']?.url.woff2;

      if (!url)
        throw new Error(
          `"${meta.family}" has no latin ${weight} ${style} (weights ${meta.weights.join(', ')}; styles ${meta.styles.join(', ')}).`,
        );

      return { weight, style, url };
    }),
  );
  const dir = fontsDirOf(productDir);
  const written: string[] = [];

  mkdirSync(dir, { recursive: true });

  for (const { weight, style, url } of urls) {
    const response = await fetchFn(url);

    if (!response.ok) throw new Error(`Downloading ${url} failed with HTTP ${response.status}.`);

    const file = join(dir, `${id}-${weight}-${style}.woff2`);

    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
    written.push(file);
  }

  return written;
};

const RELOAD_QUIET_MS = 400;

/**
 * Reloads the page once after font files in a product's `assets/fonts/` stop changing. A reload sent between two
 * files of one download is lost while the page is still loading, so the later file would never get an `@font-face`.
 */
export const reloadOnFontChange = (server: Pick<ViteDevServer, 'watcher' | 'ws'>, designRoot: string) => {
  const marker = `${sep}assets${sep}fonts${sep}`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onChange = (file: string) => {
    if (!file.startsWith(designRoot) || !file.includes(marker) || !fontFaceOf(file)) return;

    clearTimeout(timer);
    timer = setTimeout(() => server.ws.send({ type: 'full-reload' }), RELOAD_QUIET_MS);
  };

  for (const event of ['add', 'change', 'unlink'] as const) server.watcher.on(event, onChange);
};

export const productFonts = (projectRoot: string): Plugin => ({
  name: 'studio-v2-product-fonts',
  configureServer(server) {
    reloadOnFontChange(server, join(projectRoot, '.ethlete', 'design'));
  },
  transformIndexHtml() {
    const css = productFontCss(join(projectRoot, '.ethlete', 'design'));

    return css ? [{ tag: 'style', attrs: { 'data-product-fonts': '' }, children: css, injectTo: 'head' }] : [];
  },
});
