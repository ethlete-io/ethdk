import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync } from 'fs';
import { isAbsolute, relative, resolve, sep } from 'path';
import { isInstalledDiagnostic, typecheck, typecheckAsync, TypecheckResult, withoutBaseOwn } from '../typecheck';
import { DRAWING_COMPILER_OPTIONS, writeTsconfigText } from '../calls-tsconfig';
import { assetRoot as servedAssetRoot, editorAssetRootOf, installedAssetRoot } from '../package-root';
import { readConfig } from '../design-config';
import { workRootOf } from '../work-root';
import { renderPackagesOf, typePathsOf } from '../render-packages';
import {
  FIXTURES_SPECIFIER,
  partSpecifierOf,
  productSharedDirsOf,
  SHARED_PREFIX,
  SharedDirs,
  sharedDirsOf,
} from './imports';
import { productDirOf } from './product';
import { baseProductOf, ResolvedProduct, resolveProduct } from './resolve-product';
import { editorJsonTextOf, JsonStyle } from './prettier-json';
import { jsonStyleOf } from './sketch/check-format';
import { overlaySketch } from './sketch/overlay';
import { listSketches, sharedDirOf, variantDirOf } from './sketch/sketch';

export const DESIGN_SYSTEM_SPECIFIER = '@design-system';

/**
 * Writes the tsconfig that types one product's design system, and answers with its path. Each
 * `@system/<layer>/<name>` maps to the part the product resolves, so an override also replaces
 * the part inside the base parts that import it.
 */
export const writeSystemTsconfig = (options: { target: string; product: ResolvedProduct & SharedDirs }) => {
  const { target, product } = options;
  const work = workRootOf(target);
  const path = resolve(work, `system-${product.name}.tsconfig.json`);

  mkdirSync(work, { recursive: true });
  writeTsconfigText(path, jsonTextOf(systemTsconfigOf({ target, product })));

  return path;
};

const productTypecheckOf = (options: { target: string; product: ResolvedProduct & SharedDirs }) => {
  const tsconfig = writeSystemTsconfig(options);

  return { target: options.target, tsconfig, buildInfo: `${tsconfig}.tsbuildinfo` };
};

type ProductTypecheck = { target: string; product: ResolvedProduct & SharedDirs };

const overridesBasePart = (product: ResolvedProduct) => product.parts.some((part) => part.origin === 'overridden');

const installedBaseOf = (options: ProductTypecheck, diagnostics: string[]) => {
  const base = diagnostics.some(isInstalledDiagnostic) ? baseProductOf(options.product) : null;

  return base && { target: options.target, product: base };
};

const withoutInstalled = (diagnostics: string[]) =>
  diagnostics.filter((diagnostic) => !isInstalledDiagnostic(diagnostic));

/**
 * The one typecheck of a product, shared by `design check` and every sketch variant. An error in an installed base
 * that the base shows on its own, without the product, does not fail it: the product cannot fix it. Without an
 * overridden part no base part resolves to product code, so every installed error is the base's own.
 */
export const typecheckProduct = (options: ProductTypecheck): TypecheckResult =>
  typecheck({
    ...productTypecheckOf(options),
    keep: (diagnostics) => {
      if (options.product.base && !overridesBasePart(options.product)) return withoutInstalled(diagnostics);

      const base = installedBaseOf(options, diagnostics);
      let baseOwn: string[] = [];

      if (base) typecheck({ ...productTypecheckOf(base), keep: (own) => (baseOwn = own) });

      return withoutBaseOwn(diagnostics, baseOwn);
    },
  });

const PRODUCT_TYPECHECK_STATE = /^system-.+\.tsconfig\.json\.tsbuildinfo$/u;
const MERGE_STATE_PREFIX = 'merge-';

const copyAtomically = (from: string, to: string) => {
  const part = `${to}.${process.pid}.part`;

  copyFileSync(from, part);
  renameSync(part, to);
};

/**
 * Runs `run` - which typechecks products in the merge copy `copy` of `target` - with the incremental typecheck state
 * the last merge of `target` left, and keeps the state it leaves for the next merge when `target` has `node_modules`.
 * A missing or stale state only costs a full check.
 */
