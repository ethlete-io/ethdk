import { spawn } from 'child_process';
import { once } from 'events';
import { mkdirSync, utimesSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { setTimeout as delay } from 'timers/promises';
import { describe, expect, it } from 'vitest';
import { LockSystem } from '@ethlete/cli-core/api/lock';
import { LEGACY_READER_MAX_AGE_MS, processStartTime, readFreshLibBuild } from './lib-build-lock';

const systemOf = (pid: number, dead: number[] = []): LockSystem => ({
  now: () => Date.now(),
  sleep: async () => void (await delay(5)),
  kill: (target) => {
    if (dead.includes(target)) throw Object.assign(new Error('dead'), { code: 'ESRCH' });
  },
  hostname: () => 'host',
  pid,
});

const fakeBuild = () => {
  const state = { stale: true, builds: 0, active: 0, maxActive: 0 };
  const rebuild = async () => {
    state.builds += 1;
    state.active += 1;
    state.maxActive = Math.max(state.maxActive, state.active);
    await delay(40);
    state.active -= 1;
    state.stale = false;

    return true;
  };

  return { state, stale: () => state.stale, rebuild };
};

describe('processStartTime', () => {
  it('reads the process creation time through powershell on Windows', () => {
    const calls: string[][] = [];
    const host = {
      platform: 'win32' as const,
      exec: (command: string, args: string[]) => {
        calls.push([command, ...args]);

        return '133800000000000000\r\n';
      },
      readStat: () => '',
    };

    expect(processStartTime(4242, host)).toBe('133800000000000000');
    expect(calls[0]?.[0]).toBe('powershell');
    expect(calls[0]?.join(' ')).toContain('Get-Process -Id 4242');
  });

  it('answers undefined on Windows when the process is gone', () => {
    const host = {
      platform: 'win32' as const,
      exec: () => {
        throw new Error('no such process');
      },
      readStat: () => '',
    };

    expect(processStartTime(4242, host)).toBeUndefined();
  });
});

describe('readFreshLibBuild', () => {
  it('lets two design calls that start at once both pass, one rebuild at a time, the second waiting', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'cli-lib-build-lock-'));
    const { state, stale, rebuild } = fakeBuild();
    const lines: string[] = [];
    const call = (pid: number) =>
      readFreshLibBuild({ directory, stale, rebuild, env: {}, log: (line) => lines.push(line), system: systemOf(pid) });

    const [first, second] = await Promise.all([call(101), call(102)]);

    expect([first.ok, second.ok]).toEqual([true, true]);
    expect(state.maxActive).toBe(1);
    expect(state.builds).toBe(1);
    expect(lines).toEqual(['waiting for the lib build of pid 101']);

    first.release();
    second.release();
    expect(readdirSync(join(directory, 'readers'))).toEqual([]);
  });

  it('does not rebuild while another design call still reads the build', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'cli-lib-build-lock-'));
    const { state, stale, rebuild } = fakeBuild();
    const lines: string[] = [];

    state.stale = false;

    const reader = await readFreshLibBuild({ directory, stale, rebuild, env: {}, system: systemOf(101) });

    state.stale = true;

    const pending = readFreshLibBuild({
      directory,
      stale,
      rebuild,
      env: {},
      log: (line) => lines.push(line),
      system: systemOf(102),
    });

    await delay(60);
    expect(state.builds).toBe(0);

    reader.release();

    expect((await pending).ok).toBe(true);
    expect(state.builds).toBe(1);
    expect(lines).toEqual(['waiting for the design runs of pid 101 to finish reading the lib build']);
  });

  it('rebuilds past the reader file of a dead design call', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'cli-lib-build-lock-'));
    const { state, stale, rebuild } = fakeBuild();

    await readFreshLibBuild({ directory, stale: () => false, rebuild, env: {}, system: systemOf(101) });

    expect((await readFreshLibBuild({ directory, stale, rebuild, env: {}, system: systemOf(102, [101]) })).ok).toBe(
      true,
    );
    expect(state.builds).toBe(1);
  });

  it('rebuilds past a reader file whose pid now belongs to another process', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'cli-lib-build-lock-'));
    const { state, stale, rebuild } = fakeBuild();

    mkdirSync(join(directory, 'readers'));
    writeFileSync(
      join(directory, 'readers', `${process.pid}-old.json`),
      JSON.stringify({ pid: process.pid, hostname: 'host', startTime: 'started-before-this-process' }),
    );

    expect((await readFreshLibBuild({ directory, stale, rebuild, env: {}, system: systemOf(102) })).ok).toBe(true);
    expect(state.builds).toBe(1);
  }, 3000);

  it.skipIf(process.platform !== 'linux')(
    "rebuilds past a reader file whose pid now belongs to another user's process",
    async () => {
      const directory = mkdtempSync(join(tmpdir(), 'cli-lib-build-lock-'));
      const { state, stale, rebuild } = fakeBuild();
      const system: LockSystem = {
        ...systemOf(102),
        kill: () => {
          throw Object.assign(new Error('not permitted'), { code: 'EPERM' });
        },
      };

      mkdirSync(join(directory, 'readers'));
      writeFileSync(
        join(directory, 'readers', '1-old.json'),
        JSON.stringify({ pid: 1, hostname: 'host', startTime: 'started-after-boot' }),
      );

      expect((await readFreshLibBuild({ directory, stale, rebuild, env: {}, system })).ok).toBe(true);
      expect(state.builds).toBe(1);
    },
    3000,
  );

  it.skipIf(process.platform !== 'linux')(
    'rebuilds past a reader file whose pid is a zombie',
    async () => {
      const directory = mkdtempSync(join(tmpdir(), 'cli-lib-build-lock-'));
      const { state, stale, rebuild } = fakeBuild();
      const parent = spawn('sh', ['-c', 'sleep 0.3 & echo $!; exec sleep 5'], { stdio: ['ignore', 'pipe', 'ignore'] });
      const zombie = Number((await once(parent.stdout, 'data'))[0].toString().trim());

      try {
        while (!readFileSync(`/proc/${zombie}/stat`, 'utf8').includes(') Z ')) await delay(10);

        mkdirSync(join(directory, 'readers'));
        writeFileSync(
          join(directory, 'readers', `${zombie}-zombie.json`),
          JSON.stringify({ pid: zombie, hostname: 'host', startTime: processStartTime(zombie) }),
        );

        expect((await readFreshLibBuild({ directory, stale, rebuild, env: {}, system: systemOf(102) })).ok).toBe(true);
        expect(state.builds).toBe(1);
      } finally {
        parent.kill();
      }
    },
    3000,
  );

  it('keeps waiting on a reader file whose pid still has the recorded start time', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'cli-lib-build-lock-'));
    const { stale, rebuild } = fakeBuild();
    const lines: string[] = [];

    await readFreshLibBuild({ directory, stale: () => false, rebuild, env: {}, system: systemOf(process.pid) });

    const pending = readFreshLibBuild({
      directory,
      stale,
      rebuild,
      env: {},
      log: (l) => lines.push(l),
      system: systemOf(102),
    });

    await delay(60);
    expect(lines).toEqual([`waiting for the design runs of pid ${process.pid} to finish reading the lib build`]);

    for (const name of readdirSync(join(directory, 'readers'))) rmSync(join(directory, 'readers', name));

    expect((await pending).ok).toBe(true);
  }, 5000);

  it('skips the lock in a design call started by one that already reads the build', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'cli-lib-build-lock-'));
    const { state, stale, rebuild } = fakeBuild();
    const env: NodeJS.ProcessEnv = {};
    const parent = await readFreshLibBuild({ directory, stale, rebuild, env, system: systemOf(101) });

    state.stale = true;

    expect((await readFreshLibBuild({ directory, stale, rebuild, env: { ...env }, system: systemOf(102) })).ok).toBe(
      true,
    );
    expect(state.builds).toBe(1);

    parent.release();
    expect(env).toEqual({});
  });

  it('rebuilds past an old reader file without a start time', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'cli-lib-build-lock-'));
    const { state, stale, rebuild } = fakeBuild();
    const file = join(directory, 'readers', `${process.pid}-legacy.json`);

    mkdirSync(join(directory, 'readers'));
    writeFileSync(file, JSON.stringify({ pid: process.pid, hostname: 'host' }));

    const old = (Date.now() - LEGACY_READER_MAX_AGE_MS - 60_000) / 1000;

    utimesSync(file, old, old);

    expect((await readFreshLibBuild({ directory, stale, rebuild, env: {}, system: systemOf(102) })).ok).toBe(true);
    expect(state.builds).toBe(1);
  }, 3000);
});
