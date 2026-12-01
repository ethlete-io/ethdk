export type TraceLine = { kind: 'command' | 'files' | 'message' | 'error'; text: string };

export type Trace = {
  thread: string;
  commands: number;
  lastCommand: string;
  files: string[];
  lastMessage: string;
  lines: TraceLine[];
  errors: string[];
  outputTokens: number | null;
  isCompleted: boolean;
  isFailed: boolean;
};

export type TraceReader = { trace: Trace; rest: string };

export type RunIndex = {
  pid: number;
  session: string;
  cwd: string;
  model: string;
  effort: string;
  sandbox: string;
  prompt: string;
  startedAt: number;
  log: string;
  endedAt?: number;
  exitCode?: number | null;
  failed?: boolean;
  error?: string;
};

export type AgentRunState = 'running' | 'done' | 'failed';

export type AgentRun = {
  id: string;
  log: string;
  session: string;
  cwd: string;
  label: string;
  prompt: string;
  startedAt: number;
  endedAt: number | null;
  state: AgentRunState;
  error: string;
  progress: string;
  trace: TraceLine[];
};

const KEEP_LINES = 40;
const SHELL_WRAPPER = /^\S*\/(?:ba|z)?sh -l?c (["'])([\s\S]*)\1$/;

const clip = (text: string, max: number) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

export const commandOf = (command: string) => {
  const inner = SHELL_WRAPPER.exec(command.trim())?.[2] ?? command;
  return clip(inner.replace(/\\"/g, '"'), 160);
};

export const emptyTrace = (): Trace => ({
  thread: '',
  commands: 0,
  lastCommand: '',
  files: [],
  lastMessage: '',
  lines: [],
  errors: [],
  outputTokens: null,
  isCompleted: false,
  isFailed: false,
});

type Item = { type?: string; command?: string; text?: string; message?: string; changes?: unknown };
type TraceEvent = {
  type?: string;
  thread_id?: string;
  item?: Item;
  usage?: { output_tokens?: number };
  error?: { message?: string };
  message?: string;
};

function addLine(trace: Trace, line: TraceLine): Trace {
  return { ...trace, lines: [...trace.lines, line].slice(-KEEP_LINES) };
}

function applyItem(trace: Trace, item: Item, isStarted: boolean): Trace {
  if (item.type === 'command_execution') {
    const command = commandOf(String(item.command ?? ''));
    if (isStarted) return { ...trace, lastCommand: command };
    return addLine(
      { ...trace, commands: trace.commands + 1, lastCommand: command },
      { kind: 'command', text: command },
    );
  }
  if (isStarted) return trace;
  if (item.type === 'agent_message' && item.text) {
    return addLine({ ...trace, lastMessage: clip(item.text, 400) }, { kind: 'message', text: clip(item.text, 400) });
  }
  if (item.type === 'file_change' && Array.isArray(item.changes)) {
    const paths = item.changes.map((change: { path?: string }) => String(change?.path ?? '')).filter(Boolean);
    const files = [...trace.files.filter((file) => !paths.includes(file)), ...paths];
    return addLine({ ...trace, files }, { kind: 'files', text: paths.join(', ') });
  }
  if (item.type === 'error') {
    const message = clip(item.message ?? 'unknown error', 300);
    return addLine({ ...trace, errors: [...trace.errors, message] }, { kind: 'error', text: message });
  }
  return trace;
}

function applyEvent(trace: Trace, event: TraceEvent): Trace {
  switch (event.type) {
    case 'thread.started':
      return { ...trace, thread: event.thread_id ?? '' };
    case 'item.started':
      return event.item ? applyItem(trace, event.item, true) : trace;
    case 'item.completed':
      return event.item ? applyItem(trace, event.item, false) : trace;
    case 'turn.completed':
      return { ...trace, isCompleted: true, outputTokens: event.usage?.output_tokens ?? null };
    case 'turn.failed': {
      const message = clip(event.error?.message ?? 'the turn failed', 300);
      return addLine(
        { ...trace, isFailed: true, errors: [...trace.errors, message] },
        { kind: 'error', text: message },
      );
    }
    case 'error':
      return addLine(trace, { kind: 'error', text: clip(event.message ?? 'unknown error', 300) });
    default:
      return trace;
  }
}

export function feedTrace(reader: TraceReader, chunk: string): TraceReader {
  const lines = `${reader.rest}${chunk}`.split('\n');
  const rest = lines.pop() ?? '';
  let trace = reader.trace;
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      trace = applyEvent(trace, JSON.parse(line) as TraceEvent);
    } catch {
      continue;
    }
  }
  return { trace, rest };
}

export const parseTrace = (text: string) => feedTrace({ trace: emptyTrace(), rest: '' }, `${text}\n`).trace;

export function parseRunIndex(text: string): RunIndex | null {
  try {
    const value = JSON.parse(text) as Partial<RunIndex>;
    if (typeof value.startedAt !== 'number' || typeof value.log !== 'string') return null;
    return {
      pid: Number(value.pid) || 0,
      session: String(value.session ?? ''),
      cwd: String(value.cwd ?? ''),
      model: String(value.model ?? ''),
      effort: String(value.effort ?? ''),
      sandbox: String(value.sandbox ?? ''),
      prompt: String(value.prompt ?? ''),
      startedAt: value.startedAt,
      log: value.log,
      endedAt: typeof value.endedAt === 'number' ? value.endedAt : undefined,
      exitCode: value.exitCode ?? null,
      failed: value.failed === true,
      error: String(value.error ?? ''),
    };
  } catch {
    return null;
  }
}

export function stampTime(stamp: string) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/.exec(stamp);
  return match ? Date.parse(`${match[1]}T${match[2]}:${match[3]}:${match[4]}.${match[5]}Z`) : NaN;
}

export function progressOf(trace: Trace) {
  const parts = [`${trace.commands} cmd`];
  if (trace.files.length > 0) parts.push(`${trace.files.length} files changed`);
  const latest = trace.lines[trace.lines.length - 1];
  if (latest?.kind === 'message') parts.push(`“${clip(latest.text, 100)}”`);
  else if (trace.lastCommand) parts.push(`$ ${clip(trace.lastCommand, 100)}`);
  return parts.join(' · ');
}

/** `isAlive` is `null` when the wrapper's liveness is unknown. */
export function agentRunOf({
  id,
  log,
  index,
  trace,
  logChangedAt,
  isAlive,
  now,
}: {
  id: string;
  log: string;
  index: RunIndex | null;
  trace: Trace;
  logChangedAt: number;
  isAlive: boolean | null;
  now: number;
}): AgentRun {
  const ended = index?.endedAt ?? null;
  const lost = ended === null && (index ? isAlive === false : now - logChangedAt > 10 * 60_000);
  const state: AgentRunState =
    ended !== null
      ? index?.failed || trace.isFailed
        ? 'failed'
        : 'done'
      : trace.isFailed || lost
        ? 'failed'
        : !index && trace.isCompleted
          ? 'done'
          : 'running';
  const error =
    state !== 'failed'
      ? ''
      : index?.error ||
        trace.errors[trace.errors.length - 1] ||
        (lost ? 'the wrapper stopped without an end mark' : 'failed');
  const label = index
    ? [index.model, index.effort, index.sandbox === 'workspace-write' ? 'write' : ''].filter(Boolean).join(' ')
    : 'codex';
  return {
    id,
    log,
    session: index?.session ?? '',
    cwd: index?.cwd ?? '',
    label,
    prompt: index?.prompt ?? '',
    startedAt: index?.startedAt ?? stampTime(id),
    endedAt: ended ?? (state === 'running' ? null : logChangedAt),
    state,
    error,
    progress: progressOf(trace),
    trace: trace.lines,
  };
}

export function shortIdOf(id: string) {
  const at = stampTime(id);
  if (Number.isNaN(at)) return id.slice(11, 19).replace(/-/g, ':');
  const date = new Date(at);
  return [date.getHours(), date.getMinutes(), date.getSeconds()].map((part) => String(part).padStart(2, '0')).join(':');
}

export const isRunNamed = (run: { id: string }, name: string) =>
  run.id === name || shortIdOf(run.id) === name.replace(/-/g, ':');

export function durationOf(run: { startedAt: number; endedAt: number | null }, now: number) {
  const seconds = Math.max(0, Math.floor(((run.endedAt ?? now) - run.startedAt) / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes}m${String(seconds % 60).padStart(2, '0')}s` : `${seconds}s`;
}

export function statusOf(runs: AgentRun[], session: string, now: number) {
  const running = runs.filter((run) => run.state === 'running' && run.session === session);
  if (running.length === 0) return undefined;
  const oldest = Math.min(...running.map((run) => run.startedAt));
  return `Codex: ${running.length} running, ${Math.max(0, Math.floor((now - oldest) / 60_000))}m`;
}

export function finishNotices(previous: AgentRun[], next: AgentRun[], session: string, now: number) {
  const wasRunning = new Set(previous.filter((run) => run.state === 'running').map((run) => run.id));
  return next
    .filter((run) => run.state !== 'running' && wasRunning.has(run.id) && run.session === session)
    .map((run) =>
      run.state === 'failed'
        ? `Codex run failed after ${durationOf(run, now)}: ${clip(run.error, 120)}`
        : `Codex run done in ${durationOf(run, now)}: ${clip(run.prompt || run.progress, 80)}`,
    );
}

export const isCodexAgentCommand = (command: unknown) =>
  typeof command === 'string' && /codex-agent\.mjs\b/.test(command) && !/(?:^|\s)(?:-h|--help)\b/.test(command);

export function claimRuns(
  waiting: { toolUseId: string; at: number }[],
  claimed: Record<string, string>,
  runs: AgentRun[],
  session: string,
) {
  const taken = new Set(Object.values(claimed));
  const next = { ...claimed };
  const free = runs
    .filter((run) => run.session === session && !taken.has(run.id))
    .sort((a, b) => a.startedAt - b.startedAt);
  const still: typeof waiting = [];
  for (const call of [...waiting].sort((a, b) => a.at - b.at)) {
    const index = free.findIndex((run) => run.startedAt >= call.at - 5_000 && run.startedAt <= call.at + 120_000);
    const run = free[index];
    if (!run) {
      still.push(call);
      continue;
    }
    next[call.toolUseId] = run.id;
    free.splice(index, 1);
  }
  return { claimed: next, waiting: still };
}
