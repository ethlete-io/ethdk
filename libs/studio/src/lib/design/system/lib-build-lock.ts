import { writeDesignFile } from './design-file';
import { randomUUID } from 'crypto';
import { hostname } from 'os';
import { execFileSync } from 'child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'fs';
import { join } from 'path';
import { setTimeout as delay } from 'timers/promises';
import { acquireApiLock, LockSystem, releaseApiLock } from '@ethlete/cli-core/api/lock';
import { recordConcurrentHeavy, recordPhase } from '../timings';

export const LIB_READER_ENV = 'ETHLETE_DESIGN_LIB_READER';

const POLL_MS = 1000;

export const LEGACY_READER_MAX_AGE_MS = 30 * 60 * 1000;

const realSystem = (): LockSystem => ({
  now: () => Date.now(),
  sleep: async (ms) => void (await delay(ms)),
  kill: (pid, signal) => void process.kill(pid, signal),
  hostname,
  pid: process.pid,
});

type Reader = { pid: number; hostname: string; startTime?: string; file: string };

type StartTimeHost = {
  platform: NodeJS.Platform;
  exec: (command: string, args: string[]) => string;
  readStat: (pid: number) => string;
};

const realHost: StartTimeHost = {
  platform: process.platform,
  exec: (command, args) => execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
  readStat: (pid) => readFileSync(`/proc/${pid}/stat`, 'utf8'),
};

/** Start time of `pid` as an opaque string, or `undefined` where the platform gives none. */
export const processStartTime = (pid: number, host: StartTimeHost = realHost): string | undefined => {
  try {
    if (host.platform === 'linux') {
      const stat = host.readStat(pid);

      return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19];
    }

    if (host.platform === 'win32') {
      return (
        host
          .exec('powershell', [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            `(Get-Process -Id ${Math.trunc(pid)} -ErrorAction Stop).StartTime.ToFileTimeUtc()`,
          ])
          .trim() || undefined
      );
    }

    return host.exec('ps', ['-o', 'lstart=', '-p', String(pid)]).trim() || undefined;
  } catch {
    return undefined;
  }
};

// A zombie (exited, not yet reaped by its parent) still answers kill(pid, 0).
const isZombie = (pid: number, host: StartTimeHost = realHost) => {
  try {
    if (host.platform === 'linux') {
      const stat = host.readStat(pid);

      return stat.slice(stat.lastIndexOf(')') + 2).startsWith('Z');
    }

    if (host.platform === 'win32') return false;

    return host
      .exec('ps', ['-o', 'stat=', '-p', String(pid)])
      .trim()
      .startsWith('Z');
  } catch {
    return false;
  }
};

const isAlive = (system: LockSystem, reader: Reader) => {
  if (reader.hostname !== system.hostname()) return true;

  try {
    system.kill(reader.pid, 0);

    if (isZombie(reader.pid)) return false;

    if (!reader.startTime) return system.now() - statSync(reader.file).mtimeMs < LEGACY_READER_MAX_AGE_MS;

    const current = processStartTime(reader.pid);

    return !current || current === reader.startTime;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;

    if (code === 'EPERM' && reader.startTime) {
      const current = processStartTime(reader.pid);

      return !current || current === reader.startTime;
    }

    return code !== 'ESRCH';
  }
};

const liveReadersOf = (directory: string, system: LockSystem): Reader[] =>
  readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .flatMap((name) => {
      const file = join(directory, name);

      try {
        const reader = { ...(JSON.parse(readFileSync(file, 'utf8')) as Omit<Reader, 'file'>), file };

        if (isAlive(system, reader)) return [reader];

        rmSync(file, { force: true });

        return [];
      } catch {
        return [];
      }
    });

/**
 * Shared/exclusive lock on the lib build folders in `directory`. A caller takes the build lock, rebuilds only when
 * `stale()` answers true and no other caller still reads the build, registers as a reader and drops the build lock.
 * `release` ends the read; until then no other caller rebuilds. Prints one waiting line per wait.
 */
export const readFreshLibBuild = async (options: {
  directory: string;
  stale: () => boolean;
  rebuild: () => boolean | Promise<boolean>;
  log?: (line: string) => void;
  env?: NodeJS.ProcessEnv;
  system?: LockSystem;
}): Promise<{ ok: boolean; release: () => void }> => {
  const { directory, stale, rebuild, log = (line) => console.error(line), env = process.env } = options;
  const system = options.system ?? realSystem();

  if (env[LIB_READER_ENV]) return { ok: true, release: () => undefined };

  const readers = join(directory, 'readers');
  const began = system.now();
  mkdirSync(readers, { recursive: true });

  const acquired = await acquireApiLock({
    directory: join(directory, 'build'),
    command: 'design lib build',
    cwd: directory,
    system,
    onHeld: (holder) => log(`waiting for the lib build of pid ${holder?.pid ?? 'unknown'}`),
  });

  if (!acquired.ok) return { ok: false, release: () => undefined };

  try {
    if (stale()) {
      let announced = false;

      for (let others = liveReadersOf(readers, system); others.length > 0; others = liveReadersOf(readers, system)) {
        if (!announced) {
          announced = true;
          log(
            `waiting for the design runs of pid ${others.map((reader) => reader.pid).join(', ')} to finish reading the lib build`,
          );
        }

        await system.sleep(POLL_MS);
      }

      if (!(await rebuild())) return { ok: false, release: () => undefined };
    }

    const token = randomUUID();
    const file = join(readers, `${system.pid}-${token}.json`);

    writeDesignFile(
      file,
      JSON.stringify({ pid: system.pid, hostname: system.hostname(), startTime: processStartTime(system.pid) }),
    );
    env[LIB_READER_ENV] = token;
    recordPhase('lib-build-wait', system.now() - began);
    recordConcurrentHeavy(liveReadersOf(readers, system).length - 1);

    const release = () => {
      process.off('exit', release);
      rmSync(file, { force: true });

      if (env[LIB_READER_ENV] === token) delete env[LIB_READER_ENV];
    };

    process.once('exit', release);

    return { ok: true, release };
  } finally {
    releaseApiLock(join(directory, 'build'), acquired.lock.token);
  }
};
