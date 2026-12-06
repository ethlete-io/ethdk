import { spawn } from 'child_process';
import { randomUUID } from 'crypto';
import { mkdtempSync, writeFileSync } from 'fs';
import { createServer } from 'node:http';
import { tmpdir } from 'os';
import { join } from 'path';
import { setTimeout as delay } from 'timers/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { acquireApiLock } from '@ethlete/cli-core/api/lock';
import {
  ResidentClient,
  runsInResident,
  runThroughResident,
  sendRun,
  SCRATCH_MARKER,
  stopResident,
  takeResidentForServe,
} from './client';
import { isAlive, processStartOf, readDiscovery, residentDirOf, writeDiscovery } from './discovery';
import { ResidentRun, startResidentServer } from './server';

const DEAD_PID = 2 ** 22 + 17;
const live = new Set<number>();
let nextPid = 50_000;
const closers: (() => Promise<void>)[] = [];

afterEach(async () => {
  await Promise.all(closers.splice(0).map((close) => close()));
});

const checkoutOf = () => mkdtempSync(join(tmpdir(), 'cli-resident-client-'));

const startFake = async (options: {
  target: string;
  build?: string;
  run?: ResidentRun;
  pid?: number;
  beatMs?: number;
  onStop?: () => void;
}) => {
  const { target, build = 'b1', pid = nextPid++ } = options;
  const token = randomUUID();
  const stopped = vi.fn(() => {
    live.delete(pid);
    options.onStop?.();
  });

  live.add(pid);

  const server = await startResidentServer({
    token,
    identity: { pid, build, checkout: target },
    run: options.run ?? (async () => 0),
    onExit: stopped,
    beatMs: options.beatMs,
  });

  closers.push(server.close);
  writeDiscovery(target, {
    pid,
    port: server.port,
    checkout: target,
    build,
    token,
    startedAt: '',
    started: `start-${pid}`,
  });

  return { server, stopped, pid };
};

const clientOf = (overrides: Partial<ResidentClient> = {}) => {
  const out: string[] = [];
  const err: string[] = [];
  const client: ResidentClient = {
    build: 'b1',
    env: {},
    alive: (pid) => live.has(pid),
    startOf: (pid) => `start-${pid}`,
    kill: vi.fn(),
    start: vi.fn(),
    out: (text) => void out.push(text),
    err: (text) => void err.push(text),
    now: () => Date.now(),
    sleep: async (ms) => void (await delay(Math.min(ms, 20))),
    startTimeoutMs: 2_000,
    pingTimeoutMs: 500,
    stopGraceMs: 100,
    silenceMs: 2_000,
    ...overrides,
  };

  return { client, out, err };
};

it('returns null when the resident rejects the request token with HTTP 403', async () => {
  const target = checkoutOf();

  await startFake({ target });

  const found = readDiscovery(target);

  if (!found) throw new Error('the resident has no discovery record');

  const { client, err } = clientOf();
  const code = await sendRun({
    found: { ...found, token: 'stale' },
    asked: { argv: ['sketch', 'check', 'elements/studio-menu'], invocation: 'et design', env: {} },
    client,
  });

  expect(code).toBeNull();
  expect(err).toEqual([]);
});

