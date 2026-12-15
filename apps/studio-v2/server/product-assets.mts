import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import { ICONS_PART } from '../src/app/foundations.mts';
import { imageDimensionsOf } from './image-size.mts';
import type { AssetDimensions } from './asset-groups.mts';
import { GENERATED_DIR, type GeneratedAssetSize, generatedSizesOf, isGeneratedPath } from './asset-sources.mts';
import { fontFaceOf } from './product-fonts.mts';
import { type PartsSampleConfig, SAMPLE_DATA_DIR, SAMPLE_SHAPES } from './product-samples.mts';

export type AssetKind = 'image' | 'svg' | 'font' | 'other';

export type ProductAsset = {
  path: string;
  kind: AssetKind;
  size: number;
  url: string;
  dimensions: AssetDimensions | null;
  sizes: GeneratedAssetSize[] | null;
  font: { family: string; weight: number; style: 'normal' | 'italic' } | null;
  users: string[];
};

export type SampleMedia = {
  path: string;
  kind: AssetKind;
  size: number;
  url: string;
  dimensions: AssetDimensions | null;
  sizes: GeneratedAssetSize[] | null;
  cases: string[];
};

export type SampleMediaGroup = {
  records: string | null;
  shapes: string[];
  consumers: { part: string; input: string }[];
  media: SampleMedia[];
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

const mediaFilesUnder = (dir: string) =>
  filesUnder(dir).filter((file) => !isGeneratedPath(relative(dir, file).split(sep).join('/')));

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

  return mediaFilesUnder(assetsDir).map((file) => {
    const path = relative(assetsDir, file).split(sep).join('/');
    const kind = kindOf(path);
    const stats = statSync(file);
    const dimensions = kind === 'image' ? imageDimensionsOf(file) : null;
    const face = kind === 'font' && path.startsWith('fonts/') ? fontFaceOf(path.slice('fonts/'.length)) : null;
    const font = face ? { family: face.family, weight: face.weight, style: face.style } : null;
    const isIconOverride = /^icons\/[^/]+\.svg$/u.test(path);
    const users = [
      ...(isIconOverride ? [ICONS_PART] : []),
      ...sources
        .filter(({ code, imports }) => imports.has(path) || (font !== null && namesFamily(code, font.family)))
        .map(({ user }) => user),
    ];

    return {
      path,
      kind,
      size: stats.size,
      url: urlOf(file, stats.mtimeMs),
      dimensions,
      sizes: kind === 'image' ? distinctSizesOf(generatedSizesOf(assetsDir, path, urlOf), dimensions) : null,
      font,
      users: [...new Set(users)],
    };
  });
};

const distinctSizesOf = (sizes: GeneratedAssetSize[] | null, dimensions: AssetDimensions | null) =>
  sizes?.filter((size) => size.width !== dimensions?.width || size.height !== dimensions.height) ?? null;

const isInside = (dir: string, file: string) => file.startsWith(dir + sep);

const unwrapped = (node: ts.Expression): ts.Expression =>
  ts.isSatisfiesExpression(node) || ts.isAsExpression(node) || ts.isParenthesizedExpression(node)
    ? unwrapped(node.expression)
    : node;

const caseNameOf = (name: ts.PropertyName) =>
  ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name) ? name.text : null;

const identifiersIn = (node: ts.Node, found = new Set<string>()) => {
  if (ts.isIdentifier(node)) found.add(node.text);
  ts.forEachChild(node, (child) => void identifiersIn(child, found));

  return found;
};

const titleOf = (record: ts.ObjectLiteralElementLike) => {
  if (!ts.isPropertyAssignment(record)) return null;

  const value = unwrapped(record.initializer);
  if (!ts.isObjectLiteralExpression(value)) return null;

  for (const field of value.properties) {
    if (!ts.isPropertyAssignment(field) || !field.name || caseNameOf(field.name) !== 'title') continue;

    const title = unwrapped(field.initializer);

    return ts.isStringLiteralLike(title) && title.text ? title.text : null;
  }

  return null;
};

