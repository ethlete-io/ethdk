import { spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_AGE_MS = 6 * 60 * 60 * 1000;
export const UNIT = 'ethlete-tmp-sweep';
export const claudeTmpDir = () => join(homedir(), '.cache', 'claude-tmp');

const mkdtempOf = (prefix) => new RegExp(`^${prefix.replace(/[.-]/g, '\\$&')}[A-Za-z0-9]{6}$`);

export const TMP_PATTERNS = [
  /^tmp-\d+-/,
  /^et-design-/,
  /^cli-/,
  /^studio-canvas-e2e-/,
  /^commit-export-spec-/,
  /^playwright-artifacts-/,
  /^push-suite-\w{1,12}-[A-Za-z0-9]{6}$/,
  // A plain word or number of six characters is a real folder's name; a random suffix nearly always mixes them.
  /^studio-(?:[\w.-]+-)?(?=[a-z0-9]*(?:[A-Z]|\d[a-z]))[A-Za-z0-9]{6}$/,
  ...[
    'archive-',
    'archive-cli-',
    'completeness-cache-',
    'completeness-parallel-',
    'et-samples-',
    'git-env-hook-',
    'git-env-raw-',
    'git-env-temp-',
    'heavy-run-',
    'lint-changesets-',
    'migration-entries-',
    'person-names-',
    'plan-findings-',
    'plan-findings-archive-',
    'plan-findings-order-',
    'render-cache-',
    'repeat-live-log-',
    'scratch-out-',
    'scratch-spec-',
    'size-budget-',
    'slice-merge-',
    'spec-stress-',
    'staged-typecheck-',
    'studio-headless-inputs-',
    'untrack-spec-',
    'vitest-targets-',
    'wf-',
  ].map(mkdtempOf),
];

export const KEPT_TMP_NAMES = ['node-compile-cache', 'et-design-harness-cache', 'jest_rs'];

/** The caches a heavy run's temp dir links to, so the run keeps reusing them. */
export const RUN_SHARED_TMP_NAMES = [...KEPT_TMP_NAMES, '.nx', `playwright-transform-cache-${userInfo().uid}`];

/** The kept caches that never remove an entry themselves. */
export const BOUNDED_CACHE_NAMES = [
  'node-compile-cache',
  'jest_rs',
  `ethlete-compile-cache-${userInfo().uid}`,
  `playwright-transform-cache-${userInfo().uid}`,
];

/** Six busy hours filled jest_rs with 108k inodes, and /tmp has 1M: this keeps that working set and all four caches fit. */
export const MAX_CACHE_INODES = 150_000;
const CACHE_IN_USE_MS = 60 * 60 * 1000;

export const isSweptTmpName = (name) =>
  !KEPT_TMP_NAMES.includes(name) && TMP_PATTERNS.some((pattern) => pattern.test(name));

const lstatOf = (path) => {
  try {
    return lstatSync(path);
  } catch {
    return null;
  }
};

const touchedSince = (path, cutoff) => {
  const stat = lstatOf(path);
  if (!stat) return false;
  if (Math.max(stat.mtimeMs, stat.ctimeMs) >= cutoff) return true;
  if (!stat.isDirectory()) return false;
  let names;
  try {
    names = readdirSync(path);
  } catch {
    return true;
  }
  return names.some((name) => touchedSince(join(path, name), cutoff));
};

const lsofPathsOf = (lsof) => {
  const result = spawnSync(lsof, ['-n', '-P', '-w', ...(process.platform === 'linux' ? ['-Ki'] : []), '-Fn'], {
    encoding: 'utf8',
    maxBuffer: 1024 ** 3,
  });
  const paths = (result.stdout ?? '').split('\n').flatMap((line) => (line.startsWith('n/') ? [line.slice(1)] : []));
  return result.error || !paths.length ? null : paths;
};

/** The paths live processes have open, from /proc or else lsof; null when neither can tell. */
export const openPathsOf = (proc = '/proc', lsof = 'lsof') => {
  if (!existsSync(proc)) return lsofPathsOf(lsof);
  const paths = [];
  for (const pid of readdirSync(proc).filter((name) => /^\d+$/.test(name))) {
    const read = (link) => {
      try {
        paths.push(readlinkSync(join(proc, pid, link)));
      } catch {
        /* the process ended or is not ours */
      }
    };
    read('cwd');
    let fds = [];
    try {
      fds = readdirSync(join(proc, pid, 'fd'));
    } catch {
      /* the process ended or is not ours */
    }
    fds.forEach((fd) => read(join('fd', fd)));
  }
  return paths;
};

const psProcessesOf = () => {
  const { stdout } = spawnSync('ps', ['-Eww', '-axo', 'pid=,command='], { encoding: 'utf8', maxBuffer: 1024 ** 3 });
  return (stdout ?? '').split('\n').flatMap((line) => {
    const [, pid, text] = /^\s*(\d+) (.*)$/u.exec(line) ?? [];
    return pid ? [{ pid: Number(pid), text: `${text.replace(/ (?=[A-Za-z_]\w*=)/gu, '\0')}\0` }] : [];
  });
};

/** The arguments and environment of every running process, from /proc or else, on macOS, ps, which hides the environment of system binaries. */
export const processesOf = (proc = '/proc') => {
  const read = (pid, name) => {
    try {
      return readFileSync(join(proc, pid, name), 'utf8');
    } catch {
      return '';
    }
  };
  if (!existsSync(proc)) return process.platform === 'darwin' ? psProcessesOf() : [];
  const pids = readdirSync(proc).filter((name) => /^\d+$/u.test(name));
  return pids.map((pid) => ({ pid: Number(pid), text: `${read(pid, 'cmdline')}\0${read(pid, 'environ')}` }));
};

const usedBy = (path, openPaths) =>
  openPaths === null || openPaths.some((open) => open === path || open.startsWith(`${path}/`));

export const sweepTargets = ({
  tmpRoot,
  claudeTmp,
  now,
  maxAgeMs = MAX_AGE_MS,
  openPaths,
  processes = [],
  isSwept = isSweptTmpName,
}) => {
  const cutoff = now - maxAgeMs;
  const stale = (path) => !touchedSince(path, cutoff) && !usedBy(path, openPaths);
  const list = (dir) => {
    try {
      return readdirSync(dir);
    } catch {
      return [];
    }
  };
  const fromTmp = list(tmpRoot)
    .filter(isSwept)
    .map((name) => join(tmpRoot, name))
    .filter(stale)
    .filter((path) => !processes.some(({ text }) => text.includes(path)));
  const prune = (dir) =>
    list(dir).flatMap((name) => {
      const path = join(dir, name);
      if (stale(path)) return [path];
      return lstatOf(path)?.isDirectory() && !lstatOf(join(path, '.git')) ? prune(path) : [];
    });
  return [...fromTmp, ...(claudeTmp ? prune(claudeTmp) : [])];
};

/** The least recently used files to delete from each cache over `limit`, down to half of it; its folders stay. */
export const boundedCacheTargets = ({
  tmpRoot,
  now,
  openPaths,
  names = BOUNDED_CACHE_NAMES,
  limit = MAX_CACHE_INODES,
}) => {
  if (openPaths === null) return [];
  const open = new Set(openPaths);
  return names.flatMap((name) => {
    const root = join(tmpRoot, name);
    if (!lstatOf(root)?.isDirectory()) return [];
    let inodes = 1;
    const files = [];
    const walk = (dir) => {
      let entries = [];
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        /* removed meanwhile or not ours */
      }
      for (const entry of entries) {
        inodes++;
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else files.push(path);
      }
    };
    walk(root);
    if (inodes <= limit) return [];
    return files
      .flatMap((path) => {
        const stat = lstatOf(path);
        return stat && !open.has(path) ? [{ path, used: Math.max(stat.atimeMs, stat.mtimeMs) }] : [];
      })
      .filter(({ used }) => used < now - CACHE_IN_USE_MS)
      .sort((a, b) => a.used - b.used)
      .slice(0, inodes - Math.floor(limit / 2))
      .map(({ path }) => path);
  });
};

