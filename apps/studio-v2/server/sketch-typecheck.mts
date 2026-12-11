import type { AngularCompilerOptions, NgtscProgram } from '@angular/compiler-cli';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { sketchPartPathsOf } from './merged-parts.mts';
import { assetFileOf, sampleImportOf } from './project-assets.mts';
import { SAMPLE_DATA_DIR, SAMPLE_SHAPES } from './product-samples.mts';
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
        '@samples': [join(productDir, SAMPLE_DATA_DIR, SAMPLE_SHAPES)],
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

const groupedByProduct = (files: string[]) => {
  const byProduct = new Map<string | null, string[]>();

  for (const file of files) byProduct.set(productDirOf(file), [...(byProduct.get(productDirOf(file)) ?? []), file]);

  return byProduct;
};

const STUDIO_ANGULAR_OPTIONS = (
  JSON.parse(readFileSync(STUDIO_TSCONFIG, 'utf8')) as { angularCompilerOptions: AngularCompilerOptions }
).angularCompilerOptions;

type WarmProgram = { options: AngularCompilerOptions; host: ts.CompilerHost; program?: NgtscProgram };

const warmPrograms = new Map<string | null, WarmProgram>();

const cachingHostOf = (options: ts.CompilerOptions) => {
  const host = ts.createCompilerHost(options);
  const parsed = new Map<string, { mtime: number; file: ts.SourceFile | undefined }>();
  const getSourceFile = host.getSourceFile.bind(host);

  host.getSourceFile = (fileName, language, onError, shouldCreate) => {
    const mtime = existsSync(fileName) ? statSync(fileName).mtimeMs : -1;
    const known = parsed.get(fileName);

    if (known && known.mtime === mtime && !shouldCreate) return known.file;

    const file = getSourceFile(fileName, language, onError, shouldCreate);

    parsed.set(fileName, { mtime, file });

    return file;
  };

  return host;
};

const warmProgramOf = (productDir: string | null): WarmProgram => {
  const known = warmPrograms.get(productDir);

  if (known) return known;

  const dir = mkdtempSync(join(tmpdir(), 'studio-v2-templates-'));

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
          skipLibCheck: true,
          typeRoots: [join(workspaceRoot, 'node_modules', '@types')],
          paths: pathsOf(productDir),
        },
        files: [ASSET_TYPES],
        include: [],
        references: [],
      }),
    );

    const parsed = ts.getParsedCommandLineOfConfigFile(
      config,
      {},
      {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
          throw new Error(`Template check config: ${messageOf(diagnostic)}`);
        },
      },
    );

    if (!parsed) throw new Error(`Template check config ${config} did not parse.`);

    const options = { ...parsed.options, ...STUDIO_ANGULAR_OPTIONS };
    const warm = { options, host: cachingHostOf(options) };

    warmPrograms.set(productDir, warm);

    return warm;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const messageOf = (diagnostic: ts.Diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ');

const TEMPLATE_START = /\btemplate\s*:\s*`/gu;

const templateRangesOf = (text: string) =>
  [...text.matchAll(TEMPLATE_START)].flatMap((start) => {
    const from = start.index + start[0].length;
    const end = text.indexOf('`', from);

    return end === -1 ? [] : [{ from, end }];
  });

const UNUSED_STANDALONE_IMPORT = -998113;

const productTemplateErrorsOf = (files: string[], productDir: string | null) => {
  const { NgtscProgram, OptimizeFor } = createRequire(import.meta.url)(
    '@angular/compiler-cli',
  ) as typeof import('@angular/compiler-cli');
  const warm = warmProgramOf(productDir);
  const program = new NgtscProgram([...files, ASSET_TYPES], warm.options, warm.host, warm.program);

  warm.program = program;

  const unusedImports = new Map<string, string[]>();
  const errors = new Map(
    files.flatMap((file) => {
      const source = program.getTsProgram().getSourceFile(file);
      const ranges = source ? templateRangesOf(source.text) : [];

      if (!source || !ranges.length) return [];

      const diagnostics: readonly ts.Diagnostic[] = program.compiler.getDiagnosticsForFile(
        source,
        OptimizeFor.SingleFile,
      );
      const unused = diagnostics
        .filter(({ code }) => code === UNUSED_STANDALONE_IMPORT)
        .flatMap(
          (diagnostic) =>
            /^(\w+) is not used/u.exec(messageOf(diagnostic))?.slice(1) ??
            (/^imports\s*:\s*\[([^\]]*)\]/u.exec(source.text.slice(diagnostic.start ?? 0))?.[1] ?? '')
              .split(',')
              .map((name) => name.trim())
              .filter((name) => /^\w+$/u.test(name)),
        );

      if (unused.length) unusedImports.set(file, unused);

      const errors = diagnostics
        .filter(
          ({ start, category }) =>
            category === ts.DiagnosticCategory.Error &&
            start !== undefined &&
            ranges.some(({ from, end }) => start >= from && start < end),
        )
        .map(
          (diagnostic) =>
            `in Zeile ${source.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1}: ${messageOf(diagnostic)}`,
        );

      return errors.length ? [[file, errors] as const] : [];
    }),
  );

  return { errors, unusedImports };
};

