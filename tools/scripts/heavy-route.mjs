import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOSTS } from './remote-run.mjs';
import { splitSuite } from './studio-v3-electron-suite.mjs';

/** The machines heavy.mjs routes to, with their slot counts; `tank` is this PC. */
export const MACHINES = {
  tank: { slots: 3 },
  rack: { slots: 6, linux: true },
  mac: { slots: 1 },
};

// Slot 1 is the old lock file, so a bare `flock /tmp/fifagg-heavy.lock` caller counts as one holder.
export const slotFile = (machine, n, prefix = process.env.HEAVY_LOCK_PREFIX ?? '/tmp/fifagg-heavy') =>
  machine !== 'tank' ? `${prefix}.${machine}-${n}.lock` : n === 1 ? `${prefix}.lock` : `${prefix}.slot-${n}.lock`;

export const hasFreeSlot = (machine, prefix = process.env.HEAVY_LOCK_PREFIX ?? '/tmp/fifagg-heavy') =>
  Array.from(
    { length: machine === 'tank' ? Number(process.env.HEAVY_SLOTS ?? MACHINES.tank.slots) : MACHINES[machine].slots },
    (_, i) => slotFile(machine, i + 1, prefix),
  ).some((file) => spawnSync('flock', ['-n', '-E', '200', file, 'true'], { stdio: 'ignore' }).status !== 200);

export const tankHasFreeSlot = (prefix) => hasFreeSlot('tank', prefix);

/** Whether tank has no free slot or a one-minute load above HEAVY_MAX_LOAD (default: its core count). */
export const tankIsLoaded = (env = process.env, prefix = env.HEAVY_LOCK_PREFIX ?? '/tmp/fifagg-heavy') =>
  loadavg()[0] > Number(env.HEAVY_MAX_LOAD || cpus().length) || !tankHasFreeSlot(prefix);

const WRITES_FILES = /^(--fix|--write|-u|--update|--update-snapshots)(=|$)/;
const PICTURE = /visual|screenshot|golden|baseline/i;
const WEBKIT = /webkit/i;
const NEEDS_CARGO = /\bstudio:e2e\b|ethlete-studio\/e2e\//;
const TANK_JOB = /\b(build|serve|storybook|e2e|playwright|tauri|cargo|affected|design|push-suite|release)\b/i;
const UNIT_JOB = /\b(lint|eslint|typecheck|tsc|vitest|jest|test|coverage)\b/i;
const SPEC_FILE = /\.(spec|test)\.[cm]?[jt]sx?$/;
const SELECTS_MANY_SPECS = /^(related|--changed(=.*)?|--shard(=.*)?)$/;
const DRAWS_IN_A_BROWSER = /playwright|chromium/i;

/**
 * Whether a unit job can draw in a browser, whose text metrics differ on macOS from the Linux of CI: it selects an
 * unknown set of specs (`vitest related`, `--changed`, `--shard`), or a spec file it names loads Playwright or
 * Chromium.
 */
