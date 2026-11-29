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