/**
 * A fresh temp dir for one run, to pass as its TMPDIR: the shared caches under `root` appear in it as links, so the
 * run keeps reusing them while everything else it writes goes away with removeRunTmp.
 */
export const runTmpDir = (root = tmpdir()) => {
  const dir = realpathSync(mkdtempSync(join(root, 'heavy-run-')));
  for (const name of RUN_SHARED_TMP_NAMES) {
    mkdirSync(join(root, name), { recursive: true });
    symlinkSync(join(root, name), join(dir, name));
  }
  return dir;
};

/** Deletes a run's temp dir unless a live process still uses it; the hourly sweep takes it later then. */
export const removeRunTmp = (dir, openPaths = openPathsOf()) => {
  if (usedBy(dir, openPaths)) return false;
  rmSync(dir, { recursive: true, force: true });
  return true;
};

const sweep = (dryRun) => {
  const from = { tmpRoot: '/tmp', now: Date.now(), openPaths: openPathsOf() };
  const targets = [
    ...sweepTargets({ ...from, claudeTmp: claudeTmpDir(), processes: processesOf() }),
    ...boundedCacheTargets(from),
  ];
  let failed = 0;
  for (const path of targets) {
    if (dryRun) {
      process.stdout.write(`would delete ${path}\n`);
      continue;
    }
    try {
      rmSync(path, { recursive: true, force: true });
    } catch (error) {
      failed++;
      process.stderr.write(`tmp-sweep: ${path}: ${error.message}\n`);
    }
  }
  process.stdout.write(
    `tmp-sweep: ${dryRun ? 'would delete' : 'deleted'} ${targets.length - failed} entries${failed ? `, ${failed} failed` : ''}\n`,
  );
  return failed ? 1 : 0;
};

export const unitFiles = ({ node, script }) => ({
  [`${UNIT}.service`]: `[Unit]
Description=Delete ethlete test folders and Claude Code temp files older than 6 h

[Service]
Type=oneshot
ExecStart=${node} ${script}
Nice=10
IOSchedulingClass=idle
`,
  [`${UNIT}.timer`]: `[Unit]
Description=Run ${UNIT} every hour

[Timer]
OnCalendar=hourly
Persistent=true

[Install]
WantedBy=timers.target
`,
});

const install = (dryRun) => {
  const unitDir = join(homedir(), '.config', 'systemd', 'user');
  const files = unitFiles({ node: realpathSync(process.execPath), script: fileURLToPath(import.meta.url) });
  const commands = [
    ['systemctl', '--user', 'daemon-reload'],
    ['systemctl', '--user', 'enable', '--now', `${UNIT}.timer`],
  ];
  if (dryRun) {
    for (const [name, text] of Object.entries(files))
      process.stdout.write(`would write ${join(unitDir, name)}:\n${text}\n`);
    commands.forEach((command) => process.stdout.write(`would run ${command.join(' ')}\n`));
    return 0;
  }
  mkdirSync(unitDir, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(unitDir, name), text);
  for (const [program, ...args] of commands) {
    const status = spawnSync(program, args, { stdio: 'inherit' }).status;
    if (status !== 0) return status ?? 1;
  }
  process.stdout.write(`Installed ${UNIT}.timer. Check it with: systemctl --user list-timers ${UNIT}.timer\n`);
  return 0;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  process.exitCode = args[0] === 'install' ? install(dryRun) : sweep(dryRun);
}
