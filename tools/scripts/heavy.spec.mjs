import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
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
