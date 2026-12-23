import { spawn } from 'node:child_process';

const PARENT = 'STUDIO_V3_PARENT_PID';
const underParent = (signal, command, args) => ['setpriv', '--pdeathsig', signal, '--', command, ...args];

/** Like `spawn`, but the kernel sends the child `signal` when this process ends, also when it ends by SIGKILL. */
export const spawnWithParent = (command, args, { signal = 'SIGKILL', ...options } = {}) => {
  const [setpriv, ...rest] = underParent(signal.slice('SIG'.length), command, args);
  return spawn(setpriv, rest, options);
};

/** Starts this script once more in the same process, so it gets SIGTERM when the process that started it ends. */
export const endWithParent = () => {
  const parent = process.env[PARENT];
  if (parent === undefined)
    process.execve(
      '/usr/bin/env',
      ['env', ...underParent('TERM', process.execPath, [...process.execArgv, ...process.argv.slice(1)])],
      { ...process.env, [PARENT]: String(process.ppid) },
    );
  delete process.env[PARENT];
  // The parent ended before the kernel knew about it: its end sends no signal any more.
  if (parent !== String(process.ppid)) process.exit(1);
};
