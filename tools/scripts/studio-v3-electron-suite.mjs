#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const suiteDir = join(root, 'apps/studio-v3/electron');

/** Electron start-ups that may run at once; each one also starts a Vite server, so more time out under load. */
export const MAX_ELECTRON_CONCURRENCY = 6;

export const electronConcurrency = (
  cpus = availableParallelism(),
  override = process.env['STUDIO_V3_ELECTRON_CONCURRENCY'],
) => Number(override) || Math.min(MAX_ELECTRON_CONCURRENCY, Math.max(1, Math.floor(cpus / 2)));

const STARTS_ELECTRON = /_electron\b|headless\.mjs|startXvfb|\.bin\/electron/;

/** Splits spec files into those that start Electron and pure unit files. */
export const splitSuite = (files, read = (file) => readFileSync(file, 'utf8')) => ({
  electron: files.filter((file) => STARTS_ELECTRON.test(read(file))),
  unit: files.filter((file) => !STARTS_ELECTRON.test(read(file))),
});

export const suiteCommands = (split, concurrency = electronConcurrency()) =>
  [
    split.unit.length ? ['node', '--test', ...split.unit] : undefined,
    split.electron.length ? ['node', '--test', `--test-concurrency=${concurrency}`, ...split.electron] : undefined,
  ].filter(Boolean);

const run = ([bin, ...args]) =>
  new Promise((resolve) => {
    const child = spawn(bin, args, { stdio: 'inherit' });
    child.on('error', () => resolve(1));
    child.on('exit', (code) => resolve(code ?? 1));
  });

const main = async () => {
  const files = readdirSync(suiteDir)
    .filter((name) => name.endsWith('.test.mjs'))
    .map((name) => join(suiteDir, name));
  let failed = 0;
  for (const command of suiteCommands(splitSuite(files))) {
    const code = await run(command);
    failed ||= code;
  }
  process.exit(failed);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
