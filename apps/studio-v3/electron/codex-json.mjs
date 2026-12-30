import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFile } from 'node:fs/promises';
import { agentEndErrorOf, agentStartErrorOf } from './agent-end.mjs';
import { agentOutputOf } from './agent-output.mjs';
import { agentLaunchOf, notLoggedInOf } from './agent-settings.mjs';
import { endOf } from './process-end.mjs';
import { lineSplitterOf } from './stream-json.mjs';

const NOT_LOGGED_IN = /not logged in|unauthorized|\b401\b|log in again|sign in again/i;
const UNKNOWN_THREAD = /no rollout found for thread id|thread\/resume failed/i;
const SILENT_ITEMS = ['agent_message', 'error'];

const parsed = (line) => {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
};

const fileToolOf = (change, id) => ({
  type: 'tool',
  id,
  name: change.kind === 'add' ? 'Write' : change.kind === 'update' ? 'Edit' : 'Delete',
  path: typeof change.path === 'string' ? change.path : null,
});

const toolsOf = (item, id) => {
  if (item.type === 'file_change') {
    return (item.changes ?? []).map((change, index) => fileToolOf(change, `${id}:${index}`));
  }
  if (SILENT_ITEMS.includes(item.type)) return [];

  return [
    {
      type: 'tool',
      id,
      name: item.type === 'command_execution' ? 'Bash' : String(item.type),
      path: null,
      ...(item.type === 'web_search' && item.query ? { about: item.query } : {}),
    },
  ];
};

const resultsOf = (item, id) => {
  if (item.type === 'file_change') {
    return (item.changes ?? []).map((_change, index) => ({
      type: 'tool-result',
      id: `${id}:${index}`,
      error: item.status !== 'completed',
    }));
  }
  if (SILENT_ITEMS.includes(item.type)) return [];
  const failed = item.status === 'failed' || (typeof item.exit_code === 'number' && item.exit_code !== 0);

  return [{ type: 'tool-result', id, error: failed }];
};

/** Turns `codex exec --json` lines into the chat events of the Claude parser, plus `thread` with the thread id; `onSaid` gets each text as it comes. Item ids repeat per process, so `prefix` keeps the ids of one process apart from every other. */
export function codexParserOf({
  notLoggedIn = notLoggedInOf({ cli: 'codex' }),
  prefix = randomUUID(),
  now = () => performance.now(),
  onSaid = () => undefined,
} = {}) {
  const started = new Set();
  let turn = 0;
  let failure = null;
  let reply = null;
  let lastCompletedAt = now();

  const idOf = (item) => `${prefix}:${turn}:${item.id}`;
  const turnEndOf = (message) => {
    const isLoggedOut = !!message && NOT_LOGGED_IN.test(message);

    return [
      ...(reply ? [reply] : []),
      { type: 'turn-end', error: isLoggedOut ? notLoggedIn : message, ...(isLoggedOut ? { isLoggedOut } : {}) },
    ];
  };

  return (line) => {
    const entry = parsed(line);
    if (!entry || typeof entry !== 'object') return [];

    if (entry.type === 'thread.started' && typeof entry.thread_id === 'string') {
      return [{ type: 'thread', id: entry.thread_id }];
    }
    if (entry.type === 'turn.started') {
      turn++;
      failure = null;
      reply = null;
      started.clear();
      lastCompletedAt = now();
      return [];
    }
    if (entry.type === 'error') {
      failure = String(entry.message ?? '');
      return [];
    }
    if (entry.type === 'turn.completed') return turnEndOf(null);
    if (entry.type === 'turn.failed') {
      return turnEndOf(String(entry.error?.message ?? failure ?? 'Codex-Fehler'));
    }

    const item = entry.item;
    if (!item || typeof item !== 'object') return [];
    const id = idOf(item);

    if (entry.type === 'item.started' || (entry.type === 'item.updated' && item.type === 'reasoning')) {
      if (started.has(id)) return [];
      started.add(id);
      return item.type === 'reasoning' ? [{ type: 'thinking' }] : toolsOf(item, id);
    }
    if (entry.type !== 'item.completed') return [];
    const completedAt = now();
    const elapsed = completedAt - lastCompletedAt;
    lastCompletedAt = completedAt;
    if (item.type === 'reasoning') {
      return [started.has(id) ? { type: 'thinking-end' } : { type: 'thinking-end', estimatedMs: elapsed }];
    }
    if (item.type === 'agent_message') {
      if (typeof item.text === 'string' && item.text) {
        reply = { type: 'text', id, text: item.text };
        onSaid(reply);
      }

      return [];
    }

    return [...(started.has(id) ? [] : toolsOf(item, id)), ...resultsOf(item, id)];
  };
}

/** The chat error for a Codex process that ended without a terminal event. */
export function codexExitErrorOf({ stderr, code, signal, settings }) {
  const lines = stderr.trim().split('\n').filter(Boolean);
  if (lines.some((line) => NOT_LOGGED_IN.test(line))) return notLoggedInOf(settings);

  return agentEndErrorOf({ settings, code, signal, stderr });
}

