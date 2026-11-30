import { createHash } from 'crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'path';
import { isRunning } from './is-running';
import { workRootOf } from './work-root';

const builtRoot = resolve(__dirname, '../../..');
let packageRoot = builtRoot;

/**
 * The package's own `design` folder, which carries the frame page and the authoring API. Inside a
 * running server, the copy `snapshotPackage` made.
 */
export const assetRoot = () => resolve(packageRoot, 'design');

/** The `design` folder where the package is installed, for configs that outlive this process. */
export const installedAssetRoot = () => resolve(builtRoot, 'design');

const realOf = (path: string): string => {
  if (existsSync(path)) return realpathSync(path);

  const parent = dirname(path);

  return parent === path ? path : join(realOf(parent), basename(path));
};

const isInside = (path: string, dir: string) => {
  const inside = relative(realOf(dir), realOf(path));

  return inside === '' || (!inside.startsWith('..') && !isAbsolute(inside));
};

/**
 * The `design` folder a gitignored editor tsconfig of `target` points at: this package, unless it runs from a
 * temporary build (under the checkout's `tmp/`, the OS temp folder or the work root), whose folder may be gone
 * by the time the editor reads the config. `null` then.
 */
export const editorAssetRootOf = (target: string, running = installedAssetRoot()) => {
  const transient = [resolve(target, 'tmp'), tmpdir(), workRootOf(target)].some((dir) => isInside(running, dir));

  return transient ? null : running;
};

/** Where a file of this package is read from: its copy in the server's snapshot, once one is taken. */
export const packageFileOf = (file: string) => resolve(packageRoot, relative(builtRoot, file));

const SNAPSHOT_ENTRIES = ['package.json', 'src', 'design'];
const SNAPSHOT = /^snapshot-[0-9a-f]{16}$/;
const SNAPSHOT_TEMP = /^snapshot-[0-9a-f]{16}\.(\d+)\.tmp$/;
const USERS = '.users';
const UNUSED_GRACE_MS = 60_000;

const unlessGone = <T>(read: () => T, gone: T): T => {
  try {
    return read();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return gone;
    throw error;
  }
};

const filesOf = (path: string): string[] => {
  const stat = unlessGone(() => statSync(path), null);

  if (!stat?.isDirectory()) return stat ? [path] : [];

  return unlessGone(() => readdirSync(path), [])
    .sort()
    .flatMap((name) => filesOf(join(path, name)));
};

type PackageFile = { path: string; content: Buffer };

const packageFilesOf = (from: string): PackageFile[] =>
  SNAPSHOT_ENTRIES.flatMap((entry) => filesOf(resolve(from, entry))).flatMap((file) => {
    const content = unlessGone(() => readFileSync(file), null);

    return content === null ? [] : [{ path: relative(from, file), content }];
  });

const keyOf = (files: PackageFile[]) => {
  const hash = createHash('sha1');

  for (const { path, content } of files) hash.update(path).update('\0').update(content).update('\0');

  return hash.digest('hex').slice(0, 16);
};

/** A key of the package's files: every server of one build reads one snapshot path, so Vite keeps its optimized deps. */
export const packageKeyOf = (from = builtRoot) => keyOf(packageFilesOf(from));

const isUnused = (dir: string, now: number) => {
  const users = resolve(dir, USERS);

  if (now - statSync(existsSync(users) ? users : dir).mtimeMs < UNUSED_GRACE_MS) return false;

  return !existsSync(users) || readdirSync(users).every((name) => !isRunning(Number(name)));
};

const removeOldSnapshots = ({ root, keep, now }: { root: string; keep: string; now: number }) => {
  for (const name of existsSync(root) ? readdirSync(root) : []) {
    const path = resolve(root, name);
    const legacyPid = Number(/^server-(\d+)$/.exec(name)?.[1]);
    const tempPid = Number(SNAPSHOT_TEMP.exec(name)?.[1]);
    const stale =
      (legacyPid && !isRunning(legacyPid)) ||
      (tempPid && !isRunning(tempPid)) ||
      (SNAPSHOT.test(name) && path !== keep && isUnused(path, now));

    if (stale) rmSync(path, { recursive: true, force: true });
  }
};

/**
 * Copies this package's code and frame assets into a folder named by their content and reads them from there
 * until it exits, so a rebuild of the package cannot change what a running server serves or what its render
 * worker loads. Servers of one build share the folder. Returns it.
 */
export const snapshotPackage = (target: string, { from = builtRoot, pid = process.pid, now = Date.now() } = {}) => {
  const root = workRootOf(target);
  const files = packageFilesOf(from);
  const dir = resolve(root, `snapshot-${keyOf(files)}`);

  mkdirSync(root, { recursive: true });
  removeOldSnapshots({ root, keep: dir, now });

  if (!existsSync(dir)) {
    const temp = `${dir}.${pid}.tmp`;

    rmSync(temp, { recursive: true, force: true });
    for (const { path, content } of files) {
      mkdirSync(dirname(resolve(temp, path)), { recursive: true });
      writeFileSync(resolve(temp, path), content);
    }

    try {
      renameSync(temp, dir);
    } catch (error) {
      rmSync(temp, { recursive: true, force: true });
      if (!existsSync(dir)) throw error;
    }
  }

  const user = resolve(dir, USERS, String(pid));

  mkdirSync(dirname(user), { recursive: true });
  writeFileSync(user, '');

  if (packageRoot === builtRoot) process.once('exit', () => rmSync(user, { force: true }));

  packageRoot = dir;

  return dir;
};
