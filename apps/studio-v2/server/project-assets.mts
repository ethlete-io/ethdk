import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import type { Plugin } from 'vite';
import { generatedSizeFileOf } from './asset-sources.mts';
import { sendJson } from './http.mts';
import { SAMPLE_DATA_DIR, SAMPLE_SHAPES } from './product-samples.mts';

const DESIGN_DIR = `${sep}.ethlete${sep}design${sep}`;
const ASSET_IMPORT = /^@assets\/(.+?)(\?.*)?$/u;

const productDirOf = (file: string) => {
  const at = file.lastIndexOf(DESIGN_DIR);
  const product = at === -1 ? undefined : file.slice(at + DESIGN_DIR.length).split(sep)[0];

  return product ? join(file.slice(0, at + DESIGN_DIR.length), product) : null;
};

const isInside = (dir: string, file: string) => file.startsWith(dir + sep);

/** The `assets` folder of the product a file under `.ethlete/design/<product>/` belongs to. */
export const productAssetsDirOf = (file: string) => {
  const product = productDirOf(file);

  return product ? join(product, 'assets') : null;
};

const WIDTH_PARAM = /^w=/u;

const assetImportOf = (specifier: string, importer: string) => {
  const [, name, search = ''] = ASSET_IMPORT.exec(specifier) ?? [];
  const dir = productAssetsDirOf(importer);
  const file = name && dir ? join(dir, name) : null;
  if (!file || !dir || !isInside(dir, file) || !existsSync(file)) return null;

  return sizedImportOf(file, search);
};

const sizedImportOf = (file: string, search: string) => {
  const params = search.slice(1).split('&');
  const widthParam = params.find((param) => WIDTH_PARAM.test(param));
  if (widthParam === undefined) return { file, query: search };

  const width = Number(widthParam.slice(2));
  const rest = params.filter((param) => param && !WIDTH_PARAM.test(param)).join('&');
  const sized = Number.isInteger(width) && width > 0 ? generatedSizeFileOf(file, width) : null;

  return { file: sized ?? file, query: rest ? `?${rest}` : '' };
};

const SIZED_QUERY = /[?&]w=/u;

const sampleMediaImportOf = (specifier: string, importer: string) => {
  const at = specifier.indexOf('?');
  const search = at === -1 ? '' : specifier.slice(at);
  const product = productDirOf(importer);
  const samples = product && join(product, SAMPLE_DATA_DIR);
  if (!specifier.startsWith('.') || !SIZED_QUERY.test(search) || !samples || !isInside(samples, importer)) return null;

  const file = resolve(dirname(importer), specifier.slice(0, at));

  return isInside(samples, file) && existsSync(file) ? sizedImportOf(file, search) : null;
};

/**
 * The file an `@assets/*` import points to, or null when the specifier is no asset import or the file is missing.
 * `?w=<n>` on a source with generated sizes picks the size of that width, else the nearest larger, else the largest.
 */
export const assetFileOf = (specifier: string, importer: string) => assetImportOf(specifier, importer)?.file ?? null;

const importedPathOf = (specifier: string, importer: string) => {
  const path = specifier.split('?')[0] ?? '';
  const assets = path.startsWith('@assets/') ? productAssetsDirOf(importer) : null;

  if (assets) return join(assets, path.slice('@assets/'.length));
  if (path.startsWith('/@fs/')) return path.slice('/@fs'.length);
  if (path.startsWith('.')) return resolve(dirname(importer), path);

  return path.startsWith('/') ? path : null;
};

export const refusedSampleImportOf = (specifier: string, importer: string) => {
  const target = importedPathOf(specifier, importer);
  const product = target && productDirOf(target);
  const samples = product && join(product, SAMPLE_DATA_DIR);

  if (!target || !samples || !isInside(samples, target)) return null;
  if (target.replace(/\.ts$/u, '') === join(samples, SAMPLE_SHAPES).replace(/\.ts$/u, '')) return null;

  return productDirOf(importer) && !isInside(samples, importer) ? target : null;
};

export const sampleImportRefusalOf = (specifier: string, target: string) => {
  const product = productDirOf(target);
  const shown = product ? relative(product, target) : target;

  return `„${specifier}“ ist ein Beispiel (${shown}): Beispiele kommen nur als Eingabe über sample-data/parts.json ins Teil, nie per Import.`;
};

