import { AsyncLocalStorage } from 'async_hooks';
import { appendFileSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { monitorEventLoopDelay, performance } from 'perf_hooks';
import { threadId } from 'worker_threads';

export const TRACE_LOG_ENV = 'DE_TRACE_LOG';

export const LAG_SAMPLE_MS = 1_000;
export const LAG_REPORT_MS = 100;

export type TraceLine = { at: number; thread: number; line: string };

let madeDir = '';

/** Whether {@link trace} writes anywhere: `DE_TRACE_LOG` names a file in this thread's environment. */
export const tracing = () => !!process.env[TRACE_LOG_ENV];

/** Appends `line` with the wall clock and this thread's id to the file `DE_TRACE_LOG` names; does nothing without it. */
export const trace = (line: string) => {
  const file = process.env[TRACE_LOG_ENV];

  if (!file) return;

  try {
    if (madeDir !== file) {
      mkdirSync(dirname(file), { recursive: true });
      madeDir = file;
    }

    appendFileSync(file, `${JSON.stringify({ at: Date.now(), thread: threadId, line } satisfies TraceLine)}\n`);
  } catch {
    // a full disk must not break serving
  }
};

/** Traces settlement wall time, with total thread CPU over the interval when passed a span object. */
export const traced = <T>(span: string | { name: string }, run: () => Promise<T>): Promise<T> => {
  const name = typeof span === 'string' ? span : span.name;
  const start = performance.now();
  const cpuStart = typeof span === 'string' ? null : cpuMs();
  const elapsed = () => {
    const wall = Math.round(performance.now() - start);

    return cpuStart === null ? `${wall} ms` : `wall ${wall} ms, thread cpu ${Math.round(cpuMs() - cpuStart)} ms`;
  };

  trace(`${name} start`);

  return run().then(
    (value) => {
      trace(`${name} ${elapsed()}`);

      return value;
    },
    (error: unknown) => {
      trace(`${name} failed after ${elapsed()}: ${error instanceof Error ? error.message : String(error)}`);

      throw error;
    },
  );
};

const compareTrace = new AsyncLocalStorage<string>();

export const compareTraceName = () => compareTrace.getStore();

export const withCompareTrace = <T>(name: string, run: () => T) => compareTrace.run(name, run);

export const tracedCompareStep = <T>(step: string, run: () => Promise<T>): Promise<T> => {
  const name = compareTraceName();

  return name ? traced(`${name} ${step}`, run) : run();
};

const cpuMs = () => {
  const { user, system } = process.threadCpuUsage();

  return (user + system) / 1000;
};

/** This thread's CPU time since it started, as `cpu <ms> ms`. */
export const threadCpuSinceStart = () => `cpu ${Math.round(cpuMs())} ms`;

/** Runs `run` and traces its wall time and this thread's CPU time, as `<name> wall <ms> ms, cpu <ms> ms`. */
export const tracedSync = <T>(span: string | { name: string; minWallMs: number }, run: () => T): T => {
  if (!tracing()) return run();

  const { name, minWallMs } = typeof span === 'string' ? { name: span, minWallMs: 0 } : span;
  const wallStart = performance.now();
  const cpuStart = cpuMs();
  const value = run();

  const wallMs = performance.now() - wallStart;

  if (wallMs >= minWallMs) trace(`${name} wall ${Math.round(wallMs)} ms, cpu ${Math.round(cpuMs() - cpuStart)} ms`);

  return value;
};

/**
 * Traces, once per `sampleMs` in which the event loop lagged past `reportMs`, how late a timer of this thread fired and
 * the loop delay histogram of that window. Does nothing without `DE_TRACE_LOG`. Answers a function that stops it.
 */
export const traceLoopLag = (options: { sampleMs?: number; reportMs?: number } = {}) => {
  const { sampleMs = LAG_SAMPLE_MS, reportMs = LAG_REPORT_MS } = options;

  if (!tracing()) return () => undefined;

  const histogram = monitorEventLoopDelay({ resolution: 20 });
  const ms = (ns: number) => Math.round(ns / 1e6);
  let last = performance.now();

  histogram.enable();

  // An RxJS interval cannot unref, and a ref'd timer keeps the process alive after the server closed.
  // eslint-disable-next-line ethlete/prefer-rxjs-timer
  const timer = setInterval(() => {
    const now = performance.now();
    const late = Math.round(now - last - sampleMs);

    last = now;

    if (late > reportMs || ms(histogram.max) > reportMs)
      trace(
        `loop lag: timer late ${late} ms, delay max ${ms(histogram.max)} ms, p99 ${ms(histogram.percentile(99))} ms, mean ${Number.isNaN(histogram.mean) ? '-' : ms(histogram.mean)} ms`,
      );

    histogram.reset();
  }, sampleMs);

  timer.unref();

  return () => {
    // eslint-disable-next-line ethlete/prefer-rxjs-timer
    clearInterval(timer);
    histogram.disable();
  };
};