describe('runThroughResident', () => {
  it.each([
    ['check', ['elements/studio-menu'], 'the request is missing its invocation'],
    ['ready', ['elements/studio-menu', '--by', 'claude-sonnet-5-5'], ''],
  ])('returns a failure when the server rejects sketch %s with HTTP 400', async (command, args, reason) => {
    const target = checkoutOf();
    const pid = nextPid++;
    const server = createServer((request, response) => {
      if (request.url === '/ping') {
        response.end(JSON.stringify({ pid, pending: 0 }));
      } else {
        response.writeHead(400).end(reason);
      }
    });

    await new Promise<void>((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done));
    closers.push(() => new Promise<void>((done) => server.close(() => done())));

    const address = server.address();

    if (!address || typeof address === 'string') throw new Error('the server has no TCP address');

    writeDiscovery(target, { pid, port: address.port, checkout: target, build: 'b1', token: 'test', startedAt: '' });

    const { client, err } = clientOf({ alive: (candidate) => candidate === pid });
    const code = await runThroughResident({
      target,
      argv: ['sketch', command, ...args],
      invocation: 'et design',
      client,
    });

    expect(code).toBe(1);
    expect(err).toEqual([`the resident design process rejected the request (HTTP 400): ${reason || 'Bad Request'}\n`]);
  });

  it('streams the stdout and stderr of the run to the caller and answers its exit code', async () => {
    const target = checkoutOf();
    const seen: string[][] = [];

    await startFake({
      target,
      run: async ({ argv, env }) => {
        seen.push(argv);
        process.stdout.write('header OK\n');
        process.stderr.write(`PHASE x ${env.ETHLETE_DESIGN_PHASES}\n`);
        process.stderr.write(`session ${process.env['CODEX_THREAD_ID']}\n`);
        process.stdout.write('default DIFF 21 px\n');

        return 3;
      },
    });

    const { client, out, err } = clientOf({ env: { ETHLETE_DESIGN_PHASES: '1', CODEX_THREAD_ID: 'caller-session' } });
    const code = await runThroughResident({
      target,
      argv: ['compare', 'pages/start'],
      invocation: 'et design',
      client,
    });

    expect(code).toBe(3);
    expect(seen).toEqual([['compare', 'pages/start']]);
    expect(out.join('')).toBe('header OK\ndefault DIFF 21 px\n');
    expect(err.join('')).toBe('PHASE x 1\nsession caller-session\n');
    expect(client.start).not.toHaveBeenCalled();
  });

  it('keeps the in-process path in CI and with ETHLETE_DESIGN_RESIDENT=0', async () => {
    const target = checkoutOf();

    for (const env of [{ CI: 'true' }, { ETHLETE_DESIGN_RESIDENT: '0' }]) {
      const { client, err } = clientOf({ env });

      expect(await runThroughResident({ target, argv: ['compare', 'a/b'], invocation: 'et design', client })).toBe(
        null,
      );
      expect(client.start).not.toHaveBeenCalled();
      expect(err).toEqual([]);
    }
  });

  it('starts a process when none runs, prints the cold start once, then sends the request', async () => {
    const target = checkoutOf();
    const { client, err } = clientOf({ start: vi.fn(() => void startFake({ target, run: async () => 7 })) });

    expect(await runThroughResident({ target, argv: ['compare', 'a/b'], invocation: 'et design', client })).toBe(7);
    expect(await runThroughResident({ target, argv: ['compare', 'a/b'], invocation: 'et design', client })).toBe(7);
    expect(client.start).toHaveBeenCalledTimes(1);
    expect(err.filter((line) => line.startsWith('starting the resident design process (cold start, ~'))).toHaveLength(
      1,
    );
  });

  it('sends a cold call as soon as the resident publishes discovery', async () => {
    const target = checkoutOf();
    let polled = false;
    const { client } = clientOf({
      start: vi.fn(() => void startFake({ target, run: async () => (polled ? 1 : 7) })),
      sleep: async (_ms, signal) => {
        await delay(500, undefined, { signal });
        polled = true;
      },
    });

    expect(
      await runThroughResident({ target, argv: ['sketch', 'check', 'a/b'], invocation: 'et design', client }),
    ).toBe(7);
  });

  it('replaces a discovery file whose process died', async () => {
    const target = checkoutOf();

    writeDiscovery(target, {
      pid: DEAD_PID,
      port: 1,
      checkout: target,
      build: 'b1',
      token: 't',
      startedAt: '',
      started: `start-${DEAD_PID}`,
    });

    const { client } = clientOf({ start: vi.fn(() => void startFake({ target })) });

    expect(await runThroughResident({ target, argv: ['compare', 'a/b'], invocation: 'et design', client })).toBe(0);
    expect(client.start).toHaveBeenCalledTimes(1);
    expect(readDiscovery(target)?.pid).not.toBe(DEAD_PID);
  });

  it('stops a process of another CLI build and starts one of its own', async () => {
    const target = checkoutOf();
    const old = await startFake({ target, build: 'b0' });
    const { client } = clientOf({ start: vi.fn(() => void startFake({ target, run: async () => 4 })) });

    expect(await runThroughResident({ target, argv: ['compare', 'a/b'], invocation: 'et design', client })).toBe(4);
    expect(old.stopped).toHaveBeenCalledWith('stop');
    expect(client.start).toHaveBeenCalledTimes(1);
  });

  it('falls back to the in-process path with one line when a live process does not answer', async () => {
    const target = checkoutOf();
    const hung = nextPid++;

    live.add(hung);
    writeDiscovery(target, {
      pid: hung,
      port: 9,
      checkout: target,
      build: 'b1',
      token: 't',
      startedAt: '',
      started: `start-${hung}`,
    });

    const { client, err } = clientOf({ kill: vi.fn((pid) => void live.delete(pid)) });

    expect(await runThroughResident({ target, argv: ['compare', 'a/b'], invocation: 'et design', client })).toBe(null);
    expect(client.kill).toHaveBeenCalledWith(hung, 'SIGKILL');
    expect(client.start).not.toHaveBeenCalled();
    expect(err).toEqual([
      `the resident design process (pid ${hung}) did not answer and was stopped - running in-process\n`,
    ]);
  });

  it('waits for a live process that falls silent past the silence limit', async () => {
    const target = checkoutOf();

    await startFake({
      target,
      beatMs: 60_000,
      run: async () => {
        process.stdout.write('header OK\n');
        await delay(600);
        process.stdout.write('slow specs OK\n');

        return 0;
      },
    });

    const { client, out, err } = clientOf({ silenceMs: 150 });

    expect(await runThroughResident({ target, argv: ['compare', 'a/b'], invocation: 'et design', client })).toBe(0);
    expect(out).toEqual(['header OK\n', 'slow specs OK\n']);
    expect(err).toEqual([]);
  });

  it('falls back to the in-process path when a silent process is gone', async () => {
    const target = checkoutOf();
    const fake = await startFake({
      target,
      beatMs: 60_000,
      run: async () => {
        live.delete(fake.pid);
        await delay(600);

        return 0;
      },
    });
    const { client, err } = clientOf({ silenceMs: 150 });
    const began = Date.now();

    expect(await runThroughResident({ target, argv: ['compare', 'a/b'], invocation: 'et design', client })).toBe(null);
    expect(Date.now() - began).toBeLessThan(500);
    expect(err).toEqual([
      `the resident design process (pid ${fake.pid}) ended without an answer - running in-process\n`,
    ]);
  });

  it('falls back to the in-process path with one line when the process ends during the run', async () => {
    const target = checkoutOf();
    const fake = await startFake({
      target,
      run: async () => {
        process.stdout.write('header OK\n');
        setTimeout(() => void fake.server.close(), 20);
        await delay(100);

        return 0;
      },
    });
    const { client, out, err } = clientOf();

    expect(await runThroughResident({ target, argv: ['compare', 'a/b'], invocation: 'et design', client })).toBe(null);
    expect(out).toEqual(['header OK\n']);
    expect(err).toEqual([
      `the resident design process (pid ${fake.pid}) ended without an answer - running in-process\n`,
    ]);
  });
});

