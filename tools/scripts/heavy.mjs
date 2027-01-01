#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  hasFreeSlot,
  isElectronSuite,
  jobIsPinned,
  jobStartsElectron,
  jobCannotBeRead,
  jobMachine,
  jobMayNeedLinuxBrowser,
  machineHealth,
  machineOrder,
  MACHINES,
  macRunsInLinux,
  mayOverflowToMac,
  readVisualSeedNow,
  remoteSuite,
  slotFile as slotFileOf,
  snapshotWorkingTree,
  tankIsLoaded,
  visualRendersOnRack,
  VISUAL_RACK_PORTS,
} from './heavy-route.mjs';
import { devJobLimits } from './own-scope-preload.mjs';
import { wakeForRun } from './rack-wake.mjs';
import { NO_VERDICT_EXIT } from './remote-run.mjs';
import { localMachine, registerRun, teeRun } from './run-registry.mjs';
import { removeRunTmp, runTmpDir } from './tmp-sweep.mjs';

const prefix = process.env.HEAVY_LOCK_PREFIX ?? '/tmp/fifagg-heavy';
const slotCount = Number(process.env.HEAVY_SLOTS ?? MACHINES.tank.slots);
const pollMs = Number(process.env.HEAVY_POLL_MS ?? 500);
const remoteRunScript = process.env.HEAVY_REMOTE_RUN ?? join(dirname(fileURLToPath(import.meta.url)), 'remote-run.mjs');
const ownScopeScript = join(dirname(fileURLToPath(import.meta.url)), 'own-scope.mjs');
const busyExit = 200;
const forwarded = ['SIGINT', 'SIGTERM', 'SIGHUP'];
const signalNumber = { SIGHUP: 1, SIGINT: 2, SIGKILL: 9, SIGTERM: 15 };
const usage =
  'usage: heavy.mjs run [--on tank|rack|mac] [--movable] [--fetch <path>]... [--env <name>]... [--forward <port>]... [--yarn-cache] [--cpus <n>] -- <command>\n' +
  '  --forward <port> makes a tank port available on the remote at 127.0.0.1. Repeat for each port.';

const slotFile = (machine, n) => slotFileOf(machine, n, prefix);

const slotName = (machine, n) => (machine === 'tank' ? `slot ${n}` : `${machine} slot ${n}`);

const describeHolder = (machine, n) => {
  try {
    const info = JSON.parse(readFileSync(`${slotFile(machine, n)}.info`, 'utf8'));
    if (existsSync(`/proc/${info.pid}`)) {
      const age = Math.round((Date.now() - info.startedAt) / 1000);
      return `${slotName(machine, n)}: pid ${info.pid}, cwd ${info.cwd}, age ${age}s, ${info.command}`;
    }
  } catch {
    // no info file: the holder is a bare flock caller
  }
  return `${slotName(machine, n)}: held by a bare flock caller (no info)`;
};

let interrupted = false;
let attemptChild;
let wakeWait = () => undefined;
let runTmpToRemove;

// The kill-with-parent watchdog of the running job takes the job's process tree down once this process exits.
const callerPid = process.ppid;
if (process.env.HEAVY_NO_CALLER_WATCH !== '1') {
  let leaving = false;
  setInterval(async () => {
    if (process.ppid === callerPid || leaving) return;
    leaving = true;
    stopJob('SIGKILL');
    for (let i = 0; i < 40 && runTmpToRemove && !removeRunTmp(runTmpToRemove); i++) await sleep(50);
    process.exit(128 + signalNumber.SIGTERM);
  }, pollMs).unref();
}

const descendants = (pid) => {
  const result = spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' });
  const children = result.stdout.split('\n').filter(Boolean).map(Number);
  return children.flatMap((c) => [...descendants(c), c]);
};

const stopJob = (signal) => {
  if (!attemptChild) return;
  for (const pid of descendants(attemptChild.pid)) {
    try {
      process.kill(pid, signal);
    } catch {
      // already gone
    }
  }
  attemptChild.kill(signal);
};

const forward = (signal) => {
  interrupted = signal;
  stopJob(signal);
  wakeWait();
};

