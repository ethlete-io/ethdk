import { atom, read, update } from 'claude-code';
import type { EngineInterface, Register, Timer } from 'claude-code';

import {
  agentRunOf,
  claimRuns,
  durationOf as agentDurationOf,
  finishNotices,
  isCodexAgentCommand,
  isRunNamed,
  parseRunIndex,
  parseTrace,
  shortIdOf,
  statusOf,
} from './agent-runs';
import type { AgentRun, Trace } from './agent-runs';
import { discoverRuns, durationOf } from './progress';
import type { CodexRun } from './progress';

const PANE = 'codex-runs';
const POLL_MS = 3000;
const PROCESS_TIMEOUT_MS = 2000;
const KEEP_AGENT_RUNS_MS = 6 * 60 * 60_000;
const MAX_AGENT_RUNS = 20;
const MAX_TRACE_BYTES = 4 * 1024 * 1024;
const runs = atom({ plugin: 'codex-runs', key: 'runs' } as const, []);
const selected = atom({ plugin: 'codex-runs', key: 'selected' } as const, null);
const agentRuns = atom({ plugin: 'codex-runs', key: 'agentRuns' } as const, []);
const toolRuns = atom({ plugin: 'codex-runs', key: 'toolRuns' } as const, {});
const waitingCalls = atom({ plugin: 'codex-runs', key: 'waitingCalls' } as const, []);

let timer: Timer | undefined;
let pending: Promise<void> | undefined;
let shownStatus: string | undefined | null = null;
const traces = new Map<string, { size: number; mtimeMs: number; trace: Trace }>();

async function logDirs($: EngineInterface) {
  const tmp = (await $.env.get('TMPDIR'))?.replace(/\/$/, '');
  return [...new Set([tmp ? `${tmp}/codex-agent` : '', '/tmp/codex-agent'].filter(Boolean))];
}

async function traceOf($: EngineInterface, path: string, size: number, mtimeMs: number) {
  const cached = traces.get(path);
  if (cached && cached.size === size && cached.mtimeMs === mtimeMs) return cached.trace;
  const offset = Math.max(0, size - MAX_TRACE_BYTES);
  const text = await $.fs.read(path, { offset, length: size - offset }).catch(() => '');
  const trace = parseTrace(offset > 0 ? text.slice(text.indexOf('\n') + 1) : text);
  traces.set(path, { size, mtimeMs, trace });
  return trace;
}

async function isAlive($: EngineInterface, pid: number) {
  if (!pid) return null;
  const result = await $.process.run(['kill', '-0', String(pid)], { timeoutMs: PROCESS_TIMEOUT_MS }).catch(() => null);
  return result ? result.exitCode === 0 : null;
}

async function scanAgentRuns($: EngineInterface, now: number) {
  const found: AgentRun[] = [];
  for (const dir of await logDirs($)) {
    const entries = await $.fs.list(dir).catch(() => []);
    const indexes = new Set(entries.filter((entry) => entry.name.endsWith('.run.json')).map((entry) => entry.name));
    for (const entry of entries) {
      if (entry.kind !== 'file' || !entry.name.endsWith('.jsonl')) continue;
      const id = entry.name.slice(0, -'.jsonl'.length);
      const hasIndex = indexes.has(`${id}.run.json`);
      if (!hasIndex && now - entry.mtimeMs > KEEP_AGENT_RUNS_MS) continue;
      const index = hasIndex ? parseRunIndex(await $.fs.read(`${dir}/${id}.run.json`).catch(() => '')) : null;
      if (index?.endedAt && now - index.endedAt > KEEP_AGENT_RUNS_MS) continue;
      const log = `${dir}/${entry.name}`;
      const trace = await traceOf($, log, entry.size, entry.mtimeMs);
      const alive = index && index.endedAt === undefined ? await isAlive($, index.pid) : null;
      found.push(agentRunOf({ id, log, index, trace, logChangedAt: entry.mtimeMs, isAlive: alive, now }));
    }
  }
  return found
    .filter((run) => run.state === 'running' || now - (run.endedAt ?? now) <= KEEP_AGENT_RUNS_MS)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, MAX_AGENT_RUNS);
}

