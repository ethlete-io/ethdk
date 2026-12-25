import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const headless = fileURLToPath(new URL('./headless.mjs', import.meta.url));
const helper = new URL('./headless-electron.mjs', import.meta.url).href;

const waitFor = async (check, what, ms = 60_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
};

const processOf = async (pid) => {
  const read = (file) => readFile(join('/proc', String(pid), file), 'utf8').catch(() => '');
  const [parent, startedAt] = (await read('stat'))
    .replace(/^.*\) \S /su, '')
    .split(' ')
    .filter((_, at) => at === 0 || at === 18);
  return { pid, parent: Number(parent), startedAt, command: (await read('cmdline')).split('\0').join(' ') };
};

const childrenOf = async (root) => {
  const pids = (await readdir('/proc')).filter((name) => /^\d+$/u.test(name)).map(Number);
  const processes = (await Promise.all(pids.map(processOf))).filter(({ command }) => command);
  const below = (parent) => processes.filter((one) => one.parent === parent).flatMap((one) => [one, ...below(one.pid)]);
  return below(root);
};

const stillRunning = async (processes) => {
  const now = await Promise.all(processes.map(({ pid }) => processOf(pid)));
  return processes.filter(({ startedAt }, at) => now[at].command && now[at].startedAt === startedAt);
};

const newDir = () => mkdtemp(join(tmpdir(), 'studio-headless-'));

/** An Electron that only writes down how it was started. */
const recordingElectron = async (dir) => {
  const dist = join(dir, 'dist');
  const record = join(dir, 'record.json');
  await mkdir(dist);
  await writeFile(
    join(dist, 'electron'),
    `#!${process.execPath}\nrequire('node:fs').writeFileSync(${JSON.stringify(record)}, JSON.stringify({ args: process.argv.slice(2), bus: process.env.DBUS_SESSION_BUS_ADDRESS }));\n`,
  );
  await chmod(join(dist, 'electron'), 0o755);
  return { dist, record };
};

const helperScript = (args) =>
  `const { startHeadlessElectron } = await import(${JSON.stringify(helper)});` +
  `const { child, server } = await startHeadlessElectron(${JSON.stringify(args)});` +
  `child.once('exit', () => server.kill());`;

for (const [name, start] of [
  ['headless.mjs', () => [headless]],
  ['startHeadlessElectron', () => ['--input-type=module', '-e', helperScript(['script.mjs'])]],
])
  test(`${name} starts Electron without sound and away from the session bus`, { timeout: 60_000 }, async (t) => {
    const dir = await newDir();
    t.after(() => rm(dir, { recursive: true, force: true }));
    const { dist, record } = await recordingElectron(dir);
    const run = spawn(process.execPath, start(), {
      env: {
        ...process.env,
        DBUS_SESSION_BUS_ADDRESS: 'unix:path=/the/desktop/bus',
        ELECTRON_OVERRIDE_DIST_PATH: dist,
      },
      stdio: 'inherit',
    });
    await new Promise((resolve) => run.once('exit', resolve));
    const { args, bus } = JSON.parse(await readFile(record, 'utf8'));

    assert.ok(args.includes('--mute-audio'), args.join(' '));
    assert.equal(bus, 'unix:path=/nonexistent/studio-headless-bus');
  });

const isElectron = ({ command }) => /\/dist\/electron /u.test(command);
const isXvfb = ({ command }) => /^Xvfb /u.test(command);
const isVite = ({ command }) => /vite-child\.mjs/u.test(command);

const runStudio = `require('node:child_process').spawn(process.execPath, [${JSON.stringify(headless)}], { stdio: 'ignore', detached: true }); setInterval(() => {}, 1000);`;

for (const { name, args, kill, up } of [
  {
    name: 'a killed test takes its detached Studio with it',
    args: () => ['-e', runStudio],
    kill: (parent) => parent.pid,
    up: [isElectron, isXvfb, isVite],
  },
  {
    name: 'a killed launcher takes Electron and Xvfb with it',
    args: () => ['-e', runStudio],
    kill: (_, running) => running.find(({ command }) => command.endsWith('headless.mjs ')).pid,
    up: [isElectron, isXvfb, isVite],
  },
  {
    name: 'a killed test takes the Electron of startHeadlessElectron with it',
    args: (script) => ['--input-type=module', '-e', helperScript([script])],
    kill: (parent) => parent.pid,
    up: [isElectron, isXvfb],
  },
])
  test(name, { timeout: 120_000 }, async (t) => {
    const dir = await newDir();
    const script = join(dir, 'idle.cjs');
    await writeFile(script, 'setInterval(() => {}, 1000);');
    const parent = spawn(process.execPath, args(script), {
      env: {
        ...process.env,
        DBUS_SESSION_BUS_ADDRESS: 'unix:path=/nonexistent/studio-headless-bus',
        STUDIO_V3_PORT: '0',
        XDG_CONFIG_HOME: join(dir, 'config'),
      },
      stdio: 'ignore',
    });
    let running = [];
    const ended = async () => !(await stillRunning(running)).length;
    t.after(async () => {
      parent.kill('SIGKILL');
      for (const { pid } of await stillRunning(running)) process.kill(pid, 'SIGKILL');
      await waitFor(ended, 'every process ended before its folder goes');
      await rm(dir, { recursive: true, force: true });
    });
    await waitFor(async () => {
      running = await childrenOf(parent.pid);
      return up.every((is) => running.some(is));
    }, 'Electron and Xvfb run');
    process.kill(kill(parent, running), 'SIGKILL');
    await waitFor(ended, 'every process ended', 20_000).catch(() => undefined);

    assert.deepEqual(
      (await stillRunning(running)).map(({ command }) => command),
      [],
    );
  });
