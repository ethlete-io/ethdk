import { cpSync, mkdtempSync } from 'fs';
import { rm } from 'fs/promises';
import { EventEmitter } from 'events';
import { tmpdir } from 'os';
import { join } from 'path';
import { setTimeout as delay } from 'timers/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { serveDesign } from './serve';
import { liveOpenPointsWorkers, stopOpenPointsWorkers } from './system/open-points-runner';

const httpServer = Object.assign(new EventEmitter(), { address: () => null });
const partLoads = vi.hoisted(() => vi.fn(async () => ({})));

vi.mock('vite', () => ({
  createLogger: () => ({
    info: () => undefined,
    warn: () => undefined,
    warnOnce: () => undefined,
    error: () => undefined,
    clearScreen: () => undefined,
    hasErrorLogged: () => false,
    hasWarned: false,
  }),
  createServer: async () => ({
    httpServer: httpServer.on('request', (request: { url: string }) => {
      request.url = '/';
    }),
    listen: async () => undefined,
    printUrls: () => undefined,
    close: async () => undefined,
    ssrLoadModule: partLoads,
    environments: { ssr: { fetchModule: async () => ({}) } },
  }),
}));

vi.mock('@tailwindcss/postcss', () => ({ default: () => ({}) }));

const slowStops = vi.hoisted(() => vi.fn(async () => undefined));
const slowStarts = vi.hoisted(() => vi.fn(() => ({ stop: slowStops })));

vi.mock('./system/slow-run-host', () => ({ startSlowRunnerInWorker: slowStarts }));

const cwd = process.cwd();
const targets: string[] = [];

afterEach(async () => {
  vi.useRealTimers();
  httpServer.removeAllListeners();
  slowStarts.mockClear();
  slowStops.mockClear();
  partLoads.mockClear();
  process.chdir(cwd);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await stopOpenPointsWorkers();
  await Promise.all(targets.splice(0).map((target) => rm(target, { recursive: true, force: true, maxRetries: 5 })));
});

const untilLive = async (count: number, timeoutMs: number) => {
  const end = Date.now() + timeoutMs;

  while (liveOpenPointsWorkers() !== count && Date.now() < end) await delay(20);

  return liveOpenPointsWorkers();
};

const served = async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.stubEnv('ETHLETE_DESIGN_SLOW_CHECKS', 'on');

  const target = mkdtempSync(join(tmpdir(), 'cli-serve-workers-'));

  targets.push(target);
  cpSync(join(__dirname, 'system/__fixtures__'), target, { recursive: true });

  expect(await serveDesign({ target })).toBe(0);
};

const requestOf = (url: string) => {
  const response = new EventEmitter();

  httpServer.emit('request', { url }, response);

  return response;
};

describe('serveDesign workers', () => {
  it('starts the warm-ups once every product was listed, not before', { timeout: 60_000 }, async () => {
    await served();

    const response = requestOf('/__design/system?product=acme');

    expect(slowStarts).not.toHaveBeenCalled();
    expect(liveOpenPointsWorkers()).toBe(0);

    response.emit('finish');

    expect(slowStarts).not.toHaveBeenCalled();
    expect(liveOpenPointsWorkers()).toBe(0);

    requestOf('/__design/system?product=acme-base').emit('finish');

    expect(slowStarts).toHaveBeenCalledTimes(1);
    expect(liveOpenPointsWorkers()).toBe(2);

    requestOf('/__design/system').emit('finish');

    expect(slowStarts).toHaveBeenCalledTimes(1);
  });

  it('loads no part module before the first system listing is sent', { timeout: 60_000 }, async () => {
    await served();

    const response = requestOf('/__design/system?product=acme&product=acme-base');

    await delay(200);

    expect(partLoads).not.toHaveBeenCalled();

    response.emit('finish');
    await vi.waitFor(() => expect(partLoads).toHaveBeenCalled());
  });

  it('waits past the product names answer for the first listing', { timeout: 60_000 }, async () => {
    await served();

    requestOf('/__design/system?names').emit('finish');

    expect(slowStarts).not.toHaveBeenCalled();

    requestOf('/__design/system?product=acme&product=acme-base').emit('finish');

    expect(slowStarts).toHaveBeenCalledTimes(1);
  });

  it('ignores a response to another path', { timeout: 60_000 }, async () => {
    await served();

    requestOf('/__design/open-points').emit('finish');

    expect(slowStarts).not.toHaveBeenCalled();
  });

  it(
    'starts the warm-ups after the fallback delay when no system listing is asked for',
    { timeout: 60_000 },
    async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
      await served();

      vi.advanceTimersByTime(29_000);

      expect(slowStarts).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1_000);

      expect(slowStarts).toHaveBeenCalledTimes(1);
      expect(liveOpenPointsWorkers()).toBe(2);
    },
  );

  it('holds the fallback while a system listing is still open', { timeout: 60_000 }, async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    await served();

    const response = requestOf('/__design/system?product=acme');

    vi.advanceTimersByTime(60_000);

    expect(slowStarts).not.toHaveBeenCalled();

    response.emit('close');

    expect(slowStarts).toHaveBeenCalledTimes(1);
  });

  it('starts nothing when its server closes before the trigger', { timeout: 60_000 }, async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    await served();

    const response = requestOf('/__design/system');

    httpServer.emit('close');
    response.emit('finish');
    vi.advanceTimersByTime(60_000);

    expect(slowStarts).not.toHaveBeenCalled();
    expect(liveOpenPointsWorkers()).toBe(0);
  });

  it(
    'stops the slow runner and ends the warmed open-points workers when its server closes',
    { timeout: 60_000 },
    async () => {
      await served();
      requestOf('/__design/system').emit('finish');

      expect(liveOpenPointsWorkers()).toBe(2);

      httpServer.emit('close');

      expect(slowStops).toHaveBeenCalledTimes(1);
      expect(await untilLive(0, 10_000)).toBe(0);
    },
  );
});
