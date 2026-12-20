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
