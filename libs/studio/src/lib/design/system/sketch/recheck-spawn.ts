import { spawn } from 'child_process';
import { constants, setPriority } from 'os';
import { createInterface } from 'readline';
import { RESIDENT_ENV } from '../../resident/client';
import { inJobScope } from '../own-scope.js';

let enabled = false;
let running = false;
let again = false;

/** Lets `startReadyRecheck` run: only `design serve` calls it, since the child runs the cli this process was started with. */
export const enableReadyRecheck = () => {
  enabled = true;
};

/**
 * Starts `design status --recheck` on `target` in a low-priority child process, so Studio requests win the CPU, and
 * passes each output line to `log`; a call while one runs starts one more run after it. Does nothing before `enableReadyRecheck`.
 */
export const startReadyRecheck = (options: { target: string; log: (line: string) => void }) => {
  const { target, log } = options;

  if (!enabled) return;

  if (running) {
    again = true;

    return;
  }

  running = true;

  const scoped = inJobScope('recheck', {
    command: {
      command: process.execPath,
      args: [process.argv[1] ?? '', 'design', 'status', '--recheck'],
      env: { ...process.env, [RESIDENT_ENV]: '0' },
    },
  });
  const child = spawn(scoped.command, scoped.args, {
    cwd: target,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: scoped.env,
  });

  if (child.pid !== undefined)
    try {
      setPriority(child.pid, constants.priority.PRIORITY_LOW);
    } catch {
      log('the re-check of ready sketches runs at normal priority');
    }

  for (const stream of [child.stdout, child.stderr]) createInterface({ input: stream }).on('line', log);

  let finished = false;
  const finish = () => {
    if (finished) return;

    finished = true;
    running = false;

    if (!again) return;

    again = false;
    startReadyRecheck(options);
  };

  child.once('error', (error) => {
    log(`the re-check of ready sketches did not start: ${error.message}`);
    finish();
  });
  child.once('close', finish);
};
