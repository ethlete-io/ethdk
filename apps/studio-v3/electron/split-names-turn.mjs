import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { agentOf } from './agent-process.mjs';
import { bausteineOf } from './split-rename.mjs';
import { finishedSplitOf } from './split-start-page.mjs';

const NAMES_TURN_TIMEOUT_MS = 60_000;

const parsed = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const isAnswer = (value) =>
  Boolean(value) &&
  !Array.isArray(value) &&
  ((value.names && typeof value.names === 'object') || Array.isArray(value.same));

/** A turn-by-turn session over one spawned agent: `spawn(onEvent)` starts it and returns `{ send(text), stop() }`; `send` resolves at the turn's end and rejects on a failed turn, the agent's exit or after `timeoutMs`. */
export function liftSessionOf(spawn, { timeoutMs }) {
  let waiting = null;
  let gone = null;
  const settle = (error) => {
    const current = waiting;
    waiting = null;
    if (!current) return;
    clearTimeout(current.timer);
    if (error) current.reject(new Error(error));
    else current.resolve();
  };
  const agent = spawn((event) => {
    if (event.type === 'turn-end') settle(event.error ?? null);
    if (event.type === 'exit') {
      gone = event.error ?? 'Der Agent wurde beendet.';
      settle(gone);
    }
  });

  return {
    send: (text) =>
      new Promise((resolve, reject) => {
        if (gone) return reject(new Error(gone));
        const timer = setTimeout(() => settle('keine Antwort in der Zeit'), timeoutMs);
        waiting = { resolve, reject, timer };
        agent.send(text);
      }),
    stop: () => {
      settle('abgebrochen');
      agent.stop();
    },
  };
}

/** The end of the JSON object that opens at `from`, or -1 when it never closes. */
const objectEndOf = (text, from) => {
  let depth = 0;
  let isString = false;
  for (let at = from; at < text.length; at++) {
    const char = text[at];
    if (isString) {
      if (char === '\\') at++;
      else if (char === '"') isString = false;
    } else if (char === '"') isString = true;
    else if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return at + 1;
  }

  return -1;
};

/** The last `{ names, same }` in what an agent wrote, also with words or a code fence around it; null when there is none. */
export function namesAnswerIn(text) {
  let answer = null;
  for (let from = text.indexOf('{'); from !== -1; from = text.indexOf('{', from)) {
    const end = objectEndOf(text, from);
    const value = end === -1 ? null : parsed(text.slice(from, end));
    if (isAnswer(value)) answer = value;
    from = value ? end : from + 1;
  }

  return answer;
}

/** `answer` with the whole key where the agent wrote a block of `split` without its kind (`<id>` for `components/<id>`); an id of two blocks stays as it is. */
const keyedAnswerOf = (split, answer) => {
  const ids = new Map();
  for (const { key, id } of bausteineOf(split.plain.files)) ids.set(id, ids.has(id) ? null : key);
  const keyOf = (key) => {
    if (typeof key !== 'string') return key;
    const [id] = key.split('.');

    return ids.get(id) ? `${ids.get(id)}${key.slice(id.length)}` : key;
  };
  const { names, same } = answer;

  return {
    ...answer,
    ...(names && typeof names === 'object' && !Array.isArray(names)
      ? { names: Object.fromEntries(Object.entries(names).map(([key, name]) => [keyOf(key), name])) }
      : {}),
    ...(Array.isArray(same)
      ? { same: same.map((entry) => (Array.isArray(entry) ? entry.map(keyOf) : keyOf(entry))) }
      : {}),
  };
};

/** Starts the agent of `settings` for one names turn: a fresh session without tools. */
export const namesAgentOf =
  (settings) =>
  ({ cwd, onEvent }) =>
    agentOf({ cwd, settings, sessionId: randomUUID(), resume: false, step: 'names', tools: '', onEvent });

/**
 * Asks an agent for the names of `split` (see `splitOf`), in an empty folder and beside every chat. `spawn({ cwd, onEvent })`
 * starts it (see `namesAgentOf`). `done` never rejects: `{ answer, finished, reason, turnMs }`, `finished` as
 * `finishedSplitOf` returns it, or null with the `reason` for the log. `stop()` ends the turn without an answer.
 */
export function namesTurnOf(split, { spawn, timeoutMs = NAMES_TURN_TIMEOUT_MS }) {
  let session = null;
  let isStopped = false;
  const ask = async () => {
    if (!split.prompt) throw new Error('nothing to name');
    const cwd = await mkdtemp(join(tmpdir(), 'studio-names-'));
    try {
      if (isStopped) throw new Error('stopped');
      const texts = new Map();
      session = liftSessionOf(
        (onEvent) =>
          spawn({
            cwd,
            onEvent: (event) => {
              if (event.type === 'text') texts.set(event.id, event.text);
              onEvent(event);
            },
          }),
        { timeoutMs },
      );
      await session.send(split.prompt);
      const given = namesAnswerIn([...texts.values()].join('\n\n'));
      if (!given) throw new Error('no JSON in the answer');
      const answer = keyedAnswerOf(split, given);

      return { answer, finished: finishedSplitOf(split, answer), reason: null };
    } finally {
      session?.stop();
      await rm(cwd, { recursive: true, force: true }).catch(() => undefined);
    }
  };
  const from = performance.now();
  const done = ask()
    .catch((error) => ({ answer: null, finished: null, reason: error.message }))
    .then((result) => ({ ...result, turnMs: Math.round(performance.now() - from) }));

  return {
    done,
    stop: () => {
      isStopped = true;
      session?.stop();
    },
  };
}
