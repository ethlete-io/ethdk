import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  FILE_DEADLINE,
  electronConcurrency,
  parseShard,
  shardSuite,
  splitSuite,
  suiteCommands,
} from './studio-v3-electron-suite.mjs';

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
    ['node', FILE_DEADLINE, '--test', 'c.test.mjs'],
    ['node', FILE_DEADLINE, '--test', '--test-concurrency=6', 'a.test.mjs', 'b.test.mjs', 'd.test.mjs', 'e.test.mjs'],
  ]);
});

test('electron concurrency follows the core count, is capped, and can be overridden', () => {
  assert.equal(electronConcurrency(4, undefined), 2);
  assert.equal(electronConcurrency(1, undefined), 1);
  assert.equal(electronConcurrency(32, undefined), 6);
  assert.equal(electronConcurrency(4, '3'), 3);
});

test('every file runs in exactly one shard, none is lost', () => {
  const split = {
    unit: ['u1.test.mjs', 'u2.test.mjs'],
    electron: ['g.test.mjs', 'a.test.mjs', 'c.test.mjs', 'b.test.mjs', 'e.test.mjs', 'd.test.mjs', 'f.test.mjs'],
  };
  for (const total of [1, 2, 3, 9]) {
    const shards = Array.from({ length: total }, (_, i) => shardSuite(split, { index: i + 1, total }));
    for (const kind of ['unit', 'electron']) {
      assert.deepEqual(shards.flatMap((shard) => shard[kind]).sort(), [...split[kind]].sort(), `${kind} of ${total}`);
    }
  }
  assert.deepEqual(shardSuite(split, { index: 1, total: 3 }).electron, ['a.test.mjs', 'd.test.mjs', 'g.test.mjs']);
});

test('the shard argument is read, and a wrong one stops the run', () => {
  assert.deepEqual(parseShard([]), { index: 1, total: 1 });
  assert.deepEqual(parseShard(['--shard=2/3']), { index: 2, total: 3 });
  for (const args of [['--shard=0/3'], ['--shard=4/3'], ['--shard=1'], ['--shard', '1/3']]) {
    assert.throws(() => parseShard(args), /usage/u, args.join(' '));
  }
});

test('a file that a leaked child keeps open ends as a failure that names the file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'suite-deadline-'));
  try {
    const leaking = join(dir, 'leaking.test.mjs');
    const fine = join(dir, 'fine.test.mjs');
    writeFileSync(
      leaking,
      "import { spawn } from 'node:child_process';\nimport { test } from 'node:test';\ntest('leaks', () => { spawn('cat', { stdio: 'pipe' }); });\n",
    );
    writeFileSync(fine, "import { test } from 'node:test';\ntest('fine', () => undefined);\n");
    const [[bin, ...args]] = suiteCommands({ unit: [leaking, fine], electron: [] });
    const result = spawnSync(bin, args, {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, NODE_TEST_CONTEXT: undefined, TEST_FILE_DEADLINE_MS: '2000' },
      timeout: 30_000,
    });
    const output = result.stdout + result.stderr;
    assert.equal(result.status, 1, output);
    assert.match(output, /leaking\.test\.mjs did not end within 2 s/u);
    assert.doesNotMatch(output, /fine\.test\.mjs did not end/u);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
