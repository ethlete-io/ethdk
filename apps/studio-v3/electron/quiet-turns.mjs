/** The turns sent to one agent that are still open, oldest first; a quiet turn is a silent fix whose reply stays out of the chat. */
export function quietTurnsOf() {
  const open = [];

  return {
    sent: (quiet) => open.push(!!quiet),
    ended: () => open.shift(),
    get open() {
      return open.length;
    },
    get quiet() {
      return !!open[0];
    },
  };
}

/** Whether the agent's reply to an adopt only repeats the event line: a part or a section adopt. */
export const adoptReplyRepeatsEventOf = ({ partId, section }) => !!partId || !!section;

/** What a send does with the running agent session: `reuse` it, `replace` it with the session of `step`, or `skip` a send that is bound to `only` once that session is no longer the running one on its step. */
export const sessionReuseOf = ({ running, step, only }) => {
  if (only && (running !== only || only.step !== step)) return 'skip';

  return running?.step === step ? 'reuse' : 'replace';
};
