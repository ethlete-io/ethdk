import type { Progress, ProgressPoint } from '../types';

export const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;
export const summary = (text: string, word: string) => {
  const hit = text.match(new RegExp(`^\\s+(\\d+) ${word}\\b`, 'm'));
  return hit ? Number(hit[1]) : undefined;
};

export const doneOf = (p: Progress) => p.passed + p.failed + p.skipped;

const FAIL_LISTED = /(?:✘|^\s+x)\s+\d+\s+\[/;
export const FAIL_LINE = /(?:✘|^\s+x)\s+\d+\s+\[[^\]]+\]\s+›\s+(\S+?):(\d+):\d+\s+›\s+(.*)$/;

const abortedExitCodes = new Set([129, 130, 137, 143]);

export const parse = (path: string, text: string, expected: Set<string>, mtimeMs: number): Progress => {
  const exit = text.match(/^exit (\d+)\b/im);
  const isAborted = abortedExitCodes.has(Number(exit?.[1])) || /^\s+\d+ interrupted\b/m.test(text);
  const isDone = isAborted || exit !== null || /^\s+\d+ (passed|failed|did not run)\b/m.test(text);
  const lines = text.split('\n');
  const listFailures = lines
    .filter((line) => FAIL_LISTED.test(line) && !expected.has(line))
    .map((line) => line.replace(/^(?:.*?✘|\s+x)\s+\d+\s+\[[^\]]+\]\s+›\s+/, '').replace(/\s+@\S+.*$/, ''));
  const lineFailures = new Map<string, string>();
  for (const line of lines) {
    const hit = line.match(/^\s+(\d+)\) \[[^\]]+\] › (.*)$/);
    if (hit?.[1] && hit[2]) lineFailures.set(hit[1], hit[2].replace(/\s+@\S+.*$/, '').replace(/\s*─+\s*$/, ''));
  }
  const failures = isDone && lineFailures.size > 0 ? [...lineFailures.values()] : listFailures;
  const started = Math.max(0, ...[...text.matchAll(/^\[(\d+)\/\d+\]/gm)].map((m) => Number(m[1])));
  const ticks = count(text, /✓/g) + count(text, /^\s+ok\s+\d+\s+\[/gm);
  return {
    path,
    kind: 'e2e' as const,
    total: Number(text.match(/Running (\d+) tests?/)?.[1] ?? 0),
    passed: summary(text, 'passed') ?? (ticks > 0 ? ticks + expected.size : Math.max(0, started - failures.length)),
    failed: summary(text, 'failed') ?? failures.length,
    skipped: summary(text, 'skipped') ?? (ticks > 0 ? count(text, /^\s+-\s+\d+\s/gm) : 0),
    flaky: summary(text, 'flaky') ?? 0,
    didNotRun: summary(text, 'did not run') ?? 0,
    workers: Number(text.match(/Running \d+ tests? using (\d+) workers?/)?.[1] ?? 1),
    duration: text.match(/^\s+\d+ passed \(([^)]+)\)/m)?.[1],
    expected: expected.size,
    isDone,
    isAborted,
    failures,
    mtimeMs,
  };
};

const CHECKPOINTS = 20;
const HISTORY_LIMIT = 40;
const MATCHING_RUNS = 5;
const RECENT_SAMPLES = 24;
const RECENT_WINDOW_MS = 60_000;
const MIN_ETA_TESTS = 5;
const MIN_ETA_MS = 30_000;

type FinishedRun = { key: string; path: string; points: ProgressPoint[] };

const lastPoint = (points: ProgressPoint[]) => points[points.length - 1];

const interpolateTime = (from: ProgressPoint, to: ProgressPoint, done: number) =>
  from.at + ((to.at - from.at) * (done - from.done)) / (to.done - from.done);

export function trackProgress(p: Progress, previous: Progress | undefined, suite: string[]): Progress {
  const key = JSON.stringify([...suite, p.workers, p.total]);
  const done = Math.min(doneOf(p), p.total);
  const point = { done, at: p.mtimeMs };
  const timing = previous?.timing;
  const last = timing && lastPoint(timing.recent);
  if (
    !timing ||
    !last ||
    timing.key !== key ||
    previous?.isDone ||
    (!p.isDone && done < last.done) ||
    point.at < last.at
  ) {
    return p.isDone ? p : { ...p, timing: { key, recent: [point], checkpoints: [point] } };
  }
  if (p.isDone || done === last.done) return { ...p, timing };

  const checkpoints = [...timing.checkpoints];
  const step = Math.ceil(p.total / CHECKPOINTS);
  for (let next = (Math.floor(last.done / step) + 1) * step; next <= done && next < p.total; next += step) {
    checkpoints.push({ done: next, at: interpolateTime(last, point, next) });
  }
  return { ...p, timing: { key, recent: [...timing.recent, point].slice(-RECENT_SAMPLES), checkpoints } };
}

