import { setupTestBed } from '@analogjs/vitest-angular/setup-testbed';
import '@angular/compiler';
import { lastValueFrom } from 'rxjs';
import { afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { watchFrameworkWarnings } from './test-framework-warnings';
import { watchSdkErrors } from './test-sdk-errors';
import { slowCaseProblemOf } from './test-slow-case';
import { warmAngularRuntime$ } from './test-warm-render';
import { rendersComponents, warmSpecImports } from './test-warm-up';

const takeSdkErrors = watchSdkErrors(console);
const takeFrameworkWarnings = watchFrameworkWarnings(console);
const loggedErrors = [];
const logError = console.error.bind(console);

console.error = (...args) => {
  loggedErrors.push(args.map((arg) => (arg instanceof Error ? arg.message : String(arg))).join(' '));
  logError(...args);
};

let caseStart = 0;

beforeAll(async () => {
  const warmed = warmSpecImports(expect.getState().testPath);

  if (rendersComponents(warmed)) await lastValueFrom(warmAngularRuntime$(), { defaultValue: undefined });
}, 30_000);

beforeEach(() => {
  caseStart = performance.now();
});

afterEach((context) => {
  const slow = slowCaseProblemOf({
    elapsedMs: performance.now() - caseStart,
    timeoutMs: context.task.timeout ?? 5000,
    ci: process.env['CI'] === 'true',
  });

  if (slow) throw new Error(slow);
});

afterEach(() => {
  const problem = takeSdkErrors();
  const warnings = takeFrameworkWarnings();
  const errors = loggedErrors.splice(0);

  if (problem) throw new Error(problem);

  if (warnings) throw new Error(warnings);

  if (errors.length > 0)
    throw new Error(`the test logged console.error:\n${errors.map((line) => `  ${line}`).join('\n')}`);
});

setupTestBed();

globalThis.IntersectionObserver ??= class {
  observe = () => undefined;
  unobserve = () => undefined;
  disconnect = () => undefined;
  takeRecords() {
    return [];
  }
};

globalThis.ResizeObserver ??= class {
  observe = () => undefined;
  unobserve = () => undefined;
  disconnect = () => undefined;
};

if (typeof document !== 'undefined') {
  const blockHosts = document.createElement('style');

  blockHosts.textContent = 'ethlete-design-canvas, ethlete-canvas-viewport, et-form-field { display: block; }';
  document.head.append(blockHosts);

  if (!document.fonts) {
    Object.defineProperty(document, 'fonts', {
      value: Object.assign(new EventTarget(), { ready: Promise.resolve() }),
      configurable: true,
    });
  }
}

// B982-TEMP-START
import { appendFileSync as b982Append, mkdirSync as b982Mkdir, readFileSync as b982Read } from 'node:fs';
const b982Dir = `../../tmp/b982-cpu/${process.env['B982_RUN'] ?? 'x'}`;
b982Mkdir(b982Dir, { recursive: true });
const b982File = `${b982Dir}/${process.pid}-${Math.random().toString(36).slice(2)}.jsonl`;
const b982Tick = () => {
  const ticks = (pid) => {
    try {
      const f = b982Read(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ');
      return (Number(f[11]) + Number(f[12])) * 10;
    } catch {
      return -1;
    }
  };
  let cg = {};
  try {
    cg = Object.fromEntries(
      b982Read('/sys/fs/cgroup/cpu.stat', 'utf8')
        .trim()
        .split('\n')
        .map((l) => l.split(' '))
        .map(([k, v]) => [k, Number(v)]),
    );
  } catch {
    cg = {};
  }
  const cpu = process.cpuUsage();
  return {
    t: performance.now(),
    self: (cpu.user + cpu.system) / 1000,
    parent: ticks(process.ppid),
    cgUse: (cg.usage_usec ?? 0) / 1000,
    cgThr: (cg.throttled_usec ?? 0) / 1000,
    cgN: cg.nr_throttled ?? 0,
  };
};
let b982Start;
beforeEach(() => {
  b982Start = b982Tick();
});
afterEach((context) => {
  const end = b982Tick();
  b982Append(
    b982File,
    JSON.stringify({
      file: expect.getState().testPath,
      name: context.task.name,
      wall: Math.round(end.t - b982Start.t),
      self: Math.round(end.self - b982Start.self),
      parent: Math.round(end.parent - b982Start.parent),
      cgUse: Math.round(end.cgUse - b982Start.cgUse),
      cgThr: Math.round(end.cgThr - b982Start.cgThr),
      cgN: end.cgN - b982Start.cgN,
    }) + '\n',
  );
});
// B982-TEMP-END
