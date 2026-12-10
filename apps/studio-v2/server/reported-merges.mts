import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { configDirOf } from './sdk-checkouts.mts';

type Reported = Record<string, string[]>;

/** The file that keeps, per design root, the merges `wait` and `open` already told the agent about. */
export const reportedMergesFileOf = (env: Record<string, string | undefined> = process.env) =>
  join(configDirOf(env), 'reported-merges.json');

/** The file that keeps, per design root, the work lines `wait`, `open` and the agent's own commands already told. */
export const reportedWorkFileOf = (env: Record<string, string | undefined> = process.env) =>
  join(configDirOf(env), 'reported-work.json');

const readReported = (file: string): Reported => {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Reported;
  } catch {
    return {};
  }
};

/**
 * The merge ids of `designRoot` the agent was already told about. A design root seen for the first time counts every
 * merge in `current` as told, so the first `wait` does not repeat the product's whole history.
 */
export const reportedMergesOf = (designRoot: string, current: Iterable<string>, file = reportedMergesFileOf()) => {
  const reported = readReported(file)[designRoot];

  if (reported) return new Set(reported);

  const seeded = new Set(current);

  recordReportedMerges(designRoot, seeded, seeded, file);

  return seeded;
};

/** The work keys of `designRoot` the agent was already told about; none for a design root seen for the first time. */
export const reportedWorkOf = (designRoot: string, file = reportedWorkFileOf()) =>
  new Set(readReported(file)[designRoot] ?? []);

/** Adds `told` to the ids of `designRoot` the agent knows; ids no longer in `current` and gone roots drop out. */
export const recordReportedMerges = (
  designRoot: string,
  told: Iterable<string>,
  current: ReadonlySet<string>,
  file = reportedMergesFileOf(),
) => {
  const all = readReported(file);
  const kept = Object.fromEntries(Object.entries(all).filter(([root]) => root !== designRoot && existsSync(root)));
  const known = new Set([...(all[designRoot] ?? []), ...told].filter((id) => current.has(id)));

  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    `${file}.${process.pid}.tmp`,
    `${JSON.stringify({ ...kept, [designRoot]: [...known].sort() }, null, 2)}\n`,
  );
  renameSync(`${file}.${process.pid}.tmp`, file);
};

/** Adds `told` to the work keys of `designRoot` the agent knows; keys no longer in `current` drop out. */
export const recordReportedWork = (
  designRoot: string,
  told: Iterable<string>,
  current: ReadonlySet<string>,
  file = reportedWorkFileOf(),
) => recordReportedMerges(designRoot, told, current, file);