// The scope takes the job's own shell, not this process, so a job killed at its cap still ends as a finished run.
// The job does not get ETHLETE_OWN_SCOPE: an nx, vitest or e2e inside it then opens its own scope with its own limits.
const enterJobScope = () => {
  const { memoryHigh, memoryMax } = devJobLimits();
  return [process.execPath, ownScopeScript, memoryHigh, memoryMax];
};

const tryRun = (argv, { label, machine, n, run, cwd, env = process.env, onStart }) => {
  const info = JSON.stringify({ cwd: process.cwd(), command: label, startedAt: Date.now() });
  const script =
    'printf \'{"pid":%s,%s\' "$$" "${HEAVY_INFO#\\{}" > "$1"; printf \'[heavy] %s\\n\' "$2" >> "$3"; printf x >&3; exec 3>&-; shift 3; ' +
    (machine === 'tank'
      ? '"$1" "$2" heavy --memory-high "$3" --memory-max "$4" --pid "$$" </dev/null >&2; shift 4; '
      : '') +
    'exec "$@"';
  return teeRun(run, argv, {
    wrap: (command) => [
      'flock',
      '-n',
      '-E',
      String(busyExit),
      slotFile(machine, n),
      'sh',
      '-c',
      script,
      'sh',
      `${slotFile(machine, n)}.info`,
      slotName(machine, n),
      run.log,
      ...(machine === 'tank' ? enterJobScope() : []),
      ...command,
    ],
    env: { ...env, HEAVY_INFO: info },
    cwd,
    onSpawn: (spawned) => (attemptChild = spawned),
    onFd3: onStart,
  }).then(({ code, signal }) => {
    attemptChild = undefined;
    return signal ? 128 + (signalNumber[signal] ?? 0) : code;
  });
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const waitOrWake = (ms) =>
  new Promise((r) => {
    wakeWait = r;
    setTimeout(r, ms);
  });

const usableRemote = (machine) => {
  const probed = machineHealth(machine);
  const health = process.env['HEAVY_SSH']
    ? probed
    : wakeForRun(machine, {
        health: probed,
        recheck: () => machineHealth(machine),
      });
  if (!health.usable) console.error(`heavy: ${machine} ${health.reason}, skipping it`);
  return health.usable;
};

const runMachines = (command, wanted, remoteOpts) => {
  const preferred = wanted ?? (process.env.HEAVY_ROUTE === 'off' ? 'tank' : jobMachine(command));
  const movable =
    !wanted &&
    process.env.HEAVY_ROUTE !== 'off' &&
    !jobIsPinned(command) &&
    (preferred !== 'tank' || remoteOpts.movable || remoteOpts.fetch.length > 0);
  const noMac =
    wanted !== 'mac' && !mayOverflowToMac(command) && (jobStartsElectron(command) || jobMayNeedLinuxBrowser(command));
  let loaded = false;
  const order = machineOrder({
    preferred,
    movable,
    tankLoaded: () => (loaded = tankIsLoaded()),
    usable: (machine) => !(machine === 'mac' && noMac) && usableRemote(machine),
    limited: Boolean(remoteOpts.cpus),
    overflow: () => mayOverflowToMac(command) && !hasFreeSlot('rack', prefix),
  });
  if (loaded && order.length > 1) console.error(`heavy: tank is loaded, trying ${order.join(', ')}`);
  return order;
};

const remoteTarget = () => {
  const snapshot = snapshotWorkingTree();
  if (!snapshot) console.error('heavy: no git repo here, running on tank');
  return snapshot;
};

const yarnRemoteEnv = ({ top, sha }, explicitEnv) => {
  const git = (args) => spawnSync('git', args, { cwd: top, encoding: 'utf8' });
  const entry = git(['ls-tree', '--format=%(objectname)', sha, '--', '.yarnrc.yml']);
  const blob = entry.stdout?.trim();
  const config = blob && git(['cat-file', 'blob', blob]);
  if (entry.status !== 0 || (config && config.status !== 0)) {
    console.error('heavy: cannot read .yarnrc.yml from the snapshot');
    return undefined;
  }
  const env = new Set(explicitEnv);
  const missing = new Set();
  const source = (config?.stdout ?? '').replace(/^[ \t]*#.*$/gm, '');
  for (const [, name, fallback] of source.matchAll(/\$\{([A-Za-z_]\w*)(:-[^}]*)?\}/g)) {
    if (Object.hasOwn(process.env, name)) env.add(name);
    else if (fallback === undefined) missing.add(name);
  }
  for (const name of missing) {
    console.error(
      `heavy: .yarnrc.yml requires ${name} on tank. Set it with export ${name} or run on tank with --on tank.`,
    );
  }
  return missing.size ? undefined : [...env];
};

const remoteArgv = (target, suite, n, { fetch, env, forward, yarnCache, cpus }) => [
  process.execPath,
  remoteRunScript,
  '--host',
  target.machine,
  ...(MACHINES[target.machine].linux || target.macLinux ? ['--linux'] : []),
  '--ref',
  target.sha,
  '--slot',
  `heavy-${target.repo}-${n}`,
  ...fetch.flatMap((path) => ['--fetch', path]),
  ...env.flatMap((name) => ['--env', name]),
  ...forward.flatMap((port) => ['--forward', port]),
  ...(yarnCache && target.machine === 'rack' ? ['--yarn-cache'] : []),
  ...(cpus ? ['--cpus', cpus] : []),
  ...(target.electron && (target.machine === 'rack' || target.macLinux) ? ['--electron'] : []),
  '--',
  suite,
];

const run = async (command, wanted, remoteOpts) => {
  const label = command.join(' ');
  const tankName = localMachine();
  const machines = runMachines(command, wanted, remoteOpts);
  if (machines.length === 0) {
    console.error(`heavy: ${wanted} is not usable, and a --cpus run has no unlimited fallback`);
    return 1;
  }
  let snapshot = machines.some((machine) => machine !== 'tank') ? remoteTarget() : undefined;
  if (snapshot) {
    const env = yarnRemoteEnv(snapshot, remoteOpts.env);
    if (env) remoteOpts = { ...remoteOpts, env };
    else if (!wanted && machines.includes('tank')) {
      console.error('heavy: keeping the run on tank');
      snapshot = undefined;
    } else return 2;
  }
  let remotes = snapshot ? machines.filter((machine) => machine !== 'tank') : [];
  let visualRack;
  if (remotes.includes('rack') && visualRendersOnRack(command)) {
    const seed = readVisualSeedNow(snapshot.top);
    if (seed.value) {
      visualRack = {
        seed: seed.value,
        opts: {
          ...remoteOpts,
          env: [...new Set([...remoteOpts.env, 'E2E_SEED_NOW'])],
          forward: [...new Set([...remoteOpts.forward, ...VISUAL_RACK_PORTS])],
        },
      };
    } else {
      console.error(`heavy: E2E_SEED_NOW could not be read on tank (${seed.reason}), keeping the run on tank`);
      remotes = remotes.filter((machine) => machine !== 'rack');
    }
  }
  const entry = registerRun({ machine: remotes[0] ?? tankName, label: `heavy ${label}`, command: label });
  const runTmp = runTmpDir();
  runTmpToRemove = runTmp;
  const env = { ...process.env, TMPDIR: runTmp };
  const electron = jobStartsElectron(command) || jobCannotBeRead(command);
  const attempts = [
    ...remotes.flatMap((machine) =>
      Array.from({ length: MACHINES[machine].slots }, (_, i) => ({
        machine,
        n: i + 1,
        argv: remoteArgv(
          { machine, electron, macLinux: machine === 'mac' && macRunsInLinux(command), ...snapshot },
          remoteSuite(command, snapshot.rel),
          i + 1,
          machine === 'rack' && visualRack ? visualRack.opts : remoteOpts,
        ),
        cwd: snapshot.top,
        env: {
          ...process.env,
          ...(machine === 'rack' && visualRack ? { E2E_SEED_NOW: visualRack.seed } : {}),
          REMOTE_RUN_NO_REGISTRY: '1',
        },
      })),
    ),
    ...(machines.includes('tank')
      ? Array.from({ length: slotCount }, (_, i) => ({ machine: 'tank', n: i + 1, argv: command, env }))
      : []),
  ];
  if (attempts.length === 0) {
    console.error('heavy: no git snapshot for the remote run, and a --cpus run has no unlimited fallback');
    return 1;
  }
  const failed = new Set();
  let reported = false;
  const stopped = () => {
    const code = 128 + (signalNumber[interrupted] ?? 0);
    entry.finish(code);
    return code;
  };
  // Removing a signal listener drops a signal libuv has queued but not yet dispatched to it, so this one stays.
  for (const s of forwarded) process.on(s, forward);
  try {
    for (;;) {
      for (const attempt of attempts) {
        if (interrupted) return stopped();
        if (failed.has(attempt.machine)) continue;
        const code = await tryRun(attempt.argv, {
          ...attempt,
          label,
          run: entry,
          onStart: () => {
            const machine = attempt.machine === 'tank' ? tankName : attempt.machine;
            if (machine !== entry.machine) entry.update({ machine });
            if (remotes.some((remote) => !failed.has(remote)) && attempt.machine === 'tank')
              console.error(`heavy: ${remotes.join(', ')} slots are taken, running on tank`);
          },
        });
        if (code === NO_VERDICT_EXIT && attempt.machine !== 'tank' && !interrupted) {
          console.error(`heavy: ${attempt.machine} ended without a verdict, trying the next machine`);
          failed.add(attempt.machine);
          if (attempts.every(({ machine }) => failed.has(machine))) {
            console.error('heavy: no machine is left for a --cpus run, it has no unlimited fallback');
            entry.finish(code);
            return code;
          }
          continue;
        }
        if (code === busyExit && interrupted) return stopped();
        if (code !== busyExit) {
          if (code === 128 + signalNumber.SIGKILL && attempt.machine === 'tank' && !interrupted)
            console.error(
              `heavy: the job was killed, its memory cap is ${devJobLimits().memoryMax} (ETHLETE_OWN_SCOPE_MEMORY_MAX sets it)`,
            );
          entry.finish(code);
          return code;
        }
      }
      if (!reported) {
        reported = true;
        const waiting = attempts.filter(({ machine }) => !failed.has(machine));
        console.error(`heavy: all ${waiting.length} slots are taken:`);
        for (const { machine, n } of waiting) console.error(`  ${describeHolder(machine, n)}`);
      }
      await waitOrWake(pollMs);
    }
  } finally {
    if (!removeRunTmp(runTmp)) console.error(`heavy: ${runTmp} is still in use, the tmp sweep removes it later`);
  }
};

const [verb, ...rest] = process.argv.slice(2);
const sep = rest.indexOf('--');
const command = sep === -1 ? rest : rest.slice(sep + 1);
const own = sep === -1 ? [] : rest.slice(0, sep);
let wantedMachine;
const remoteOpts = { fetch: [], env: [], forward: [] };
let bad = false;
for (let i = 0; i < own.length; i += 2) {
  if (own[i] === '--yarn-cache' || own[i] === '--movable') {
    remoteOpts[own[i] === '--movable' ? 'movable' : 'yarnCache'] = true;
    i--;
    continue;
  }
  const key = own[i].replace(/^--/, '');
  if (own[i] === '--cpus' && /^\d+(\.\d+)?$/.test(own[i + 1] ?? '') && Number(own[i + 1]) > 0)
    remoteOpts.cpus = own[i + 1];
  else if (own[i] === '--on' && own[i + 1]) wantedMachine = own[i + 1];
  else if (own[i] !== `--${key}` || !Array.isArray(remoteOpts[key]) || !own[i + 1] || own[i + 1].startsWith('--'))
    bad = true;
  else remoteOpts[key].push(own[i + 1]);
}
const wanted = wantedMachine ?? process.env.HEAVY_MACHINE;
if (wanted === 'mac' && isElectronSuite(command)) {
  console.error('heavy: the Electron suite is too slow for mac, run it on rack or name single test files');
  process.exit(2);
}
if (remoteOpts.cpus && wanted !== 'rack') {
  console.error(
    'heavy: --cpus limits the rack Linux container only, run it with --on rack (tank and mac have no container path)',
  );
  process.exit(2);
}
if (verb !== 'run' || command.length === 0 || bad || (wanted && !MACHINES[wanted])) {
  console.error(usage);
  process.exit(2);
}
process.exit(await run(command, wanted, remoteOpts));