export function readHistory(value: unknown): FinishedRun[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (run): run is FinishedRun =>
        typeof run?.key === 'string' &&
        typeof run.path === 'string' &&
        Array.isArray(run.points) &&
        run.points.length >= 2 &&
        run.points.length <= CHECKPOINTS + 2 &&
        run.points.every(
          (point: ProgressPoint, index: number, points: ProgressPoint[]) =>
            Number.isInteger(point?.done) &&
            Number.isFinite(point.at) &&
            (index === 0 || (point.done > points[index - 1]!.done && point.at >= points[index - 1]!.at)),
        ),
    )
    .slice(-HISTORY_LIMIT);
}

export function rememberRuns(history: FinishedRun[], runs: Progress[]): FinishedRun[] {
  const finished = runs.flatMap((p): FinishedRun[] => {
    const first = p.timing?.checkpoints[0];
    if (
      !p.isDone ||
      p.isAborted ||
      p.didNotRun > 0 ||
      doneOf(p) + p.flaky !== p.total ||
      !p.timing ||
      !first ||
      first.done >= p.total ||
      first.at >= p.mtimeMs ||
      history.some(
        (run) => run.path === p.path && (run.points[0]?.at === first.at || lastPoint(run.points)?.at === p.mtimeMs),
      )
    )
      return [];
    return [{ key: p.timing.key, path: p.path, points: [...p.timing.checkpoints, { done: p.total, at: p.mtimeMs }] }];
  });
  if (finished.length === 0) return history;
  return [...history, ...finished]
    .sort((a, b) => lastPoint(a.points)!.at - lastPoint(b.points)!.at)
    .slice(-HISTORY_LIMIT);
}

export function remainingMs(p: Progress, nowMs: number, history: FinishedRun[]): number | undefined {
  const done = doneOf(p);
  const remaining = p.total - done;
  const timing = p.timing;
  if (p.isDone || remaining <= 0 || !timing) return undefined;
  const matches = history
    .filter((run) => run.key === timing.key && done >= run.points[0]!.done)
    .slice(-MATCHING_RUNS)
    .map(({ points }) => {
      const after = points.findIndex((point) => point.done > done);
      return after > 0 ? lastPoint(points)!.at - interpolateTime(points[after - 1]!, points[after]!, done) : 0;
    })
    .filter((ms) => ms > 0)
    .sort((a, b) => a - b);
  if (matches.length > 0) {
    return (matches[Math.floor((matches.length - 1) / 2)]! + matches[Math.floor(matches.length / 2)]!) / 2;
  }

  const last = lastPoint(timing.recent);
  if (!last) return undefined;
  const from =
    [...timing.recent]
      .reverse()
      .find((point) => last.at - point.at >= RECENT_WINDOW_MS && done - point.done >= MIN_ETA_TESTS) ??
    timing.recent[0];
  if (!from || last.at - from.at < MIN_ETA_MS || done - from.done < MIN_ETA_TESTS) return undefined;
  return (remaining * (nowMs - from.at)) / (done - from.done);
}

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
const numberAfter = (text: string, re: RegExp) => {
  const hit = text.match(re);
  return hit ? Number(hit[1]) : undefined;
};
const sumOf = (text: string, re: RegExp) => [...text.matchAll(re)].reduce((n, m) => n + Number(m[1]), 0);