describe('runThroughResident when the resident cannot start', () => {
  const sketchReady = ['sketch', 'ready', 'pages/sketches@probe', '--product', 'studio'];

  it('runs in-process after the start lock wait when a live process holds the start lock', async () => {
    const target = checkoutOf();
    const held = await acquireApiLock({
      directory: join(residentDirOf(target), 'start'),
      command: 'design resident start',
      cwd: target,
    });
    const { client, err } = clientOf({ startTimeoutMs: 120_000, startLockWaitMs: 1_000 });
    const began = Date.now();

    expect(held.ok).toBe(true);
    expect(await runThroughResident({ target, argv: sketchReady, invocation: 'et design', client })).toBe(null);
    expect(Date.now() - began).toBeLessThan(5_000);
    expect(client.start).not.toHaveBeenCalled();
    expect(err.at(-1)).toContain(`the start lock of the resident design process stayed taken (pid ${process.pid} `);
  }, 10_000);

  it('runs in-process at once when the started resident is on another cli build', async () => {
    const target = checkoutOf();
    const { client, err } = clientOf({
      startTimeoutMs: 120_000,
      start: vi.fn(() => void startFake({ target, build: 'b0' })),
    });

    expect(await runThroughResident({ target, argv: sketchReady, invocation: 'et design', client })).toBe(null);
    expect(err.at(-1)).toMatch(/started on cli build b0, this call is on b1 - running in-process\n$/);
  }, 10_000);

  it('runs in-process at once when the started resident ends before it answers', async () => {
    const target = checkoutOf();
    const { client, err } = clientOf({ startTimeoutMs: 120_000, start: vi.fn(() => DEAD_PID) });

    expect(await runThroughResident({ target, argv: sketchReady, invocation: 'et design', client })).toBe(null);
    expect(err.at(-1)).toContain(`the resident design process (pid ${DEAD_PID}) ended during its start`);
  }, 10_000);
});

