#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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

const RELATIVE_IMPORT = /(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+\.mjs)['"]/g;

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
  return [...source.matchAll(RELATIVE_IMPORT)].some(([, specifier]) =>
    startsElectron(join(dirname(file), specifier), read, seen),
  );
};

/** Splits spec files into those that start Electron, directly or through a relative import, and pure unit files. */
export const splitSuite = (files, read = (file) => readFileSync(file, 'utf8')) => {
  const starts = new Map(files.map((file) => [file, startsElectron(file, read)]));
  return {
    electron: files.filter((file) => starts.get(file)),
    unit: files.filter((file) => !starts.get(file)),
  };
};

/** Reads `--shard=<index>/<total>`; no argument is the whole suite. */
export const parseShard = (args) => {
  if (!args.length) return { index: 1, total: 1 };
  const [, index, total] = /^--shard=(\d+)\/(\d+)$/u.exec(args.join(' ')) ?? [];
  if (!(Number(index) >= 1 && Number(index) <= Number(total))) {
    throw new Error(`usage: studio-v3-electron-suite.mjs [--shard=<index>/<total>], got: ${args.join(' ')}`);
  }
  return { index: Number(index), total: Number(total) };
};

/** Deals the Electron files out one by one, so neighbours in the alphabet land in different shards; the first shard takes the unit files. */
export const shardSuite = ({ unit, electron }, { index, total }) => ({
  unit: index === 1 ? unit : [],
  electron: [...electron].sort().filter((_, position) => position % total === index - 1),
});

export const suiteCommands = (split, concurrency = electronConcurrency()) =>
  [
    split.unit.length ? ['node', FILE_DEADLINE, '--test', ...split.unit] : undefined,
    split.electron.length
      ? ['node', FILE_DEADLINE, '--test', `--test-concurrency=${concurrency}`, ...split.electron]
      : undefined,
  ].filter(Boolean);

const run = ([bin, ...args]) =>
  new Promise((resolve) => {
    const child = spawn(bin, args, { stdio: 'inherit' });
    child.on('error', () => resolve(1));
    child.on('exit', (code) => resolve(code ?? 1));
  });

const main = async () => {
  const shard = parseShard(process.argv.slice(2));
  const files = readdirSync(suiteDir)
    .filter((name) => name.endsWith('.test.mjs'))
    .map((name) => join(suiteDir, name));
  let failed = 0;
  for (const command of suiteCommands(shardSuite(splitSuite(files), shard))) {
    const code = await run(command);
    failed ||= code;
  }
  process.exit(failed);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
