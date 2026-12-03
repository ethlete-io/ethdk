#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, readlinkSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const readOr = (read, fallback) => {
  try {
    return read();
  } catch {
    return fallback;
  }
};

const procPathsOf = () =>
  readdirSync('/proc')
    .filter((name) => /^\d+$/.test(name))
    .flatMap((pid) => [
      ...readOr(() => [readlinkSync(`/proc/${pid}/cwd`)], []),
      ...readOr(() => readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean), []),
    ]);

const psPathsOf = () => {
  const ps = spawnSync('ps', ['-axo', 'command='], { encoding: 'utf8' });
  return ps.status === 0 ? ps.stdout.split(/\s+/).filter(Boolean) : [];
};

/** The working directories and command-line words of every running process this user can see. */
export const runningPaths = () => (existsSync('/proc') ? procPathsOf() : psPathsOf());

const usedBy = (path, running) => running.some((word) => word === path || word.includes(`${path}/`));

/**
 * Deletes each entry of `root` older than `maxAgeMs` that no running process uses (as its cwd or on its command line).
 * `accept` limits which entries count as copies; the others stay. Returns the removed paths.
 */
export const expireCopies = ({
  root,
  maxAgeMs = MAX_AGE_MS,
  now = Date.now(),
  running = runningPaths(),
  accept = () => true,
  keep = [],
}) => {
  if (!existsSync(root)) return [];
  const removed = [];
  for (const name of readdirSync(root)) {
    const path = join(root, name);
    if (keep.some((kept) => resolve(kept) === path)) continue;
    let mtime;
    try {
      mtime = statSync(path).mtimeMs;
    } catch {
      continue;
    }
    if (now - mtime <= maxAgeMs || !accept(path) || usedBy(path, running)) continue;
    rmSync(path, { recursive: true, force: true });
    removed.push(path);
  }
  return removed;
};

/** Deletes the handoff files and agent results under `handoffs` older than 7 days that no running process uses. */
export const expireHandoffs = (handoffs, options = {}) => {
  const results = join(handoffs, 'agent-results');
  return [
    ...expireCopies({ root: results, ...options }),
    ...expireCopies({ root: handoffs, ...options, keep: [results] }),
  ];
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  if (args[0] !== '--handoffs' || args.length > 2) {
    console.error(
      'usage: node tools/scripts/expire-copies.mjs --handoffs [<dir>]  deletes handoffs and agent results older than 7 days',
    );
    process.exit(2);
  }
  const handoffs = resolve(args[1] ?? join(import.meta.dirname, '../../.claude/handoffs'));
  for (const path of expireHandoffs(handoffs)) console.error(`expire-copies: removed ${path}`);
}
