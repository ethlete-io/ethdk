import { subscribe } from 'node:diagnostics_channel';

const running = new Set();
subscribe('child_process', ({ process: child }) => {
  const ended = new Promise((resolve) => {
    child.once('exit', resolve);
    child.once('error', resolve);
  }).then(() => running.delete(ended));
  running.add(ended);
});

/**
 * Resolves once every process this test file started since the import of this module has ended. Studio only tells its
 * agents to end, and one that ends still writes: a test deletes the folder of its agent after this.
 */
export const agentsEnded = async () => {
  while (running.size) await Promise.all(running);
};