describe('runThroughResident with a busy resident', () => {
  const holdOne = async (target: string) => {
    let release: () => void = vi.fn();
    const held = new Promise<void>((done) => (release = done));
    const seen: string[][] = [];
    const fake = await startFake({
      target,
      run: async ({ argv }) => {
        seen.push(argv);
        if (argv[1] === 'held') await held;

        return 0;
      },
    });
    const holding = sendRunOf(fake.server.port, target);

    for (let tries = 0; tries < 50 && seen.length === 0; tries++) await delay(20);

    return { release, seen, holding };
  };

  const sendRunOf = (port: number, target: string) => {
    const found = readDiscovery(target);

    return found
      ? sendRun({
          found,
          asked: { argv: ['compare', 'held'], invocation: 'et design', env: {} },
          client: clientOf().client,
        })
      : Promise.resolve(null);
  };

  it('runs in-process after the busy wait instead of queueing behind the earlier request', async () => {
    const target = checkoutOf();
    const { release, seen, holding } = await holdOne(target);
    const { client, err } = clientOf({ busyWaitMs: 300 });
    const began = Date.now();
    const code = await runThroughResident({ target, argv: ['compare', 'a/b'], invocation: 'et design', client });

    expect(code).toBe(null);
    expect(Date.now() - began).toBeLessThan(1_500);
    expect(seen).toEqual([['compare', 'held']]);
    expect(err.join('')).toMatch(/is busy - running in-process/);
    release();
    await holding;
  });

  it('reads the busy wait from ETHLETE_DESIGN_BUSY_WAIT_S', async () => {
    const target = checkoutOf();
    const { release, holding } = await holdOne(target);
    const { client, err } = clientOf({ busyWaitMs: 60_000, env: { ETHLETE_DESIGN_BUSY_WAIT_S: '0' } });

    expect(await runThroughResident({ target, argv: ['compare', 'a/b'], invocation: 'et design', client })).toBe(null);
    expect(err.join('')).toMatch(/is busy - running in-process/);
    release();
    await holding;
  });

  it('waits on the queued sketch ready request when another command is running', async () => {
    const target = checkoutOf();
    const { release, seen, holding } = await holdOne(target);
    const { client, err } = clientOf({ busyWaitMs: 0 });
    const argv = ['sketch', 'ready', 'foundations/logo@busy-morph', '--product', 'studio'];
    const queued = new Promise<string>((resolve) => {
      client.err = (line) => {
        err.push(line);
        resolve(line);
      };
    });
    const ready = runThroughResident({ target, argv, invocation: 'et design', client });
    const waiting = 'waiting for an earlier request to the resident design process\n';

    try {
      expect(await Promise.race([ready, queued])).toBe(waiting);
      expect(seen).toEqual([['compare', 'held']]);
    } finally {
      release();
      await holding;
      await ready;
    }

    expect(await ready).toBe(0);
    expect(seen).toEqual([['compare', 'held'], argv]);
    expect(err).toEqual([waiting]);
  });

  it('still uses an idle resident', async () => {
    const target = checkoutOf();
    const { seen, release, holding } = await holdOne(target);

    release();
    await holding;

    const { client } = clientOf({ busyWaitMs: 300 });

    expect(await runThroughResident({ target, argv: ['compare', 'a/b'], invocation: 'et design', client })).toBe(0);
    expect(seen.at(-1)).toEqual(['compare', 'a/b']);
  });
});

describe('runThroughResident for system --json', () => {
  const argv = ['system', '--json', '--product', 'acme'];

  it('runs in the resident only when one already runs, and never starts one', async () => {
    const target = checkoutOf();
    const { client, err } = clientOf({ start: vi.fn(() => void startFake({ target, run: async () => 7 })) });

    expect(runsInResident(argv)).toBe(true);
    expect(runsInResident(['system'])).toBe(false);
    expect(await runThroughResident({ target, argv, invocation: 'et design', client })).toBe(null);
    expect(client.start).not.toHaveBeenCalled();
    expect(err).toEqual([]);

    const seen: string[][] = [];

    await startFake({
      target,
      run: async ({ argv: asked }) => {
        seen.push(asked);

        return 0;
      },
    });

    expect(await runThroughResident({ target, argv, invocation: 'et design', client })).toBe(0);
    expect(seen).toEqual([argv]);
  });

  it('runs in-process at once beside a busy resident', async () => {
    const target = checkoutOf();
    let release: () => void = vi.fn();
    const held = new Promise<void>((done) => (release = done));
    const seen: string[][] = [];
    const fake = await startFake({
      target,
      run: async ({ argv: asked }) => {
        seen.push(asked);
        await held;

        return 0;
      },
    });
    const found = readDiscovery(target);

    if (!found) throw new Error('the resident has no discovery record');

    const holding = sendRun({
      found,
      asked: { argv: ['compare', 'held'], invocation: 'et design', env: {} },
      client: clientOf().client,
    });

    for (let tries = 0; tries < 50 && seen.length === 0; tries++) await delay(20);

    const { client, err } = clientOf({ busyWaitMs: 60_000 });
    const began = Date.now();

    try {
      expect(await runThroughResident({ target, argv, invocation: 'et design', client })).toBe(null);
      expect(Date.now() - began).toBeLessThan(1_500);
      expect(err).toEqual([]);
      expect(fake.stopped).not.toHaveBeenCalled();
    } finally {
      release();
      await holding;
    }
  });
});

