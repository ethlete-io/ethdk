import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { configDirOf } from './sdk-checkouts.mts';

/** The file that keeps, per design root, the merges `wait` and `open` already told the agent about. */
export const reportedMergesFileOf = (env: Record<string, string | undefined> = process.env) =>
  join(configDirOf(env), 'reported-merges.json');

/** The file that keeps, per design root, the work lines `wait`, `open` and the agent's own commands already told. */
export const reportedWorkFileOf = (env: Record<string, string | undefined> = process.env) =>
  join(configDirOf(env), 'reported-work.json');

const readReported = <T,>(file: string): Record<string, T> => {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Record<string, T>;
  } catch {
    return {};
  }
};

const writeReported = <T,>(file: string, all: Record<string, T>, designRoot: string, current: T) => {
  const kept = Object.fromEntries(Object.entries(all).filter(([root]) => root !== designRoot && existsSync(root)));

  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.${process.pid}.tmp`, `${JSON.stringify({ ...kept, [designRoot]: current }, null, 2)}\n`);
  renameSync(`${file}.${process.pid}.tmp`, file);
};

/**
 * The merge ids of `designRoot` the agent was already told about. A design root seen for the first time counts every
 * merge in `current` as told, so the first `wait` does not repeat the product's whole history.
 */
export const reportedMergesOf = (designRoot: string, current: Iterable<string>, file = reportedMergesFileOf()) => {
  const reported = readReported<string[]>(file)[designRoot];

  if (reported) return new Set(reported);

  const seeded = new Set(current);

  recordReportedMerges(designRoot, seeded, seeded, file);

  return seeded;
};

/** The work keys of `designRoot` the agent was already told about; none for a design root seen for the first time. */
export const reportedWorkOf = (designRoot: string, file = reportedWorkFileOf()) =>
  new Set(readReported<string[]>(file)[designRoot] ?? []);

/** Adds `told` to the ids of `designRoot` the agent knows; ids no longer in `current` and gone roots drop out. */
export const recordReportedMerges = (
  designRoot: string,
  told: Iterable<string>,
  current: ReadonlySet<string>,
  file = reportedMergesFileOf(),
) => {
  const all = readReported<string[]>(file);
  const known = new Set([...(all[designRoot] ?? []), ...told].filter((id) => current.has(id)));

  writeReported(file, all, designRoot, [...known].sort());
};

/** Adds `told` to the work keys of `designRoot` the agent knows; keys no longer in `current` drop out. */
export const recordReportedWork = (
  designRoot: string,
  told: Iterable<string>,
  current: ReadonlySet<string>,
  file = reportedWorkFileOf(),
) => recordReportedMerges(designRoot, told, current, file);

const reportedLinesFileOf = (env: Record<string, string | undefined> = process.env) =>
  join(configDirOf(env), 'reported-lines.json');

/** The hashes of the hint lines a quiet `wait` of `designRoot` already printed. */
export const reportedLinesOf = (designRoot: string, file = reportedLinesFileOf()) =>
  new Set(readReported<string[]>(file)[designRoot] ?? []);

/** Replaces the printed hint lines of `designRoot` with `lines`: a line no longer current prints again once it returns. */
export const recordReportedLines = (designRoot: string, lines: Iterable<string>, file = reportedLinesFileOf()) =>
  writeReported(file, readReported<string[]>(file), designRoot, [...new Set(lines)].sort());

export const changedClickTargetPartsOf = ({
  designRoot,
  product,
  partsByProduct,
}: {
  designRoot: string;
  product?: string;
  partsByProduct: ReadonlyMap<string, string[]>;
}) => {
  const file = join(configDirOf(process.env), 'reported-click-targets.json');
  const all = readReported<Record<string, string[]>>(file);
  const previous = all[designRoot] ?? {};
  const next = product ? { ...previous } : {};
  if (product) delete next[product];
  for (const [name, parts] of partsByProduct) next[name] = [...parts].sort();

  if (!isDeepStrictEqual(previous, next)) writeReported(file, all, designRoot, next);

  return [...partsByProduct].filter(([name]) => !isDeepStrictEqual(previous[name], next[name]));
};