const SHARED_ARGS = ['--json', '--skip-git-repo-check', '-c', 'approval_policy="never"'];

/** The `codex` arguments of one turn: a fresh thread rooted at `cwd`, or a resume of `thread`, which keeps its root but not its sandbox. */
export function codexArgsOf({ cwd, thread, launchArgs, images = [] }) {
  // `--image` takes several values: a flag must follow it, or it swallows the thread id and the `-` prompt.
  const attached = images.flatMap((path) => ['--image', path]);
  if (thread) {
    return [
      'exec',
      'resume',
      ...attached,
      ...SHARED_ARGS,
      '-c',
      'sandbox_mode="workspace-write"',
      ...launchArgs,
      thread,
      '-',
    ];
  }

  return ['exec', ...attached, ...SHARED_ARGS, '-C', cwd, '--sandbox', 'workspace-write', ...launchArgs, '-'];
}

/** Runs a Studio chat on Codex: one `codex exec` per send, one at a time, resuming the thread after the first turn; a fresh thread gets `instructions` before the first message. A resume of a thread Codex no longer knows exits with `resumeFailed`. */
export function codexAgentOf({
  cwd,
  onEvent,
  onUnread = () => undefined,
  onChunk,
  threadId = null,
  instructions,
  settings,
  onThread = () => undefined,
  onSaid = () => undefined,
}) {
  const launch = agentLaunchOf(settings);
  const notLoggedIn = notLoggedInOf(settings);
  const log = process.env.STUDIO_V3_AGENT_LOG;
  const queue = [];
  const ends = new Set();
  let thread = threadId;
  let child = null;
  let stopped = false;
  let isStopping = false;
  let reading = null;

  const fail = (error, { resumeFailed = false, isBrokenOff = false, isLoggedOut = false } = {}) => {
    stopped = true;
    queue.length = 0;
    onEvent({
      type: 'exit',
      error,
      ...(resumeFailed ? { resumeFailed } : {}),
      ...(isBrokenOff ? { isBrokenOff } : {}),
      ...(isLoggedOut ? { isLoggedOut } : {}),
    });
  };

  const run = () => {
    if (stopped || child || !queue.length) return;
    const { text, images } = queue.shift();
    const resuming = thread;
    const prompt = thread ? text : `${instructions}\n\n---\n\n${text}`;
    const current = spawn('codex', codexArgsOf({ cwd, thread, launchArgs: launch.args, images }), {
      cwd,
      env: launch.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: true,
    });
    child = current;
    const end = endOf(current);
    ends.add(end);
    current.once('exit', () => void end().then(() => ends.delete(end)));
    const own = agentOutputOf(current.stdout);
    reading = own;
    own.follow();
    const split = lineSplitterOf();
    const parse = codexParserOf({ notLoggedIn, onSaid: (said) => !stopped && onSaid(said) });
    let ended = false;
    let finished = false;
    let output = false;
    let stderr = '';
    const handle = (line) => {
      for (const event of parse(line)) {
        if (isStopping) onUnread(event, own.emptyAt());
        if (stopped) continue;
        if (event.type === 'thread') {
          if (event.id !== thread) onThread(event.id);
          thread = event.id;
          continue;
        }
        if (event.type === 'turn-end') ended = true;
        onEvent(event, own.emptyAt());
      }
    };
    const finish = (error, isBrokenOff = false) => {
      if (finished) return;
      finished = true;
      if (child === current) child = null;
      if (stopped) return;
      const resumeFailed = !!resuming && !ended && UNKNOWN_THREAD.test(stderr);
      if (error)
        fail(error, { resumeFailed, isBrokenOff: isBrokenOff && !resumeFailed, isLoggedOut: error === notLoggedIn });
      else run();
    };

    current.stdout.setEncoding('utf8').on('data', (chunk) => {
      if (stopped && !isStopping) return;
      output = true;
      if (log) void appendFile(log, chunk);
      onChunk?.(chunk);
      for (const line of split(chunk)) handle(line);
    });
    current.stderr.setEncoding('utf8').on('data', (chunk) => {
      stderr = (stderr + chunk).slice(-2000);
    });
    current.stdin.on('error', () => undefined);
    current.stdin.end(prompt);
    current.once('error', (error) => finish(agentStartErrorOf(error, settings)));
    current.once('close', (code, signal) => {
      own.unfollow();
      if (!stopped) for (const line of split('\n')) handle(line);
      finish(
        ended ? null : codexExitErrorOf({ stderr, code, signal, settings }),
        (output || signal !== null) && !NOT_LOGGED_IN.test(stderr),
      );
    });
  };

  return {
    send: (text, { images = [] } = {}) => {
      queue.push({ text, images });
      run();
    },
    stop: async () => {
      isStopping ||= !stopped;
      stopped = true;
      queue.length = 0;
      const isEnded = (await Promise.all([...ends].map((end) => end()))).every(Boolean);
      await reading?.drained();
      isStopping = false;

      return isEnded;
    },
  };
}
