/** The turns sent to one agent that are still open, oldest first; a quiet turn is a silent fix whose reply stays out of the chat, a `'repair'` turn shows its reply only when it wrote a file. */
export function quietTurnsOf() {
  const open = [];

  return {
    sent: (quiet) => open.push(quiet),
    ended: () => void open.shift(),
    get open() {
      return open.length;
    },
    get quiet() {
      return !!open[0];
    },
    get repair() {
      return open[0] === 'repair';
    },
  };
}

const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);

/** Collects what a repair turn did: `see` each event, then `take` the reply `{ id, text }` if a file write succeeded, else null. */
export function repairReplyOf() {
  const tools = new Map();
  let wrote = false;
  let reply = null;

  return {
    see: (event) => {
      if (event.type === 'tool') tools.set(event.id, event.name);
      else if (event.type === 'tool-result') wrote ||= !event.error && WRITE_TOOLS.has(tools.get(event.id));
      else if (event.type === 'text') reply = { id: event.id, text: event.text };
    },
    take: () => (wrote && reply?.text?.trim() ? reply : null),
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
