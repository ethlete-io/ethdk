import type { Progress } from '../types';

export const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;
export const summary = (text: string, word: string) => {
  const hit = text.match(new RegExp(`^\\s+(\\d+) ${word}\\b`, 'm'));
  return hit ? Number(hit[1]) : undefined;
};

export const doneOf = (p: Progress) => p.passed + p.failed + p.skipped;

const FAIL_LISTED = /(?:✘|^\s+x)\s+\d+\s+\[/;
export const FAIL_LINE = /(?:✘|^\s+x)\s+\d+\s+\[[^\]]+\]\s+›\s+(\S+?):(\d+):\d+\s+›\s+(.*)$/;

const abortedExitCodes = new Set([129, 130, 137, 143]);

export const parse = (
  path: string,
  text: string,
  expected: Set<string>,
  mtimeMs: number,
  nowMs: number,
  last: Progress | null,
): Progress => {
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
  const p = {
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
    firstSeenMs: nowMs,
    firstDone: 0,
  };
  const isSameRun =
    last !== null &&
    last.path === path &&
    !last.isDone &&
    Number.isFinite(last.firstSeenMs) &&
    Number.isFinite(last.firstDone) &&
    doneOf(p) >= last.firstDone;
  return isSameRun
    ? { ...p, firstSeenMs: last.firstSeenMs, firstDone: last.firstDone }
    : { ...p, firstDone: doneOf(p) };
};

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
const numberAfter = (text: string, re: RegExp) => {
  const hit = text.match(re);
  return hit ? Number(hit[1]) : undefined;
};
const sumOf = (text: string, re: RegExp) => [...text.matchAll(re)].reduce((n, m) => n + Number(m[1]), 0);

export const parseUnit = (path: string, raw: string, mtimeMs: number, nowMs: number, isEnded: boolean): Progress => {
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
    firstSeenMs: nowMs,
    firstDone: 0,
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
    firstSeenMs: nowMs,
    firstDone: 0,
  }));
};
