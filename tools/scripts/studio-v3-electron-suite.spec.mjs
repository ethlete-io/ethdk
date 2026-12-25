import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  FILE_DEADLINE,
  electronConcurrency,
  parsePart,
  partOfSuite,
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
  'f.test.mjs': "const script = fileURLToPath(new URL('../e2e/run.mjs', import.meta.url));\nspawn('node', [script]);",
  'g.test.mjs': "spawn('node', [join(import.meta.dirname, 'plain-child.mjs')]);",
  'h.test.mjs': "spawn('node', [join(import.meta.dirname, 'window-child.mjs')]);",
  '../e2e/run.mjs': "spawn('node', [fileURLToPath(new URL('../electron/headless.mjs', import.meta.url))]);",
  'plain-child.mjs': "import { createServer } from 'vite';",
  'window-child.mjs': "import { launch } from './fixtures/app.mjs';",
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

test('a file that starts a script as a process belongs to the window files when that script starts Electron', () => {
  const split = splitSuite(['f.test.mjs', 'g.test.mjs', 'h.test.mjs'], (file) => sources[file]);
  assert.deepEqual(split, { electron: ['f.test.mjs', 'h.test.mjs'], unit: ['g.test.mjs'] });
});

test('electron concurrency follows the core count, is capped, and can be overridden', () => {
  assert.equal(electronConcurrency(4, undefined), 2);
  assert.equal(electronConcurrency(1, undefined), 1);
  assert.equal(electronConcurrency(32, undefined), 6);
  assert.equal(electronConcurrency(4, '3'), 3);
});

const suite = {
  unit: ['u1.test.mjs', 'u2.test.mjs'],
  electron: ['g.test.mjs', 'a.test.mjs', 'c.test.mjs', 'b.test.mjs', 'e.test.mjs', 'd.test.mjs', 'f.test.mjs'],
};
const filesOf = (split, args) => Object.values(partOfSuite(split, parsePart(args))).flat();

test('the plain files run apart from the window files, which are dealt out one by one', () => {
  assert.deepEqual(filesOf(suite, ['--unit']), suite.unit);
  assert.deepEqual(filesOf(suite, ['--shard=1/3']), ['a.test.mjs', 'd.test.mjs', 'g.test.mjs']);
  assert.deepEqual(filesOf(suite, ['--shard=3/3']), ['c.test.mjs', 'f.test.mjs']);
  assert.deepEqual(filesOf(suite, []).sort(), Object.values(suite).flat().sort());
});

test('the jobs of the workflow run every file of the suite exactly once', () => {
  const root = join(import.meta.dirname, '../..');
  const workflow = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
  const [job] = /^ {2}studio-v3-electron:\n(?:(?: {3,}.*)?\n)+/mu.exec(workflow);
  const listed = /^ +part: \[([^\]]+)\]$/mu
    .exec(job)[1]
    .split(',')
    .map((part) => part.trim());
  const [, unitValue, unitArgument, shardArgument] =
    /studio-v3-electron-suite\.mjs \$\{\{ matrix\.part == '(\w+)' && '([^']+)' \|\| format\('([^']+)', matrix\.part\) \}\}/u.exec(
      job,
    );
  const dir = join(root, 'apps/studio-v3/electron');
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.test.mjs'))
    .map((name) => join(dir, name));
  const split = splitSuite(files);
  const parts = listed.map((part) =>
    filesOf(split, [part === unitValue ? unitArgument : shardArgument.replace('{0}', part)]),
  );

  assert.ok(files.length > 0);
  assert.deepEqual(parts.flat().sort(), files.sort());
  assert.ok(parts.every((part) => part.length > 0));
});

test('the argument is read, and a wrong one stops the run', () => {
  assert.deepEqual(parsePart([]), { unit: true, index: 1, total: 1 });
  assert.deepEqual(parsePart(['--unit']), { unit: true, index: 0, total: 0 });
  assert.deepEqual(parsePart(['--shard=2/3']), { unit: false, index: 2, total: 3 });
  for (const args of [['--shard=0/3'], ['--shard=4/3'], ['--shard=1'], ['--shard', '1/3'], ['--unit', '--shard=1/3']]) {
    assert.throws(() => parsePart(args), /usage/u, args.join(' '));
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

test('a file whose thread waits in a file call ends with its children and names what is open', () => {
  const dir = mkdtempSync(join(tmpdir(), 'suite-deadline-'));
  const pidsFile = join(dir, 'pids');
  const running = () =>
    spawnSync('ps', ['-o', 'pid=,stat=', '-p', readFileSync(pidsFile, 'utf8')], { encoding: 'utf8' })
      .stdout.split('\n')
      .filter((line) => line && !line.includes('Z'))
      .map((line) => Number.parseInt(line, 10));
  try {
    const stuck = join(dir, 'stuck.test.mjs');
    writeFileSync(
      stuck,
      `import { execFileSync, spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
test('waits', async () => {
  const child = spawn('sleep', ['61'], { stdio: 'inherit' });
  writeFileSync(${JSON.stringify(pidsFile)}, process.pid + ',' + child.pid);
  execFileSync('mkfifo', ['fifo']);
  await readFile('fifo');
});
`,
    );
    const [[bin, ...args]] = suiteCommands({ unit: [stuck], electron: [] });
    const result = spawnSync(bin, args, {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, NODE_TEST_CONTEXT: undefined, TEST_FILE_DEADLINE_MS: '2000' },
      timeout: 20_000,
    });
    const output = result.stdout + result.stderr;
    assert.equal(result.error, undefined, output);
    assert.equal(result.status, 1, output);
    assert.match(output, /stuck\.test\.mjs did not end within 2 s/u);
    assert.match(output, /open: .*FSReqPromise/u);
    assert.match(output, /child \d+: sleep 61/u);
    assert.deepEqual(running(), []);
  } finally {
    for (const pid of running()) process.kill(pid, 'SIGKILL');
    rmSync(dir, { recursive: true, force: true });
  }
});