function setStatus($: EngineInterface, text: string | undefined) {
  if (text === shownStatus) return;
  shownStatus = text;
  $.ui.status(text);
}

async function refreshAgentRuns($: EngineInterface, sessionId: string, now: number) {
  const [previous, claimed, waiting] = await Promise.all([
    read($, agentRuns),
    read($, toolRuns),
    read($, waitingCalls),
  ]);
  const next = await scanAgentRuns($, now);
  if (JSON.stringify(next) !== JSON.stringify(previous)) await update($, agentRuns, () => next);
  for (const text of finishNotices(previous, next, sessionId, now)) $.ui.toast(text);
  if (waiting.length > 0) {
    const paired = claimRuns(waiting, claimed, next, sessionId);
    const open = paired.waiting.filter((call) => now - call.at < 60_000);
    await update($, toolRuns, () => paired.claimed);
    await update($, waitingCalls, () => open);
  }
  setStatus($, statusOf(next, sessionId, now));
}

async function refresh($: EngineInterface) {
  const [sessionId, root, now, previous] = await Promise.all([
    $.session.id(),
    $.session.root(),
    $.clock.now(),
    read($, runs),
  ]);
  const checkout = await $.process
    .run(['git', 'rev-parse', '--show-toplevel'], { cwd: root, timeoutMs: PROCESS_TIMEOUT_MS })
    .catch(() => null);
  const next = await discoverRuns({
    tmux: (args) =>
      $.process
        .run(['tmux', ...args], { timeoutMs: PROCESS_TIMEOUT_MS })
        .catch(() => ({ exitCode: null, stdout: '', stderr: '' })),
    scope: { sessionId, root: checkout?.exitCode === 0 ? checkout.stdout.trimEnd() : root },
    previous,
    now,
  });
  if ((await $.session.id()) !== sessionId) return;
  await update($, runs, () => next);
  await refreshAgentRuns($, sessionId, now);
}

function poll($: EngineInterface) {
  pending ??= refresh($)
    .catch(() => undefined)
    .finally(() => {
      pending = undefined;
    });
  return pending;
}

async function runsForSession($: EngineInterface) {
  const [sessionId, shown] = await Promise.all([$.session.id(), read($, runs)]);
  return shown.filter((run) => !run.owner || run.owner === sessionId);
}

