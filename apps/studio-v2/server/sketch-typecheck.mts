import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sketchPartPathsOf } from './merged-parts.mts';
import { assetFileOf } from './project-assets.mts';
import { designRootOf, SDK_MERGED_DIR, SDK_PRODUCT, sdkRootOf } from './sketch-actions.mts';

const workspaceRoot = fileURLToPath(new URL('../../..', import.meta.url));
const tsgo = join(workspaceRoot, 'node_modules', '.bin', 'tsgo');
const CONFIG_ERROR = /^error TS\d+:|tsconfig\.json\(\d+,\d+\): error/mu;
const ASSET_SPECIFIER = /['"](@assets\/[^'"]+)['"]/gu;
const DIAGNOSTIC = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/u;

const realPathOf = (path: string) => (existsSync(path) ? realpathSync(path) : path);

const sdkPaths = (root: string) => {
  const base = JSON.parse(readFileSync(join(root, 'tsconfig.base.json'), 'utf8')) as {
    compilerOptions: { paths: Record<string, string[]> };
  };

  return Object.fromEntries(
    Object.entries(base.compilerOptions.paths).map(([name, targets]) => [
      name,
      targets.map((target) => resolve(root, target)),
    ]),
  );
};

const DESIGN_DIR = `${sep}.ethlete${sep}design${sep}`;

const SDK_DIR = `${DESIGN_DIR}${SDK_PRODUCT}`;

const pathsRootOf = (productDir: string | null) => {
  const sdkRoot = productDir?.endsWith(SDK_DIR) ? productDir.slice(0, -SDK_DIR.length) : null;

  return sdkRoot && existsSync(join(sdkRoot, 'tsconfig.base.json')) ? sdkRoot : workspaceRoot;
};

const sdkMergedPaths = () => {
  const sdkRoot = sdkRootOf();
  const mergedDir = sdkRoot && join(designRootOf(sdkRoot), SDK_PRODUCT, SDK_MERGED_DIR);

  return mergedDir ? { '@design-sdk/*': [join(mergedDir, '*', 'direction.component.ts')] } : {};
};

const ASSET_TYPES = fileURLToPath(new URL('./design-assets.d.ts', import.meta.url));

const STUDIO_TSCONFIG = join(workspaceRoot, 'apps', 'studio-v2', 'tsconfig.json');

const pathsOf = (productDir: string | null) => ({
  ...sdkPaths(pathsRootOf(productDir)),
  ...(productDir
    ? {
        ...sketchPartPathsOf(productDir),
        '@design/*': [join(productDir, '*', 'direction.component.ts')],
      }
    : {}),
  ...sdkMergedPaths(),
  '@design-system': [join(workspaceRoot, 'libs', 'studio', 'design', 'define-part.ts')],
  '*': [join(workspaceRoot, 'node_modules', '*')],
});

/**
 * Writes `<productDir>/tsconfig.json` for the editor with the paths the `ready` typecheck uses, so an editor resolves
 * the `@design/*` imports of every direction. Writes only when the content changed; returns whether it wrote.
 */
export const writeEditorTsconfig = (productDir: string) => {
  const path = join(productDir, 'tsconfig.json');
  const text = `${JSON.stringify(
    {
      extends: STUDIO_TSCONFIG,
      compilerOptions: {
        noEmit: true,
        rootDir: '/',
        baseUrl: null,
        types: [],
        typeRoots: [join(workspaceRoot, 'node_modules', '@types')],
        paths: pathsOf(productDir),
      },
      files: [ASSET_TYPES],
      include: ['**/*.ts'],
      references: [],
    },
    null,
    2,
  )}\n`;

  if (existsSync(path) && readFileSync(path, 'utf8') === text) return false;
  writeFileSync(path, text);

  return true;
};

const productDirOf = (file: string) => {
  const at = file.lastIndexOf(DESIGN_DIR);
  const product = at === -1 ? undefined : file.slice(at + DESIGN_DIR.length).split(sep)[0];

  return product ? file.slice(0, at + DESIGN_DIR.length) + product : null;
};

/** Type-checks direction files with tsgo and returns the first type error of each file that has one. */
export const typeErrorsOf = (files: string[]): Map<string, string> => {
  const byProduct = new Map<string | null, string[]>();

  for (const file of files) byProduct.set(productDirOf(file), [...(byProduct.get(productDirOf(file)) ?? []), file]);

  return new Map([...byProduct].flatMap(([productDir, group]) => [...productTypeErrorsOf(group, productDir)]));
};

const productTypeErrorsOf = (files: string[], productDir: string | null): Map<string, string> => {
  const errors = new Map<string, string>();

  if (!files.length) return errors;

  const dir = mkdtempSync(join(tmpdir(), 'studio-v2-typecheck-'));
  const fileByRealPath = new Map(files.map((file) => [realPathOf(file), file]));

  try {
    const config = join(dir, 'tsconfig.json');
    writeFileSync(
      config,
      JSON.stringify({
        extends: STUDIO_TSCONFIG,
        compilerOptions: {
          noEmit: true,
          rootDir: '/',
          baseUrl: null,
          types: [],
          typeRoots: [join(workspaceRoot, 'node_modules', '@types')],
          paths: pathsOf(productDir),
        },
        files: [...files, ASSET_TYPES],
        include: [],
        references: [],
      }),
    );

    const result = spawnSync(tsgo, ['-p', config, '--pretty', 'false'], { cwd: dir, encoding: 'utf8' });

    if (result.error) throw result.error;

    for (const file of files) {
      const missing = [...readFileSync(file, 'utf8').matchAll(ASSET_SPECIFIER)]
        .map((match) => match[1] ?? '')
        .find((specifier) => !assetFileOf(specifier, file));

      if (missing && !errors.has(file)) errors.set(file, `: ${missing} gibt es im assets-Ordner des Produkts nicht`);
    }

    for (const line of result.stdout.split('\n')) {
      const match = DIAGNOSTIC.exec(line.trim());
      const file = match?.[1] && fileByRealPath.get(realPathOf(resolve(dir, match[1])));

      if (match && file && !errors.has(file)) {
        errors.set(file, `in Zeile ${match[2]}: ${match[5]}`);
      }
    }

    if (CONFIG_ERROR.test(result.stdout)) {
      throw new Error(`tsgo failed: ${result.stderr || result.stdout}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  return errors;
};