export const withMergeTypecheckState = <T>(options: { target: string; copy: string }, run: () => T): T => {
  const kept = workRootOf(options.target);
  const work = workRootOf(options.copy);
  const statesIn = (dir: string, prefix: string) =>
    existsSync(dir)
      ? readdirSync(dir).filter(
          (name) => name.startsWith(prefix) && PRODUCT_TYPECHECK_STATE.test(name.slice(prefix.length)),
        )
      : [];

  mkdirSync(work, { recursive: true });

  for (const name of statesIn(kept, MERGE_STATE_PREFIX))
    copyAtomically(resolve(kept, name), resolve(work, name.slice(MERGE_STATE_PREFIX.length)));

  const result = run();

  if (!existsSync(resolve(options.target, 'node_modules'))) return result;

  mkdirSync(kept, { recursive: true });

  for (const name of statesIn(work, ''))
    copyAtomically(resolve(work, name), resolve(kept, `${MERGE_STATE_PREFIX}${name}`));

  return result;
};

/** `typecheckProduct` that does not block the event loop. */
export const typecheckProductAsync = async (options: ProductTypecheck) => {
  const skipsBase = Boolean(options.product.base) && !overridesBasePart(options.product);
  const baseProduct = skipsBase ? null : baseProductOf(options.product);
  let baseOwn: string[] = [];
  const baseRun = baseProduct
    ? typecheckAsync({
        ...productTypecheckOf({ target: options.target, product: baseProduct }),
        keep: (own) => (baseOwn = own),
      })
    : null;

  baseRun?.catch(() => undefined);

  try {
    return await typecheckAsync({
      ...productTypecheckOf(options),
      keep: async (diagnostics) => {
        if (skipsBase) return withoutInstalled(diagnostics);
        if (!baseRun || !diagnostics.some(isInstalledDiagnostic)) return diagnostics;

        await baseRun;

        return withoutBaseOwn(diagnostics, baseOwn);
      },
    });
  } finally {
    await baseRun?.catch(() => undefined);
  }
};

/**
 * Writes `tsconfig.json` into the product's own folder, the nearest tsconfig an editor finds for
 * its parts, so `@design-system` and `@system/*` resolve there, and one into each sketch variant with the
 * paths of its sketch typecheck; the sketch folder's own one types its `shared/` like the first variant. The
 * files are gitignored. A folder outside the checkout or inside a `node_modules` gets none, and a run from a
 * temporary build keeps the files it finds.
 */
export const writeEditorTsconfig = (options: { target: string; product: ResolvedProduct }) => {
  const { target, product } = options;
  const inside = relative(target, product.dir);

  if (!existsSync(product.dir) || inside.startsWith('..') || isAbsolute(inside)) return;
  if (inside.split(sep).includes('node_modules')) return;

  const assetRoot = editorAssetRootOf(target);

  if (!assetRoot) return;

  const style = jsonStyleOf({ target, dir: product.dir });

  writeTsconfigText(
    resolve(product.dir, 'tsconfig.json'),
    editorJsonTextOf(systemTsconfigOf({ target, product, assetRoot }), style),
  );

  for (const sketch of listSketches({ productDir: product.dir, product: product.name })) {
    if (typeof sketch === 'string') continue;

    const variants = sketch.variants.map((variant) => ({
      dir: variantDirOf(sketch, variant),
      product: overlaySketch({ product, sketch, variant }),
    }));
    const shared = {
      dir: sharedDirOf(sketch),
      product: variants[0]?.product ?? { ...product, sharedDir: sharedDirOf(sketch) },
    };

    writeSketchEditorTsconfig({ target, assetRoot, style, file: resolve(sketch.dir, 'tsconfig.json'), ...shared });

    for (const variant of variants)
      writeSketchEditorTsconfig({ target, assetRoot, style, file: resolve(variant.dir, 'tsconfig.json'), ...variant });
  }
};