export const jobMayNeedLinuxBrowser = (command, cwd = process.cwd()) => {
  const words = command.join(' ').split(/\s+/).filter(Boolean);
  if (!UNIT_JOB.test(words.filter((word) => !word.includes('/')).join(' '))) return false;
  if (words.some((word) => SELECTS_MANY_SPECS.test(word))) return true;
  return words
    .map((word) => word.replace(/['"]/g, ''))
    .filter((word) => SPEC_FILE.test(word))
    .some((file) => {
      try {
        return DRAWS_IN_A_BROWSER.test(readFileSync(resolve(cwd, file), 'utf8'));
      } catch {
        return false;
      }
    });
};

const STARTS_ELECTRON =
  /headless\.mjs|electron-headless|_electron\b|startXvfb|\.bin\/electron|studio-v\d-electron-suite/;
const ELECTRON_DIR = /(^|\/)electron(\/|$)/;
const LAUNCHES_APP = /(^|\/)headless\.mjs$|^studio-v\d:electron-headless$/;
const ELECTRON_SUITE = /studio-v\d-electron-suite|^test:studio-v\d-electron$/;

/**
 * Whether a command starts Electron: it names `headless.mjs` or `electron-headless`, or a spec file it names (or a
 * directory or glob under an `electron/` folder, which is read file by file) launches it, under `electron/` also
 * through a relative import.
 */
export const jobStartsElectron = (command, cwd = process.cwd()) => {
  const words = command
    .join(' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.replace(/['"]/g, ''));
  if (words.some((word) => LAUNCHES_APP.test(word) || ELECTRON_SUITE.test(word))) return true;
  const startsElectron = (path) => {
    try {
      const source = readFileSync(path, 'utf8');
      return STARTS_ELECTRON.test(source) || (ELECTRON_DIR.test(path) && splitSuite([path]).electron.length > 0);
    } catch {
      return undefined;
    }
  };
  return words
    .filter((word) => SPEC_FILE.test(word) || ELECTRON_DIR.test(word))
    .some((word) => {
      const path = resolve(cwd, word);
      const direct = startsElectron(path);
      if (direct !== undefined) return direct;
      try {
        return readdirSync(path).some((name) => SPEC_FILE.test(name) && startsElectron(join(path, name)));
      } catch {
        return ELECTRON_DIR.test(word);
      }
    });
};

const wordsOf = (command) => command.join(' ').replace(/['"]/g, '').split(/\s+/).filter(Boolean);

/**
 * Whether a run on mac goes into its Linux VM: macOS cannot hide an Electron window, and the plain tests of an
 * `electron/` folder fail there on file watching and on paths.
 */
export const macRunsInLinux = (command, cwd = process.cwd()) =>
  jobStartsElectron(command, cwd) || wordsOf(command).some((word) => ELECTRON_DIR.test(word));

/** Whether a full rack may hand the run to mac: window tests named by file, not the whole suite and not a folder. */
export const mayOverflowToMac = (command, cwd = process.cwd()) =>
  jobMachine(command, cwd) === 'rack' &&
  jobStartsElectron(command, cwd) &&
  wordsOf(command).every((word) => SPEC_FILE.test(word) || !(ELECTRON_SUITE.test(word) || ELECTRON_DIR.test(word))) &&
  !wordsOf(command).some((word) => word.includes('*'));

/** Whether a command is the whole Electron suite or a shard: on mac it takes three times as long and hits deadlines. */
export const isElectronSuite = (command) => wordsOf(command).some((word) => ELECTRON_SUITE.test(word));

const SHELL = /(^|\/)(ba|z)?sh$/;

/** Whether a command runs a shell script file or holds a variable, so the specs it starts cannot be read. */
export const jobCannotBeRead = (command) => {
  const words = command
    .join(' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.replace(/['"]/g, ''));
  return words.some(
    (word, at) =>
      word.includes('$') || word.endsWith('.sh') || (SHELL.test(word) && words[at + 1]?.startsWith('-') === false),
  );
};

const launchesElectronApp = (command) =>
  command
    .join(' ')
    .split(/\s+/)
    .some((word) => LAUNCHES_APP.test(word.replace(/['"]/g, '')));

const playwrightConfig = (words, cwd) => {
  const at = words.findIndex((word) => word === '--config' || word === '-c');
  const inline = words.find((word) => word.startsWith('--config='));
  const path = at !== -1 ? words[at + 1] : inline ? inline.slice('--config='.length) : 'playwright.config.ts';
  try {
    return readFileSync(resolve(cwd, path), 'utf8');
  } catch {
    return '';
  }
};

/**
 * Whether a Playwright `visual` project renders the same on rack's Linux container as on tank: its config block pins
 * `timezoneId: 'Europe/Berlin'` and greyscale text (`--disable-lcd-text`).
 */
export const visualRendersOnRack = (command, cwd = process.cwd()) => {
  const words = command.join(' ').split(/\s+/).filter(Boolean);
  const project = words.findIndex((word) => word === '--project' || word === '--project=visual');
  if (project === -1 || (words[project] === '--project' && words[project + 1] !== 'visual')) return false;
  const config = playwrightConfig(words, cwd);
  const start = config.search(/name:\s*['"]visual['"]/);
  if (start === -1) return false;
  const next = config.slice(start + 1).search(/name:\s*['"]/);
  const block = next === -1 ? config.slice(start) : config.slice(start, start + 1 + next);
  return /timezoneId:\s*['"]Europe\/Berlin['"]/.test(block) && block.includes('--disable-lcd-text');
};

export const VISUAL_RACK_PORTS = ['4300', '4301', '4302', '4303', '4304', '4310', '8000'];

const SEED_NOW_QUERY =
  'mysql -N -uroot -p"$MYSQL_ROOT_PASSWORD" fifagg-api -e "SELECT seed_now FROM e2e_seed_now" 2>/dev/null';

/**
 * The E2E_SEED_NOW a visual run on rack cannot read itself: the fifagg API's seed anchor, read on tank the way the
 * run's global setup does. Returns `{ value }` or `{ reason }`.
 */
export const readVisualSeedNow = (top, env = process.env) => {
  if (env['E2E_SEED_NOW']) return { value: env['E2E_SEED_NOW'] };
  const cli = env['E2E_ET_CLI'] ?? join(top, 'node_modules/@ethlete/cli/src/index.js');
  const [bin, ...args] = env['HEAVY_SEED_NOW_COMMAND']
    ? ['sh', '-c', env['HEAVY_SEED_NOW_COMMAND']]
    : ['node', cli, 'api', 'exec', 'fifagg', 'mysql', '--', 'sh', '-c', SEED_NOW_QUERY];
  const result = spawnSync(bin, args, { cwd: top, encoding: 'utf8', timeout: 60_000 });
  const value = (result.stdout ?? '').trim();
  if (result.status === 0 && /^\d+$/.test(value)) return { value };
  return { reason: `exit ${result.status}, output "${value.slice(0, 80)}"` };
};

/**
 * The machine a command runs on: visual jobs, builds, servers and anything that writes into the working tree stay on
 * tank, as does the Studio e2e (its design-host needs cargo, which only tank has) and a launch of an Electron app;
 * Electron tests, lint and unit tests go to rack; a single spec file and WebKit go to mac. Unknown commands stay on
 * tank. A Playwright visual project whose config pins the time zone and greyscale text goes to rack.
 */
export const jobMachine = (command, cwd = process.cwd()) => {
  const words = command.join(' ').split(/\s+/).filter(Boolean);
  const specFiles = words.filter((word) => SPEC_FILE.test(word.replace(/['"]/g, '')));
  const verbs = words.filter((word) => !word.includes('/') && !SPEC_FILE.test(word)).join(' ');
  if (words.some((word) => WRITES_FILES.test(word))) return 'tank';
  if (PICTURE.test(verbs)) return visualRendersOnRack(command, cwd) ? 'rack' : 'tank';
  if (NEEDS_CARGO.test(command.join(' ')) || launchesElectronApp(command)) return 'tank';
  if (jobStartsElectron(command, cwd)) return 'rack';
  if (WEBKIT.test(verbs)) return 'mac';
  if (TANK_JOB.test(verbs)) return 'tank';
  if (UNIT_JOB.test(verbs)) return specFiles.length === 1 && !jobMayNeedLinuxBrowser(command, cwd) ? 'mac' : 'rack';
  return 'tank';
};

const shellWord = (word) => (/^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`);

/** The command as one shell line for the remote side, run from the same directory relative to the repo root. */
export const remoteSuite = (command, rel) => {
  const line = command.length === 1 ? command[0] : command.map(shellWord).join(' ');
  return rel ? `cd ${shellWord(rel)} && ${line}` : line;
};

const SNAPSHOT_IDENTITY = {
  GIT_AUTHOR_NAME: 'heavy',
  GIT_AUTHOR_EMAIL: 'heavy@localhost',
  GIT_COMMITTER_NAME: 'heavy',
  GIT_COMMITTER_EMAIL: 'heavy@localhost',
};

const gitCommonDir = (dir, env) => {
  const result = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
    cwd: dir,
    encoding: 'utf8',
    env,
  });
  return result.status === 0 ? result.stdout.trim() : undefined;
};

const sourceCommonDir = (commonDir, env) => {
  const own = Object.fromEntries(Object.entries(env).filter(([key]) => !key.startsWith('GIT_')));
  const seen = new Set();
  let current = commonDir;
  while (!seen.has(current)) {
    seen.add(current);
    const url = spawnSync('git', [`--git-dir=${current}`, 'config', 'remote.origin.url'], {
      encoding: 'utf8',
      env: own,
    }).stdout?.trim();
    if (!url) break;
    const path = url.startsWith('file://') ? fileURLToPath(url) : resolve(dirname(current), url);
    const origin = existsSync(path) && gitCommonDir(path, own);
    if (!origin) break;
    current = origin;
  }
  return current;
};

/**
 * Commits the working tree of the repo around `cwd` (tracked and untracked, not ignored) through a private index, so
 * a remote run sees what a local run would. The shared index and HEAD stay untouched. Undefined outside a git repo.
 */
export const snapshotWorkingTree = (cwd = process.cwd(), env = process.env) => {
  const git = (args, extra = {}) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...env, ...extra } });
    return result.status === 0 ? result.stdout.trim() : undefined;
  };
  const top = git(['rev-parse', '--show-toplevel']);
  const head = top && git(['rev-parse', '--verify', 'HEAD^{commit}']);
  const sharedIndex = top && git(['rev-parse', '--path-format=absolute', '--git-path', 'index']);
  const commonDir = top && git(['rev-parse', '--path-format=absolute', '--git-common-dir']);
  if (!head || !sharedIndex || !commonDir) return undefined;
  const source = sourceCommonDir(commonDir, env);
  const repo = (basename(source) === '.git' ? basename(dirname(source)) : basename(source, '.git')).replace(
    /[^\w.-]/g,
    '-',
  );
  const index = resolve(tmpdir(), `heavy-index-${process.pid}-${Date.now()}`);
  try {
    if (existsSync(sharedIndex)) copyFileSync(sharedIndex, index);
    const own = { GIT_INDEX_FILE: index };
    if (git(['-C', top, 'add', '-A'], own) === undefined) return undefined;
    const tree = git(['write-tree'], own);
    if (!tree) return undefined;
    const sha =
      tree === git(['rev-parse', 'HEAD^{tree}'])
        ? head
        : git(['commit-tree', tree, '-p', head, '-m', 'heavy working-tree snapshot'], SNAPSHOT_IDENTITY);
    if (!sha) return undefined;
    return { sha, top, rel: relative(top, realpathSync(cwd)), repo };
  } finally {
    rmSync(index, { force: true });
  }
};

export const PROBE_OK = 'heavy-probe-ok';
export const MIN_FREE_KB = 5 * 1024 * 1024;
export const MIN_CPU_SPEED_PERCENT = 50;

const freeLine = (disk, path) => `echo "free_kb=$(df -Pk ${path} | awk 'NR==2{print $4}') disk=${disk}"`;

/**
 * The script a machine runs to show it can take a run: it prints the free space of every disk a run writes to and
 * ends with PROBE_OK only when the run's shell works. On rack that is the WSL distro with Docker, whose disk image
 * lives on F:.
 */
export const probeScript = (machine) =>
  MACHINES[machine].linux
    ? `${freeLine('F:', '/f')}
MSYS_NO_PATHCONV=1 wsl.exe -d ethlete --exec bash -c '${freeLine('wsl', '"$HOME"').replaceAll("'", `'\\''`)}; docker info >/dev/null 2>&1 && echo ${PROBE_OK}' </dev/null
`
    : `${freeLine('home', '"$HOME"')}
${machine === 'mac' ? `pmset -g therm 2>/dev/null | awk '/CPU_Speed_Limit/{print "cpu_speed_limit=" $NF}'\n` : ''}echo ${PROBE_OK}
`;

/** Reads a probe's exit code and output into whether the machine can take a run, and why not. */
export const probeVerdict = ({ status, stdout = '' }, minFreeKb = MIN_FREE_KB) => {
  if (status === 255 || status === null) return { usable: false, reason: 'does not answer' };
  const full = [...stdout.matchAll(/^free_kb=(\d+) disk=(\S+)/gm)].find(([, kb]) => Number(kb) < minFreeKb);
  if (full) return { usable: false, reason: `has ${(Number(full[1]) / 1024 / 1024).toFixed(1)} GB free on ${full[2]}` };
  const speed = stdout.match(/^cpu_speed_limit=(\d+)/m);
  if (speed && Number(speed[1]) < MIN_CPU_SPEED_PERCENT)
    return { usable: false, reason: `is throttled to ${speed[1]}% CPU speed` };
  if (status !== 0 || !stdout.includes(PROBE_OK)) return { usable: false, reason: `fails its probe (exit ${status})` };
  return { usable: true };
};

/** Whether the machine answers ssh, its run shell works, and its disks have room; a few seconds at most. */
export const machineHealth = (machine, env = process.env) =>
  probeVerdict(
    spawnSync(
      env['HEAVY_SSH'] ?? 'ssh',
      ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=3', HOSTS[machine].ssh, HOSTS[machine].shell],
      { input: probeScript(machine), encoding: 'utf8', timeout: 20_000, env },
    ),
    Number(env['HEAVY_MIN_FREE_KB'] ?? MIN_FREE_KB),
  );

const PINNED_JOB = /\b(serve|storybook|tauri|design|release|push-suite)\b/i;

/**
 * Whether a command must run on tank whatever its load: it writes into the working tree, compares pictures, needs
 * cargo, or starts or reads a tank-local server or build.
 */
export const jobIsPinned = (command) => {
  const words = command.join(' ').split(/\s+/).filter(Boolean);
  const verbs = words.filter((word) => !word.includes('/') && !SPEC_FILE.test(word)).join(' ');
  return (
    words.some((word) => WRITES_FILES.test(word)) ||
    PICTURE.test(verbs) ||
    NEEDS_CARGO.test(command.join(' ')) ||
    launchesElectronApp(command) ||
    PINNED_JOB.test(verbs)
  );
};

export const REMOTES = ['rack', 'mac'];

/**
 * The machines a run tries, in order; the last one is always tank, and its lock is where a run waits when all are
 * busy. A movable job leaves a loaded tank for the first usable remote; a remote job tries the other remote too
 * while tank is loaded, and mac while `overflow` says that rack is full.
 */
export const machineOrder = ({ preferred, movable, tankLoaded, usable, limited = false, overflow = () => false }) => {
  if (limited) return usable(preferred) ? [preferred] : [];
  if (!movable) return preferred === 'tank' ? ['tank'] : [...(usable(preferred) ? [preferred] : []), 'tank'];
  const loaded = tankLoaded();
  if (preferred === 'tank' && !loaded) return ['tank'];
  const remotes =
    preferred === 'tank'
      ? REMOTES
      : [preferred, ...(loaded || overflow() ? REMOTES.filter((m) => m !== preferred) : [])];
  return [...remotes.filter((machine) => usable(machine)), 'tank'];
};
