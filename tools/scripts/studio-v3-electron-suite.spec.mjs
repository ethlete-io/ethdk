import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import {
  FILE_DEADLINE,
  REPORTERS,
  electronConcurrency,
  parsePart,
  partOfSuite,
  splitSuite,
  staleTestFolders,
  suiteCommands,
} from './studio-v3-electron-suite.mjs';
import { tempDir } from './temp-dir.mjs';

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
    ['node', FILE_DEADLINE, '--test', ...REPORTERS, 'c.test.mjs'],
    [
      'node',
      FILE_DEADLINE,
      '--test',
      ...REPORTERS,
      '--test-concurrency=6',
      'a.test.mjs',
      'b.test.mjs',
      'd.test.mjs',
      'e.test.mjs',
    ],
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
  assert.deepEqual([1, 2].flatMap((index) => filesOf(suite, [`--unit=${index}/2`])).sort(), [...suite.unit].sort());
  assert.deepEqual(filesOf(suite, ['--shard=1/3']), ['a.test.mjs', 'd.test.mjs', 'g.test.mjs']);
  assert.deepEqual(filesOf(suite, ['--shard=3/3']), ['c.test.mjs', 'f.test.mjs']);
  assert.deepEqual(filesOf(suite, []).sort(), Object.values(suite).flat().sort());
});

test('the window files are dealt by their measured seconds, and an unmeasured one counts as a middle one', () => {
  const electron = ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => `dir/${name}.test.mjs`);
  const seconds = { 'a.test.mjs': 400, 'c.test.mjs': 300, 'e.test.mjs': 90 };
  const shares = (files) =>
    [1, 2, 3].map((index) => partOfSuite({ unit: [], electron: files }, parsePart([`--shard=${index}/3`]), seconds));
  const expected = [['a'], ['c'], ['b', 'd', 'e', 'f']].map((names) => names.map((name) => `dir/${name}.test.mjs`));

  assert.deepEqual(
    shares(electron).map((share) => share.electron),
    expected,
  );
  assert.deepEqual(shares([...electron].reverse()), shares(electron));
});

test('the jobs of the workflow run every file of the suite exactly once', () => {
  const root = join(import.meta.dirname, '../..');
  const workflow = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
  const [job] = /^ {2}studio-v3-electron:\n(?:(?: {3,}.*)?\n)+/mu.exec(workflow);
  const listed = /^ +part: \[([^\]]+)\]$/mu
    .exec(job)[1]
    .split(',')
    .map((part) => part.trim());
  const [, unitStart, unitArgument, shardArgument] =
    /studio-v3-electron-suite\.mjs \$\{\{ startsWith\(matrix\.part, '([^']+)'\) && format\('([^']+)', matrix\.part\) \|\| format\('([^']+)', matrix\.part\) \}\}/u.exec(
      job,
    );
  const dir = join(root, 'apps/studio-v3/electron');
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.test.mjs'))
    .map((name) => join(dir, name));
  const split = splitSuite(files);
  const parts = listed.map((part) =>
    filesOf(split, [(part.startsWith(unitStart) ? unitArgument : shardArgument).replace('{0}', part)]),
  );

  assert.ok(files.length > 0);
  assert.deepEqual(parts.flat().sort(), files.sort());
  assert.ok(parts.every((part) => part.length > 0));
});

