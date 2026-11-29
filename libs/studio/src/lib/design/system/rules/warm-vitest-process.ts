import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { resolve } from 'path';
import { setTimeout as delay } from 'timers/promises';
import { pathToFileURL } from 'url';
import { packageFileOf } from '../../package-root';
import { inJobScope } from '../own-scope';
import { WarmSpecFailure, WarmVitest } from './warm-vitest';

export type WarmVitestRequest = { id: number; specs: string[]; watched: string[] };
export type WarmVitestReply = { ready: true } | { failed: string } | { id: number; result: WarmSpecFailure[] | string };

const CLOSE_WAIT_MS = 10_000;

const childArgsOf = () => {
  const built = packageFileOf(resolve(__dirname, 'warm-vitest-child.js'));

  // Specs run this file from source, where only the `.ts` child exists.
  return existsSync(built)
    ? [built]
    : [
        '--import',
        pathToFileURL(resolve(require.resolve('jiti/package.json'), '../lib/jiti-register.mjs')).href,
        resolve(__dirname, 'warm-vitest-child.ts'),
      ];
};

const tailOf = (text: string) => text.trim().split('\n').slice(-3).join(' ');

/**
 * Starts a warm vitest (`startWarmVitest`) in a child process of its own, inside a job scope (`inJobScope`) once this
 * process runs in a design server scope, so the vitest and its workers never count against the server's memory cap.
 * `exited` settles when the child ends; runs asked after that report it as their failure.
 */
export const startWarmVitestInScope = (options: {
  root: string;
  config: string;
  unit?: string | null;
}): Promise<WarmVitest & { exited: Promise<void> }> =>
  new Promise((started, failed) => {
    const { root, config, unit } = options;
    const scoped = inJobScope('spec', {
      command: { command: process.execPath, args: [...childArgsOf(), root, config], env: process.env },
      ...(unit === undefined ? {} : { unit }),
    });
    const child = spawn(scoped.command, scoped.args, {
      cwd: root,
      env: scoped.env,
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    });
    const pending = new Map<number, (result: WarmSpecFailure[] | string) => void>();
    let errors = '';
    let ended: string | null = null;
    let requests = 0;
    let markExited = () => undefined as void;
    const exited = new Promise<void>((done) => (markExited = done));
    const killChild = () => child.kill('SIGKILL');

    const end = (reason: string) => {
      if (ended !== null) return;

      ended = reason;
      process.off('exit', killChild);
      failed(new Error(reason));
      for (const settle of pending.values()) settle(reason);
      pending.clear();
      markExited();
    };

    process.on('exit', killChild);
    child.stderr?.on('data', (chunk: Buffer) => (errors = (errors + chunk.toString()).slice(-4_000)));
    child.once('error', (error) => end(`the warm vitest process failed: ${error.message}`));
    child.once('exit', (code, signal) =>
      end(`the warm vitest process exited with ${signal ?? code}: ${tailOf(errors)}`),
    );

    const run = (specs: string[], watched: string[] = []) =>
      new Promise<WarmSpecFailure[] | string>((settle) => {
        if (ended !== null) return settle(ended);

        const id = ++requests;

        pending.set(id, settle);
        child.send({ id, specs, watched } satisfies WarmVitestRequest, (error) => {
          if (!error || !pending.delete(id)) return;

          settle(`the warm vitest process took no request: ${error.message}`);
        });
      });

    const close = async () => {
      if (ended !== null) return;
      if (child.connected) child.disconnect();

      await Promise.race([exited, delay(CLOSE_WAIT_MS)]);

      if (ended === null) killChild();

      await exited;
    };

    child.on('message', (reply: WarmVitestReply) => {
      if ('ready' in reply) started({ run, close, exited });
      else if ('failed' in reply) failed(new Error(reply.failed));
      else {
        pending.get(reply.id)?.(reply.result);
        pending.delete(reply.id);
      }
    });
  });
