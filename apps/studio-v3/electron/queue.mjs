/** A queue that runs each task after the one before it, so read-modify-write tasks never overlap. */
export const queueOf = () => {
  let tail = Promise.resolve();

  return {
    run: (task) => {
      const run = tail.then(task);
      tail = run.catch(() => undefined);

      return run;
    },
    settled: () => tail,
  };
};

const productQueues = new Map();

/** Runs `task` after every earlier task of the product `folder`, so its files and its chat log never see two writers. Taken where a write starts (IPC, turn end, names): a task that awaits another one of its folder never ends. */
export const serialized = (folder, task) => {
  if (!productQueues.has(folder)) productQueues.set(folder, queueOf());

  return productQueues.get(folder).run(task);
};

/** Resolves once no product has an open or a waiting write. */
export const productWritesSettled = async () => {
  let tails = [];
  for (;;) {
    const now = [...productQueues.values()].map((queue) => queue.settled());
    if (now.length === tails.length && now.every((tail, index) => tail === tails[index])) return;
    tails = now;
    await Promise.all(tails);
  }
};

const CLOSE_LIMIT_MS = 5000;

/** Resolves with `stopped`, or without it once a closed window has waited long enough for the open writes; the journal finishes a cut-off one. */
export const withinCloseLimit = (stopped) =>
  Promise.race([stopped, new Promise((resolve) => setTimeout(resolve, CLOSE_LIMIT_MS))]);
