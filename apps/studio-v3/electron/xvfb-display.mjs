import { spawnWithParent } from './end-with-parent.mjs';

// Not `xvfb-run -a`: it picks a display from the lock files before its Xvfb writes one, so parallel starts share
// one Xvfb and the first app's teardown closes the other app's window.
export const XVFB_ARGS = ['-screen', '0', '1920x1080x24', '-nolisten', 'tcp'];

export const startXvfb = ({ command = 'Xvfb', args = XVFB_ARGS } = {}) =>
  new Promise((resolve, reject) => {
    const server = spawnWithParent(command, ['-displayfd', '3', ...args], {
      signal: 'SIGTERM',
      stdio: ['ignore', 'ignore', 'ignore', 'pipe'],
    });
    let output = '';
    server.stdio[3].on('data', (chunk) => {
      output += chunk;
      const number = /^(\d+)\n/u.exec(output)?.[1];
      if (number === undefined) return;
      server.stdio[3].destroy();
      server.removeAllListeners('exit');
      resolve({ display: `:${number}`, server });
    });
    server.once('error', reject);
    server.once('exit', (code, signal) => reject(new Error(`Xvfb exited before it listened (${signal ?? code})`)));
  });