const moduleSpecifierOf = (node: ts.Node) => {
  if (ts.isImportDeclaration(node)) return node.importClause?.isTypeOnly ? undefined : node.moduleSpecifier;
  if (ts.isExportDeclaration(node)) return node.isTypeOnly ? undefined : node.moduleSpecifier;

  return ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword
    ? node.arguments[0]
    : undefined;
};

const valueImportsOf = (file: string) => {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const found: { specifier: string; line: number; column: number }[] = [];
  const visit = (node: ts.Node) => {
    const specifier = moduleSpecifierOf(node);

    if (specifier && ts.isStringLiteralLike(specifier)) {
      const { line, character } = source.getLineAndCharacterOfPosition(specifier.getStart(source) + 1);

      found.push({ specifier: specifier.text, line: line + 1, column: character + 1 });
    }
    ts.forEachChild(node, visit);
  };

  visit(source);

  return found;
};

const localModuleOf = (specifier: string, importer: string, productDir: string) => {
  if (!specifier.startsWith('.')) return null;

  const base = resolve(dirname(importer), specifier.split('?')[0] ?? '');

  return (
    [base, `${base}.ts`, join(base, 'index.ts')].find(
      (path) => isInside(productDir, path) && path.endsWith('.ts') && existsSync(path) && statSync(path).isFile(),
    ) ?? null
  );
};

export type SampleImport = { file: string; line: number; column: number; specifier: string; refusal: string };

/** The first sample-data import in `file` or a local helper it imports, or null when it has none. */
export const sampleImportOf = (file: string): SampleImport | null => {
  const productDir = productDirOf(file);
  const queue = [file];

  if (!productDir || !existsSync(file)) return null;

  for (const current of queue) {
    for (const { specifier, line, column } of valueImportsOf(current)) {
      const target = refusedSampleImportOf(specifier, current);

      if (target) return { file: current, line, column, specifier, refusal: sampleImportRefusalOf(specifier, target) };

      const local = localModuleOf(specifier, current, productDir);

      if (local && !queue.includes(local)) queue.push(local);
    }
  }

  return null;
};

const locatedRefusalOf = ({ file, line, column, refusal }: SampleImport) => {
  const product = productDirOf(file);

  return `${product ? relative(dirname(product), file) : file}:${line}:${column}: ${refusal}`;
};

const sampleImportErrorOf = (specifier: string, importer: string) => {
  const found = sampleImportOf(importer);
  const located = found?.file === importer && found.specifier === specifier ? found : null;
  const message = located ? locatedRefusalOf(located) : `${importer}: „${specifier}“ ist ein Beispiel.`;

  return Object.assign(new Error(message), {
    id: importer,
    ...(located ? { loc: { file: importer, line: located.line, column: located.column } } : {}),
  });
};

export const projectAssets = (): Plugin => ({
  name: 'studio-v2-project-assets',
  enforce: 'pre',
  async resolveId(id, importer, options) {
    const from = importer?.split('?')[0];
    const refused = from ? refusedSampleImportOf(id, from) : null;

    if (from && refused) throw sampleImportErrorOf(id, from);
    if (!from) return null;

    const asset = id.startsWith('@assets/') ? assetImportOf(id, from) : sampleMediaImportOf(id, from);

    return asset ? this.resolve(asset.file + asset.query, importer, { ...options, skipSelf: true }) : null;
  },
  configureServer(server) {
    server.middlewares.use('/api/sample-import', (req, res, next) => {
      if (req.method !== 'GET') return next();

      const entry = new URL(req.url ?? '', 'http://localhost').searchParams.get('entry') ?? '';
      const found = sampleImportOf(entry);

      sendJson(res, 200, { refusal: found ? locatedRefusalOf(found) : null });
    });
    server.watcher.on('all', (event, path) => {
      const product = productDirOf(path);
      const samples = product && join(product, SAMPLE_DATA_DIR);

      if (!product || !samples || !['add', 'unlink', 'addDir', 'unlinkDir'].includes(event)) return;
      if (!isInside(samples, path) && !isInside(join(product, 'assets'), path)) return;

      const graph = server.environments.client.moduleGraph;

      for (const [file, modules] of graph.fileToModulesMap) {
        if (!isInside(product, file) || isInside(samples, file)) continue;
        for (const module of modules) graph.invalidateModule(module);
      }
    });
  },
});
