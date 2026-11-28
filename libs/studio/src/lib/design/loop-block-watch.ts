import { readFileSync } from 'fs';
import { IncomingMessage, ServerResponse } from 'http';
import { performance, PerformanceObserver } from 'perf_hooks';
import { phasesDuring } from './phase-timing';

export const LOOP_BLOCK_MS = 1_000;
export const LOOP_TICK_MS = 100;

const SHOWN_REQUESTS = 5;
const SHOWN_PHASES = 5;
const KEPT_GC_ENTRIES = 200;

export type LoopBlock = {
  ms: number;
  cpuMs: number;
  runQueueMs: number | null;
  majorFaults: number | null;
  gc: { count: number; ms: number; maxMs: number };
  requests: string[];
  phases: string[];
};

type RequestEmitter = {
  on(event: 'request', listener: (request: IncomingMessage, response: ServerResponse) => void): unknown;
  off(event: 'request', listener: (request: IncomingMessage, response: ServerResponse) => void): unknown;
};

export const loopBlockLineOf = ({ ms, cpuMs, runQueueMs, majorFaults, gc, requests, phases }: LoopBlock) =>
  [
    `event loop blocked ${Math.round(ms)} ms`,
    `main thread cpu ${Math.round(cpuMs)} ms`,
    ...(runQueueMs === null ? [] : [`waiting for a cpu ${Math.round(runQueueMs)} ms`]),
    ...(majorFaults === null ? [] : [`major page faults ${majorFaults}`]),
    `gc ${gc.count} x ${Math.round(gc.ms)} ms (max ${Math.round(gc.maxMs)} ms)`,
    `requests ${requests.length ? requests.join(', ') : 'none'}`,
    `phases ${phases.length ? phases.join(', ') : 'none'}`,
  ].join(', ');

const countedOf = (names: string[], shown: number) => {
  const counts = new Map<string, number>();

  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);

  const rows = [...counts].map(([name, count]) => (count > 1 ? `${name} x${count}` : name));

  return rows.length > shown ? [...rows.slice(0, shown), `+${rows.length - shown} more`] : rows;
};

type ThreadTimes = { cpuMs: number; runQueueMs: number | null; majorFaults: number | null };

/** Reads `/proc/thread-self/schedstat` (cpu ns, run-queue wait ns) and the major faults of `/proc/thread-self/stat`. */
export const threadTimesOf = (schedstat: string, stat: string): ThreadTimes | null => {
  const [cpuNs, waitNs] = schedstat.trim().split(/\s+/).map(Number);
  const majorFaults = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[9]);

  return cpuNs === undefined || waitNs === undefined || Number.isNaN(cpuNs) || Number.isNaN(waitNs)
    ? null
    : { cpuMs: cpuNs / 1e6, runQueueMs: waitNs / 1e6, majorFaults: Number.isNaN(majorFaults) ? null : majorFaults };
};

let procReadable = true;

const threadTimesNow = (): ThreadTimes => {
  try {
    const times = procReadable
      ? threadTimesOf(
          readFileSync('/proc/thread-self/schedstat', 'utf8'),
          readFileSync('/proc/thread-self/stat', 'utf8'),
        )
      : null;

    if (times) return times;
  } catch {
    procReadable = false;
  }

  const { user, system } = process.threadCpuUsage();

  return { cpuMs: (user + system) / 1000, runQueueMs: null, majorFaults: null };
};

const deltaOf = (now: number | null, before: number | null) => (now === null || before === null ? null : now - before);

/**
 * Logs one line for each time this thread's event loop did not run a timer for more than `blockMs`: how long, this
 * thread's CPU time, run-queue wait and major page faults in it (Linux only for the last two), the GC pauses in it, the
 * requests of `server` open during it and the phases that ran in it.
 * Answers a function that stops the watch.
 */
export const watchLoopBlocks = (options: {
  log: (line: string) => void;
  server?: RequestEmitter;
  blockMs?: number;
  tickMs?: number;
}) => {
  const { log, server, blockMs = LOOP_BLOCK_MS, tickMs = LOOP_TICK_MS } = options;
  const open = new Map<IncomingMessage, string>();
  const gcEntries: { start: number; end: number }[] = [];
  const gcObserver = new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      gcEntries.push({ start: entry.startTime, end: entry.startTime + entry.duration });
    gcEntries.splice(0, Math.max(0, gcEntries.length - KEPT_GC_ENTRIES));
  });

  gcObserver.observe({ entryTypes: ['gc'] });

  const onRequest = (request: IncomingMessage, response: ServerResponse) => {
    open.set(request, `${request.method ?? ''} ${(request.url ?? '').split('?')[0]}`);
    response.once('close', () => open.delete(request));
  };

  server?.on('request', onRequest);

  let last = performance.now();
  let lastTimes = threadTimesNow();

  // An RxJS interval cannot unref, and a ref'd timer keeps the process alive after the server closed.
  // eslint-disable-next-line ethlete/prefer-rxjs-timer
  const timer = setInterval(() => {
    const now = performance.now();
    const times = threadTimesNow();
    const start = last;
    const blocked = now - start - tickMs;
    const before = lastTimes;
    const requests = countedOf([...open.values()], SHOWN_REQUESTS);

    last = now;
    lastTimes = times;

    if (blocked <= blockMs) return;

    // GC entries reach the observer after the pause that made them, so the line waits for one more turn.
    // eslint-disable-next-line ethlete/prefer-rxjs-timer
    setTimeout(() => {
      const pauses = gcEntries.filter((entry) => entry.end > start && entry.start < now);

      log(
        loopBlockLineOf({
          ms: blocked,
          cpuMs: times.cpuMs - before.cpuMs,
          runQueueMs: deltaOf(times.runQueueMs, before.runQueueMs),
          majorFaults: deltaOf(times.majorFaults, before.majorFaults),
          gc: {
            count: pauses.length,
            ms: pauses.reduce((sum, entry) => sum + entry.end - entry.start, 0),
            maxMs: Math.max(0, ...pauses.map((entry) => entry.end - entry.start)),
          },
          requests,
          phases: countedOf(phasesDuring(start, now), SHOWN_PHASES),
        }),
      );
    }, 0).unref();
  }, tickMs);

  timer.unref();

  return () => {
    // eslint-disable-next-line ethlete/prefer-rxjs-timer
    clearInterval(timer);
    gcObserver.disconnect();
    server?.off('request', onRequest);
  };
};
