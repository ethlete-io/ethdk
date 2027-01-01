#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { availableParallelism, constants, tmpdir, userInfo } from 'node:os';
import { lstatSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import measuredSeconds from './studio-v3-electron-seconds.json' with { type: 'json' };
import { openPathsOf, processesOf, runTmpDir, sweepTargets } from './tmp-sweep.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const suiteDir = join(root, 'apps/studio-v3/electron');

/** Electron start-ups that may run at once; each one also starts a Vite server, so more time out under load. */
export const MAX_ELECTRON_CONCURRENCY = 6;

export const electronConcurrency = (
  cpus = availableParallelism(),
  override = process.env['STUDIO_V3_ELECTRON_CONCURRENCY'],
) => Number(override) || Math.min(MAX_ELECTRON_CONCURRENCY, Math.max(1, Math.floor(cpus / 2)));

const STARTS_ELECTRON = /_electron\b|headless\.mjs|startXvfb|\.bin\/electron/;

/** `--test-timeout` fails a test but leaves its file running while a child is open; this ends the file by name. */
export const FILE_DEADLINE = `--import=${pathToFileURL(join(root, 'tools/scripts/test-file-deadline.mjs'))}`;

/** The usual output, then one `file-seconds "<file>": <wall seconds>,` line for each test file. */
export const REPORTERS = ['spec', pathToFileURL(join(root, 'tools/scripts/test-file-seconds.mjs')).href].flatMap(
  (reporter) => [`--test-reporter=${reporter}`, '--test-reporter-destination=stdout'],
);

const NAMED_SCRIPT = /(['"`])([^'"`\s]+\.mjs)\1/g;

const startsElectron = (file, read, seen = new Set()) => {
  if (seen.has(file)) return false;
  seen.add(file);
  let source;
  try {
    source = read(file);
  } catch {
    return false;
  }
  if (STARTS_ELECTRON.test(source)) return true;
  return [...source.matchAll(NAMED_SCRIPT)].some(([, , specifier]) =>
    startsElectron(join(dirname(file), specifier), read, seen),
  );
};

/** Splits spec files into those that start Electron, directly or through a script they import or start, and pure unit files. */
export const splitSuite = (files, read = (file) => readFileSync(file, 'utf8')) => {
  const starts = new Map(files.map((file) => [file, startsElectron(file, read)]));
  return {
    electron: files.filter((file) => starts.get(file)),
    unit: files.filter((file) => !starts.get(file)),
  };
};

const WHOLE = { index: 1, total: 1 };

/** Reads `--unit` (the files without a window), `--unit=<index>/<total>` (a share of them) or `--shard=<index>/<total>` (a share of the window files); no argument is the whole suite. */
export const parsePart = (args) => {
  if (!args.length) return { unit: WHOLE, electron: WHOLE };
  if (args.length === 1 && args[0] === '--unit') return { unit: WHOLE };
  const [, kind, index, total] = /^--(unit|shard)=(\d+)\/(\d+)$/u.exec(args.join(' ')) ?? [];
  if (!(Number(index) >= 1 && Number(index) <= Number(total))) {
    throw new Error(
      `usage: studio-v3-electron-suite.mjs [--unit[=<index>/<total>] | --shard=<index>/<total>], got: ${args.join(' ')}`,
    );
  }
  return { [kind === 'unit' ? 'unit' : 'electron']: { index: Number(index), total: Number(total) } };
};

const shareOf = (files, share) =>
  share ? [...files].sort().filter((_, position) => position % share.total === share.index - 1) : [];

const UNMEASURED_SECONDS = 60;

const shareBySeconds = (files, share, seconds) => {
  if (!share) return [];
  const secondsOf = (file) => seconds[basename(file)] ?? UNMEASURED_SECONDS;
  const shares = Array.from({ length: share.total }, () => ({ total: 0, files: [] }));
  for (const file of [...files].sort().sort((a, b) => secondsOf(b) - secondsOf(a))) {
    const lightest = shares.reduce((least, next) => (next.total < least.total ? next : least));
    lightest.total += secondsOf(file);
    lightest.files.push(file);
  }
  return shares[share.index - 1].files.sort();
};

/** Deals the unit files out one by one, and the window files by their measured seconds, the longest first. */
export const partOfSuite = ({ unit, electron }, part, seconds = measuredSeconds) => ({
  unit: shareOf(unit, part.unit),
  electron: shareBySeconds(electron, part.electron, seconds),
});

export const suiteCommands = (split, concurrency = electronConcurrency()) =>
  [
    split.unit.length ? ['node', FILE_DEADLINE, '--test', ...REPORTERS, ...split.unit] : undefined,
    split.electron.length
      ? ['node', FILE_DEADLINE, '--test', ...REPORTERS, `--test-concurrency=${concurrency}`, ...split.electron]
      : undefined,
  ].filter(Boolean);

const STOP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
const STOP_GRACE_MS = 5000;
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

/** The folders of test files started without this runner: named `studio-v3-*`, owned by the user, untouched for 24 hours and unused. */
export const staleTestFolders = ({
  root,
  now = Date.now(),
  openPaths = openPathsOf(),
  processes = processesOf(),
  uid = userInfo().uid,
}) =>
  sweepTargets({
    tmpRoot: root,
    now,
    maxAgeMs: STALE_AFTER_MS,
    openPaths,
    isSwept: (name) => name.startsWith('studio-v3-'),
  }).filter((path) => {
    const stat = lstatSync(path, { throwIfNoEntry: false });
    return stat?.isDirectory() && stat.uid === uid && !processes.some(({ text }) => text.includes(path));
  });

const removeFolder = (path) => {
  try {
    rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch (error) {
    console.error(`studio-v3-electron-suite: ${path} stays: ${error.message}`);
  }
};

const removeStaleTestFolders = () => {
  // A run under heavy.mjs has its own TMPDIR, while files started directly leave their folders in /tmp.
  const roots = new Set(['/tmp', tmpdir()].map((root) => realpathSync(root)));
  for (const root of roots) staleTestFolders({ root }).forEach(removeFolder);
};

const killProcessesWithTmp = async (dir) => {
  for (let attempt = 0; attempt < 20; attempt++) {
    const left = processesOf().filter(({ text }) => text.includes(`\0TMPDIR=${dir}\0`));
    if (!left.length) return;
    for (const { pid } of left) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // already gone
      }
    }
    await sleep(100);
  }
};

/** Runs the commands one after the other in one temp folder of their own, which goes with every process still using it when they end. */
export const runCommands = async (commands, root = tmpdir()) => {
  let child;
  let stoppedBy;
  const stop = (signal) => {
    if (stoppedBy) return;
    stoppedBy = signal;
    child?.kill(signal);
    setTimeout(() => child?.kill('SIGKILL'), STOP_GRACE_MS).unref();
  };
  for (const signal of STOP_SIGNALS) process.on(signal, stop);
  const dir = runTmpDir(root);
  const run = ([bin, ...args]) =>
    new Promise((resolve) => {
      child = spawn(bin, args, { stdio: 'inherit', env: { ...process.env, TMPDIR: dir } });
      child.on('error', () => resolve(1));
      child.on('exit', (code) => resolve(code ?? 1));
    });
  let failed = 0;
  try {
    for (const command of commands) {
      if (stoppedBy) break;
      const code = await run(command);
      failed ||= code;
    }
  } finally {
    await killProcessesWithTmp(dir);
    removeFolder(dir);
  }
  return stoppedBy ? 128 + constants.signals[stoppedBy] : failed;
};

const main = async () => {
  const part = parsePart(process.argv.slice(2));
  const files = readdirSync(suiteDir)
    .filter((name) => name.endsWith('.test.mjs'))
    .map((name) => join(suiteDir, name));
  removeStaleTestFolders();
  process.exit(await runCommands(suiteCommands(partOfSuite(splitSuite(files), part))));
};

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
