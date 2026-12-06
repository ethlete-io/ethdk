import {
  closeSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeSync,
} from 'fs';
import { basename, dirname, resolve } from 'path';
import { threadId } from 'worker_threads';
import { writeChangedDesignFile } from './design-file';
import { productCacheDirOf } from './product';
import { hasJournal, recoverJournal } from './write-journal';

const LOCK_FILE = 'decisions.lock';
const HELD_ENV = 'ETHLETE_DESIGN_LOCKS_HELD';
const WAIT_MS = 10_000;
const UNWRITTEN_GRACE_MS = 5_000;

const heldLocks = new Map<string, number>();
const exitedThreads = new Set<number>();

process.on('worker', (worker) => {
  const workerThreadId = worker.threadId;

  worker.once('exit', () => exitedThreads.add(workerThreadId));
});

const sleeper = new Int32Array(new SharedArrayBuffer(4));

const sleepSync = (ms: number) => Atomics.wait(sleeper, 0, 0, ms);

const canonicalDirOf = (dir: string) => {
  try {
    return realpathSync(dir);
  } catch {
    return resolve(dir);
  }
};

const lockFileOf = (productDir: string) => resolve(productCacheDirOf(resolve(productDir)), LOCK_FILE);

type Holder = { pid: number; threadId: number | null };

const contentOf = (lockFile: string) => {
  try {
    return readFileSync(lockFile, 'utf8');
  } catch {
    return null;
  }
};

const holderIn = (content: string): Holder | null => {
  const [pid = Number.NaN, thread = Number.NaN] = content.trim().split(/\s+/).map(Number);

  if (!Number.isInteger(pid) || pid <= 0) return null;

  return { pid, threadId: Number.isInteger(thread) && thread >= 0 ? thread : null };
};

const holderPidOf = (lockFile: string) => {
  const content = contentOf(lockFile);

  return content === null ? null : (holderIn(content)?.pid ?? null);
};

const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
};

// A worker this thread started is known dead once it exits; a holder thread this thread did not start counts as alive.
const isStale = (lockFile: string, holder: Holder | null) => {
  if (holder !== null)
    return (
      !isAlive(holder.pid) ||
      (holder.pid === process.pid && holder.threadId !== null && exitedThreads.has(holder.threadId))
    );

  try {
    return Date.now() - statSync(lockFile).mtimeMs > UNWRITTEN_GRACE_MS;
  } catch {
    return false;
  }
};

const holderNameOf = (holder: Holder | null) => {
  if (holder === null) return 'a process that has not written its pid';

  return holder.threadId === null ? `pid ${holder.pid}` : `pid ${holder.pid} thread ${holder.threadId}`;
};

const tryCreate = (lockFile: string) => {
  try {
    const fd = openSync(lockFile, 'wx');

    try {
      writeSync(fd, `${process.pid} ${threadId}\n`);
    } finally {
      closeSync(fd);
    }

    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;

    throw error;
  }
};

const takeOver = (lockFile: string, stale: string) => {
  const moved = `${lockFile}.${process.pid}.stale`;

  try {
    renameSync(lockFile, moved);
  } catch {
    return;
  }

  // The rename can catch a fresh lock that another process created after this one read the stale pid: put it back.
  if (contentOf(moved) !== stale) {
    try {
      linkSync(moved, lockFile);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }

  unlinkSync(moved);
};

const heldEntriesOf = () => (process.env[HELD_ENV] ?? '').split('\n').filter(Boolean);

const setHeldEntries = (entries: string[]) => {
  if (entries.length) process.env[HELD_ENV] = entries.join('\n');
  else delete process.env[HELD_ENV];
};

const heldByParent = (lockFile: string) => {
  const pid = holderPidOf(lockFile);

  return (
    typeof pid === 'number' && pid !== process.pid && heldEntriesOf().includes(`${pid} ${lockFile}`) && isAlive(pid)
  );
};

const acquire = (productDir: string, waitMs: number) => {
  const lockFile = lockFileOf(productDir);
  const deadline = Date.now() + waitMs;

  mkdirSync(dirname(lockFile), { recursive: true });

  for (;;) {
    if (tryCreate(lockFile)) return lockFile;

    const content = contentOf(lockFile);

    if (content === null) continue;

    const holder = holderIn(content);

    if (isStale(lockFile, holder)) {
      takeOver(lockFile, content);
      continue;
    }

    if (Date.now() >= deadline)
      throw new Error(
        `the design files of ${productDir} are locked by ${holderNameOf(holder)} (${lockFile}) - wait for it to finish, or stop it`,
      );

    sleepSync(10 + Math.floor(Math.random() * 15));
  }
};

/**
 * Runs `run` while this process holds the write lock of a product's `ready.json`, `merged.json` and `sketch.json`
 * files, so a read-modify-write of them cannot interleave with another process. Re-entrant within one process and in
 * the child processes it spawns while holding the lock; waits up to `waitMs` (10 s) for another holder, takes over the
 * lock of a dead pid or of a worker thread this thread started that has exited, and throws naming the holder otherwise. A child runs under the lock only while the holder waits
 * on it synchronously: a child that outlives the holder's `run` writes beside it.
 */
export const withProductLock = <T>(product: string | { dir: string; waitMs?: number }, run: () => T): T => {
  const { dir, waitMs = WAIT_MS } = typeof product === 'string' ? { dir: product } : product;
  const key = canonicalDirOf(dir);
  const depth = heldLocks.get(key) ?? 0;
  const lockFile = depth === 0 && !heldByParent(lockFileOf(key)) ? acquire(key, waitMs) : null;
  const entry = lockFile ? `${process.pid} ${lockFile}` : null;

  heldLocks.set(key, depth + 1);
  if (entry) setHeldEntries([...heldEntriesOf(), entry]);

  try {
    if (lockFile) {
      const recovered = recoverJournal(key);

      if (recovered) console.warn(recovered);
    }

    return run();
  } finally {
    if (depth === 0) {
      heldLocks.delete(key);
      if (entry) setHeldEntries(heldEntriesOf().filter((held) => held !== entry));
      if (lockFile) unlinkSync(lockFile);
    } else heldLocks.set(key, depth);
  }
};

/** Finishes or undoes, under the product lock, a journaled write that a killed process left in `productDir`. */
export const recoverInterrupted = (productDir: string) => {
  if (hasJournal(productDir)) withProductLock(productDir, () => undefined);
};

export const productDirOfSketch = (sketchDir: string) => resolve(sketchDir, '..', '..');

/**
 * Writes a product's `ready.json`, `merged.json` or a sketch's `sketch.json` atomically under the product lock; any
 * other file is written atomically without it.
 */
export const writeDecisionFile = (file: string, text: string) => {
  const name = basename(file);

  if (name === 'sketch.json')
    withProductLock(productDirOfSketch(dirname(file)), () => writeChangedDesignFile(file, text));
  else if (name === 'ready.json' || name === 'merged.json')
    withProductLock(dirname(file), () => writeChangedDesignFile(file, text));
  else writeChangedDesignFile(file, text);
};
