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
