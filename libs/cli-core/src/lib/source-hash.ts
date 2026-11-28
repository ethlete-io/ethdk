import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

// Must match PINNED_FILE in tools/scripts/studio-code.mjs.
const PINNED_COMMIT_FILE = 'pinned-commit';

const CLI_SOURCE_DIRS = ['src', 'playwright'];
const DESIGN_SOURCE_DIRS = ['src', 'design'];
const CLI_CORE_SOURCE_DIRS = ['src'];
const MANIFESTS = ['package.json'];
const IGNORED_SUFFIXES = ['.spec.ts', '.md'];

const filesOf = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.name !== 'node_modules' && !entry.isSymbolicLink())
    .flatMap((entry) => (entry.isDirectory() ? filesOf(join(dir, entry.name)) : [join(dir, entry.name)]))
    .filter((file) => !IGNORED_SUFFIXES.some((suffix) => file.endsWith(suffix)));

export const toPosixPath = (path: string, separator: string = sep) => path.split(separator).join('/');

export const compareBytes = (a: string, b: string) => Buffer.compare(Buffer.from(a), Buffer.from(b));

const sourceHashOf = (base: string, sourceDirs: string[]) => {
  const hash = createHash('sha256');

  for (const path of sourceDirs) {
    if (!existsSync(path)) continue;

    const files = filesOf(path)
      .map((file) => ({ file, key: toPosixPath(relative(base, file)) }))
      .sort((a, b) => compareBytes(a.key, b.key));

    for (const { file, key } of files) {
      hash.update(key);
      hash.update('\0');
      hash.update(readFileSync(file));
      hash.update('\0');
    }
  }

  for (const name of MANIFESTS) {
    const file = join(base, name);

    if (!existsSync(file)) continue;

    hash.update(name);
    hash.update('\0');
    hash.update(readFileSync(file));
    hash.update('\0');
  }

  return hash.digest('hex');
};

/** Hash of the CLI sources that end up in a build, including `libs/cli/package.json` and the sibling `libs/cli-core` the build bundles: contents and paths, not mtimes. */
export const cliSourceHash = (cliRoot: string) =>
  sourceHashOf(cliRoot, [
    ...CLI_SOURCE_DIRS.map((dir) => join(cliRoot, dir)),
    ...CLI_CORE_SOURCE_DIRS.map((dir) => join(cliRoot, '..', 'cli-core', dir)),
  ]);

/** Hash of the design tool sources a build of `libs/design` holds, including its `package.json` and the `libs/cli-core` it bundles. */
export const designSourceHash = (designRoot: string) =>
  sourceHashOf(designRoot, [
    ...DESIGN_SOURCE_DIRS.map((dir) => join(designRoot, dir)),
    ...CLI_CORE_SOURCE_DIRS.map((dir) => join(designRoot, '..', 'cli-core', dir)),
  ]);

const designRootAbove = (start: string): string | undefined => {
  const dir = resolve(start);
  const designRoot = join(dir, 'libs', 'design');

  if (existsSync(join(designRoot, 'src'))) return designRoot;

  return dirname(dir) === dir ? undefined : designRootAbove(dirname(dir));
};

/** The refusal text when the libs/design sources of the checkout at or above `root` differ from what `buildDir` was built from, else undefined. */
export const staleDesignBuildMessage = (options: { root: string; buildDir: string }) => {
  const designRoot = designRootAbove(options.root);
  const infoPath = join(options.buildDir, 'build-info.json');

  if (!designRoot || existsSync(join(options.buildDir, PINNED_COMMIT_FILE))) return undefined;

  let recorded: unknown;

  try {
    recorded = (JSON.parse(readFileSync(infoPath, 'utf8')) as { sourceHash?: unknown }).sourceHash;
  } catch {
    recorded = undefined;
  }

  if (recorded === designSourceHash(designRoot)) return undefined;

  return [
    'This design build is stale: libs/design or libs/cli-core sources differ from what dist/libs/design was built from,',
    'so its results can be wrong. Rebuild it:',
    '',
    '  NX_NO_CLOUD=true npx nx build design',
  ].join('\n');
};