function selectedRunId({ id, agents, terminals }: { id: string | null; agents: AgentRun[]; terminals: CodexRun[] }) {
  if (agents.some((run) => run.id === id) || terminals.some((run) => run.id === id)) return id;
  return (agents.find((run) => run.state === 'running') ?? agents[0] ?? terminals[0])?.id ?? null;
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: PANE,
      description: 'List Codex runs. Pass a run name to show its last output lines.',
    });
    timer?.cancel();
    timer = $.clock.every(POLL_MS, () => poll($));
    await poll($);
    return next(e);
  });

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    if (isCodexAgentCommand(e.command)) {
      const at = await $.clock.now();
      await update($, waitingCalls, (calls) => [...calls, { toolUseId: e.tool_use_id, at }]);
    }
    return next(e);
  });

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const input = e.props.input as { command?: unknown } | undefined;
    if (e.props.tool !== 'Bash' || !isCodexAgentCommand(input?.command)) return next(e);
    const [row, claimed, shown, now] = await Promise.all([
      next(e),
      read($, toolRuns),
      read($, agentRuns),
      $.clock.now(),
    ]);
    const run = shown.find((run) => run.id === claimed[e.props.tool_use_id]);
    if (!run) return row;
    const { Box, Text } = $.ui.resolve(e);
    const detail = run.state === 'failed' ? run.error : run.progress;
    return (
      <Box flexDirection="column">
        {row}
        <Text dimColor wrap="truncate-end">
          {`  ⎿ codex ${run.state} · ${agentDurationOf(run, now)} · ${detail} · /codex-runs ${shortIdOf(run.id)}`}
        </Text>
      </Box>
    );
  });

  on('command.run', { command: PANE }, async ($, e) => {
    await poll($);
    const name = e.args.trim();
    const agentRun = name ? (await read($, agentRuns)).find((run) => isRunNamed(run, name)) : undefined;
    const run =
      name && !agentRun
        ? (await runsForSession($)).find((run) => run.name === name || run.name.startsWith(`${name}@`))
        : undefined;
    if (name && !run && !agentRun) return { text: `No visible Codex run named ${name}.` };

    await update($, selected, () => agentRun?.id ?? run?.id ?? null);
    await $.ui.open({ id: PANE, title: 'Codex', focus: true, closeOnEscape: true });
    if (agentRun) return { text: `Showing the trace of the Codex run ${name}.` };
    return { text: run ? `Showing recent output for ${run.name}.` : 'Codex pane opened.' };
  });

  on('ui.key', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if ((e.key !== 'up' && e.key !== 'down') || e.ctrl || e.shift || e.meta) return next(e);

    const [agents, terminals] = await Promise.all([read($, agentRuns), runsForSession($)]);
    const visible = [...agents, ...terminals];
    if (visible.length === 0) return next(e);

    const step = e.key === 'up' ? -1 : 1;
    await update($, selected, (id) => {
      const activeId = selectedRunId({ id, agents, terminals });
      const index = visible.findIndex((run) => run.id === activeId);
      return visible[index + step]?.id ?? activeId;
    });
    return {};
  });

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e);
    const [shown, agents, selectedId, sessionId, now] = await Promise.all([
      runsForSession($),
      read($, agentRuns),
      read($, selected),
      $.session.id(),
      $.clock.now(),
    ]);
    if (shown.length === 0 && agents.length === 0) return <Text dimColor>No Codex runs found.</Text>;

    const activeId = selectedRunId({ id: selectedId, agents, terminals: shown });
    const run = shown.find((run) => run.id === activeId);
    const traced = agents.find((agent) => agent.id === activeId);
    return (
      <Box flexDirection="column">
        {agents.map((agent) => (
          <Text key={agent.id} wrap="truncate-end" bold={agent.id === traced?.id}>
            {`${shortIdOf(agent.id)} ${agent.state} · ${agentDurationOf(agent, now)} · ${agent.label}`}
            {agent.session && agent.session !== sessionId ? ' · other session' : ''}
            {` · ${agent.prompt || agent.progress}`}
          </Text>
        ))}
        {shown.map((run) => (
          <Text key={run.id} wrap="truncate-end" bold={run.id === activeId}>
            {run.name} · {run.state} · {durationOf(run, now)}
          </Text>
        ))}
        {traced && (
          <Box flexDirection="column" marginTop={1}>
            <Text bold wrap="truncate-end">
              {`${shortIdOf(traced.id)} trace · ${traced.progress}`}
            </Text>
            {traced.error && <Text color="red">{traced.error}</Text>}
            {traced.trace.length === 0 && <Text dimColor>No trace yet.</Text>}
            {traced.trace.slice(-20).map((line, index) => (
              <Text key={String(index)} wrap="truncate-end" dimColor={line.kind === 'command'}>
                {line.kind === 'command' ? `$ ${line.text}` : line.kind === 'files' ? `~ ${line.text}` : line.text}
              </Text>
            ))}
            <Text dimColor wrap="truncate-end">
              {traced.log}
            </Text>
          </Box>
        )}
        {run && (
          <Box flexDirection="column" marginTop={1}>
            <Text bold>{run.name} output</Text>
            {run.tail.length === 0 && <Text dimColor>No captured output.</Text>}
            {run.tail.map((line, index) => (
              <Text key={String(index)} wrap="truncate-end">
                {line}
              </Text>
            ))}
          </Box>
        )}
      </Box>
    );
  });
};
