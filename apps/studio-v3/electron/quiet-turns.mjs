/** The turns sent to one agent that are still open, oldest first; a quiet turn is a silent fix whose reply stays out of the chat. */
export function quietTurnsOf() {
  const open = [];

  return {
    sent: (quiet) => open.push(quiet),
    ended: () => void open.shift(),
    get quiet() {
      return open[0] === true;
    },
  };
}

/** Whether the agent's reply to an adopt only repeats the event line: a part adopt, or a section adopt after which the page walk has no next section. */
export const adoptReplyRepeatsEventOf = ({ partId, section, walk }) =>
  !!partId || (!!section && !!walk && walk.current === null);

/** What a send does with the running agent session: `reuse` it, `replace` it with the session of `step`, or `skip` a send that is bound to `only` once that session is no longer the running one on its step. */
export const sessionReuseOf = ({ running, step, only }) => {
  if (only && (running !== only || only.step !== step)) return 'skip';

  return running?.step === step ? 'reuse' : 'replace';
};
