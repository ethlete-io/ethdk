import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { ICON_FOUNDATION } from './icon-foundation.mts';
import { fontFaceOf } from './product-fonts.mts';

export type AssetKind = 'image' | 'svg' | 'font' | 'other';

export type ProductAsset = {
  path: string;
  kind: AssetKind;
  size: number;
  url: string;
  font: { family: string; weight: number; style: 'normal' | 'italic' } | null;
  users: string[];
};

type Source = { user: string; code: string };

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif']);
const FONT_EXTENSIONS = new Set(['.woff', '.woff2', '.ttf', '.otf']);
const ASSET_SPECIFIER = /['"]@assets\/([^'"?]+)(?:\?[^'"]*)?['"]/gu;
const SOURCE_EXTENSIONS = new Set(['.ts', '.css', '.html']);

const kindOf = (path: string): AssetKind => {
  const extension = extname(path).toLowerCase();
  if (extension === '.svg') return 'svg';
  if (IMAGE_EXTENSIONS.has(extension)) return 'image';

  return FONT_EXTENSIONS.has(extension) ? 'font' : 'other';
};

const filesUnder = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .sort((a, b) => a.name.localeCompare(b.name))
        .flatMap((entry) =>
          entry.isDirectory() ? filesUnder(join(dir, entry.name)) : entry.isFile() ? [join(dir, entry.name)] : [],
        )
    : [];

const subdirsOf = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map(({ name }) => name)
        .sort()
    : [];

const codeUnder = (dir: string) =>
  filesUnder(dir)
    .filter((file) => SOURCE_EXTENSIONS.has(extname(file)))
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');

const mergedSourcesOf = (productDir: string): Source[] => {
  const mergedFile = join(productDir, 'merged.json');
  const parts = existsSync(mergedFile)
    ? Object.keys(JSON.parse(readFileSync(mergedFile, 'utf8')) as Record<string, unknown>)
    : [];

  return parts.sort().map((part) => ({ user: part, code: codeUnder(join(productDir, part)) }));
};

const sketchSourcesOf = (productDir: string): Source[] => {
  const sketches = join(productDir, 'sketches');

  return subdirsOf(sketches).flatMap((sketch) => {
    const sketchFile = join(sketches, sketch, 'sketch.json');
    const target = existsSync(sketchFile)
      ? (JSON.parse(readFileSync(sketchFile, 'utf8')) as { target?: string }).target
      : undefined;

    return subdirsOf(join(sketches, sketch)).map((direction) => ({
      user: `Skizze ${target ?? sketch}, Richtung ${direction}`,
      code: codeUnder(join(sketches, sketch, direction)),
    }));
  });
};

const importedAssetsOf = (code: string) => new Set([...code.matchAll(ASSET_SPECIFIER)].map((match) => match[1]));

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

const namesFamily = (code: string, family: string) => new RegExp(`['"]${escapeRegExp(family)}['"]`, 'iu').test(code);

const urlOf = (file: string, mtimeMs: number) =>
  `/@fs${file.split('/').map(encodeURIComponent).join('/')}?v=${Math.round(mtimeMs)}`;

/**
 * Every file in `<designRoot>/<product>/assets/` (sub folders included, path relative to `assets`) with the merged parts
 * and sketch directions that import it as `@assets/<path>`, name its font family, or take it as an SDK icon override.
 */
export const productAssetsOf = (designRoot: string, product: string): ProductAsset[] => {
  const productDir = join(designRoot, product);
  const assetsDir = join(productDir, 'assets');
  const sources = [...mergedSourcesOf(productDir), ...sketchSourcesOf(productDir)].map((source) => ({
    ...source,
    imports: importedAssetsOf(source.code),
  }));

  return filesUnder(assetsDir).map((file) => {
    const path = relative(assetsDir, file).split(sep).join('/');
    const kind = kindOf(path);
    const stats = statSync(file);
    const face = kind === 'font' && path.startsWith('fonts/') ? fontFaceOf(path.slice('fonts/'.length)) : null;
    const font = face ? { family: face.family, weight: face.weight, style: face.style } : null;
    const isIconOverride = /^icons\/[^/]+\.svg$/u.test(path);
    const users = [
      ...(isIconOverride ? [ICON_FOUNDATION] : []),
      ...sources
        .filter(({ code, imports }) => imports.has(path) || (font !== null && namesFamily(code, font.family)))
        .map(({ user }) => user),
    ];

    return { path, kind, size: stats.size, url: urlOf(file, stats.mtimeMs), font, users: [...new Set(users)] };
  });
};

/** The font families in `assets/fonts` whose files no merged part or sketch direction uses, sorted. */
export const unusedFontFamiliesOf = (designRoot: string, product: string) => {
  const fonts = productAssetsOf(designRoot, product).filter(({ font }) => font !== null);
  const used = new Set(fonts.filter(({ users }) => users.length).map(({ font }) => font?.family));

  return [...new Set(fonts.map(({ font }) => font?.family ?? ''))].filter((family) => !used.has(family)).sort();
};

/** The absolute file an upload to `assets/<path>` writes; null when the path is empty, absolute or leaves the folder. */
export const assetTargetOf = (assetsDir: string, path: string) => {
  if (!path || isAbsolute(path) || path.includes('\\') || path.includes('\0')) return null;
  if (path.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')) return null;

  const target = resolve(assetsDir, path);

  return target.startsWith(resolve(assetsDir) + sep) ? target : null;
};
