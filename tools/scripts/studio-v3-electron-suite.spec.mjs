import assert from 'node:assert/strict';
import { test } from 'node:test';
import { electronConcurrency, splitSuite, suiteCommands } from './studio-v3-electron-suite.mjs';

const sources = {
  'a.test.mjs': "import { startXvfb } from './xvfb-display.mjs';",
  'b.test.mjs': "spawn('node', [headless])\n// headless.mjs",
  'c.test.mjs': "import test from 'node:test';",
  'd.test.mjs': "import { _electron } from 'playwright';",
  'e.test.mjs': "import { launch } from './fixtures/app.mjs';",
  'fixtures/app.mjs': "import { spawn } from 'node:child_process';\nspawn('node', ['headless.mjs']);",
};

test('files that start Electron are split from unit files and run with a concurrency cap', () => {
  const split = splitSuite(
    ['a.test.mjs', 'b.test.mjs', 'c.test.mjs', 'd.test.mjs', 'e.test.mjs'],
    (file) => sources[file],
  );
  assert.deepEqual(split.electron, ['a.test.mjs', 'b.test.mjs', 'd.test.mjs', 'e.test.mjs']);
  assert.deepEqual(split.unit, ['c.test.mjs']);
  assert.deepEqual(suiteCommands(split, electronConcurrency(12, undefined)), [
    ['node', '--test', 'c.test.mjs'],
    ['node', '--test', '--test-concurrency=6', 'a.test.mjs', 'b.test.mjs', 'd.test.mjs', 'e.test.mjs'],
  ]);
});

test('electron concurrency follows the core count, is capped, and can be overridden', () => {
  assert.equal(electronConcurrency(4, undefined), 2);
  assert.equal(electronConcurrency(1, undefined), 1);
  assert.equal(electronConcurrency(32, undefined), 6);
  assert.equal(electronConcurrency(4, '3'), 3);
});
