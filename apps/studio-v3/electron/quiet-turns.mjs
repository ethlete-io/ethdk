/** The turns sent to one agent that are still open, oldest first; a quiet turn is a silent fix whose reply stays out of the chat. */
export function quietTurnsOf() {
  const open = [];

  return {
    sent: (quiet) => open.push(quiet),
    ended: () => void open.shift(),
    get open() {
      return open.length;
    },
    get quiet() {
      return open[0] === true;
    },
  };
}

/** Whether the agent's reply to an adopt only repeats the event line: a part adopt, or a section adopt on a page whose walk was already done before it; the adopt that ends the walk gets the page-complete reply. */
export const adoptReplyRepeatsEventOf = ({ partId, section, walkBefore }) =>
  !!partId || (!!section && !!walkBefore && walkBefore.current === null);

/** What a send does with the running agent session: `reuse` it, `replace` it with the session of `step`, or `skip` a send that is bound to `only` once that session is no longer the running one on its step. */
export const sessionReuseOf = ({ running, step, only }) => {
  if (only && (running !== only || only.step !== step)) return 'skip';

  return running?.step === step ? 'reuse' : 'replace';
};
