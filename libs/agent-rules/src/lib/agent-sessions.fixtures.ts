import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { basename, join } from 'path';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';

export const SCRIPT = join(__dirname, '../../content/skills/agent-sessions/agent-sessions.mjs');

export const hasTmux = spawnSync('tmux', ['-V']).status === 0;
export const userBus = {
  XDG_RUNTIME_DIR: process.env['XDG_RUNTIME_DIR'] ?? '',
  DBUS_SESSION_BUS_ADDRESS: process.env['DBUS_SESSION_BUS_ADDRESS'] ?? '',
};

export const DENIED_TOOLS =
  'Artifact Workflow ScheduleWakeup SendFeedback ShareOnboardingGuide ReportFindings AskUserQuestion';

export const BUILDER_RULE =
  'The user does not read this chat. Write no text between tool calls; end each turn with at most one line. Reports go to the grill session via SendMessage.';

const signal = (pid: number, name: NodeJS.Signals | 0) => {
  try {
    process.kill(pid, name);

    return true;
  } catch {
    return false;
  }
};

export const isAlive = (pid: number) => signal(pid, 0);

export const useAgentSessionsSpec = (onDir: (dir: string) => void) => {
  let dir: string;
  let tmuxDir: string;
  const outerTmux = {
    TMUX: process.env['TMUX'],
    TMUX_PANE: process.env['TMUX_PANE'],
    TMUX_TMPDIR: process.env['TMUX_TMPDIR'],
    ETHLETE_AGENT_ROLE: process.env['ETHLETE_AGENT_ROLE'],
  };

  // Every tmux call of the spec and of the script must reach a private server: on the default server a
  // switch-client or a new session moves the attached clients of the user.
  beforeAll(() => {
    // A tmux socket path must fit the 108-byte sun_path; the nested spec temp dirs of CI already pass it.
    tmuxDir = mkdtempSync('/tmp/et-tmux-');
    delete process.env['TMUX'];
    delete process.env['TMUX_PANE'];
    delete process.env['ETHLETE_AGENT_ROLE'];
    process.env['TMUX_TMPDIR'] = tmuxDir;
    // A case that kills the last session leaves a server that exits after kill-session returns; the next case's
    // first tmux call then reaches the exiting server and fails with "server exited unexpectedly".
    if (hasTmux) spawnSync('tmux', ['new-session', '-d', '-s', 'spec-keepalive', 'cat']);
  });

  afterAll(() => {
    spawnSync('tmux', ['kill-server']);
    Object.entries(outerTmux).forEach(([key, value]) =>
      value === undefined ? delete process.env[key] : (process.env[key] = value),
    );
    rmSync(tmuxDir, { recursive: true, force: true });
  });

  // eslint-disable-next-line max-params
  const run = (args: string[], input?: string, env: NodeJS.ProcessEnv = {}) =>
    spawnSync('node', [SCRIPT, ...args], {
      cwd: dir,
      input,
      encoding: 'utf8',
      timeout: 25_000,
      env: {
        ...process.env,
        TMUX_PANE: '',
        AGENT_MAILBOX: join(dir, 'mailbox.jsonl'),
        CLAUDE_CONFIG_DIR: join(dir, 'claude'),
        CLAUDE_CODE_SESSION_ID: '',
        AGENT_RESTART_RESUME_WAIT_MS: '500',
        AGENT_RESTART_EXIT_WAIT_MS: '1000',
        XDG_RUNTIME_DIR: '',
        DBUS_SESSION_BUS_ADDRESS: '',
        ...env,
      },
    });

  const paneOf = (session: string) =>
    spawnSync('tmux', ['list-panes', '-t', `=${session}:`, '-F', '#{pane_id}'], { encoding: 'utf8' }).stdout.trim();

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'agent-mailbox-'));
    onDir(dir);
  });

  const restartPidOf = (lock: string): number | null => {
    try {
      return JSON.parse(readFileSync(join(dir, lock), 'utf8')).pid;
    } catch {
      return null;
    }
  };

  // `restart` leaves a detached process that outlives the session it restarts and writes restart.log in `dir`. It can
  // start the dispatcher too, so it must be gone before the dispatcher is stopped. The process removes its lock after
  // its last write; a lock that cannot be read is being written or removed, so the next round looks again.
  const stopRestarts = () => {
    const end = Date.now() + 5_000;
    const stopPending = () =>
      readdirSync(dir)
        .filter((name) => name.startsWith('restart.lock.'))
        .map(restartPidOf)
        .filter((pid) => pid !== process.pid && (pid === null || signal(pid, 'SIGTERM')));

    for (let pending = stopPending(); pending.length; pending = stopPending()) {
      if (Date.now() > end) throw new Error(`restart processes still run after the case: ${pending.join(', ')}`);
      spawnSync('sleep', ['0.05']);
    }
  };

  // A restart starts the dispatcher session of the checkout, which keeps writing the mailbox in `dir`: it must be
  // gone before `dir` is removed, or the removal fails with ENOTEMPTY.
  const stopDispatcher = () => {
    const session = `=mailbox-dispatch@${basename(dir)}`;
    const pids = spawnSync('tmux', ['list-panes', '-s', '-t', session, '-F', '#{pane_pid}'], { encoding: 'utf8' })
      .stdout.split('\n')
      .filter(Boolean)
      .map(Number);

    spawnSync('tmux', ['kill-session', '-t', session]);

    const end = Date.now() + 5_000;

    while (pids.some(isAlive) && Date.now() < end) spawnSync('sleep', ['0.05']);
  };

  afterEach(() => {
    stopRestarts();
    if (hasTmux) stopDispatcher();
    rmSync(dir, { recursive: true, force: true });
  });

  const fakeAgentPath = () => {
    mkdirSync(join(dir, 'agent-bin'), { recursive: true });

    return join(dir, 'agent-bin', 'claude');
  };

  const fakeClaude = (started: string) => {
    const bin = join(dir, 'bin');
    mkdirSync(bin);
    writeFileSync(
      join(bin, 'claude'),
      `#!/bin/sh\nprintf 'role=%s\\n' "$ETHLETE_AGENT_ROLE" > ${started}; for arg; do printf '%s\\n' "$arg" >> ${started}; done; echo "$@"; exec cat\n`,
      { mode: 0o755 },
    );
    return join(bin, 'claude');
  };

  const fakeClientTmux = () => {
    const bin = join(dir, 'bin');
    const log = join(dir, 'tmux.log');
    const real = spawnSync('which', ['tmux'], { encoding: 'utf8' }).stdout.trim();
    mkdirSync(bin, { recursive: true });
    writeFileSync(
      join(bin, 'tmux'),
      `#!/bin/sh\ncase "$1" in\n  list-clients) [ "$4" = -F ] && echo /dev/fake-client; exit 0;;\n  switch-client) echo "$@" >> '${log}'; exit 0;;\nesac\nunset TMUX\nexec '${real}' "$@"\n`,
      { mode: 0o755 },
    );
    return { log, env: { PATH: `${bin}:${process.env['PATH']}`, TMUX: 'fake', HOME: dir } };
  };

  return { run, paneOf, fakeAgentPath, fakeClaude, fakeClientTmux };
};
