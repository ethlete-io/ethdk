import { execFileSync } from 'child_process';
import { readFileSync } from 'fs';
import { threadId } from 'worker_threads';

/** Must match OWN_SCOPE_ENV in tools/scripts/own-scope.mjs: a design server inside a scoped e2e run stays in its scope. */
export const OWN_SCOPE_ENV = 'ETHLETE_OWN_SCOPE';

/** Never add MemoryHigh: past it the kernel throttles every allocation and a server without swap hangs mute. */
export const DESIGN_SERVER_LIMITS = { memoryMax: 12 * 1024 ** 3 };

const DESIGN_JOB_LIMITS = { memoryMax: 12 * 1024 ** 3 };

let jobs = 0;

type OwnScopeDeps = {
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
  pid: number;
  busctl: (args: string[]) => void;
  readCgroup: () => string;
  log: (line: string) => void;
};

const realDeps = (): OwnScopeDeps => ({
  env: process.env,
  platform: process.platform,
  pid: process.pid,
  busctl: (args) => void execFileSync('busctl', args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: 10_000 }),
  readCgroup: () => readFileSync(`/proc/${process.pid}/cgroup`, 'utf8'),
  log: (line) => void process.stderr.write(`${line}\n`),
});

const cgroupOf = (deps: OwnScopeDeps) =>
  deps
    .readCgroup()
    .split('\n')
    .find((line) => line.startsWith('0::')) ?? '';

const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export const designServerScopeArgs = (unit: string, scope: { pid: number; limits?: { memoryMax: number } }) => [
  '--user',
  'call',
  'org.freedesktop.systemd1',
  '/org/freedesktop/systemd1',
  'org.freedesktop.systemd1.Manager',
  'StartTransientUnit',
  'ssa(sv)a(sa(sv))',
  unit,
  'fail',
  '6',
  'Description',
  's',
  `ethlete heavy job ${unit}`,
  'PIDs',
  'au',
  '1',
  String(scope.pid),
  'MemoryMax',
  't',
  String((scope.limits ?? DESIGN_SERVER_LIMITS).memoryMax),
  'MemorySwapMax',
  't',
  '0',
  'OOMPolicy',
  's',
  'kill',
  'CollectMode',
  's',
  'inactive-or-failed',
  '0',
];

/** Call before the server starts a child: only later children inherit the scope. */
export const enterDesignServerScope = (deps: OwnScopeDeps = realDeps()): string | null => {
  if (deps.platform !== 'linux') return null;

  const inherited = deps.env[OWN_SCOPE_ENV];

  try {
    if (inherited && `${cgroupOf(deps)}/`.includes(`/${inherited}/`)) return inherited;
  } catch {
    return null;
  }

  const unit = `design-server-${deps.pid}.scope`;

  try {
    deps.busctl(designServerScopeArgs(unit, { pid: deps.pid }));
  } catch (error) {
    const stderr = (error as { stderr?: Buffer | string }).stderr;

    deps.log(`design server runs in the caller's cgroup, no systemd user scope: ${String(stderr || error).trim()}`);

    return null;
  }

  for (let tries = 0; tries < 100 && !cgroupOf(deps).endsWith(`/${unit}`); tries++) pause(20);

  if (!cgroupOf(deps).endsWith(`/${unit}`)) return null;

  deps.env[OWN_SCOPE_ENV] = unit;

  return unit;
};

type Command = { command: string; args: string[]; env: NodeJS.ProcessEnv };

/**
 * Wraps `command` in `systemd-run --scope` (same pid, so a process-group kill still reaches it) once this process
 * entered its own design server scope, also from a worker thread, so the child's memory never counts against the
 * server's cap.
 */
export const inJobScope = (
  job: string,
  options: { command: Command; unit?: string | null; pid?: number; env?: NodeJS.ProcessEnv },
): Command => {
  const { command, pid = process.pid, env = process.env } = options;
  const ownUnit = env[OWN_SCOPE_ENV] === `design-server-${pid}.scope` ? env[OWN_SCOPE_ENV] : null;
  const unit = options.unit === undefined ? ownUnit : options.unit;

  if (!unit) return command;

  const jobUnit = `design-${job}-${pid}-${threadId}-${++jobs}.scope`;

  return {
    command: 'systemd-run',
    args: [
      '--user',
      '--scope',
      '--quiet',
      '--collect',
      `--unit=${jobUnit}`,
      '-p',
      `MemoryMax=${DESIGN_JOB_LIMITS.memoryMax}`,
      '-p',
      'MemorySwapMax=0',
      '-p',
      'OOMPolicy=kill',
      '--',
      command.command,
      ...command.args,
    ],
    env: { ...command.env, [OWN_SCOPE_ENV]: jobUnit },
  };
};
