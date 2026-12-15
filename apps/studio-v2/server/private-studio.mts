import { spawn } from 'node:child_process';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import type { RunningStudio } from './running-studio.mts';
import { timeStep } from './step-times.mts';

const workspace = fileURLToPath(new URL('../../../', import.meta.url));
const entry = fileURLToPath(new URL('../electron/vite-child.mjs', import.meta.url));
const START_TIMEOUT = 60_000;
const STOP_TIMEOUT = 6_000;

const startPrivateStudio = async (designRoot: string, sdkRoot?: string) => {
  const child = spawn(process.execPath, [entry], {
    cwd: workspace,
    env: {
      ...process.env,
      STUDIO_V2_PROJECT: dirname(dirname(designRoot)),
      ...(sdkRoot ? { STUDIO_V2_SDK: sdkRoot } : {}),
      STUDIO_V2_PORT: '0',
      STUDIO_V2_PRIVATE: '1',
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let log = '';
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
    log = (log + chunk).slice(-4096);
  });
  child.on('error', (error) => (log += `\n${error.message}`));
  child.stdin.on('error', () => undefined);
  const closed = new Promise<string>((done) => child.once('close', (code, signal) => done(signal ?? `exit ${code}`)));
  const stop = async () => {
    const deadline = setTimeout(() => child.kill('SIGKILL'), STOP_TIMEOUT).unref();
    try {
      child.stdin.end();
      await closed;
    } finally {
      clearTimeout(deadline);
    }
  };

  const deadline = AbortSignal.timeout(START_TIMEOUT);
  const output = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const closeOutput = () => output.close();
  deadline.addEventListener('abort', closeOutput, { once: true });
  try {
    for await (const line of output) {
      const url = /Local:\s+(http:\/\/127\.0\.0\.1:\d+)\//u.exec(stripVTControlCharacters(line))?.[1];
      if (url && child.pid) {
        const response = await fetch(`${url}/api/design`, { signal: deadline, redirect: 'error' });
        await response.body?.cancel();
        if (!response.ok) throw new Error(`/api/design returned HTTP ${response.status}`);
        return { studio: { url, pid: child.pid }, stop };
      }
    }
    deadline.throwIfAborted();
    throw new Error(await closed);
  } catch (error) {
    await stop();
    const reason = error instanceof Error ? error.message : String(error);
    const detail = stripVTControlCharacters(log).trim();
    throw new Error(`Private Studio v2 could not start (${reason}). ${entry} log: ${detail || '(empty)'}`, {
      cause: error,
    });
  } finally {
    deadline.removeEventListener('abort', closeOutput);
    output.close();
    child.stdout.resume();
  }
};

export const privateStudioFor = (designRoot: string, sdkRoot?: string) => {
  let started: ReturnType<typeof startPrivateStudio> | undefined;
  return {
    async open(): Promise<RunningStudio> {
      started ??= timeStep('start private Studio', () => startPrivateStudio(designRoot, sdkRoot), START_TIMEOUT);
      return (await started).studio;
    },
    async opened() {
      return (await started)?.studio;
    },
    async [Symbol.asyncDispose]() {
      await (await started?.catch(() => undefined))?.stop();
    },
  };
};
