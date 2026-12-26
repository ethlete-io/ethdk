import { createServer } from 'node:net';

// Below the range the system hands out by itself: 32768 and up on Linux, 49152 and up on macOS and Windows.
const FIRST_PORT = 26_000;
const FIRST_LOCK = 20_000;
const COUNT = 6_000;

const listenOn = (options) =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', (error) =>
      error.code === 'EADDRINUSE' || error.code === 'EACCES' ? resolve(undefined) : reject(error),
    );
    server.listen(options, () => resolve(server));
  });

const closed = (server) => new Promise((resolve) => server.close(resolve));

/**
 * Resolves with a port nothing listens on. It belongs to this process until the process ends: a second port, held open
 * as its lock, keeps every other call on this machine away from it.
 */
export const freePort = async () => {
  const start = Math.floor(Math.random() * COUNT);
  for (let step = 0; step < COUNT; step++) {
    const offset = (start + step) % COUNT;
    const lock = await listenOn({ host: '127.0.0.1', port: FIRST_LOCK + offset });
    if (!lock) continue;
    const probe = await listenOn({ port: FIRST_PORT + offset });
    if (probe) {
      await closed(probe);
      lock.unref();

      return FIRST_PORT + offset;
    }
    await closed(lock);
  }

  throw new Error(`No free port from ${FIRST_PORT} to ${FIRST_PORT + COUNT - 1}`);
};
