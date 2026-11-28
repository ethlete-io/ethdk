import { gitStatusOf } from './git-reader';
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { dirname, join, resolve, sep } from 'path';
import { designSourceHash } from '@ethlete/cli-core/source-hash';
import { BUILD_INFO_FILE } from './stamp';

export const CLI_REBUILD_COMMAND = 'NX_NO_CLOUD=true npx nx build design';

const newestMtimeOf = (dir: string): number =>
  readdirSync(dir, { withFileTypes: true }).reduce((newest, entry) => {
    const path = join(dir, entry.name);

    if (entry.isDirectory()) return Math.max(newest, newestMtimeOf(path));

    return entry.isFile() ? Math.max(newest, statSync(path).mtimeMs) : newest;
  }, 0);

const builtAtOf = (distDir: string) => {
  try {
    const time = Date.parse(
      (JSON.parse(readFileSync(join(distDir, BUILD_INFO_FILE), 'utf8')) as { builtAt?: string }).builtAt ?? '',
    );

    if (!Number.isNaN(time)) return time;
  } catch {
    /* no stamp: fall through to the directory time */
  }

  try {
    return statSync(distDir).mtimeMs;
  } catch {
    return null;
  }
};

/**
 * The WARN line when the design build at `distDir` is older than its source in `repoRoot/libs/{design,cli-core}/src`, else null.
 * An installed package has no such source folder, so it never warns.
 */
export const staleCliDistWarning = (options: { distDir: string; repoRoot: string }): string | null => {
  const sourceDir = join(options.repoRoot, 'libs/design/src');
  const bundledSourceDirs = ['libs/cli-core/src']
    .map((dir) => join(options.repoRoot, dir))
    .filter((dir) => existsSync(dir));

  if (!existsSync(sourceDir)) return null;

  const builtAt = builtAtOf(options.distDir);

  if (builtAt === null) return null;

  const newest = Math.max(newestMtimeOf(sourceDir), ...bundledSourceDirs.map(newestMtimeOf));

  if (newest <= builtAt) return null;

  return `WARN: the built cli is older than its source (built ${new Date(builtAt).toISOString()}, newest source ${new Date(newest).toISOString()}); a fix in the source may not be in this build. Rebuild: ${CLI_REBUILD_COMMAND}`;
};

// Must match PINNED_FILE in tools/scripts/studio-code.mjs.
const PINNED_COMMIT_FILE = 'pinned-commit';

const BUILT_PATHS = [
  ':(top)libs/design/src',
  ':(top)libs/design/design',
  ':(top)libs/design/package.json',
  ':(top)libs/cli-core/src',
  ':(top,exclude,glob)libs/cli-core/**/*.spec.ts',
  ':(top,exclude,glob)libs/design/**/*.spec.ts',
  ':(top,exclude,glob)libs/design/**/*.md',
  ':(top,exclude,glob)libs/cli-core/**/*.md',
];

const readOrNull = (path: string) => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
};

const buildInfoOf = (distDir: string): { commit?: unknown; sourceHash?: unknown } => {
  try {
    return JSON.parse(readOrNull(join(distDir, BUILD_INFO_FILE)) ?? '{}') as { commit?: unknown; sourceHash?: unknown };
  } catch {
    return {};
  }
};

/** The commit the cli at `distDir` was built from: the et:design copy's pin, else the build stamp. */
export const buildCommitOf = (distDir: string): string | null => {
  const pinned = readOrNull(join(distDir, PINNED_COMMIT_FILE))?.trim();

  if (pinned) return pinned;

  const { commit } = buildInfoOf(distDir);

  return typeof commit === 'string' && commit ? commit : null;
};

const sourceRootAbove = (distDir: string, dir = dirname(distDir)): string | null => {
  const designRoot = join(dir, 'libs', 'design');

  if (designRoot !== distDir && existsSync(join(designRoot, 'src'))) return designRoot;

  return dirname(dir) === dir ? null : sourceRootAbove(distDir, dirname(dir));
};

const builtFromCurrentSources = (distDir: string) => {
  const designRoot = sourceRootAbove(distDir);
  const { sourceHash } = buildInfoOf(distDir);

  return !!designRoot && typeof sourceHash === 'string' && sourceHash === designSourceHash(designRoot);
};

/**
 * The WARN line when the built sources of `libs/design` and `libs/cli-core` differ from the commit the cli at `distDir` was built from,
 * committed or not, else null. Silent for an installed package, an unknown commit, or no git checkout.
 */
export const builtCliChangedWarning = (options: { distDir: string }): string | null => {
  const distDir = resolve(options.distDir);

  if (distDir.split(sep).includes('node_modules')) return null;

  const commit = buildCommitOf(distDir);

  if (!commit) return null;

  const diff = gitStatusOf(['-C', distDir, 'diff', '--quiet', commit, '--', ...BUILT_PATHS], { stdio: 'ignore' });

  if (diff.status !== 1 || builtFromCurrentSources(distDir)) return null;

  return `WARN: this cli was built from ${commit.slice(0, 9)}; libs/design or libs/cli-core has commits or uncommitted changes since, so a fix in the source may not be in this build. Rebuild: ${CLI_REBUILD_COMMAND}`;
};

/** The line that names the cli build at `distDir` and the commit it was built from. */
export const cliBuildLineOf = (options: { distDir: string }) => {
  const commit = buildCommitOf(options.distDir);

  return `cli: runs the build at ${options.distDir} (${commit ? `built from ${commit.slice(0, 9)}` : 'no build commit'})`;
};

/** The line that names the cli build this process runs from. */
export const runningCliBuildLine = () => cliBuildLineOf({ distDir: resolve(__dirname, '../../../') });

/** The warning for the cli this process runs from, or null when it is no build inside a repo checkout. */
export const runningCliStaleWarning = (): string | null => {
  const distDir = resolve(__dirname, '../../../');

  if (buildCommitOf(distDir)) return builtCliChangedWarning({ distDir });

  if (!distDir.endsWith(`${sep}dist${sep}libs${sep}design`)) return null;

  return staleCliDistWarning({ distDir, repoRoot: resolve(distDir, '../../..') });
};
