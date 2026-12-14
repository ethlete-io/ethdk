import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { setImmediate } from 'node:timers/promises';
import { type TestContext, test } from 'node:test';
import { createLogger } from 'vite';
import { guardOptimizerReloads, watchOptimizerReloads } from './optimizer-reload-guard.mts';

const guardedRun = (context: TestContext, lines: string[]) => {
  const written: string[] = [];
  const exitCode = process.exitCode;
  context.mock.method(process.stderr, 'write', (chunk: string) => written.push(chunk) > 0);
  const logger = guardOptimizerReloads(createLogger('silent'));
  for (const line of lines) logger.info(line);
  const failed = process.exitCode === 1;
  process.exitCode = exitCode;
  context.mock.restoreAll();
  return { written: written.join(''), failed };
};

test('an optimizer reload fails the server process and a spawning flow sees it across split chunks', async (context) => {
  const run = guardedRun(context, ['\u001b[32moptimized dependencies changed. reloading\u001b[39m']);
  assert.equal(run.failed, true);

  const server = { stdout: new PassThrough(), stderr: new PassThrough() };
  const reported: string[] = [];
  const output = watchOptimizerReloads(server, (line) => reported.push(line));
  context.mock.method(console, 'error', () => undefined);
  server.stdout.write('VITE ready\n');
  server.stderr.write(run.written.slice(0, 10));
  server.stderr.write(run.written.slice(10));
  await setImmediate();

  assert.deepEqual(reported, [run.written.trimEnd()]);
  assert.match(reported[0] ?? '', /optimized dependencies changed\. reloading/u);
  assert.match(output.log, /VITE ready/u);
});

test('ordinary server lines leave the process passing', (context) => {
  const run = guardedRun(context, ['dependencies optimized: date-fns', 'page reload src/app/app.ts']);
  assert.deepEqual(run, { written: '', failed: false });
});