/** The media files a records file imports from inside `sampleDir`, each with the record names that reference it. */
const recordsMediaOf = (recordsFile: string, sampleDir: string) => {
  const source = ts.createSourceFile(recordsFile, readFileSync(recordsFile, 'utf8'), ts.ScriptTarget.Latest, true);
  const media = new Map<string, Set<string>>();
  const bindings = new Map<string, string>();

  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteralLike(statement.moduleSpecifier)) {
      const clause = statement.importClause;
      const specifier = statement.moduleSpecifier.text.split('?')[0] ?? '';
      const file = specifier.startsWith('.') ? resolve(dirname(recordsFile), specifier) : null;
      if (!file || clause?.isTypeOnly || !isInside(sampleDir, file) || extname(file) === '.ts' || !extname(file))
        continue;

      media.set(file, media.get(file) ?? new Set());
      if (clause?.name) bindings.set(clause.name.text, file);
      const named = clause?.namedBindings;
      if (named && ts.isNamespaceImport(named)) bindings.set(named.name.text, file);
      if (named && ts.isNamedImports(named))
        for (const element of named.elements) if (!element.isTypeOnly) bindings.set(element.name.text, file);
    }
    if (!ts.isExportAssignment(statement) || statement.isExportEquals) continue;

    const records = unwrapped(statement.expression);
    if (!ts.isObjectLiteralExpression(records)) continue;

    for (const property of records.properties) {
      const key = property.name ? caseNameOf(property.name) : null;
      if (key === null) continue;

      const name = titleOf(property) ?? key;

      for (const identifier of identifiersIn(property)) {
        const file = bindings.get(identifier);
        if (file) media.get(file)?.add(name);
      }
    }
  }

  return media;
};

const partsConfigOf = (sampleDir: string): PartsSampleConfig => {
  try {
    return JSON.parse(readFileSync(join(sampleDir, 'parts.json'), 'utf8')) as PartsSampleConfig;
  } catch {
    return {};
  }
};

/**
 * The media in `<designRoot>/<product>/sample-data/`, grouped by the records file that imports it, with the shapes
 * and part inputs `parts.json` declares for those records. Media no records file imports come last, under null.
 */
export const sampleMediaOf = (designRoot: string, product: string): SampleMediaGroup[] => {
  const sampleDir = join(designRoot, product, SAMPLE_DATA_DIR);
  const files = mediaFilesUnder(sampleDir);
  const mediaFiles = files.filter((file) => extname(file) !== '.ts' && extname(file) !== '.json');
  const parts = partsConfigOf(sampleDir);
  const claimed = new Set<string>();
  const mediaOf = (file: string, cases: string[]): SampleMedia => {
    const path = relative(sampleDir, file).split(sep).join('/');
    const stats = statSync(file);

    const kind = kindOf(path);
    const dimensions = kind === 'image' ? imageDimensionsOf(file) : null;

    return {
      path,
      kind,
      size: stats.size,
      url: urlOf(file, stats.mtimeMs),
      dimensions,
      sizes: kind === 'image' ? distinctSizesOf(generatedSizesOf(sampleDir, path, urlOf), dimensions) : null,
      cases,
    };
  };

  const groups = files
    .filter((file) => extname(file) === '.ts' && dirname(file) === sampleDir && !file.endsWith(sep + SAMPLE_SHAPES))
    .map((file): SampleMediaGroup => {
      const records = relative(sampleDir, file).slice(0, -'.ts'.length);
      const inputs = Object.entries(parts).flatMap(([part, partInputs]) =>
        Object.entries(partInputs ?? {})
          .filter(([, config]) => config?.records === records)
          .map(([input, config]) => ({ part, input, shape: config.shape })),
      );
      const media = [...recordsMediaOf(file, sampleDir)]
        .filter(([mediaFile]) => existsSync(mediaFile))
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([mediaFile, cases]) => (claimed.add(mediaFile), mediaOf(mediaFile, [...cases])));

      return {
        records,
        shapes: [...new Set(inputs.map(({ shape }) => shape))].sort(),
        consumers: inputs.map(({ part, input }) => ({ part, input })),
        media,
      };
    });
  const loose = mediaFiles.filter((file) => !claimed.has(file)).map((file) => mediaOf(file, []));

  return [...groups, ...(loose.length ? [{ records: null, shapes: [], consumers: [], media: loose }] : [])];
};

