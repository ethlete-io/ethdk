import { AsyncLocalStorage } from 'node:async_hooks';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export type TimedStep = {
  step: string;
  atMs: number;
  ms: number | null;
  limitMs?: number;
  timedOut?: true;
  failed?: string;
  steps?: TimedStep[];
};

export type StepTimesEntry = {
  at: string;
  command: string;
  args: string[];
  ms: number;
  exitCode: number;
  steps: TimedStep[];
};

type Run = { command: string; args: string[]; startedAt: number; steps: TimedStep[] };

export const SLOW_COMMAND_MS = 3000;
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const KEEP_ENTRIES = 300;

let run: Run | null = null;
const parentStep = new AsyncLocalStorage<TimedStep>();

/** The time log of slow design commands of the project that holds `designRoot`, beside the design folder. */
export const stepTimesFileOf = (designRoot: string) => join(dirname(designRoot), 'logs', 'design-step-times.jsonl');

/** Starts timing one design command; `timeStep` calls until `finishStepTimes` land in its entry. */
export const startStepTimes = (command: string, args: string[], now = Date.now()) => {
  run = { command, args, startedAt: now, steps: [] };
};

const isTimeout = (error: unknown) => error instanceof Error && error.name === 'TimeoutError';

/**
 * Runs `work` as a named step of the running command, nested under the step it runs in. `limitMs` names the timeout
 * the step waits with; a Playwright `TimeoutError` marks the step as timed out. Without a running command it only
 * runs `work`.
 */
export const timeStep = <T,>(name: string, work: () => T, limitMs?: number): T => {
  if (!run) return work();

  const startedAt = performance.now();
  const step: TimedStep = { step: name, atMs: Math.round(Date.now() - run.startedAt), ms: null };
  if (limitMs !== undefined) step.limitMs = limitMs;
  const parent = parentStep.getStore();
  (parent ? (parent.steps ??= []) : run.steps).push(step);

  const done = () => {
    step.ms = Math.round(performance.now() - startedAt);
  };
  const failed = (error: unknown) => {
    done();
    if (isTimeout(error)) step.timedOut = true;
    else step.failed = error instanceof Error ? (error.message.split('\n')[0] ?? '') : String(error);
    throw error;
  };

  try {
    const result = parentStep.run(step, work);
    if (result instanceof Promise) {
      return result.then((value: unknown) => {
        done();
        return value;
      }, failed) as T;
    }
    done();
    return result;
  } catch (error) {
    return failed(error);
  }
};

const keptLinesOf = (file: string, now: number) => {
  if (!existsSync(file)) return null;

  const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean);
  const kept = lines
    .filter((line) => {
      try {
        return now - Date.parse((JSON.parse(line) as StepTimesEntry).at) < KEEP_MS;
      } catch {
        return false;
      }
    })
    .slice(-(KEEP_ENTRIES - 1));

  return kept.length === lines.length ? null : kept;
};

/**
 * Ends the running command. When it ran at least `thresholdMs`, appends its entry as one JSON line to `file`,
 * dropping entries older than 7 days and all but the newest few hundred. Returns the entry it wrote, or null.
 */
export const finishStepTimes = ({
  file,
  exitCode,
  thresholdMs = SLOW_COMMAND_MS,
  now = Date.now(),
}: {
  file: string | null;
  exitCode: number;
  thresholdMs?: number;
  now?: number;
}): StepTimesEntry | null => {
  const finished = run;
  run = null;
  if (!finished || !file || now - finished.startedAt < thresholdMs) return null;

  const entry: StepTimesEntry = {
    at: new Date(finished.startedAt).toISOString(),
    command: finished.command,
    args: finished.args,
    ms: now - finished.startedAt,
    exitCode,
    steps: finished.steps,
  };
  try {
    mkdirSync(dirname(file), { recursive: true });
    const ignore = join(dirname(file), '.gitignore');
    if (!existsSync(ignore)) writeFileSync(ignore, '*\n');
    const kept = keptLinesOf(file, now);
    if (kept) {
      writeFileSync(`${file}.${process.pid}.tmp`, kept.map((line) => `${line}\n`).join(''));
      renameSync(`${file}.${process.pid}.tmp`, file);
    }
    appendFileSync(file, `${JSON.stringify(entry)}\n`);
  } catch {
    return null;
  }

  return entry;
};
