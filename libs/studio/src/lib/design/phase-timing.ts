import { performance } from 'perf_hooks';
import { noteStep } from './run-deadline';
import { recordPhase } from './timings';
import { trace } from './trace-log';

const KEPT_PHASES = 100;
const settled: { name: string; start: number; end: number }[] = [];
const running = new Map<number, { name: string; start: number }>();
let nextRun = 0;

/** The names of the `timedPhase` runs that overlapped `start`..`end` (`performance.now()` ms), settled or running. */
export const phasesDuring = (start: number, end: number) => [
  ...settled.filter((phase) => phase.end > start && phase.start < end).map((phase) => phase.name),
  ...[...running.values()].filter((phase) => phase.start < end).map((phase) => phase.name),
];

/**
 * Runs `run` and records its duration as a phase of the design run in progress. With `ETHLETE_DESIGN_PHASES=1` it also
 * writes `PHASE <name> <seconds>s` to stderr when it settles.
 */
export const timedPhase = <T>(name: string, run: () => T): T => {
  const start = performance.now();
  const id = nextRun++;

  noteStep(`phase ${name}`);
  trace(`phase ${name} start`);
  running.set(id, { name, start });
  const done = () => {
    const end = performance.now();
    const ms = end - start;

    running.delete(id);
    settled.push({ name, start, end });
    settled.splice(0, Math.max(0, settled.length - KEPT_PHASES));

    recordPhase(name, ms);
    trace(`phase ${name} ${Math.round(ms)} ms`);

    if (process.env['ETHLETE_DESIGN_PHASES'] === '1')
      process.stderr.write(`PHASE ${name} ${(ms / 1000).toFixed(2)}s\n`);
  };
  let result: T;

  try {
    result = run();
  } catch (error) {
    running.delete(id);
    throw error;
  }

  if (result instanceof Promise) return result.finally(done) as T;

  done();

  return result;
};