/**
 * Type-checks the inline templates of direction files the way Angular's strict template check does (the values bound
 * into each embedded piece's inputs included) and returns each file's template errors. The program stays warm per
 * product, so a later call re-checks only what changed.
 */
export const templateErrorsOf = (files: string[]): Map<string, string[]> => templateCheckOf(files).errors;

/** The names Angular's unused-standalone-import check (NG8113) reports for each direction file that has any. */
export const unusedImportsOf = (files: string[]): Map<string, string[]> => templateCheckOf(files).unusedImports;

export const templateCheckOf = (files: string[]) => {
  const checks = [...groupedByProduct(files)].map(([productDir, group]) => productTemplateErrorsOf(group, productDir));

  return {
    errors: new Map(checks.flatMap(({ errors }) => [...errors])),
    unusedImports: new Map(checks.flatMap(({ unusedImports }) => [...unusedImports])),
  };
};

/** Type-checks direction files with tsgo and returns the first type error of each file that has one. */
export const typeErrorsOf = (files: string[]): Map<string, string> => startTypeErrorsOf(files)();

/**
 * Starts the tsgo type check of `files` in the background and returns a function that waits for it and returns the
 * same map as `typeErrorsOf`. Work done between the two calls runs while tsgo checks.
 */
export const startTypeErrorsOf = (files: string[]): (() => Map<string, string>) => {
  const pending = [...groupedByProduct(files)].map(([productDir, group]) => startProductTypeCheck(group, productDir));

  return () => new Map(pending.flatMap((collect) => [...collect()]));
};

const SLEEP = new Int32Array(new SharedArrayBuffer(4));

const startProductTypeCheck = (files: string[], productDir: string | null): (() => Map<string, string>) => {
  if (!files.length) return () => new Map();

  const dir = mkdtempSync(join(tmpdir(), 'studio-v2-typecheck-'));
  const config = join(dir, 'tsconfig.json');
  const out = join(dir, 'out.txt');
  const done = join(dir, 'exit.txt');

  try {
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
    spawn(
      'sh',
      [
        '-c',
        '"$0" -p "$1" --pretty false > "$2" 2>&1; echo $? > "$3.tmp" && mv "$3.tmp" "$3"',
        tsgo,
        config,
        out,
        done,
      ],
      {
        cwd: dir,
        stdio: 'ignore',
      },
    ).unref();
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }

  return () => {
    try {
      while (!existsSync(done)) Atomics.wait(SLEEP, 0, 0, 5);

      const stdout = readFileSync(out, 'utf8');

      if (Number(readFileSync(done, 'utf8')) > 2) throw new Error(`tsgo failed: ${stdout}`);

      return typeErrorsFrom(files, dir, stdout);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
};

const typeErrorsFrom = (files: string[], dir: string, stdout: string) => {
  const errors = new Map<string, string>();
  const fileByRealPath = new Map(files.map((file) => [realPathOf(file), file]));

  for (const file of files) {
    const sampleImport = sampleImportOf(file);
    const where = sampleImport?.file === file ? '' : ` ${relative(dirname(file), sampleImport?.file ?? file)}`;

    if (sampleImport) errors.set(file, `in${where} Zeile ${sampleImport.line}: ${sampleImport.refusal}`);
  }

  for (const file of files) {
    const missing = [...readFileSync(file, 'utf8').matchAll(ASSET_SPECIFIER)]
      .map((match) => match[1] ?? '')
      .find((specifier) => !assetFileOf(specifier, file));

    if (missing && !errors.has(file)) errors.set(file, `: ${missing} gibt es im assets-Ordner des Produkts nicht`);
  }

  for (const line of stdout.split('\n')) {
    const match = DIAGNOSTIC.exec(line.trim());
    const file = match?.[1] && fileByRealPath.get(realPathOf(resolve(dir, match[1])));

    if (match && file && !errors.has(file)) {
      errors.set(file, `in Zeile ${match[2]}: ${match[5]}`);
    }
  }

  if (CONFIG_ERROR.test(stdout)) throw new Error(`tsgo failed: ${stdout}`);

  return errors;
};
