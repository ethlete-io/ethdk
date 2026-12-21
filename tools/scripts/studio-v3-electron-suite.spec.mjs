import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ELECTRON_CONCURRENCY, splitSuite, suiteCommands } from './studio-v3-electron-suite.mjs';

const sources = {
  'a.test.mjs': "import { startXvfb } from './xvfb-display.mjs';",
  'b.test.mjs': "spawn('node', [headless])\n// headless.mjs",
  'c.test.mjs': "import test from 'node:test';",
  'd.test.mjs': "import { _electron } from 'playwright';",
};

test('files that start Electron are split from unit files and run with a concurrency cap', () => {
  const split = splitSuite(Object.keys(sources), (file) => sources[file]);
  assert.deepEqual(split.electron, ['a.test.mjs', 'b.test.mjs', 'd.test.mjs']);
  assert.deepEqual(split.unit, ['c.test.mjs']);
  assert.deepEqual(suiteCommands(split), [
    ['node', '--test', 'c.test.mjs'],
    ['node', '--test', `--test-concurrency=${ELECTRON_CONCURRENCY}`, 'a.test.mjs', 'b.test.mjs', 'd.test.mjs'],
  ]);
});
