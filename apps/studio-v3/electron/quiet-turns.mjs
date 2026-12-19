import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/** The turns sent to one agent that are still open, oldest first; a quiet turn is a silent fix whose reply stays out of the chat, a `'repair'` turn shows its reply only when it wrote a file. A repair turn gets the `snapshot()` baseline when it starts running: at once if no turn is open, else when the turn before it ends. */
export function quietTurnsOf() {
  const open = [];

  return {
    sent: (quiet, snapshot) => open.push({ quiet, base: quiet === 'repair' && !open.length ? snapshot() : null }),
    ended: (snapshot) => {
      open.shift();
      if (open[0]?.quiet === 'repair' && !open[0].base) open[0].base = snapshot();
    },
    get open() {
      return open.length;
    },
    get quiet() {
      return !!open[0]?.quiet;
    },
    get repair() {
      return open[0]?.quiet === 'repair';
    },
    get base() {
      return open[0]?.base ?? null;
    },
  };
}

const STUDIO_WRITTEN = [
  /^config\.json$/u,
  /\.tmp$/u,
  /^[^/]+\/start\/(?:chat|agent-sessions|answers|adopted|direction)\.json$/u,
  /^[^/]+\/start\/questions\.settled$/u,
  /^[^/]+\/comments\//u,
  /^[^/]+\/pages\/[^/]+\/changes\.json$/u,
];

/** Whether Studio itself writes the file at `relative` (a path under the design root): it never counts as a change of the agent. */
export const studioWritesOf = (relative) => STUDIO_WRITTEN.some((pattern) => pattern.test(relative));

/** The content hash of every file under `dir` the agent may write, keyed by path: compare two of them with `treeChanged`. */
export function treeStateOf(dir) {
  const state = new Map();
  const walk = (folder) => {
    let entries;
    try {
      entries = readdirSync(folder, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile() && !studioWritesOf(relative(dir, path).split(sep).join('/'))) {
        try {
          state.set(path, createHash('sha256').update(readFileSync(path)).digest('hex'));
        } catch {
          state.delete(path);
        }
      }
    }
  };
  walk(dir);

  return state;
}

/** Whether a file was added, removed or rewritten between two `treeStateOf` states. */
export const treeChanged = (before, after) =>
  before.size !== after.size || [...after].some(([path, hash]) => before.get(path) !== hash);

/** Collects the reply of a repair turn: `see` each event, then `take` the reply `{ id, text }` if `changed` (a project file differs after the turn, whatever tool wrote it), else null. */
export function repairReplyOf() {
  let reply = null;

  return {
    see: (event) => {
      if (event.type === 'text') reply = { id: event.id, text: event.text };
    },
    take: (changed) => (changed && reply?.text?.trim() ? reply : null),
  };
}

/** Whether the agent's reply to an adopt only repeats the event line: a part or a section adopt. */
export const adoptReplyRepeatsEventOf = ({ partId, section }) => !!partId || !!section;

/** What a send does with the running agent session: `reuse` it, `replace` it with the session of `step`, or `skip` a send that is bound to `only` once that session is no longer the running one on its step. */
export const sessionReuseOf = ({ running, step, only }) => {
  if (only && (running !== only || only.step !== step)) return 'skip';

  return running?.step === step ? 'reuse' : 'replace';
};

export const MAX_REFUSAL_ASKS = 3;

/** Tracks the files Studio refused: each goes back to the agent for `max` steps, then `giveUp` lists it once; one that disappears starts over. */
export function refusalTrackerOf(max = MAX_REFUSAL_ASKS) {
  const asked = new Map();
  const gaveUp = new Set();

  return {
    step: (errors) => {
      for (const error of [...asked.keys()]) {
        if (errors.includes(error)) continue;
        asked.delete(error);
        gaveUp.delete(error);
      }
      const ask = [];
      const giveUp = [];
      for (const error of errors) {
        const count = asked.get(error) ?? 0;
        if (count < max) {
          asked.set(error, count + 1);
          ask.push(error);
        } else if (!gaveUp.has(error)) {
          gaveUp.add(error);
          giveUp.push(error);
        }
      }

      return { ask, giveUp };
    },
  };
}
