import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expireCopies } from '../scripts/expire-copies.mjs';

export const RUN_RECORD = 'run.json';
export const FINDINGS = 'findings.md';
export const DEFAULT_MAX_AGE_DAYS = 7;

/** The repo paths whose change makes the client agent see a different tool: design cli, its skills, the order, the sandbox. */
export const CLIENT_PATHS = [
  'libs/studio/src/lib/design',
  'libs/agent-rules/content/skills',
  'tools/client-run/order.md',
  'tools/client-run/expect.json',
  'tools/scripts/clean-slate-run',
];

const STAMP = /^(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})$/;
const DAY_MS = 86_400_000;

const startOfStamp = (name) => {
  const match = STAMP.exec(name);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match.map(Number);
  return new Date(year, month - 1, day, hour, minute);
};

/**
 * The newest finished run (one with a `findings.md`) under `out` with its `run.json` record. A run without a recorded SDK commit gets its
 * dir's mtime as `since`, so the commits after it can still be counted.
 */
export const lastRunOf = (out) => {
  if (!existsSync(out)) return null;
  const name = readdirSync(out)
    .filter((entry) => startOfStamp(entry) && existsSync(join(out, entry, FINDINGS)))
    .sort()
    .at(-1);
  if (!name) return null;

  const recordPath = join(out, name, RUN_RECORD);
  const record = existsSync(recordPath) ? JSON.parse(readFileSync(recordPath, 'utf8')) : {};
  const sdkCommit = record.sdkCommit ?? null;
  return { name, startedAt: startOfStamp(name), sdkCommit, since: sdkCommit ? null : statSync(join(out, name)).mtime };
};

/** Deletes the runs under `out` older than 7 days that no running process uses; other entries stay. */
export const expireRuns = (out, options = {}) =>
  expireCopies({
    root: out,
    ...options,
    accept: (path) => startOfStamp(basename(path)) !== null && existsSync(join(path, RUN_RECORD)),
  });

/**
 * Counts the commits up to HEAD of `repo` that touch `CLIENT_PATHS`: after `sdkCommit`, or without one, committed
 * after the date `since`. Null when git fails, e.g. on an unknown commit.
 */
export const clientCommitsSince = ({ repo, sdkCommit, since, spawn = spawnSync }) => {
  const range = sdkCommit ? [`${sdkCommit}..HEAD`] : [`--since=${since.toISOString()}`, 'HEAD'];
  const result = spawn('git', ['rev-list', '--count', ...range, '--', ...CLIENT_PATHS], {
    cwd: repo,
    encoding: 'utf8',
  });
  if (result.status !== 0) return null;
  return Number(result.stdout.trim());
};

/** Why a new client run is due, or null when the last run still shows the current tool. */
export const dueReasonOf = ({ last, now, maxAgeDays = DEFAULT_MAX_AGE_DAYS, clientCommits }) => {
  if (!last) return 'no client run yet';

  const ageDays = Math.floor((now.getTime() - last.startedAt.getTime()) / DAY_MS);
  if (ageDays >= maxAgeDays) return `the last run ${last.name} is ${ageDays} days old`;
  if (!last.sdkCommit && !last.since) return null;
  if (clientCommits === null) {
    return last.sdkCommit
      ? `the SDK commit ${last.sdkCommit} of ${last.name} is not in this repo`
      : `git could not count the commits since ${last.name}`;
  }
  if (clientCommits > 0) return `${clientCommits} commits since ${last.name} change what the client agent uses`;

  return null;
};

/** The ids of the open QUEUE.md rows (table rows and `Geparkt:` lines) whose text cites the run `runName`. */
export const openRowsOfRun = ({ queue, runName }) =>
  queue
    .split('\n')
    .filter((line) => line.includes(runName))
    .map((line) => /^\|\s*([A-Z]\d+)\s*\|/.exec(line)?.[1] ?? /^Geparkt: ([A-Z]\d+)/.exec(line)?.[1])
    .filter(Boolean);
