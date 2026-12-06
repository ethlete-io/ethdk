import { spawnSync } from 'node:child_process';
import { isAbsolute, relative } from 'node:path';

export const AGENT_SESSION_ENV = ['CLAUDE_CODE_SESSION_ID', 'CODEX_THREAD_ID', 'ETHLETE_AGENT_SESSION_ID'] as const;

/** Identifies the calling agent session, falling back to the name of its tmux session. */
export const agentSessionOf = () => {
  const session = AGENT_SESSION_ENV.map((key) => process.env[key]?.trim()).find(Boolean);

  if (session) return session;

  const pane = process.env['TMUX_PANE'];

  if (pane) {
    const tmux = spawnSync('tmux', ['display-message', '-p', '-t', pane, '#{session_name}'], {
      encoding: 'utf8',
      timeout: 1000,
    });

    if (tmux.status === 0 && tmux.stdout.trim()) return tmux.stdout.trim();
  }

  return 'unknown';
};

/** Who wrote a decision file entry (a ready mark or a sketch pick): the actor, the command it ran, and its process id. */
export type WriteOrigin = { by: string; cmd: string; pid: number };

/** A command line for a committed record: an absolute path becomes relative to `cwd`, so no home directory lands in the repo. */
export const portableCmdOf = (args: string[], cwd = process.cwd()) =>
  args.map((arg) => (isAbsolute(arg) ? relative(cwd, arg) || '.' : arg)).join(' ');

/** The origin of a write by `by` from this process; `cmd` defaults to the command line it was started with. */
export const originOf = (by: string, cmd = portableCmdOf(process.argv.slice(2))): WriteOrigin => ({
  by,
  cmd,
  pid: process.pid,
});

/** Whether `origin` names its actor; a decision write without one is refused. */
export const hasActor = (origin: Partial<WriteOrigin> | undefined) =>
  typeof origin?.by === 'string' && origin.by.trim() !== '';