/** The counter over the assets board: fixed files and sample media files. */
export const assetCounterOf = (fixed: number, samples: readonly SampleMediaGroup[]) => {
  const sample = samples.reduce((count, group) => count + group.media.length, 0);

  return sample ? `${fixed} fest · ${sample} Beispiel` : `${fixed} fest`;
};

/** The font families in `assets/fonts` whose files no merged part or sketch direction uses, sorted. */
export const unusedFontFamiliesOf = (designRoot: string, product: string) => {
  const fonts = productAssetsOf(designRoot, product).filter(({ font }) => font !== null);
  const used = new Set(fonts.filter(({ users }) => users.length).map(({ font }) => font?.family));

  return [...new Set(fonts.map(({ font }) => font?.family ?? ''))].filter((family) => !used.has(family)).sort();
};

export const usedFontPathsOf = (designRoot: string, product: string) =>
  new Set(
    productAssetsOf(designRoot, product)
      .filter(({ font, users }) => font && users.length)
      .map(({ path }) => path),
  );

/** Deletes the font files of `before` that no merged part or sketch uses any more, e.g. after a merge. */
export const removeFontsUnusedSince = (designRoot: string, product: string, before: ReadonlySet<string>) => {
  const unused = productAssetsOf(designRoot, product)
    .filter(({ path, font, users }) => font && !users.length && before.has(path))
    .map(({ path }) => path);

  return unused.length ? removeProductAssets(designRoot, product, unused).removed : [];
};

export type AssetRemoval = { removed: string[]; refused: { path: string; reason: string }[] };

/**
 * Deletes `assets/<path>` files of a product that no merged part or sketch uses, with their generated sizes. A path may
 * also start with `.ethlete/design/<product>/assets/`. A used, unknown or outside path is refused and stays.
 */
export const removeProductAssets = (designRoot: string, product: string, paths: readonly string[]): AssetRemoval => {
  const assetsDir = join(designRoot, product, 'assets');
  const prefix = `.ethlete/design/${product}/assets/`;
  const assets = new Map(productAssetsOf(designRoot, product).map((asset) => [asset.path, asset]));
  const result: AssetRemoval = { removed: [], refused: [] };

  for (const given of paths) {
    const path = given.replace(/^\.\//u, '').replace(/^@?assets\//u, '');
    const relativePath = path.startsWith(prefix) ? path.slice(prefix.length) : path;
    const target = assetTargetOf(assetsDir, relativePath);
    const asset = assets.get(relativePath);
    if (!target || !asset) {
      result.refused.push({ path: given, reason: `no file assets/${relativePath} in product ${product}` });
      continue;
    }
    if (asset.users.length) {
      result.refused.push({ path: given, reason: `assets/${relativePath} is used by ${asset.users.join(', ')}` });
      continue;
    }
    const generatedDir = join(dirname(target), GENERATED_DIR);
    for (const size of generatedSizesOf(assetsDir, relativePath, urlOf) ?? [])
      rmSync(join(assetsDir, size.path), { force: true });
    rmSync(join(generatedDir, `${basename(target)}.json`), { force: true });
    rmSync(target, { force: true });
    result.removed.push(`assets/${relativePath}`);
  }

  return result;
};

/** The absolute file an upload to `assets/<path>` writes; null when the path is empty, absolute or leaves the folder. */
export const assetTargetOf = (assetsDir: string, path: string) => {
  if (!path || isAbsolute(path) || path.includes('\\') || path.includes('\0')) return null;
  if (path.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')) return null;

  const target = resolve(assetsDir, path);

  return target.startsWith(resolve(assetsDir) + sep) ? target : null;
};
