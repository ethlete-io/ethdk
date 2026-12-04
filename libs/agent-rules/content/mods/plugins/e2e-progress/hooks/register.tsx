import { atom, read, update } from 'claude-code';
import type { EngineInterface, Register, Timer } from 'claude-code';

import type { Progress } from '../types';
import {
  FAIL_LINE,
  HIDE_AFTER_MS,
  REGISTRY,
  doneOf,
  parse,
  parseUnit,
  readHistory,
  SETUP_MAX_MS,
  registryRuns,
  remainingMs,
  rememberRuns,
  setupRuns,
  summary,
  trackProgress,
  worktreeRoots,
} from './progress';
import type { RegistryRun } from './progress';

const PANE = 'e2e-progress';
const HANDOFFS = ['.claude/handoffs', '.agents/handoffs'];
const WORKTREES = '.claude/worktrees';
const TICK_MS = 5000;
const STALE_MS = 15_000;
const MAX_CANDIDATES = 12;
const STALLED_MS = 15 * 60_000;
const ETA_HISTORY = 'eta-history-v1';
const runs = atom({ plugin: 'e2e-progress', key: 'runs' } as const, []);
const pinnedPath = atom({ plugin: 'e2e-progress', key: 'path' } as const, null);

const TEST_DECLARATION = /\btest(\.\w+)?\(/;
const indentOf = (line: string) => line.length - line.trimStart().length;

const titleOf = (rest: string) =>
  (
    rest
      .replace(/\s+@\S+.*$/, '')
      .replace(/\s+\([\d.]+m?s\)$/, '')
      .split(' › ')
      .pop() ?? ''
  ).trim();

const declaresAt = (source: string[], index: number, title: string) => {
  if (!TEST_DECLARATION.test(source[index] ?? '')) return false;
  const head = source.slice(index, index + 3).join('\n');
  return head.includes(title.slice(0, 25)) || head.includes('`');
};

const callsTestFail = (source: string[], index: number) => {
  const declaration = source[index] ?? '';
  if (/\btest\.fail\(/.test(declaration)) return true;
  const indent = indentOf(declaration);
  for (const line of source.slice(index + 1)) {
    if (line.trim() !== '' && indentOf(line) <= indent && !/=>\s*\{\s*$/.test(line)) return false;
    if (/\btest\.fail\(/.test(line)) return true;
  }
  return false;
};

const sourceCache = new Map<string, string[] | null>();

async function sourceOf($: EngineInterface, path: string) {
  if (!sourceCache.has(path))
    sourceCache.set(
      path,
      await $.fs.read(path).then(
        (t) => t.split('\n'),
        () => null,
      ),
    );
  return sourceCache.get(path) ?? null;
}

async function rootsFor($: EngineInterface, logPath: string) {
  const at = Math.max(...HANDOFFS.map((dir) => logPath.indexOf(dir)));
  const own = at > 0 ? logPath.slice(0, at) : '';
  const worktrees = await $.fs.list(WORKTREES).catch(() => []);
  const all = [own, '', ...worktrees.filter((d) => d.kind === 'dir').map((d) => `${WORKTREES}/${d.name}/`)];
  return [...new Set(all)];
}

async function expectedFailures($: EngineInterface, logPath: string, text: string) {
  const expected = new Set<string>();
  const failLines = text.split('\n').filter((line) => FAIL_LINE.test(line));
  if (failLines.length === 0) return expected;
  const roots = await rootsFor($, logPath);
  for (const line of failLines) {
    const [, file = '', lineNo = '0', rest = ''] = line.match(FAIL_LINE) ?? [];
    const index = Number(lineNo) - 1;
    const title = titleOf(rest);
    for (const root of roots) {
      const source = await sourceOf($, `${root}${file}`);
      if (source === null || !declaresAt(source, index, title)) continue;
      if (callsTestFail(source, index)) expected.add(line);
      break;
    }
  }
  return expected;
}

const FAILURES_FILE_LINE = /^\[failure-reporter\] Writing failures to (.+)$/m;

type FailureRecord = { test: string; location: string; error?: string; detail?: string | null };

const recordsOf = (text: string): FailureRecord[] =>
  text.split('\n').flatMap((line) => {
    if (line.trim() === '') return [];
    try {
      const record = JSON.parse(line);
      return typeof record?.test === 'string' && typeof record?.location === 'string' ? [record] : [];
    } catch {
      return [];
    }
  });

const firstErrorLine = (error: string | undefined) =>
  (error ?? '')
    .split('\n')
    .find((line) => line.trim() !== '')
    ?.replace(/^Error:\s*/, '')
    .trim() ?? '';

const failuresOf = (records: FailureRecord[]) => {
  const latest = new Map<string, FailureRecord>();
  for (const record of records) latest.set(`${record.location} › ${record.test}`, record);
  return [...latest].map(([key, record]) => {
    const error = firstErrorLine(record.error);
    const line = error ? `${key} — ${error}` : key;
    return record.detail ? `${line} (${record.detail})` : line;
  });
};

async function withRecords($: EngineInterface, p: Progress, text: string): Promise<Progress> {
  const file = text.match(FAILURES_FILE_LINE)?.[1]?.trim();
  if (!file) return p;
  const records = await $.fs.read(file).then(recordsOf, () => undefined);
  if (records === undefined) return p;
  const failures = failuresOf(records);
  return { ...p, failures, failed: summary(text, 'failed') ?? failures.length };
}

const formatEta = (ms: number | undefined) => {
  if (ms === undefined) return '';
  const minutes = Math.round(ms / 60_000);
  return minutes < 1 ? ' ~<1m left' : ` ~${minutes}m left`;
};

type LogFile = { path: string; mtimeMs: number };

async function logsUnder($: EngineInterface, dir: string, depth: number): Promise<LogFile[]> {
  const entries = await $.fs.list(dir).catch(() => []);
  const files = entries
    .filter((f) => f.kind === 'file' && f.name.endsWith('.log'))
    .map((f) => ({ path: `${dir}/${f.name}`, mtimeMs: f.mtimeMs }));
  if (depth === 0) return files;
  const nested = await Promise.all(
    entries.filter((d) => d.kind === 'dir').map((d) => logsUnder($, `${dir}/${d.name}`, depth - 1)),
  );
  return [...files, ...nested.flat()];
}

async function baseDirs($: EngineInterface) {
  const bases = new Set([await $.session.root()]);
  let dir = await $.session.cwd();
  for (let up = 0; up <= 3 && dir !== ''; up++) {
    bases.add(dir);
    dir = dir.slice(0, dir.lastIndexOf('/'));
  }
  return [...bases];
}

let cachedRoots: { at: number; roots: string[] } | undefined;
const ROOTS_TTL_MS = 30_000;

async function gitWorktrees($: EngineInterface, nowMs: number) {
  if (cachedRoots && nowMs - cachedRoots.at < ROOTS_TTL_MS) return cachedRoots.roots;
  const result = await $.process
    .run(['git', 'worktree', 'list', '--porcelain'], { cwd: await $.session.root() })
    .catch(() => undefined);
  const roots = result?.exitCode === 0 ? worktreeRoots(result.stdout) : [];
  cachedRoots = { at: nowMs, roots };
  return roots;
}

async function handoffDirs($: EngineInterface) {
  const gitRoots = await gitWorktrees($, await $.clock.now());
  const perBase = await Promise.all(
    (await baseDirs($)).map(async (base) => {
      const worktrees = await $.fs.list(`${base}/${WORKTREES}`).catch(() => []);
      return [base, ...worktrees.filter((d) => d.kind === 'dir').map((d) => `${base}/${WORKTREES}/${d.name}`)];
    }),
  );
  const roots = new Set([...perBase.flat(), ...gitRoots]);
  return [...roots].flatMap((root) => HANDOFFS.map((dir) => `${root}/${dir}`));
}

type LogWriter = { pid: string; args: string };

const runsPlaywright = ({ args }: LogWriter) => /\bplaywright\b.*\btest\b/.test(args);
const runsTee = ({ args }: LogWriter) => /^(?:\S*\/)?tee(?:\s|$)/.test(args);

async function logWriters($: EngineInterface): Promise<LogWriter[] | undefined> {
  const result = await $.process.run(['ps', '-eo', 'pid=,args=']).catch(() => undefined);
  if (result?.exitCode !== 0 || result.isStdoutTruncated) return undefined;
  return result.stdout
    .split('\n')
    .flatMap((line) => {
      const [, pid, args] = line.trim().match(/^(\d+)\s+(.*)$/) ?? [];
      return pid && args ? [{ pid, args }] : [];
    })
    .filter((writer) => runsPlaywright(writer) || runsTee(writer));
}

async function playwrightCwds($: EngineInterface, writers: LogWriter[]) {
  const cwds = await Promise.all(
    writers.filter(runsPlaywright).map(({ pid }) =>
      $.fs.stat(`/proc/${pid}/cwd`, { resolve: true }).then(
        (s) => s.realPath,
        () => undefined,
      ),
    ),
  );
  return cwds.filter((cwd) => cwd !== undefined);
}

async function activeLogPaths($: EngineInterface, writers: LogWriter[] | undefined) {
  if (!writers || !(await $.fs.stat('/proc/self/fd').catch(() => undefined))) return undefined;
  const paths = await Promise.all(
    writers.map(async (writer) => {
      const dir = `/proc/${writer.pid}/fd`;
      const fds = runsTee(writer)
        ? (await $.fs.list(dir).catch(() => [])).map(({ name }) => name).filter((name) => /^[1-9]\d*$/.test(name))
        : ['1', '2'];
      return Promise.all(
        fds.map(async (fd) => {
          const stat = await $.fs.stat(`${dir}/${fd}`, { resolve: true }).catch(() => undefined);
          return stat?.kind === 'file' ? stat.realPath : undefined;
        }),
      );
    }),
  );
  return new Set(paths.flat().filter((path) => path !== undefined));
}

const nameOf = (path: string) => (path.split('/').pop() ?? path).replace(/\.log$/, '');

const MAX_LABEL = 40;
const shortLabel = (label: string) => {
  const words = label
    .split(/\s+/)
    .filter((w) => !/^(npx|yarn|node|sh|-c|--)$/.test(w) && !w.includes('='))
    .map((w) => (w.includes('/') ? (w.split('/').pop() ?? w) : w))
    .join(' ');
  return words.length > MAX_LABEL ? `${words.slice(0, MAX_LABEL - 1)}…` : words;
};
const titleOfRun = (p: Progress) =>
  `${p.machine ? `${p.machine} ` : ''}${p.label ? shortLabel(p.label) : nameOf(p.path)}`;

type RegistryProgressInput = {
  run: RegistryRun;
  previous: Progress | undefined;
  projectRoot: string;
  repository: string;
};

async function progressOfRegistryRun(
  $: EngineInterface,
  { run: { entry, mtimeMs }, previous, projectRoot, repository }: RegistryProgressInput,
): Promise<Progress> {
  const isEnded = entry.endedAt !== undefined;
  const tag = { machine: entry.machine, label: entry.label };
  if (previous?.mtimeMs === mtimeMs && previous.isDone === isEnded && (previous.kind === 'unit' || previous.timing))
    return { ...previous, ...tag };
  const text = mtimeMs === 0 ? '' : await $.fs.read(entry.log).catch(() => '');
  if (isRunLog(text)) {
    sourceCache.clear();
    const parsed = parse(entry.log, text, await expectedFailures($, entry.log, text), mtimeMs);
    const progress = await withRecords($, parsed, text);
    const suite = [repository, entry.cwd?.slice(projectRoot.length) ?? '', entry.machine, entry.command ?? entry.label];
    return trackProgress({ ...progress, isDone: parsed.isDone || isEnded, ...tag }, previous, suite);
  }
  const unit = parseUnit(entry.log, text, mtimeMs, isEnded);
  return {
    ...unit,
    mtimeMs: isEnded ? (entry.endedAt ?? mtimeMs) : mtimeMs,
    ...tag,
  };
}

const isRunLog = (text: string) => /^Running \d+ tests?/m.test(text);

const notRunLogs = new Map<string, number>();

async function candidateLogs($: EngineInterface) {
  const perDir = await Promise.all((await handoffDirs($)).map((dir) => logsUnder($, dir, 2)));
  const unique = new Map(perDir.flat().map((log) => [log.path, log]));
  return [...unique.values()].sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, MAX_CANDIDATES);
}

async function newestLog($: EngineInterface) {
  for (const log of await candidateLogs($)) {
    if (isRunLog(await $.fs.read(log.path).catch(() => ''))) return log;
  }
  return undefined;
}

async function pinnedLog($: EngineInterface): Promise<LogFile | undefined> {
  const pinned = await read($, pinnedPath);
  if (pinned === null) return undefined;
  const stat = await $.fs.stat(pinned).catch(() => undefined);
  const newest = await newestLog($);
  if (newest !== undefined && newest.path !== pinned && (stat === undefined || newest.mtimeMs > stat.mtimeMs)) {
    await update($, pinnedPath, () => null);
    return undefined;
  }
  return stat === undefined ? undefined : { path: pinned, mtimeMs: stat.mtimeMs };
}

let isHidden = false;
let timer: Timer | undefined;
let lastTickMs = 0;
let isTicking = false;
let shownStatus: string | undefined | null = null;

function setStatus($: EngineInterface, text: string | undefined) {
  if (text === shownStatus) return;
  shownStatus = text;
  $.ui.status(text);
}

const unitStatusOf = (p: Progress) =>
  `${titleOfRun(p)} ${p.isDone ? 'done' : p.passed + p.failed === 0 ? 'running' : `${p.passed + p.failed}${p.total ? `/${p.total}` : ''}`} ✓${p.passed} ✘${p.failed}`;

const statusOf = (p: Progress) =>
  p.kind === 'unit'
    ? unitStatusOf(p)
    : p.isSetup
      ? `${titleOfRun(p)} setup`
      : `${titleOfRun(p)} w${p.workers} ${p.isDone ? `done ${p.duration ?? ''}`.trim() : `${doneOf(p)}/${p.total}`} ✓${p.passed} ✘${p.failed}` +
        `${p.flaky ? ` ~${p.flaky}` : ''}${p.skipped ? ` -${p.skipped}` : ''}${p.didNotRun ? ` ⊘${p.didNotRun}` : ''}${formatEta(p.etaMs)}`;

const handoffSuite = (path: string, roots: string[]) => {
  for (const dir of HANDOFFS) {
    const at = path.lastIndexOf(`/${dir}/`);
    if (at === -1) continue;
    const root = path.slice(0, at);
    return [roots.includes(root) ? (roots[0] ?? root) : root, nameOf(path)];
  }
  return [path];
};

async function tick($: EngineInterface) {
  const nowMs = await $.clock.now();
  const pinned = await pinnedLog($);
  const logs = pinned ? [pinned] : await candidateLogs($);
  const last = new Map((await read($, runs)).map((p) => [p.path, p]));
  const roots = await gitWorktrees($, nowMs);
  const writers = logs.length > 0 ? await logWriters($) : undefined;
  const activePaths = await activeLogPaths($, writers);
  const isLive = async (log: LogFile) => {
    if (activePaths === undefined) return nowMs - log.mtimeMs <= STALLED_MS;
    if (activePaths.has(log.path)) return true;
    if (activePaths.size === 0) return false;
    const stat = await $.fs.stat(log.path, { resolve: true }).catch(() => undefined);
    return stat?.realPath !== undefined && activePaths.has(stat.realPath);
  };
  const visible: Progress[] = [];
  const setupCandidates: LogFile[] = [];
  for (const log of logs) {
    const age = nowMs - log.mtimeMs;
    const live = await isLive(log);
    if (!live && age > HIDE_AFTER_MS) continue;
    const previous = last.get(log.path);
    if (previous?.mtimeMs === log.mtimeMs && (previous.timing || previous.isDone)) {
      if (!previous.isAborted && (previous.isDone ? age <= HIDE_AFTER_MS : live)) visible.push(previous);
      continue;
    }
    const text = notRunLogs.get(log.path) === log.mtimeMs ? '' : await $.fs.read(log.path).catch(() => '');
    if (!isRunLog(text)) {
      notRunLogs.set(log.path, log.mtimeMs);
      if (live && age <= SETUP_MAX_MS) setupCandidates.push(log);
      continue;
    }
    sourceCache.clear();
    const parsed = parse(log.path, text, await expectedFailures($, log.path, text), log.mtimeMs);
    if (!parsed.isAborted && (parsed.isDone ? age <= HIDE_AFTER_MS : live)) {
      const progress = await withRecords($, parsed, text);
      visible.push(trackProgress(progress, previous, handoffSuite(log.path, roots)));
    }
  }
  if (setupCandidates.length > 0) {
    const shown = setupRuns(setupCandidates, roots, await playwrightCwds($, writers ?? []), nowMs);
    visible.push(...shown);
  }
  if (!pinned) {
    const [root, sessionId] = await Promise.all([$.session.root(), $.session.id()]);
    const stat = await $.fs.stat(root, { resolve: true }).catch(() => undefined);
    const projectRoot = stat?.realPath ?? root;
    const known = new Set(visible.map((p) => p.path));
    for (const run of await registryRuns(
      {
        list: (path) => $.fs.list(path),
        read: (path) => $.fs.read(path),
        stat: (path) => $.fs.stat(path),
      },
      { nowMs, projectRoot, sessionId },
    )) {
      if (known.has(run.entry.log)) continue;
      const progress = await progressOfRegistryRun($, {
        run,
        previous: last.get(run.entry.log),
        projectRoot,
        repository: roots[0] ?? projectRoot,
      });
      if (!progress.isAborted && (!progress.isDone || nowMs - progress.mtimeMs <= HIDE_AFTER_MS)) {
        visible.push(progress);
      }
    }
  }
  visible.sort((a, b) => a.path.localeCompare(b.path));
  const history = visible.some((p) => p.timing)
    ? await $.store.get(ETA_HISTORY).then(readHistory, () => undefined)
    : undefined;
  if (history) {
    const updated = rememberRuns(history, visible);
    if (updated !== history) await $.store.set(ETA_HISTORY, updated).catch(() => undefined);
  }
  const shown = visible.map((p) => ({ ...p, etaMs: remainingMs(p, nowMs, history ?? []) }));
  await update($, runs, () => shown);

  if (shown.length === 0) {
    setStatus($, undefined);
    if (!isHidden) {
      isHidden = true;
      await $.ui.close({ id: PANE }).catch(() => undefined);
    }
    return;
  }

  isHidden = false;
  setStatus($, `runs ${shown.map(statusOf).join('  │  ')}`);
}

async function run($: EngineInterface) {
  if (isTicking) return;
  isTicking = true;
  try {
    lastTickMs = await $.clock.now();
    await tick($);
  } catch (error) {
    setStatus($, `e2e-progress failed: ${String(error)}`);
  } finally {
    isTicking = false;
  }
}

function start($: EngineInterface) {
  timer?.cancel();
  timer = $.clock.every(TICK_MS, () => run($));
}

async function revive($: EngineInterface) {
  if ((await $.clock.now()) - lastTickMs < STALE_MS) return;
  start($);
  await run($);
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'e2e',
      description:
        'Show e2e run progress. Optional arg: a log path to pin; "auto" removes the pin; "off" clears the status',
    });
    start($);
    return next(e);
  });

  on('prompt.submit', async ($, e, next) => {
    await revive($);
    return next(e);
  });

  on('tool.call', async ($, e, next) => {
    await revive($);
    return next(e);
  });

  on('turn.complete', async ($, e, next) => {
    await revive($);
    return next(e);
  });

  on('command.run', { command: 'e2e' }, async ($, e) => {
    const arg = e.args.trim();
    if (arg === 'off') {
      setStatus($, undefined);
      return { text: 'e2e status cleared until the log changes.' };
    }
    if (arg === 'auto') {
      await update($, pinnedPath, () => null);
      start($);
      await run($);
      return { text: `Pin removed. Watching the newest logs under ${HANDOFFS.join(' and ')}.` };
    }
    if (arg !== '') await update($, pinnedPath, () => arg);
    start($);
    await $.ui.open({ id: PANE, title: 'E2E progress' });
    return { text: arg ? `Watching ${arg}.` : 'E2E progress pane opened.' };
  });

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e);
    const shown = await read($, runs);
    if (shown.length === 0)
      return (
        <Text dimColor>
          No active run in {REGISTRY} and no run log under {HANDOFFS.join(' or ')}, also in {WORKTREES}/*.
        </Text>
      );

    const room = Math.max(1, Math.floor(((e.viewport?.rows ?? 24) - 6 * shown.length) / shown.length));
    return (
      <Box flexDirection="column">
        {shown.map((p) => {
          const done = doneOf(p);
          return (
            <Box flexDirection="column" marginBottom={1}>
              <Text bold>
                {titleOfRun(p)} <Text dimColor>· {p.kind === 'unit' ? 'unit' : `${p.workers} workers`}</Text>
              </Text>
              <Text dimColor wrap="truncate-start">
                {p.path}
              </Text>
              <Text>
                {p.isDone ? `finished in ${p.duration ?? '?'}` : p.total > 0 ? `${done} / ${p.total}` : `${done} done`}
                {p.total > 0 && !p.isDone ? ` (${Math.round((done / p.total) * 100)}%)` : ''}
                {formatEta(p.etaMs)}
              </Text>
              <Text>
                <Text color="green">✓ {p.passed}</Text> <Text color="red">✘ {p.failed}</Text>{' '}
                <Text dimColor>- {p.skipped} skipped</Text>
                {p.didNotRun > 0 ? <Text color="yellow"> ⊘ {p.didNotRun} did not run</Text> : ''}
                {p.flaky > 0 ? <Text color="yellow"> ~ {p.flaky} flaky</Text> : ''}
              </Text>
              {p.expected > 0 && <Text dimColor>{p.expected} expected failures (test.fail) counted as passed</Text>}
              {p.failures.slice(-room).map((f) => (
                <Text color="red" wrap="truncate-end">
                  ✘ {f}
                </Text>
              ))}
            </Box>
          );
        })}
      </Box>
    );
  });
};