test('the argument is read, and a wrong one stops the run', () => {
  assert.deepEqual(parsePart([]), { unit: { index: 1, total: 1 }, electron: { index: 1, total: 1 } });
  assert.deepEqual(parsePart(['--unit']), { unit: { index: 1, total: 1 } });
  assert.deepEqual(parsePart(['--unit=1/2']), { unit: { index: 1, total: 2 } });
  assert.deepEqual(parsePart(['--shard=2/3']), { electron: { index: 2, total: 3 } });
  for (const args of [
    ['--unit=0/2'],
    ['--unit=3/2'],
    ['--unit=1'],
    ['--shard=0/3'],
    ['--shard=4/3'],
    ['--shard=1'],
    ['--shard', '1/3'],
    ['--unit', '--shard=1/3'],
  ]) {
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

test('each file gets a line with its wall seconds at the end, also a red one and one ended by its deadline', () => {
  const dir = tempDir('suite-seconds-');
  const write = (name, source) => {
    writeFileSync(join(dir, name), `import { before, test } from 'node:test';\n${source}`);
    return join(dir, name);
  };
  const wait = 'new Promise((resolve) => setTimeout(resolve, 1100))';
  const files = [
    write('slow.test.mjs', `await ${wait};\nbefore(() => ${wait});\ntest('fine', () => undefined);\n`),
    write('red.test.mjs', "test('red', () => { throw new Error('red'); });\n"),
    write('stuck.test.mjs', "test('stuck', () => { setInterval(() => undefined, 1000); });\n"),
  ];
  const [[bin, ...args]] = suiteCommands({ unit: [], electron: files }, 3);
  const result = spawnSync(bin, args, {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, NODE_TEST_CONTEXT: undefined, TEST_FILE_DEADLINE_MS: '5000' },
    timeout: 30_000,
  });
  const output = result.stdout + result.stderr;
  const seconds = Object.fromEntries(
    [...result.stdout.matchAll(/^file-seconds "(.+)": (\d+),$/gmu)].map(([, name, value]) => [name, Number(value)]),
  );

  assert.equal(result.status, 1, output);
  assert.match(output, /ℹ duration_ms/u);
  assert.deepEqual(Object.keys(seconds), ['red.test.mjs', 'slow.test.mjs', 'stuck.test.mjs'], output);
  assert.ok(seconds['slow.test.mjs'] >= 3, output);
  assert.ok(seconds['stuck.test.mjs'] >= 5, output);
});

const suiteUrl = pathToFileURL(join(import.meta.dirname, 'studio-v3-electron-suite.mjs')).href;
const makesFolder = `import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
const dir = mkdtempSync(join(tmpdir(), 'studio-v3-left-'));
`;
const waits = `test('waits', async () => {
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 62_000)'], { stdio: 'ignore', detached: true, cwd: dir });
  writeFileSync(join(import.meta.dirname, 'started'), process.pid + ',' + child.pid);
  await new Promise((resolve) => setTimeout(resolve, 60_000));
});
`;
const startRun = (body, env = {}) => {
  const dir = tempDir('suite-tmp-');
  const root = join(dir, 'tmp');
  const file = join(dir, 'leaves.test.mjs');
  mkdirSync(root);
  writeFileSync(file, makesFolder + body);
  const script = `import { runCommands, suiteCommands } from ${JSON.stringify(suiteUrl)};
process.exit(await runCommands(suiteCommands({ unit: [${JSON.stringify(file)}], electron: [] })));`;
  const child = spawn('node', ['--input-type=module', '-e', script], {
    env: { ...process.env, NODE_TEST_CONTEXT: undefined, TMPDIR: root, ...env },
    stdio: 'ignore',
  });
  return {
    child,
    started: join(dir, 'started'),
    left: () => readdirSync(root).filter((name) => /^(studio|heavy)-/u.test(name)),
  };
};
const assertStopped = (started) => {
  const { stdout } = spawnSync('ps', ['-o', 'stat=', '-p', readFileSync(started, 'utf8')], { encoding: 'utf8' });
  assert.deepEqual(
    stdout.split('\n').filter((stat) => stat && !stat.includes('Z')),
    [],
  );
};

for (const [name, body, code, env] of [
  ['green', "test('fine', () => undefined);\n", 0],
  ['red', "test('red', () => { throw new Error('red'); });\n", 1],
  ['killed', "test('killed', () => process.kill(process.pid, 'SIGKILL'));\n", 1],
  ['at the deadline', waits, 1, { TEST_FILE_DEADLINE_MS: '1500' }],
]) {
  test(`a run that ends ${name} leaves no temp folder`, { timeout: 30_000 }, async () => {
    const run = startRun(body, env);
    const [status] = await once(run.child, 'exit');
    assert.equal(status, code);
    assert.deepEqual(run.left(), []);
  });
}

for (const [signal, code] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
]) {
  test(`a run stopped by ${signal} leaves no temp folder and no process`, { timeout: 30_000 }, async () => {
    const run = startRun(waits);
    const exit = once(run.child, 'exit');
    while (!existsSync(run.started) || !readFileSync(run.started, 'utf8')) await sleep(50);
    run.child.kill(signal);
    const [status] = await exit;
    assert.equal(status, code);
    assert.deepEqual(run.left(), []);
    assertStopped(run.started);
  });
}

test('only unused studio-v3 folders of the user go, and only after 24 hours', () => {
  const root = tempDir('suite-stale-');
  const make = (name) => {
    mkdirSync(join(root, name));
    return join(root, name);
  };
  const stale = make('studio-v3-codex-aaaaaa');
  const open = make('studio-v3-open-bbbbbb');
  const named = make('studio-v3-named-cccccc');
  make('studio-names-dddddd');
  make('other');
  writeFileSync(join(root, 'studio-v3-file'), '');
  symlinkSync(join(root, 'other'), join(root, 'studio-v3-link'));
  const hour = 60 * 60 * 1000;
  const found = (hours, options = {}) =>
    staleTestFolders({
      root,
      now: Date.now() + hours * hour,
      openPaths: [join(open, 'profile')],
      processes: [{ pid: 1, text: `electron\0--user-data-dir=${named}/profile\0` }],
      ...options,
    });

  assert.deepEqual(found(25), [stale]);
  assert.deepEqual(found(23), []);
  assert.deepEqual(found(25, { uid: -1 }), []);
  assert.deepEqual(found(25, { openPaths: null }), []);
});