describe('runThroughResident in a scratch copy', () => {
  const residentProcessesOf = async (scratch: boolean) => {
    const target = checkoutOf();

    if (scratch) writeFileSync(join(target, SCRATCH_MARKER), '');

    const child = spawn(process.execPath, ['-e', 'setInterval(() => undefined, 1e6)'], { stdio: 'ignore' });
    const pid = child.pid ?? 0;

    closers.push(async () => void child.kill('SIGKILL'));
    await startFake({ target, pid, onStop: () => child.kill('SIGKILL') });

    const { client } = clientOf({ alive: isAlive, kill: (dead) => process.kill(dead, 'SIGKILL') });

    expect(
      await runThroughResident({ target, argv: ['compare', 'pages/start'], invocation: 'et design', client }),
    ).toBe(0);
    await delay(100);

    return [pid].filter(isAlive).length;
  };

  it('leaves no resident process running after the call', async () => {
    expect(await residentProcessesOf(true)).toBe(0);
  });

  it('keeps the resident process of a real checkout warm for the next call', async () => {
    expect(await residentProcessesOf(false)).toBe(1);
  });
});

describe('stopResident', () => {
  it('ends the running process and says when none runs', async () => {
    const target = checkoutOf();
    const fake = await startFake({ target });
    const { client, out } = clientOf();

    expect(await stopResident(target, client)).toBe(0);
    expect(fake.stopped).toHaveBeenCalledWith('stop');
    expect(await stopResident(target, client)).toBe(0);
    expect(out).toEqual([
      `stopped the resident design process (pid ${fake.pid})\n`,
      'no resident design process runs\n',
    ]);
  });
});

describe('takeResidentForServe with a record from another process table', () => {
  const recordOfSleep = (started: (pid: number) => string | undefined) => {
    const target = checkoutOf();
    const child = spawn('sleep', ['60'], { stdio: 'ignore' });
    const pid = child.pid ?? 0;

    closers.push(async () => void child.kill('SIGKILL'));
    writeDiscovery(target, {
      pid,
      port: 1,
      checkout: target,
      build: 'b1',
      token: 't',
      startedAt: '',
      started: started(pid),
    });

    const { client, err } = clientOf({
      alive: isAlive,
      startOf: processStartOf,
      kill: (dead) => process.kill(dead, 'SIGKILL'),
    });

    return { target, pid, client, err };
  };

  it('stops nothing when the start time of the pid does not match the record', async () => {
    const { target, pid, client, err } = recordOfSleep(() => 'linux:1');
    const taken = await takeResidentForServe(target, client);

    if (taken.ok) taken.release();
    await delay(100);

    expect(isAlive(pid)).toBe(true);
    expect(readDiscovery(target)).toBe(null);
    expect(err.join('')).toContain('stopped nothing');
  });

  it('stops nothing when the record holds no start time', async () => {
    const { target, pid, client } = recordOfSleep(() => undefined);
    const taken = await takeResidentForServe(target, client);

    if (taken.ok) taken.release();
    await delay(100);

    expect(isAlive(pid)).toBe(true);
  });

  it('stops the resident whose start time matches the record', async () => {
    const { target, pid, client, err } = recordOfSleep((own) => processStartOf(own) ?? undefined);
    const taken = await takeResidentForServe(target, client);

    if (taken.ok) taken.release();
    await delay(100);

    expect(isAlive(pid)).toBe(false);
    expect(err.join('')).toContain(`stopped the resident design process (pid ${pid})`);
  });
});
