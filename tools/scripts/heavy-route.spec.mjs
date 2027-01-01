import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { gitSpawn } from './git-test-env.mjs';
import {
  jobIsPinned,
  jobStartsElectron,
  jobMachine,
  jobMayNeedLinuxBrowser,
  macRunsInLinux,
  mayOverflowToMac,
  MACHINES,
  machineOrder,
  probeScript,
  probeVerdict,
  remoteSuite,
} from './heavy-route.mjs';
import { NO_VERDICT_EXIT } from './remote-run.mjs';
import { tempDir } from './temp-dir.mjs';

const heavy = new URL('./heavy.mjs', import.meta.url).pathname;
const holders = new Set();

after(() => {
  for (const child of holders) {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      // already gone
    }
  }
});

const cleanEnv = () => {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('GIT_') || key.startsWith('HEAVY_')) delete env[key];
  delete env['REMOTE_RUN_NO_REGISTRY'];
  return env;
};

const git = (cwd, ...args) => {
  const result = gitSpawn(args, { cwd, encoding: 'utf8', env: cleanEnv() });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};

const setup = ({ sshExit = 0 } = {}) => {
  const dir = realpathSync(tempDir('heavy-route-spec-'));
  const repo = join(dir, 'other repo');
  mkdirSync(join(repo, 'pkg'), { recursive: true });
  mkdirSync(join(dir, 'tmp'));
  git(repo, 'init', '--quiet');
  git(repo, 'config', 'user.email', 'spec@localhost');
  git(repo, 'config', 'user.name', 'spec');
  writeFileSync(join(repo, 'pkg', 'a.txt'), 'committed\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '--quiet', '-m', 'init');

  const ssh = join(dir, 'fake-ssh');
  writeFileSync(
    ssh,
    `#!/bin/sh
echo "$@" >> ${JSON.stringify(join(dir, 'ssh.calls'))}
cat >/dev/null
case "$5" in *@*) host=rack ;; *) host=mac ;; esac
probe=${JSON.stringify(dir)}/probe-$host
if [ -f "$probe" ]; then cat "$probe"; exit 1; fi
echo free_kb=99999999 disk=home
echo heavy-probe-ok
exit ${sshExit}
`,
  );
  chmodSync(ssh, 0o755);
  const runner = join(dir, 'fake-remote-run.mjs');
  writeFileSync(
    runner,
    `import { appendFileSync, existsSync, readFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(join(dir, 'remote.calls'))}, JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), noRegistry: process.env.REMOTE_RUN_NO_REGISTRY, seedNow: process.env.E2E_SEED_NOW }) + '\\n');
console.log('remote-out');
const host = process.argv[process.argv.indexOf('--host') + 1];
process.exit(existsSync(${JSON.stringify(dir)} + '/exit-' + host) ? Number(readFileSync(${JSON.stringify(dir)} + '/exit-' + host, 'utf8')) : 5);
`,
  );
  const env = {
    ...cleanEnv(),
    TMPDIR: join(dir, 'tmp'),
    HEAVY_LOCK_PREFIX: join(dir, 'lock'),
    HEAVY_POLL_MS: '50',
    HEAVY_MAX_LOAD: '100000',
    HEAVY_SSH: ssh,
    HEAVY_REMOTE_RUN: runner,
    HEAVY_SEED_NOW_COMMAND: 'echo 1764000000',
    RUN_REGISTRY_DIR: join(dir, 'runs'),
    RUN_MACHINE: 'tank',
  };
  const runHeavy = (args, cwd = repo) =>
    spawnSync(process.execPath, [heavy, 'run', ...args], { cwd, env, encoding: 'utf8', timeout: 20_000 });
  const remoteCalls = () => {
    try {
      return readFileSync(join(dir, 'remote.calls'), 'utf8').trim().split('\n').map(JSON.parse);
    } catch {
      return [];
    }
  };
  const entries = () =>
    readdirSync(join(dir, 'runs'))
      .filter((name) => name.endsWith('.json'))
      .map((name) => JSON.parse(readFileSync(join(dir, 'runs', name), 'utf8')));
  const hold = (lock) => {
    const child = spawn('flock', [lock, 'sleep', '60'], { detached: true, stdio: 'ignore' });
    holders.add(child);
    return child;
  };
  return { dir, repo, env, runHeavy, remoteCalls, entries, hold };
};

const DEADLINE_MS = 30_000;

const waitForLock = (lock) => {
  for (const started = Date.now(); Date.now() - started < DEADLINE_MS;) {
    if (spawnSync('flock', ['-n', lock, 'true']).status !== 0) return;
    spawnSync('sleep', ['0.05']);
  }
  assert.fail(`${lock} was never taken`);
};

const startHeavy = ({ repo, env }, args) => {
  const child = spawn(process.execPath, [heavy, 'run', ...args], { cwd: repo, env, detached: true });
  holders.add(child);
  const run = { out: '', err: '' };
  child.stdout.on('data', (d) => (run.out += d));
  child.stderr.on('data', (d) => (run.err += d));
  const closed = new Promise((r) => child.on('close', (code, signal) => r(code ?? signal)));
  run.waitFor = async (pattern) => {
    for (const started = Date.now(); !pattern.test(run.err) && Date.now() - started < DEADLINE_MS;)
      await new Promise((r) => setTimeout(r, 50));
    assert.match(run.err, pattern);
  };
  run.end = () => {
    let timer;
    const late = new Promise((r) => (timer = setTimeout(() => r('still running'), DEADLINE_MS)));
    return Promise.race([closed, late]).finally(() => clearTimeout(timer));
  };
  run.stop = async () => {
    child.kill('SIGTERM');
    assert.ok([143, 'SIGTERM'].includes(await run.end()), `heavy.mjs ignored SIGTERM while waiting:\n${run.err}`);
  };
  return run;
};

test('a command goes to the machine of its job class', () => {
  const table = [
    [['npx', 'nx', 'lint', 'cli'], 'rack'],
    [['npx nx run-many -t test --projects=components'], 'rack'],
    [['node', '--test', 'tools/scripts/a.spec.mjs', 'tools/scripts/b.spec.mjs'], 'rack'],
    [['npx', 'vitest', 'run', '--coverage'], 'rack'],
    [['npx', 'vitest', 'related', '--run', 'libs/studio/src/lib/design/thumb.spec.ts'], 'rack'],
    [['npx', 'vitest', '--run', 'libs/none/plain.spec.ts'], 'mac'],
    [['npx', 'playwright', 'test', '--project=webkit'], 'mac'],
    [['yarn', 'studio:e2e', '--engine', 'webkit', '--workers', '2'], 'tank'],
    [['node', 'apps/ethlete-studio/e2e/canvas.e2e.mjs', '--engine', 'webkit'], 'tank'],
    [['npx', 'nx', 'lint', 'cli', '--fix'], 'tank'],
    [['npx', 'prettier', '--write', 'a.ts'], 'tank'],
    [['npx', 'playwright', 'test', '--project=visual'], 'tank'],
    [['npx', 'nx', 'run', 'cli:build'], 'tank'],
    [['npx', 'nx', 'e2e', 'ethlete-studio'], 'tank'],
    [['node', 'dist/libs/cli/bin.js', 'design', 'check'], 'tank'],
    [['sh', '-c', 'echo hi'], 'tank'],
  ];
  for (const [command, machine] of table) assert.equal(jobMachine(command), machine, command.join(' '));
});

const VISUAL_CONFIG = (use) => `export default defineConfig({
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'visual', use: { ...devices['Desktop Chrome']${use} }, workers: 1 },
    { name: 'hosts', use: { timezoneId: 'Europe/Berlin', launchOptions: { args: ['--disable-lcd-text'] } } },
  ],
});
`;
const PINNED = ", timezoneId: 'Europe/Berlin', launchOptions: { slowMo, args: ['--disable-lcd-text'] }";

const visualRepo = (use) => {
  const dir = realpathSync(tempDir('heavy-route-visual-'));
  mkdirSync(join(dir, 'apps/e2e'), { recursive: true });
  writeFileSync(join(dir, 'apps/e2e/playwright.config.ts'), VISUAL_CONFIG(use));
  writeFileSync(join(dir, 'playwright.config.ts'), VISUAL_CONFIG(use));
  return dir;
};

test('a visual project goes to rack only when its config pins the time zone and greyscale text', () => {
  const visual = ['npx', 'playwright', 'test', '--config', 'apps/e2e/playwright.config.ts', '--project=visual'];
  const pinned = visualRepo(PINNED);
  assert.equal(jobMachine(visual, pinned), 'rack');
  assert.equal(jobMachine(['npx', 'playwright', 'test', '--project', 'visual'], pinned), 'rack');
  assert.equal(
    jobMachine(['npx playwright test --config=apps/e2e/playwright.config.ts --project=visual'], pinned),
    'rack',
  );
  assert.equal(jobMachine([...visual, '--update-snapshots'], pinned), 'tank');
  assert.equal(jobMachine(['npx', 'playwright', 'test', '--project=chromium', '--grep', 'visual'], pinned), 'tank');
  assert.equal(jobMachine(visual, visualRepo('')), 'tank');
  assert.equal(jobMachine(visual, visualRepo(", timezoneId: 'Europe/Berlin'")), 'tank');
  assert.equal(jobMachine(visual, visualRepo(", launchOptions: { args: ['--disable-lcd-text'] }")), 'tank');
  assert.equal(jobMachine(visual, realpathSync(tempDir('heavy-route-noconfig-'))), 'tank');
});

test('a pinned visual run goes to rack and falls back to tank when rack is down', () => {
  const visual = ['npx', 'playwright', 'test', '--config', 'apps/e2e/playwright.config.ts', '--project=visual'];
  const up = setup();
  mkdirSync(join(up.repo, 'apps/e2e'), { recursive: true });
  writeFileSync(join(up.repo, 'apps/e2e/playwright.config.ts'), VISUAL_CONFIG(PINNED));
  assert.equal(up.runHeavy(['--', ...visual]).status, 5);
  const [call] = up.remoteCalls();
  assert.equal(call.argv[call.argv.indexOf('--host') + 1], 'rack');
  assert.equal(up.entries()[0].machine, 'rack');

  const down = setup({ sshExit: 255 });
  mkdirSync(join(down.repo, 'apps/e2e'), { recursive: true });
  writeFileSync(join(down.repo, 'apps/e2e/playwright.config.ts'), VISUAL_CONFIG(PINNED));
  writeFileSync(join(down.repo, 'run.sh'), 'echo visual-ran-local\n');
  const result = down.runHeavy(['--', 'sh', 'run.sh', '--config', 'apps/e2e/playwright.config.ts', '--project=visual']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /visual-ran-local/);
  assert.match(result.stderr, /rack does not answer, skipping it/);
  assert.deepEqual(down.remoteCalls(), []);
});

const visualHeavy = (extra, env) => {
  const run = setup();
  run.env.HEAVY_SEED_NOW_COMMAND = env.seed;
  mkdirSync(join(run.repo, 'apps/e2e'), { recursive: true });
  writeFileSync(join(run.repo, 'apps/e2e/playwright.config.ts'), VISUAL_CONFIG(PINNED));
  writeFileSync(join(run.repo, 'run.sh'), 'echo visual-ran-local\n');
  const visual = ['--config', 'apps/e2e/playwright.config.ts', '--project=visual'];
  return { run, result: run.runHeavy([...extra, '--', 'sh', 'run.sh', ...visual]) };
};

test('a routed visual run forwards the servers and API and passes E2E_SEED_NOW', () => {
  const { run, result } = visualHeavy(['--forward', '8000'], { seed: 'echo 1764000000' });
  assert.equal(result.status, 5, result.stderr);
  const [call] = run.remoteCalls();
  const forwards = call.argv.flatMap((word, i) => (call.argv[i - 1] === '--forward' ? [word] : []));
  assert.deepEqual(forwards.sort(), ['4300', '4301', '4302', '4303', '4304', '4310', '8000']);
  assert.equal(call.argv[call.argv.indexOf('--env') + 1], 'E2E_SEED_NOW');
  assert.equal(call.seedNow, '1764000000');
});

test('a visual run whose seed cannot be read stays on tank', () => {
  const { run, result } = visualHeavy([], { seed: 'exit 3' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /visual-ran-local/);
  assert.match(result.stderr, /E2E_SEED_NOW could not be read on tank/);
  assert.deepEqual(run.remoteCalls(), []);
});

test('the remote suite keeps the caller directory and quoting', () => {
  assert.equal(remoteSuite(['npx', 'vitest', 'run'], ''), 'npx vitest run');
  assert.equal(remoteSuite(['sh', '-c', "echo 'a b'"], 'libs/x y'), `cd 'libs/x y' && sh -c 'echo '\\''a b'\\'''`);
});

test('a lint run goes to rack with a snapshot of the working tree and registers rack', () => {
  const { repo, runHeavy, remoteCalls, entries } = setup();
  writeFileSync(join(repo, 'pkg', 'a.txt'), 'dirty\n');
  writeFileSync(join(repo, 'new.txt'), 'untracked\n');
  const headBefore = git(repo, 'rev-parse', 'HEAD');

  const result = runHeavy(['--', 'npx', 'nx', 'lint', 'cli']);

  assert.equal(result.status, 5, result.stderr);
  assert.match(result.stdout, /remote-out/);
  const [call] = remoteCalls();
  const at = (flag) => call.argv[call.argv.indexOf(flag) + 1];
  assert.equal(at('--host'), 'rack');
  assert.ok(call.argv.includes('--linux'));
  assert.equal(at('--slot'), 'heavy-other-repo-1');
  assert.equal(call.argv.at(-1), 'npx nx lint cli');
  assert.equal(call.noRegistry, '1');
  assert.equal(git(repo, 'show', `${at('--ref')}:pkg/a.txt`), 'dirty');
  assert.equal(git(repo, 'show', `${at('--ref')}:new.txt`), 'untracked');
  assert.equal(git(repo, 'rev-parse', 'HEAD'), headBefore);
  assert.equal(git(repo, 'diff', '--cached', '--name-only'), '');
  assert.equal(git(repo, 'status', '--porcelain'), 'M pkg/a.txt\n?? new.txt');

  const [entry] = entries();
  assert.equal(entry.machine, 'rack');
  assert.equal(entry.exitCode, 5);
  assert.match(readFileSync(entry.log, 'utf8'), /\[heavy\] rack slot 1\nremote-out/);
});

test('a call from a subdirectory of another repo runs there on the remote side', () => {
  const { repo, runHeavy, remoteCalls } = setup();
  const result = runHeavy(['--', 'npx', 'nx', 'lint', 'cli'], join(repo, 'pkg'));
  assert.equal(result.status, 5, result.stderr);
  const [call] = remoteCalls();
  assert.equal(call.cwd, repo);
  assert.equal(call.argv.at(-1), 'cd pkg && npx nx lint cli');
  assert.equal(call.argv[call.argv.indexOf('--ref') + 1], git(repo, 'rev-parse', 'HEAD'));
});

test('a worktree of the other repo shares the remote slots of its main checkout', () => {
  const { dir, repo, runHeavy, remoteCalls } = setup();
  const worktree = join(dir, 'other-repo-b-60');
  git(repo, 'worktree', 'add', '--quiet', '--detach', worktree);
  assert.equal(runHeavy(['--', 'npx', 'nx', 'lint', 'cli'], worktree).status, 5);
  const [call] = remoteCalls();
  assert.equal(call.cwd, worktree);
  assert.equal(call.argv[call.argv.indexOf('--slot') + 1], 'heavy-other-repo-1');
});

test('a clone of a local repo, also a clone of that clone, shares the remote slots of the source repository', () => {
  const { dir, repo, runHeavy, remoteCalls } = setup();
  const clone = join(dir, 'heavy-c7');
  const second = join(dir, 'heavy-keep4');
  git(dir, 'clone', '--quiet', repo, clone);
  git(dir, 'clone', '--quiet', `file://${clone}`, second);
  for (const cwd of [clone, second]) assert.equal(runHeavy(['--', 'npx', 'nx', 'lint', 'cli'], cwd).status, 5);
  assert.deepEqual(
    remoteCalls().map((call) => call.argv[call.argv.indexOf('--slot') + 1]),
    ['heavy-other-repo-1', 'heavy-other-repo-1'],
  );
});

test('a repo whose origin is not a local repository keeps its own folder name for its slots', () => {
  const { repo, runHeavy, remoteCalls } = setup();
  git(repo, 'remote', 'add', 'origin', 'git@github.com:acme/another-name.git');
  assert.equal(runHeavy(['--', 'npx', 'nx', 'lint', 'cli']).status, 5);
  const [call] = remoteCalls();
  assert.equal(call.argv[call.argv.indexOf('--slot') + 1], 'heavy-other-repo-1');
});

test('a rack job runs on tank when rack is down', () => {
  const { runHeavy, remoteCalls, entries } = setup({ sshExit: 255 });
  const result = runHeavy(['--', 'sh', '-c', 'echo lint-ran-local; exit 3']);
  assert.equal(result.status, 3);
  assert.match(result.stdout, /lint-ran-local/);
  assert.match(result.stderr, /rack does not answer, skipping it/);
  assert.deepEqual(remoteCalls(), []);
  assert.equal(entries()[0].machine, 'tank');
});

test('a rack job runs on tank when all rack slots are taken and tank is free', () => {
  const { dir, runHeavy, remoteCalls, entries, hold } = setup();
  for (const n of [1, 2, 3, 4, 5, 6]) {
    hold(join(dir, `lock.rack-${n}.lock`));
    waitForLock(join(dir, `lock.rack-${n}.lock`));
  }
  const result = runHeavy(['--', 'sh', '-c', 'echo lint-ran-local']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /lint-ran-local/);
  assert.match(result.stderr, /rack slots are taken, running on tank/);
  assert.deepEqual(remoteCalls(), []);
  const [entry] = entries();
  assert.equal(entry.machine, 'tank');
  assert.match(readFileSync(entry.log, 'utf8'), /\[heavy\] slot 1\n(\[own-scope\] .*\n)?lint-ran-local/);
});

test('--on and HEAVY_ROUTE=off pick the machine by hand', () => {
  const { runHeavy, remoteCalls, env } = setup();
  assert.equal(runHeavy(['--on', 'mac', '--', 'sh', '-c', 'echo x']).status, 5);
  assert.equal(remoteCalls()[0].argv[remoteCalls()[0].argv.indexOf('--host') + 1], 'mac');
  env.HEAVY_ROUTE = 'off';
  assert.equal(runHeavy(['--', 'sh', '-c', 'echo lint; exit 0']).status, 0);
  assert.equal(remoteCalls().length, 1);
  assert.equal(runHeavy(['--on', 'moon', '--', 'true']).status, 2);
});

test('--env, --forward and --yarn-cache reach remote-run, --yarn-cache only for rack', () => {
  const { runHeavy, remoteCalls } = setup();
  const args = ['--env', 'NPM_TOKEN', '--forward', '8000', '--yarn-cache', '--', 'npx', 'nx', 'lint', 'cli'];
  assert.equal(runHeavy(['--on', 'rack', ...args]).status, 5);
  assert.equal(runHeavy(['--on', 'mac', ...args]).status, 5);
  const [rack, mac] = remoteCalls();
  const own = (call) => call.argv.slice(call.argv.indexOf('--slot') + 2, call.argv.indexOf('--'));
  assert.deepEqual(own(rack), ['--env', 'NPM_TOKEN', '--forward', '8000', '--yarn-cache']);
  assert.deepEqual(own(mac), ['--env', 'NPM_TOKEN', '--forward', '8000']);
  assert.equal(runHeavy(['--yarnCache', 'x', '--', 'true']).status, 2);
});

test('a rack run whose command cannot be read gets the Electron sandbox profile', () => {
  const { runHeavy, remoteCalls } = setup();
  const commands = [
    ['bash', 'run.sh'],
    ['sh', 'checks/all'],
    ['./run.sh'],
    ['sh', '-c', 'node --test "$SPEC"'],
    ['sh', '-c', 'echo x'],
  ];
  for (const command of commands) runHeavy(['--on', 'rack', '--', ...command]);
  assert.deepEqual(
    remoteCalls().map(({ argv }) => argv.slice(0, argv.indexOf('--')).includes('--electron')),
    [true, true, true, true, false],
  );
});

test('a movable job leaves a loaded tank for the first usable remote, and waits on tank when none is', () => {
  const order = (preferred, { movable = true, loaded = true, up = ['rack', 'mac'] } = {}) =>
    machineOrder({ preferred, movable, tankLoaded: () => loaded, usable: (machine) => up.includes(machine) });

  assert.deepEqual(order('tank', { loaded: false }), ['tank']);
  assert.deepEqual(order('tank'), ['rack', 'mac', 'tank']);
  assert.deepEqual(order('tank', { up: ['mac'] }), ['mac', 'tank']);
  assert.deepEqual(order('tank', { up: [] }), ['tank']);
  assert.deepEqual(order('tank', { movable: false }), ['tank']);
  assert.deepEqual(order('rack', { loaded: false }), ['rack', 'tank']);
  assert.deepEqual(order('rack'), ['rack', 'mac', 'tank']);
  assert.deepEqual(order('rack', { up: ['mac'] }), ['mac', 'tank']);
  assert.deepEqual(order('mac'), ['mac', 'rack', 'tank']);
  assert.deepEqual(order('mac', { movable: false, up: [] }), ['tank']);
});

test('a machine whose WSL fails or whose disk is full is unusable', () => {
  assert.match(probeScript('rack'), /df -Pk \/f \| .*disk=F:/);
  assert.match(probeScript('rack'), /wsl\.exe -d ethlete --exec bash -c .*docker info/);
  assert.doesNotMatch(probeScript('mac'), /wsl/);
  const ok = 'free_kb=99999999 disk=C:\nfree_kb=99999999 disk=wsl\nheavy-probe-ok\n';
  assert.deepEqual(probeVerdict({ status: 0, stdout: ok }), { usable: true });
  assert.deepEqual(probeVerdict({ status: 255, stdout: '' }), { usable: false, reason: 'does not answer' });
  assert.deepEqual(probeVerdict({ status: null, stdout: '' }), { usable: false, reason: 'does not answer' });
  assert.deepEqual(probeVerdict({ status: 0, stdout: 'free_kb=3145728 disk=C:\nheavy-probe-ok\n' }), {
    usable: false,
    reason: 'has 3.0 GB free on C:',
  });
  assert.deepEqual(probeVerdict({ status: 127, stdout: 'free_kb=99999999 disk=C:\n' }), {
    usable: false,
    reason: 'fails its probe (exit 127)',
  });
});

test('a Mac throttled below half its CPU speed is unusable', () => {
  assert.match(probeScript('mac'), /pmset -g therm/);
  assert.doesNotMatch(probeScript('rack'), /pmset/);
  const probe = (speed) => `free_kb=99999999 disk=home\ncpu_speed_limit=${speed}\nheavy-probe-ok\n`;
  assert.deepEqual(probeVerdict({ status: 0, stdout: probe(100) }), { usable: true });
  assert.deepEqual(probeVerdict({ status: 0, stdout: probe(22) }), {
    usable: false,
    reason: 'is throttled to 22% CPU speed',
  });
});

test('jobs that write the tree, compare pictures, need cargo or a tank server stay pinned to tank', () => {
  assert.equal(jobIsPinned(['npx', 'nx', 'build', 'core']), false);
  assert.equal(jobIsPinned(['npx', 'nx', 'e2e', 'timetrack-e2e']), false);
  assert.equal(jobIsPinned(['npx', 'nx', 'lint', 'core', '--fix']), true);
  assert.equal(jobIsPinned(['npx', 'playwright', 'test', '--project=visual']), true);
  assert.equal(jobIsPinned(['yarn', 'studio:e2e']), true);
  assert.equal(jobIsPinned(['npx', 'nx', 'run', 'storybook:test-storybook']), true);
});

const loadTank = ({ dir, env, hold }) => {
  env.HEAVY_SLOTS = '1';
  const holder = hold(join(dir, 'lock.lock'));
  waitForLock(join(dir, 'lock.lock'));
  return holder;
};

test('a --movable build runs on rack while tank is loaded', () => {
  const ctx = setup();
  loadTank(ctx);
  const result = ctx.runHeavy(['--movable', '--', 'npx', 'nx', 'build', 'core']);
  assert.equal(result.status, 5, result.stderr);
  assert.match(result.stderr, /tank is loaded, trying rack, mac, tank/);
  const [call] = ctx.remoteCalls();
  assert.equal(call.argv[call.argv.indexOf('--host') + 1], 'rack');
  assert.equal(ctx.entries()[0].machine, 'rack');
});

test('a build without --movable waits for a loaded tank', async () => {
  const ctx = setup();
  const tank = loadTank(ctx);
  const run = startHeavy(ctx, ['--', 'sh', '-c', 'echo build-ran-local']);
  await run.waitFor(/all 1 slots are taken/);
  process.kill(-tank.pid, 'SIGKILL');
  assert.equal(await run.end(), 0, run.err);
  assert.match(run.out, /build-ran-local/);
  assert.deepEqual(ctx.remoteCalls(), []);
});

test('a loaded tank skips an unusable rack for mac', () => {
  const ctx = setup();
  loadTank(ctx);
  writeFileSync(join(ctx.dir, 'probe-rack'), 'free_kb=3145728 disk=C:\n');
  const result = ctx.runHeavy(['--', 'npx', 'nx', 'test', 'core']);
  assert.equal(result.status, 5, result.stderr);
  assert.match(result.stderr, /rack has 3\.0 GB free on C:, skipping it/);
  const [call] = ctx.remoteCalls();
  assert.equal(call.argv[call.argv.indexOf('--host') + 1], 'mac');
  assert.equal(call.argv.includes('--linux'), false);
  assert.equal(ctx.entries()[0].machine, 'mac');
});

test('a remote run without a verdict moves on to the next machine', () => {
  const ctx = setup();
  loadTank(ctx);
  writeFileSync(join(ctx.dir, 'exit-rack'), String(NO_VERDICT_EXIT));
  const result = ctx.runHeavy(['--', 'npx', 'nx', 'test', 'core']);
  assert.equal(result.status, 5, result.stderr);
  assert.match(result.stderr, /rack ended without a verdict, trying the next machine/);
  assert.deepEqual(
    ctx.remoteCalls().map(({ argv }) => argv[argv.indexOf('--host') + 1]),
    ['rack', 'mac'],
  );
  assert.equal(ctx.entries()[0].machine, 'mac');
});

test('a rack job runs on tank when its rack run ends without a verdict', () => {
  const ctx = setup();
  writeFileSync(join(ctx.dir, 'exit-rack'), String(NO_VERDICT_EXIT));
  const result = ctx.runHeavy(['--', 'sh', '-c', 'echo ran-on-tank vitest']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /ran-on-tank vitest/);
  assert.equal(ctx.remoteCalls().length, 1);
});

test('with every slot on every machine taken a run waits for the first free one', async () => {
  const ctx = setup();
  const tank = loadTank(ctx);
  for (const lock of [...[1, 2, 3, 4, 5, 6].map((n) => `lock.rack-${n}.lock`), 'lock.mac-1.lock']) {
    ctx.hold(join(ctx.dir, lock));
    waitForLock(join(ctx.dir, lock));
  }
  const run = startHeavy(ctx, ['--movable', '--', 'sh', '-c', 'echo e2e-ran-local']);
  await run.waitFor(/all 8 slots are taken/);
  process.kill(-tank.pid, 'SIGKILL');
  assert.equal(await run.end(), 0, run.err);
  assert.match(run.out, /e2e-ran-local/);
  assert.match(run.err, /rack, mac slots are taken, running on tank/);
});

test('a --cpus run never falls back to an unlimited tank run', async () => {
  const ctx = setup();
  const { dir, runHeavy, remoteCalls, hold } = ctx;
  const limited = ['--on', 'rack', '--cpus', '0.25', '--', 'sh', '-c', 'echo ran-unlimited'];
  writeFileSync(join(dir, 'exit-rack'), String(NO_VERDICT_EXIT));
  const noVerdict = runHeavy(limited);
  assert.notEqual(noVerdict.status, 0);
  assert.doesNotMatch(noVerdict.stdout, /ran-unlimited/);
  assert.equal(remoteCalls()[0].argv[remoteCalls()[0].argv.indexOf('--cpus') + 1], '0.25');

  for (const n of [1, 2, 3, 4, 5, 6]) {
    hold(join(dir, `lock.rack-${n}.lock`));
    waitForLock(join(dir, `lock.rack-${n}.lock`));
  }
  const busy = startHeavy(ctx, limited);
  await busy.waitFor(/all 6 slots are taken/);
  await busy.stop();
  assert.doesNotMatch(busy.out, /ran-unlimited/);
});

test('a run that may draw in a browser never goes to the Mac', () => {
  const dir = tempDir('heavy-browser-spec-');
  writeFileSync(join(dir, 'draws.spec.ts'), "import { chromium } from 'playwright';\n");
  writeFileSync(join(dir, 'plain.spec.ts'), "it('adds', () => {});\n");

  assert.equal(jobMachine(['npx', 'vitest', '--run', 'plain.spec.ts'], dir), 'mac');
  assert.equal(jobMachine(['npx', 'vitest', '--run', 'draws.spec.ts'], dir), 'rack');
  assert.equal(jobMachine(['npx', 'vitest', 'related', '--run', 'part.ts', 'plain.spec.ts'], dir), 'rack');
  assert.equal(jobMayNeedLinuxBrowser(['npx', 'vitest', '--changed', '--run'], dir), true);
  assert.equal(jobMayNeedLinuxBrowser(['npx', 'vitest', '--run', 'plain.spec.ts'], dir), false);
  assert.equal(jobMayNeedLinuxBrowser(['yarn', 'build'], dir), false);
});

test('a vitest related run on a loaded tank with rack down waits on tank, never on the Mac', async () => {
  const ctx = setup();
  loadTank(ctx);
  writeFileSync(join(ctx.dir, 'probe-rack'), 'free_kb=3145728 disk=C:\n');
  const run = startHeavy(ctx, [
    '--movable',
    '--',
    'sh',
    '-c',
    'exit 0',
    'vitest',
    'related',
    '--run',
    'a.ts',
    'b.spec.ts',
  ]);
  await run.waitFor(/all 1 slots are taken/);
  await run.stop();
  assert.deepEqual(ctx.remoteCalls(), [], run.err);
  assert.match(run.err, /rack has 3\.0 GB free on C:, skipping it/);
});

test('a run waiting for a slot ends on the first SIGTERM, whenever it lands in the poll cycle', async () => {
  const ctx = setup();
  loadTank(ctx);
  ctx.env.HEAVY_ROUTE = 'off';
  for (let i = 0; i < 10; i++) {
    const run = startHeavy(ctx, ['--', 'sh', '-c', 'echo ran-after-sigterm']);
    await run.waitFor(/all 1 slots are taken/);
    await new Promise((r) => setTimeout(r, i * 15));
    await run.stop();
    assert.doesNotMatch(run.out, /ran-after-sigterm/);
  }
});

test('an Electron test goes to rack, an app launch stays on tank, a unit spec of the same folder goes to mac', () => {
  const dir = realpathSync(tempDir('heavy-route-electron-'));
  mkdirSync(join(dir, 'apps/s/electron'), { recursive: true });
  writeFileSync(
    join(dir, 'apps/s/electron/e2e.test.mjs'),
    "const headless = new URL('./headless.mjs', import.meta.url);\n",
  );
  writeFileSync(join(dir, 'apps/s/electron/unit.test.mjs'), "import test from 'node:test';\n");
  const e2e = ['node', '--test', 'apps/s/electron/e2e.test.mjs'];
  const unit = ['node', '--test', 'apps/s/electron/unit.test.mjs'];
  assert.equal(jobStartsElectron(e2e, dir), true);
  assert.equal(jobMachine(e2e, dir), 'rack');
  assert.equal(jobIsPinned(e2e), false);
  assert.equal(
    jobMachine(['node', '--test', 'apps/s/electron/unit.test.mjs', 'apps/s/electron/e2e.test.mjs'], dir),
    'rack',
  );
  assert.equal(jobMachine(['node', '--test', 'apps/s/electron/*.test.mjs'], dir), 'rack');
  assert.equal(jobMachine(['node', 'apps/s/electron/headless.mjs'], dir), 'tank');
  assert.equal(jobIsPinned(['node', 'apps/s/electron/headless.mjs']), true);
  assert.equal(jobStartsElectron(unit, dir), false);
  assert.equal(jobMachine(unit, dir), 'mac');
  writeFileSync(join(dir, 'apps/s/electron/xvfb.test.mjs'), "import { startXvfb } from './xvfb-display.mjs';\n");
  for (const command of [
    ['node', '--test', 'apps/s/electron'],
    ['node', '--test', 'apps/s/electron/'],
    ['node', '--test', 'apps/s/electron/xvfb.test.mjs'],
    ['node', 'tools/scripts/studio-v3-electron-suite.mjs'],
    ['yarn', 'test:studio-v3-electron'],
  ]) {
    assert.equal(jobMachine(command, dir), 'rack', command.join(' '));
    assert.equal(jobIsPinned(command), false, command.join(' '));
  }
});

test('a spec that starts Electron only through an imported fixture runs in the Linux VM of mac', () => {
  const dir = tempDir('heavy-electron-import-');
  const files = {
    'apps/s/electron/fixtures/app.mjs': "const headless = new URL('../headless.mjs', import.meta.url);\n",
    'apps/s/electron/fixtures/studio.mjs': "import { app } from './app.mjs';\n",
    'apps/s/electron/flow.test.mjs': "import { studio } from './fixtures/studio.mjs';\n",
  };
  mkdirSync(join(dir, 'apps/s/electron/fixtures'), { recursive: true });
  for (const [path, source] of Object.entries(files)) writeFileSync(join(dir, path), source);
  const command = ['node', '--test', 'apps/s/electron/flow.test.mjs'];
  assert.equal(jobStartsElectron(command, dir), true);
  assert.equal(jobMachine(command, dir), 'rack');
  assert.equal(macRunsInLinux(command, dir), true);
  assert.equal(macRunsInLinux(['npx', 'vitest', '--run', 'libs/none/plain.spec.ts'], dir), false);
});

const windowTest = (ctx) => {
  const folder = join(ctx.repo, 'apps/s/electron');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'e2e.test.mjs'), "import { _electron } from 'playwright';\n");
  return ['node', '--test', 'apps/s/electron/e2e.test.mjs'];
};