export const parseUnit = (path: string, raw: string, mtimeMs: number, isEnded: boolean): Progress => {
  const text = raw.replace(ANSI, '');
  const vitest = text.match(/^\s*Tests\s+(.*)\((\d+)\)\s*$/m);
  const nodeTotal = numberAfter(text, /^[ℹ#] tests (\d+)/m);
  const passed = vitest
    ? (numberAfter(vitest[1] ?? '', /(\d+) passed/) ?? 0)
    : (numberAfter(text, /^[ℹ#] pass (\d+)/m) ??
      sumOf(text, /^\s*✓ .*\((\d+) tests?\)/gm) + count(text, /^(?:✔ .*\([\d.]+m?s\)$|ok \d+ )/gm));
  const failed = vitest
    ? (numberAfter(vitest[1] ?? '', /(\d+) failed/) ?? 0)
    : (numberAfter(text, /^[ℹ#] fail (\d+)/m) ?? count(text, /^(?:✖ .*\([\d.]+m?s\)$|not ok \d+ |\s*FAIL\s)/gm));
  const skipped = vitest
    ? (numberAfter(vitest[1] ?? '', /(\d+) skipped/) ?? 0)
    : (numberAfter(text, /^[ℹ#] skipped (\d+)/m) ?? 0);
  const failures = [
    ...new Set(
      [...text.matchAll(/^(?:✖ (?!failing tests)|not ok \d+ - |\s*FAIL\s+)(.+?)(?: \([\d.]+m?s\))?$/gm)].map((m) =>
        (m[1] ?? '').trim(),
      ),
    ),
  ];
  const total = vitest ? Number(vitest[2]) : (nodeTotal ?? 0);
  return {
    path,
    kind: 'unit',
    total,
    passed,
    failed,
    skipped,
    flaky: 0,
    didNotRun: 0,
    workers: 1,
    duration: text.match(/^\s*Duration\s+(\S+)/m)?.[1],
    expected: 0,
    isDone: isEnded || vitest !== null || nodeTotal !== undefined,
    failures,
    mtimeMs,
  };
};

export const REGISTRY = '/tmp/ethlete-runs';
export const HIDE_AFTER_MS = 60_000;

type RegistryFileSystem = {
  list(path: string): Promise<{ name: string; kind: string }[]>;
  read(path: string): Promise<string>;
  stat(path: string): Promise<{ mtimeMs: number }>;
};

type RegistryEntry = {
  log: string;
  machine: string;
  label: string;
  command?: string;
  pid: number;
  cwd?: string;
  sessionId?: string;
  endedAt?: number;
  exitCode?: number;
};
export type RegistryRun = { entry: RegistryEntry; mtimeMs: number };

type RegistryScope = { nowMs: number; projectRoot: string; sessionId: string };

export async function registryRuns(
  fs: RegistryFileSystem,
  { nowMs, projectRoot, sessionId }: RegistryScope,
): Promise<RegistryRun[]> {
  const root = projectRoot.replace(/\/+$/, '');
  const files = await fs.list(REGISTRY).catch(() => []);
  const found = await Promise.all(
    files
      .filter((f) => f.kind === 'file' && f.name.endsWith('.json'))
      .map(async (f): Promise<RegistryRun | undefined> => {
        const entry = await fs.read(`${REGISTRY}/${f.name}`).then(
          (t) => JSON.parse(t) as RegistryEntry,
          () => undefined,
        );
        if (!entry?.log || typeof entry.cwd !== 'string' || entry.sessionId !== sessionId) return undefined;
        if (entry.cwd !== root && !entry.cwd.startsWith(`${root}/`)) return undefined;
        if (entry.endedAt === undefined && !(await fs.stat(`/proc/${entry.pid}`).catch(() => undefined)))
          return undefined;
        if (
          entry.endedAt !== undefined &&
          (nowMs - entry.endedAt > HIDE_AFTER_MS || abortedExitCodes.has(entry.exitCode ?? 0))
        )
          return undefined;
        const stat = await fs.stat(entry.log).catch(() => undefined);
        return { entry, mtimeMs: stat?.mtimeMs ?? 0 };
      }),
  );
  return found.filter((r) => r !== undefined);
}

export const SETUP_MAX_MS = 10 * 60_000;

export const worktreeRoots = (porcelain: string) =>
  porcelain
    .split('\n')
    .filter((line) => line.startsWith('worktree '))
    .map((line) => line.slice('worktree '.length).trim());

const ownerOf = (path: string, roots: string[]) =>
  roots.filter((root) => path === root || path.startsWith(`${root}/`)).sort((a, b) => b.length - a.length)[0];

export const setupRuns = (
  logs: { path: string; mtimeMs: number }[],
  roots: string[],
  playwrightCwds: string[],
  nowMs: number,
): Progress[] => {
  const live = new Set(playwrightCwds.map((cwd) => ownerOf(cwd, roots)));
  const newest = new Map<string, { path: string; mtimeMs: number }>();
  for (const log of logs) {
    const root = ownerOf(log.path, roots);
    if (root === undefined || !live.has(root) || nowMs - log.mtimeMs > SETUP_MAX_MS) continue;
    if (log.mtimeMs > (newest.get(root)?.mtimeMs ?? -1)) newest.set(root, log);
  }
  return [...newest.values()].map(({ path, mtimeMs }) => ({
    path,
    kind: 'e2e' as const,
    total: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    flaky: 0,
    didNotRun: 0,
    workers: 1,
    duration: undefined,
    expected: 0,
    isDone: false,
    isSetup: true,
    failures: [],
    mtimeMs,
  }));
};
