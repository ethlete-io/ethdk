import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CACHE = 'tmp/studio-cli';
const DESIGN_ROOT = 'libs/design';

export const WORKING_CLI_CACHE = 'tmp/studio-cli-working';

export const APP_SOURCES = [
  'apps/ethlete-studio',
  ':!apps/ethlete-studio/src-tauri',
  '.ethlete/design/studio',
  'libs/bracket',
  'libs/components',
  'libs/core',
  'libs/query',
  'libs/types',
  'package.json',
  'tsconfig.base.json',
  'yarn.lock',
];

export const AREAS = {
  cli: [DESIGN_ROOT, 'libs/cli-core'],
  frontend: APP_SOURCES,
  host: 'apps/ethlete-studio/src-tauri',
};

export const APP_CACHE = 'tmp/studio-app';

const git = (root, args) => {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });

  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`);

  return result.stdout.trim();
};

export const lastCommitOf = (root, ...paths) => git(root, ['log', '-1', '--format=%H', '--', ...paths]) || null;

export const isDirty = (root, path) => git(root, ['status', '--porcelain', '--', ...[].concat(path)]) !== '';

const cliState = (root) => ({ latest: lastCommitOf(root, ...AREAS.cli), dirty: isDirty(root, AREAS.cli) });

export const areaState = (root) => ({
  cli: cliState(root),
  frontend: { latest: lastCommitOf(root, ...AREAS.frontend) },
  host: { latest: lastCommitOf(root, AREAS.host) },
});

/** The line `et:design` prints when design sources have uncommitted changes, or `null` for clean sources. */
export const dirtyCliNoteOf = ({ sha, dirty, args }) =>
  dirty
    ? `et:design runs the design tool built from ${sha.slice(0, 9)}; design sources have uncommitted changes. ` +
      `To run them: yarn et:design --working-tree ${args.join(' ')}`.trimEnd()
    : null;

/** How a timings line names the design build that ran: its commit, with `+dirty` when built from uncommitted sources. */
export const cliBuildMarkOf = ({ sha, dirty }) => `${sha.slice(0, 9)}${dirty ? '+dirty' : ''}`;

/**
 * Picks the committed build to run. With uncommitted design sources, build the last commit that touched them
 * if no copy of it exists yet.
 */
export const cliCopyPlan = ({ latest, dirty, copies, distMatches }) => {
  if (copies.includes(latest)) return { action: 'use', sha: latest };

  return { action: distMatches && !dirty ? 'copy' : 'build', sha: latest };
};

const sourceHashOf = (root) => {
  const module = join(root, 'dist/libs/design/src/lib/source-hash.js');

  if (!existsSync(module)) return null;

  return createRequire(import.meta.url)(module).designSourceHash(join(root, DESIGN_ROOT));
};

/** `et design status`'s push state of `root` (unpushed commits, oldest age), or null without a design build. */
export const pushStateOf = (root) => {
  const module = join(root, 'dist/libs/design/src/lib/design/push-status.js');

  if (!existsSync(module)) return null;

  const status = createRequire(import.meta.url)(module).pushStatusOf(root);

  return status && { unpushed: status.unpushed, oldestAgeHours: status.oldestAgeHours };
};

/** `et design status`'s uncommitted lines of `root` (ready marks and sketch folders HEAD lacks), or [] without a design build. */
export const uncommittedOf = (root) => {
  const module = join(root, 'dist/libs/design/src/lib/design/uncommitted-state.js');

  return existsSync(module) ? createRequire(import.meta.url)(module).uncommittedLinesOf(root) : [];
};

const recordedHashOf = (buildDir) => {
  try {
    return JSON.parse(readFileSync(join(buildDir, 'build-info.json'), 'utf8')).sourceHash ?? null;
  } catch {
    return null;
  }
};

const copiesOf = (cache) =>
  existsSync(cache)
    ? readdirSync(cache)
        .filter((name) => /^[0-9a-f]{40}$/.test(name) && existsSync(join(cache, name, PINNED_FILE)))
        .sort((a, b) => statSync(join(cache, a)).mtimeMs - statSync(join(cache, b)).mtimeMs)
    : [];

export const PINNED_FILE = 'pinned-commit';

const settle = (staging, target, sha) => {
  writeFileSync(join(staging, PINNED_FILE), `${sha}\n`);

  try {
    renameSync(staging, target);
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });

    if (!existsSync(target)) throw error;
  }
};

const nxBuild = (label, args) => (root, tree, log) => {
  symlinkSync(join(root, 'node_modules'), join(tree, 'node_modules'), 'dir');

  const build = spawnSync('npx', ['nx', 'build', ...args], {
    cwd: tree,
    encoding: 'utf8',
    env: { ...process.env, NX_NO_CLOUD: 'true', NX_DAEMON: 'false', ETHLETE_HEAVY_EXEMPT: 'design' },
  });

  log(`${build.stdout}${build.stderr}`.trim());

  if (build.status !== 0) throw new Error(`Building ${label} failed.`);
};

const buildWithNx = nxBuild('the design tool', ['design']);

const buildAppWithNx = nxBuild('the Studio app', ['ethlete-studio', '--configuration=development']);

const buildInWorktree = (
  root,
  sha,
  target,
  log,
  build,
  { label = 'the design tool', output = 'dist/libs/design', phase = 'cli-build' } = {},
) => {
  const scratch = mkdtempSync(join(tmpdir(), 'studio-code-'));
  const tree = join(scratch, 'tree');

  log(`Building ${label} at ${sha.slice(0, 7)} in a temporary worktree…`);
  git(root, ['worktree', 'add', '--detach', tree, sha]);

  try {
    log(`phase: ${phase}`);
    build(root, tree, log);

    const staging = `${target}.partial-${process.pid}`;

    cpSync(join(tree, output), staging, { recursive: true });
    settle(staging, target, sha);
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', tree], { cwd: root });
    rmSync(scratch, { recursive: true, force: true });
  }
};

const copyDist = (root, target, sha) => {
  const expected = sourceHashOf(root);
  const staging = `${target}.partial-${process.pid}`;

  cpSync(join(root, 'dist/libs/design'), staging, { recursive: true });

  if (!expected || recordedHashOf(staging) !== expected) {
    rmSync(staging, { recursive: true, force: true });

    return false;
  }

  settle(staging, target, sha);

  return true;
};

export const ensureCliCopy = (
  root,
  { keepWhenDirty = true, log = (line) => console.error(line), build = buildWithNx } = {},
) => {
  const cache = join(root, CACHE);
  const currentFile = join(cache, 'current');
  const { latest, dirty } = cliState(root);
  mkdirSync(cache, { recursive: true });

  const copies = copiesOf(cache);
  const expected = dirty ? null : sourceHashOf(root);
  const distMatches = expected !== null && recordedHashOf(join(root, 'dist/libs/design')) === expected;
  const plan = cliCopyPlan({ latest, dirty, copies, distMatches });
  const target = join(cache, plan.sha);

  if (build === null && plan.action === 'build') return null;
  if (plan.action !== 'use') rmSync(target, { recursive: true, force: true });
  if (plan.action === 'copy' && !copyDist(root, target, plan.sha)) {
    if (build === null) return null;

    buildInWorktree(root, plan.sha, target, log, build);
  }
  if (plan.action === 'build') buildInWorktree(root, plan.sha, target, log, build);

  if (keepWhenDirty) writeFileSync(currentFile, `${plan.sha}\n`);

  return { entry: join(target, 'src/bin.js'), sha: plan.sha, dirty };
};

const compileWithNx = (root, output, log) => {
  const compile = spawnSync(
    'npx',
    ['nx', 'run', 'cli:compile', `--outputPath=${relative(root, output)}`, '--skip-nx-cache'],
    {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, NX_NO_CLOUD: 'true', NX_DAEMON: 'false', ETHLETE_HEAVY_EXEMPT: 'design' },
    },
  );

  const info =
    compile.status === 0 &&
    spawnSync(process.execPath, ['libs/cli-core/scripts/write-build-info.mts', output], {
      cwd: root,
      encoding: 'utf8',
    });

  if (!info || info.status !== 0) {
    log(`${compile.stdout}${compile.stderr}${info ? `${info.stdout}${info.stderr}` : ''}`.trim());
    throw new Error('Building the design tool from the working tree failed.');
  }
};

/**
 * Builds the working tree's CLI, uncommitted edits included, into `tmp/studio-cli-working/<id>`, never into
 * `dist/` or the committed copies. The caller removes `dir` when its run ends.
 */
export const workingTreeCliCopy = (
  root,
  { id = String(process.pid), log = (line) => console.error(line), build = compileWithNx } = {},
) => {
  const cache = join(root, WORKING_CLI_CACHE);
  const dir = join(cache, id);
  const { latest, dirty } = cliState(root);
  const sha = latest ?? git(root, ['rev-parse', 'HEAD']);

  for (const name of existsSync(cache) ? readdirSync(cache) : []) {
    const pid = Number(name);

    if (name !== id && Number.isInteger(pid) && pid > 0 && !processAlive(pid)) {
      rmSync(join(cache, name), { recursive: true, force: true });
    }
  }

  rmSync(dir, { recursive: true, force: true });
  log(`Building the design tool from the working tree into ${WORKING_CLI_CACHE}/${id}…`);
  build(root, dir, log);

  return { dir, entry: join(dir, 'src/bin.js'), sha, dirty, mark: cliBuildMarkOf({ sha, dirty }) };
};

const processAlive = (pid) => {
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

export const currentAppCopy = (root) => {
  try {
    return readFileSync(join(root, APP_CACHE, 'current'), 'utf8').trim() || null;
  } catch {
    return null;
  }
};

/**
 * Builds the last commit that touched the Studio app or a source it imports into `tmp/studio-app/<sha>` and points
 * `tmp/studio-app/current` at it. Uncommitted frontend edits never reach the copy.
 */
export const ensureAppCopy = (root, { log = (line) => console.error(line), build = buildAppWithNx } = {}) => {
  const cache = join(root, APP_CACHE);
  const sha = lastCommitOf(root, ...AREAS.frontend);

  if (!sha) throw new Error('The Studio app has no commit to build.');

  mkdirSync(cache, { recursive: true });

  const target = join(cache, sha);
  const previous = currentAppCopy(root);

  if (!copiesOf(cache).includes(sha)) {
    rmSync(target, { recursive: true, force: true });
    buildInWorktree(root, sha, target, log, build, {
      label: 'the Studio app',
      phase: 'app-build',
      output: 'dist/apps/ethlete-studio/browser',
    });
  }

  writeFileSync(join(cache, 'current'), `${sha}\n`);

  for (const name of readdirSync(cache)) {
    if (/^[0-9a-f]{40}$/.test(name) && name !== sha && name !== previous) {
      rmSync(join(cache, name), { recursive: true, force: true });
    }
  }

  return { dir: target, sha, switched: previous !== null && previous !== sha };
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const [command] = process.argv.slice(2);

  if (command === 'state') {
    console.log(JSON.stringify({ ...areaState(root), push: pushStateOf(root), uncommitted: uncommittedOf(root) }));
  } else if (command === 'cli-copy') {
    console.log(JSON.stringify(ensureCliCopy(root)));
  } else if (command === 'app-copy') {
    console.log(JSON.stringify(ensureAppCopy(root)));
  } else {
    console.error('usage: studio-code.mjs <state|cli-copy|app-copy>');
    process.exit(2);
  }
}
