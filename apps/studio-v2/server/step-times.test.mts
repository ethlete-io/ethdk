import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { forgetStudioUrl, recordStudioUrl } from './cell-picture.mts';
import { containerWidthsOf } from './container-widths.mts';
import { writeFileMaking } from './sketch-actions.mts';
import { finishStepTimes, startStepTimes, stepTimesFileOf, timeStep, type TimedStep } from './step-times.mts';

const tempDir = (context: { after: (done: () => void) => void }) => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-v2-step-times-'));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

const timeoutError = () =>
  Object.assign(new Error('locator.waitFor: Timeout 60000ms exceeded.'), { name: 'TimeoutError' });

test('a slow command writes one line with its nested steps, timeouts and failures', async (context) => {
  const file = join(tempDir(context), 'logs', 'design-step-times.jsonl');
  const start = Date.now();

  startStepTimes('edit', ['--product', 'p', '--part', 'foundations/icons'], start);
  await timeStep('measure container widths', async () => {
    timeStep('find users', () => ['pages/home']);
    await timeStep('render pages/home', () => Promise.reject(timeoutError()), 60000).catch(() => undefined);
  });
  assert.throws(() => timeStep('sort step', () => assert.fail('no sketch')));
  const entry = finishStepTimes({ file, exitCode: 1, now: start + 4000 });

  assert.ok(entry);
  const line = JSON.parse(readFileSync(file, 'utf8').trim());
  assert.deepEqual(line, entry);
  assert.equal(line.command, 'edit');
  assert.equal(line.ms, 4000);
  assert.equal(line.exitCode, 1);
  const [measure, sort] = line.steps as TimedStep[];
  assert.equal(measure?.step, 'measure container widths');
  assert.deepEqual(
    measure?.steps?.map(({ step, limitMs, timedOut }) => ({ step, limitMs, timedOut })),
    [
      { step: 'find users', limitMs: undefined, timedOut: undefined },
      { step: 'render pages/home', limitMs: 60000, timedOut: true },
    ],
  );
  assert.equal(sort?.failed, 'no sketch');
  assert.equal(readFileSync(join(file, '..', '.gitignore'), 'utf8'), '*\n');
});

test('a fast command writes nothing, and steps outside a command only run', (context) => {
  const file = join(tempDir(context), 'design-step-times.jsonl');
  const start = Date.now();

  assert.equal(
    timeStep('outside', () => 7),
    7,
  );
  startStepTimes('describe', [], start);
  timeStep('quick', () => undefined);

  assert.equal(finishStepTimes({ file, exitCode: 0, now: start + 2999 }), null);
  assert.throws(() => readFileSync(file));
});

test('writing an entry drops entries older than 7 days', (context) => {
  const file = join(tempDir(context), 'design-step-times.jsonl');
  const now = Date.parse('2026-12-11T12:00:00Z');
  const old = { at: '2026-12-03T12:00:00Z', command: 'old', args: [], ms: 5000, exitCode: 0, steps: [] };
  const recent = { ...old, at: '2026-12-10T12:00:00Z', command: 'recent' };
  writeFileSync(file, `${JSON.stringify(old)}\n${JSON.stringify(recent)}\nnot json\n`);

  startStepTimes('ready', [], now - 5000);
  finishStepTimes({ file, exitCode: 0, now });

  assert.deepEqual(
    readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line).command),
    ['recent', 'ready'],
  );
});

test('the log lives beside the design folder, outside what Studio watches', () => {
  assert.equal(stepTimesFileOf('/p/.ethlete/design'), '/p/.ethlete/logs/design-step-times.jsonl');
});

test('measuring container widths logs each user render and the timeout that fired', async (context) => {
  const designRoot = join(tempDir(context), 'design');
  const product = 'example';
  const part = 'components/card';
  const users = ['components/rail', 'components/grid'];
  const writePart = (name: string, source: string) =>
    writeFileMaking(join(designRoot, product, name, 'direction.component.ts'), source);
  context.after(() => forgetStudioUrl(designRoot));
  writeFileMaking(
    join(designRoot, product, 'merged.json'),
    JSON.stringify(Object.fromEntries([part, ...users].map((name) => [name, 'a']))),
  );
  writePart(part, "@Component({ selector: 'et-test-card' })\nexport class Card {}\n");
  for (const user of users) writePart(user, `import { Card } from '@design/${part}';\nexport default class X {}\n`);
  recordStudioUrl(designRoot, { address: '127.0.0.1', family: 'IPv4', port: 4510 });

  let opened = '';
  const frame = {
    first: () => frame,
    locator: () => ({
      first: () => ({
        waitFor: async () => {
          if (opened === 'components/grid') throw timeoutError();
        },
      }),
    }),
    evaluate: async () => 320,
  };
  const page = {
    goto: async () => undefined,
    locator: () => frame,
    getByRole: (_role: string, { name }: { name: string }) => {
      const button = {
        and: () => button,
        click: async () => {
          opened = name;
        },
      };
      return button;
    },
    evaluate: async () => undefined,
    setViewportSize: async () => undefined,
    close: async () => undefined,
  };
  context.mock.method(chromium, 'launch', async () => ({ newPage: async () => page, close: async () => undefined }));

  startStepTimes('edit', [], Date.now() - 10_000);
  const widths = await timeStep('measure container widths', () => containerWidthsOf(designRoot, product, part));
  const entry = finishStepTimes({ file: join(designRoot, 'log.jsonl'), exitCode: 0 });

  assert.deepEqual(widths.map(({ user }) => user).sort(), [...users].sort());
  const measure = entry?.steps[0]?.steps ?? [];
  const named = (name: string) => measure.flatMap((step) => [step, ...(step.steps ?? [])]).find((s) => s.step === name);
  assert.ok(named('launch browser'));
  assert.ok(named('open components/card in Studio'));
  const rail = named('render components/rail');
  assert.equal(rail?.timedOut, undefined);
  assert.deepEqual(
    rail?.steps?.map(({ step }) => step),
    ['open user', 'compile and render user', 'show components/card'],
  );
  assert.ok(named('measure components/rail'));
  const grid = named('render components/grid');
  assert.equal(grid?.timedOut, true);
  assert.deepEqual(
    grid?.steps?.map(({ step, limitMs, timedOut }) => ({ step, limitMs, timedOut })),
    [
      { step: 'open user', limitMs: 60000, timedOut: undefined },
      { step: 'compile and render user', limitMs: 60000, timedOut: true },
    ],
  );
});