const own = ({ argv }) => argv.slice(0, argv.indexOf('--'));

test('a window test on mac runs in its Linux VM with the Electron sandbox, another job runs on macOS', () => {
  const ctx = setup();
  const command = windowTest(ctx);
  assert.equal(ctx.runHeavy(['--on', 'mac', '--', ...command]).status, 5);
  assert.equal(ctx.runHeavy(['--on', 'mac', '--', 'npx', 'nx', 'lint', 'cli']).status, 5);
  const suite = ctx.runHeavy(['--on', 'mac', '--', 'node', 'tools/scripts/studio-v3-electron-suite.mjs']);
  assert.equal(suite.status, 2);
  assert.match(suite.stderr, /too slow for mac/);
  const [electron, lint] = ctx.remoteCalls().map(own);
  assert.ok(electron.includes('--linux') && electron.includes('--electron'), electron.join(' '));
  assert.ok(!lint.includes('--linux') && !lint.includes('--electron'), lint.join(' '));
});

test('a window test goes to mac only while every rack slot is taken', () => {
  const ctx = setup();
  const command = windowTest(ctx);
  const env = { HEAVY_MAX_LOAD: '100000' };
  Object.assign(ctx.env, env);
  const hostOf = (call) => call.argv[call.argv.indexOf('--host') + 1];
  assert.equal(ctx.runHeavy(['--', ...command]).status, 5);
  for (let n = 1; n <= MACHINES.rack.slots; n++) {
    ctx.hold(join(ctx.dir, `lock.rack-${n}.lock`));
    waitForLock(join(ctx.dir, `lock.rack-${n}.lock`));
  }
  assert.equal(ctx.runHeavy(['--', ...command]).status, 5);
  assert.deepEqual(ctx.remoteCalls().map(hostOf), ['rack', 'mac']);
  assert.ok(own(ctx.remoteCalls()[1]).includes('--linux'));
});

test('only window tests named by file may move to mac, never the suite, a folder or a glob', () => {
  const ctx = setup();
  const command = windowTest(ctx);
  assert.equal(mayOverflowToMac(command, ctx.repo), true);
  for (const other of [
    ['node', '--test', 'apps/s/electron'],
    ['node', '--test', 'apps/s/electron/*.test.mjs'],
    ['node', 'tools/scripts/studio-v3-electron-suite.mjs'],
    ['npx', 'nx', 'lint', 'cli'],
  ])
    assert.equal(mayOverflowToMac(other, ctx.repo), false, other.join(' '));
});