const writeSketchEditorTsconfig = (options: {
  target: string;
  assetRoot: string;
  style: JsonStyle | null;
  file: string;
  dir: string;
  product: ResolvedProduct & SharedDirs;
}) => {
  const config = systemTsconfigOf({
    target: options.target,
    product: options.product,
    assetRoot: options.assetRoot,
    include: [options.dir],
  });

  writeTsconfigText(options.file, editorJsonTextOf(config, options.style));
};

/**
 * Rewrites every editor tsconfig of `target` whose `@design-system` file is gone, e.g. after a run from a
 * temporary build that has since been deleted.
 */
export const repairEditorTsconfigs = (target: string) => {
  const config = readConfig(target);

  for (const [name, productConfig] of Object.entries(config?.products ?? {})) {
    const path = resolve(productDirOf({ target, product: name }), 'tsconfig.json');

    if (!existsSync(path) || !hasDeadDesignSystem(path)) continue;

    writeEditorTsconfig({ target, product: resolveProduct({ target, name, config: productConfig }) });
  }
};

const hasDeadDesignSystem = (path: string) => {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as { compilerOptions?: { paths?: Record<string, string[]> } };
    const file = parsed.compilerOptions?.paths?.[DESIGN_SYSTEM_SPECIFIER]?.[0];

    return file !== undefined && !existsSync(file);
  } catch {
    return true;
  }
};

/**
 * tsc keeps a root file at the path it is given but an imported one at its real path, so a part reached
 * through a symlinked folder would be checked twice and printed under a path the base's own run does not show.
 */
const realPathOf = (file: string) => {
  try {
    return realpathSync(file);
  } catch {
    return file;
  }
};

const jsonTextOf = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const systemTsconfigOf = (options: {
  target: string;
  product: ResolvedProduct & SharedDirs & { lentSharedDirs?: string[] };
  assetRoot?: string;
  include?: string[];
}) => {
  const { target, product, assetRoot = installedAssetRoot(), include = [] } = options;
  const fileOf = (file: string) => {
    const inServed = relative(servedAssetRoot(), file);

    return options.assetRoot && !inServed.startsWith('..') && !isAbsolute(inServed)
      ? resolve(assetRoot, inServed)
      : file;
  };
  const moduleOf = (file: string) => (options.assetRoot ? fileOf(file) : realPathOf(file));
  const defineCall = resolve(assetRoot, 'define-call.ts');
  const definePart = resolve(assetRoot, 'define-part.ts');
  const inlineCss = resolve(assetRoot, 'css-inline.d.ts');
  const assets = resolve(assetRoot, 'assets.d.ts');
  const typePaths = typePathsOf({ packages: renderPackagesOf({ target, config: readConfig(target) }), target });
  const partPaths = Object.fromEntries(product.parts.map((part) => [partSpecifierOf(part), [moduleOf(part.file)]]));
  const fixtures = product.fixtures ? [moduleOf(product.fixtures)] : [];
  const productShared = productSharedDirsOf(product);
  const sharedDirs = sharedDirsOf(product)
    .filter((dir) => !productShared.includes(dir) || existsSync(dir))
    .map(fileOf);
  const shared = sharedDirs.map((dir) => resolve(dir, '**/*.ts'));
  const sharedPaths = [...sharedDirs, ...(product.lentSharedDirs ?? []).map(fileOf)];

  const config = {
    compilerOptions: {
      ...DRAWING_COMPILER_OPTIONS,
      paths: {
        ...typePaths,
        ...partPaths,
        ...(fixtures.length > 0 ? { [FIXTURES_SPECIFIER]: fixtures } : {}),
        [DESIGN_SYSTEM_SPECIFIER]: [definePart],
        ...(sharedPaths.length > 0 ? { [`${SHARED_PREFIX}*`]: sharedPaths.map((dir) => resolve(dir, '*')) } : {}),
      },
    },
    include: [
      ...include.map((dir) => resolve(dir, '**/*.ts')),
      ...product.parts.map((part) => moduleOf(part.file)),
      ...fixtures,
      ...shared,
      definePart,
      defineCall,
      inlineCss,
      assets,
    ],
  };

  return config;
};
