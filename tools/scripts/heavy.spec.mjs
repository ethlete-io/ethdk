import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { gitSpawn } from './git-test-env.mjs';
import { OWN_SCOPE_ENV } from './own-scope.mjs';
import { tempDir } from './temp-dir.mjs';

const script = new URL('./heavy.mjs', import.meta.url).pathname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const spawned = new Set();

after(() => {
  for (const child of spawned) {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      // the group has already exited
    }
  }
});

const setup = () => {
  const dir = tempDir('heavy-spec-');
  const env = {
    ...process.env,
    HEAVY_LOCK_PREFIX: join(dir, 'lock'),
    HEAVY_POLL_MS: '50',
    RUN_REGISTRY_DIR: join(dir, 'runs'),
  };
  const start = (cmd) => {
    const child = spawn('node', [script, 'run', '--', 'sh', '-c', cmd], {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    spawned.add(child);
    child.out = '';
    child.err = '';
    child.stdout.on('data', (d) => (child.out += d));
    child.stderr.on('data', (d) => (child.err += d));
    child.done = new Promise((r) =>
      child.on('close', (code) => {
        spawned.delete(child);
        r(code);
      }),
    );
    return child;
  };
  return { dir, start };
};

const waitFor = async (cond) => {
  for (let i = 0; i < 200; i++) {
    if (cond()) return;
    await sleep(50);
  }
  assert.fail('timeout');
};

const holderLines = (err) => err.match(/slot \d: pid \d+/g) ?? [];

const holdUntil = (gate, tag) => `echo ${tag}; while [ ! -e ${gate} ]; do sleep 0.05; done`;

test('4 jobs: 3 run at once, the 4th waits and prints holders', { timeout: 30_000 }, async () => {
  const { dir, start } = setup();
  const gate = join(dir, 'go');
  const jobs = [1, 2, 3].map((i) => start(holdUntil(gate, `started-${i}`)));
  await waitFor(() => jobs.every((j) => j.out.includes('started-')));
  const fourth = start('echo fourth-ran');
  await waitFor(() => holderLines(fourth.err).length === 3);
  assert.equal(fourth.out, '');
  assert.match(fourth.err, /all 3 slots are taken/);
  writeFileSync(gate, '');
  assert.equal(await fourth.done, 0);
  assert.match(fourth.out, /fourth-ran/);
  await Promise.all(jobs.map((j) => j.done));
});

test('a killed holder frees its slot', { timeout: 30_000 }, async () => {
  const { dir, start } = setup();
  const gate = join(dir, 'go');
  const jobs = [1, 2, 3].map((i) => start(holdUntil(gate, `started-${i}`)));
  await waitFor(() => jobs.every((j) => j.out.includes('started-')));
  const fourth = start('echo fourth-ran');
  await waitFor(() => holderLines(fourth.err).length === 3);
  const pid = Number(fourth.err.match(/slot \d: pid (\d+)/)[1]);
  process.kill(pid, 'SIGKILL');
  assert.equal(await fourth.done, 0);
  assert.match(fourth.out, /fourth-ran/);
  writeFileSync(gate, '');
  await Promise.all(jobs.map((j) => j.done));
});

test('exit code passes through', { timeout: 30_000 }, async () => {
  const { start } = setup();
  assert.equal(await start('exit 7').done, 7);
  assert.equal(await start('exit 0').done, 0);
});

const userScopes =
  process.platform === 'linux' && spawnSync('systemctl', ['--user', 'show', '-p', 'Version']).status === 0;

const scopedRun = (...command) => {
  const { dir } = setup();
  return spawnSync(process.execPath, [script, 'run', '--on', 'tank', '--', ...command], {
    encoding: 'utf8',
    env: {
      ...process.env,
      HEAVY_LOCK_PREFIX: join(dir, 'lock'),
      RUN_REGISTRY_DIR: join(dir, 'runs'),
      ETHLETE_OWN_SCOPE_MEMORY_MAX: '256M',
      [OWN_SCOPE_ENV]: '',
    },
  });
};

test('a tank job past its cap dies in its own scope and heavy.mjs reports it', { skip: !userScopes }, () => {
  const hog = `console.log(require('node:fs').readFileSync('/proc/self/cgroup', 'utf8').trim());
const keep = []; for (let mb = 0; mb < 768; mb += 16) keep.push(Buffer.alloc(16 * 1024 * 1024, 1)); console.log('not killed');`;
  const result = scopedRun(process.execPath, '-e', hog);
  assert.match(result.stdout, /\/heavy-\d+\.scope$/m);
  assert.doesNotMatch(result.stdout, /not killed/);
  assert.equal(result.signal, null);
  assert.equal(result.status, 137);
  assert.match(result.stderr, /killed, its memory cap is 256M/);
});

test('a job inside a tank job that has its own limits gets its own scope', { skip: !userScopes }, () => {
  const ownScope = new URL('./own-scope.mjs', import.meta.url).pathname;
  const readMax = 'cat /proc/self/cgroup "/sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup)/memory.max"';
  const inner = `${process.execPath} ${ownScope} inner --memory-max 512M -- sh -c '${readMax}'`;
  const { stdout } = scopedRun('sh', '-c', `${readMax}; ${inner}`);
  assert.match(stdout, /\/heavy-\d+\.scope\n268435456\n.*\/inner-\d+\.scope\n536870912\n/);
});

test('a malformed --fetch or unknown own option exits 2', { timeout: 30_000 }, async () => {
  const { dir } = setup();
  const stub = join(dir, 'remote-run-stub.mjs');
  writeFileSync(stub, "console.log('ARGS ' + JSON.stringify(process.argv.slice(2)));\n");
  const env = {
    ...process.env,
    HEAVY_LOCK_PREFIX: join(dir, 'lock'),
    RUN_REGISTRY_DIR: join(dir, 'runs'),
    HEAVY_REMOTE_RUN: stub,
  };
  const call = (args) =>
    new Promise((resolve) => {
      const child = spawn('node', [script, 'run', ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      child.stdout.on('data', (d) => (out += d));
      child.on('close', (code) => resolve({ code, out }));
    });
  assert.equal((await call(['--fetch', 'a', '--bogus', 'x', '--', 'true'])).code, 2);
  assert.equal((await call(['--fetch', '--', 'true'])).code, 2);
  assert.equal((await call(['--cpus', '0.25', '--', 'true'])).code, 2);
  assert.equal((await call(['--on', 'tank', '--cpus', '0.25', '--', 'true'])).code, 2);
  assert.equal((await call(['--on', 'rack', '--cpus', 'x', '--', 'true'])).code, 2);
});

const setupYarnRemote = () => {
  const { dir } = setup();
  const repo = join(dir, 'repo');
  const cwd = join(repo, 'pkg');
  mkdirSync(cwd, { recursive: true });
  const env = {
    ...process.env,
    HEAVY_LOCK_PREFIX: join(dir, 'lock'),
    HEAVY_SSH: join(dir, 'fake-ssh'),
    HEAVY_REMOTE_RUN: join(dir, 'fake-remote.mjs'),
    RUN_REGISTRY_DIR: join(dir, 'runs'),
    HEAVY_SPEC_EXPLICIT: 'explicit',
    VERDACCIO_SET_WITH_DEFAULT: 'custom',
  };
  delete env.HEAVY_MACHINE;
  delete env.VERDACCIO_NPM_TOKEN;
  delete env.VERDACCIO_UNSET_WITH_DEFAULT;
  for (const name of Object.keys(env)) if (name.startsWith('GIT_')) delete env[name];
  for (const args of [
    ['init', '--quiet'],
    ['-c', 'user.name=spec', '-c', 'user.email=spec@localhost', 'commit', '--quiet', '--allow-empty', '-m', 'init'],
  ]) {
    const result = gitSpawn(args, { cwd: repo, env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  }
  writeFileSync(
    join(repo, '.yarnrc.yml'),
    'npmAuthToken: "${VERDACCIO_NPM_TOKEN}"\n' +
      'npmAuthIdent: "${VERDACCIO_NPM_TOKEN:-}"\n' +
      'npmRegistryServer: "${VERDACCIO_SET_WITH_DEFAULT:-https://registry.example}"\n' +
      'npmPublishRegistry: "${VERDACCIO_UNSET_WITH_DEFAULT:-https://registry.example}"\n',
  );
  writeFileSync(env.HEAVY_SSH, '#!/bin/sh\necho heavy-probe-ok\n', { mode: 0o755 });
  const remoteArgs = join(dir, 'remote-args.json');
  writeFileSync(
    env.HEAVY_REMOTE_RUN,
    `import { writeFileSync } from 'node:fs';
writeFileSync(${JSON.stringify(remoteArgs)}, JSON.stringify(process.argv.slice(2)));
`,
  );
  const run = (options) =>
    spawnSync(process.execPath, [script, 'run', ...options, '--', 'true'], {
      cwd,
      env,
      encoding: 'utf8',
      timeout: 5000,
    });
  return { env, remoteArgs, run };
};

test('a remote run forwards set Yarn variables from the snapshot root by name', () => {
  const { env, remoteArgs, run } = setupYarnRemote();
  const token = 'spec-token-value';
  env.VERDACCIO_NPM_TOKEN = token;
  const result = run(['--on', 'rack', '--env', 'HEAVY_SPEC_EXPLICIT']);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(!(result.stdout + result.stderr).includes(token), 'the token value appeared in output');
  for (const name of readdirSync(env.RUN_REGISTRY_DIR).filter((name) => name.endsWith('.log'))) {
    assert.ok(
      !readFileSync(join(env.RUN_REGISTRY_DIR, name), 'utf8').includes(token),
      'the token value appeared in a log',
    );
  }
  assert.ok(existsSync(remoteArgs), result.stderr);
  const args = JSON.parse(readFileSync(remoteArgs, 'utf8'));
  assert.ok(!args.includes(token), 'the token value appeared in remote arguments');
  const forwarded = args.flatMap((arg, index) => (arg === '--env' ? [args[index + 1]] : []));
  assert.deepEqual(forwarded.sort(), ['HEAVY_SPEC_EXPLICIT', 'VERDACCIO_NPM_TOKEN', 'VERDACCIO_SET_WITH_DEFAULT']);
});

test('an unset required Yarn variable stops a remote run before the runner starts', () => {
  const { remoteArgs, run } = setupYarnRemote();
  const result = run(['--on', 'mac']);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /VERDACCIO_NPM_TOKEN.*export VERDACCIO_NPM_TOKEN.*--on tank/);
  assert.equal(existsSync(remoteArgs), false);
  assert.equal(run(['--on', 'tank']).status, 0);
  assert.equal(run([]).status, 0);
});

test('an unset required Yarn variable keeps a movable run on a loaded tank', () => {
  const { env, remoteArgs, run } = setupYarnRemote();
  env.HEAVY_MAX_LOAD = '0.0001';
  const result = run(['--movable']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /requires VERDACCIO_NPM_TOKEN[\s\S]*keeping the run on tank/);
  assert.equal(existsSync(remoteArgs), false);
});

test('a run writes its temp files into its own TMPDIR, which is gone after the run', async () => {
  const dir = tempDir('heavy-tmp-spec-');
  const root = join(dir, 'tmp');
  mkdirSync(root);
  const child = spawn(
    'node',
    [script, 'run', '--', 'sh', '-c', 'echo "$TMPDIR"; mktemp -d >/dev/null; ls -a "$TMPDIR" | grep -c jest_rs'],
    {
      env: { ...process.env, TMPDIR: root, HEAVY_LOCK_PREFIX: join(dir, 'lock'), RUN_REGISTRY_DIR: join(dir, 'runs') },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  assert.equal(await new Promise((r) => child.on('close', r)), 0);
  const [runTmp, linked] = out.trim().split('\n');
  assert.match(runTmp, /\/tmp\/heavy-run-\w{6}$/);
  assert.equal(linked, '1');
  assert.equal(existsSync(runTmp), false);
  assert.deepEqual(
    readdirSync(root)
      .filter((name) => !name.startsWith('.') && !name.startsWith('playwright-transform-cache-'))
      .sort(),
    ['et-design-harness-cache', 'jest_rs', 'node-compile-cache'],
  );
});

const alive = (pid) => {
  // A killed caller can leave a zombie that still answers signal 0 until its new parent reaps it.
  if (process.platform === 'linux') {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
      const state = stat[stat.lastIndexOf(')') + 2];
      return state !== 'Z';
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ESRCH') return false;
      throw error;
    }
  }

  const result = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' });

  if (result.error) throw result.error;

  const state = result.stdout.trim();
  return state !== '' && !state.startsWith('Z');
};

const killQuietly = (pid) => {
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    return;
  }
};

const callerKilled = async ({ waiting }) => {
  const { dir, start } = setup();
  const gate = join(dir, 'go');
  const holders = waiting ? [1, 2, 3].map((i) => start(holdUntil(gate, `started-${i}`))) : [];
  await waitFor(() => holders.every((j) => j.out.includes('started-')));
  const pidFile = join(dir, 'heavy.pid');
  const jobPidFile = join(dir, 'job.pid');
  const errFile = join(dir, 'heavy.err');
  const caller = spawn(
    'sh',
    [
      '-c',
      `node ${script} run -- sh -c 'echo $$ > ${jobPidFile}; exec sleep 30' 2> ${errFile} & echo $! > ${pidFile}; wait`,
    ],
    {
      env: {
        ...process.env,
        HEAVY_LOCK_PREFIX: join(dir, 'lock'),
        HEAVY_POLL_MS: '50',
        RUN_REGISTRY_DIR: join(dir, 'runs'),
        ET_AGENT_ID: 'spec-agent',
      },
      stdio: 'ignore',
      detached: true,
    },
  );
  spawned.add(caller);
  await waitFor(() => existsSync(pidFile));
  const heavyPid = Number(readFileSync(pidFile, 'utf8'));
  if (waiting) await waitFor(() => existsSync(errFile) && readFileSync(errFile, 'utf8').includes('slots are taken'));
  else await waitFor(() => existsSync(jobPidFile));
  process.kill(caller.pid, 'SIGKILL');
  let gone = false;
  for (let i = 0; i < 60 && !gone; i++) {
    gone = !alive(heavyPid);
    if (!gone) await sleep(50);
  }
  const jobPid = existsSync(jobPidFile) ? Number(readFileSync(jobPidFile, 'utf8')) : 0;
  let jobGone = !jobPid || !alive(jobPid);
  for (let i = 0; i < 60 && !jobGone; i++) {
    await sleep(50);
    jobGone = !alive(jobPid);
  }
  const result = { gone, jobGone };
  for (const pid of [heavyPid, jobPid]) if (pid) killQuietly(pid);
  writeFileSync(gate, '');
  await Promise.all(holders.map((j) => j.done));
  return result;
};

test('a heavy job waiting for a slot ends when its caller is killed', { timeout: 30_000 }, async () => {
  assert.equal((await callerKilled({ waiting: true })).gone, true);
});

test('a running heavy job and its command end when the caller is killed', { timeout: 30_000 }, async () => {
  const { gone, jobGone } = await callerKilled({ waiting: false });
  assert.equal(gone, true, 'heavy.mjs is still running after its caller was killed');
  assert.equal(jobGone, true, 'the command is still running after its caller was killed');
});

const interruptedWhileRunning = async (signal) => {
  const { dir } = setup();
  const pidFile = join(dir, 'heavy.pid');
  const jobPidFile = join(dir, 'job.pid');
  const caller = spawn(
    'sh',
    ['-c', `node ${script} run -- sh -c 'sleep 30 & echo $! > ${jobPidFile}; wait' & echo $! > ${pidFile}; wait`],
    {
      env: {
        ...process.env,
        HEAVY_LOCK_PREFIX: join(dir, 'lock'),
        HEAVY_POLL_MS: '50',
        HEAVY_ROUTE: 'off',
        RUN_REGISTRY_DIR: join(dir, 'runs'),
        ET_AGENT_ID: 'spec-agent',
      },
      stdio: 'ignore',
      detached: true,
    },
  );
  spawned.add(caller);
  await waitFor(() => existsSync(pidFile) && existsSync(jobPidFile));
  const heavyPid = Number(readFileSync(pidFile, 'utf8'));
  const jobPid = Number(readFileSync(jobPidFile, 'utf8'));
  process.kill(heavyPid, signal);
  let gone = false;
  for (let i = 0; i < 100 && !gone; i++) {
    gone = !alive(heavyPid) && !alive(jobPid);
    if (!gone) await sleep(50);
  }
  const result = { gone };
  for (const pid of [heavyPid, jobPid]) killQuietly(pid);
  return result;
};

for (const signal of ['SIGTERM', 'SIGHUP']) {
  test(`a running heavy job and its tree end on ${signal}`, { timeout: 30_000 }, async () => {
    assert.equal((await interruptedWhileRunning(signal)).gone, true);
  });
}
