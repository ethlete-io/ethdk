import { setImmediate as polled } from 'node:timers/promises';

const PASS_MS = 50;

/** Follows `stream`, the output of an agent, to say when Studio had surely read all of it: a busy Studio reads an event long after it was written. */
export const agentOutputOf = (stream) => {
  let reads = 0;
  let isWhole = true;
  let emptyAt = Date.now();
  let timer = null;
  stream.on('data', (chunk) => {
    reads++;
    isWhole = String(chunk).endsWith('\n');
  });
  // The event loop reads its pipes between a timer and the immediate it sets: only without a read in between was the pipe empty.
  const pass = async () => {
    const [at, before] = [Date.now(), reads];
    await polled();
    if (reads !== before) return false;
    if (isWhole) emptyAt = at;

    return true;
  };
  const follow = () => {
    timer = setTimeout(() => void pass().then(() => timer && follow()), PASS_MS);
    timer.unref();
  };

  return {
    follow,
    unfollow: () => {
      clearTimeout(timer);
      timer = null;
    },
    /** The last time at which no event waited unread: what comes in later was sent after it. */
    emptyAt: () => emptyAt,
    /** Resolves once nothing is left to read; call it when the agent has ended. */
    drained: async () => {
      do await new Promise((resolve) => setTimeout(resolve));
      while (!(await pass()));
    },
  };
};
