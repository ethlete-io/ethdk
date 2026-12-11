import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

export type AgentSession = { pid: number | null; start: string | null; at: string };

/** How long an agent session counts as running without a command or a direction write. */
export const AGENT_SILENT_MS = 10 * 60 * 1000;

const WRAPPERS = new Set(['sh', 'bash', 'zsh', 'dash', 'fish', 'ksh', 'env', 'timeout', 'nohup', 'npx', 'yarn']);

/** The file a design command writes its agent session to, beside the design folder. */
export const agentSessionFileOf = (designRoot: string) => join(dirname(designRoot), 'logs', 'agent-session.json');

type ProcessInfo = { ppid: number; name: string; start: string };

const linuxInfoOf = (pid: number): ProcessInfo | null => {
  const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
  const close = stat.lastIndexOf(')');
  const fields = stat.slice(close + 2).split(' ');

  return {
    ppid: Number(fields[1]),
    name: stat.slice(stat.indexOf('(') + 1, close),
    start: fields[19] ?? '',
  };
};

const psInfoOf = (pid: number): ProcessInfo | null => {
  const line = execFileSync('ps', ['-o', 'ppid=', '-o', 'lstart=', '-o', 'comm=', '-p', String(pid)], {
    encoding: 'utf8',
  }).trim();
  const match = /^(\d+)\s+(\S+\s+\S+\s+\d+\s+[\d:]+\s+\d+)\s+(.+)$/u.exec(line);

  return match ? { ppid: Number(match[1]), start: match[2] ?? '', name: basename(match[3] ?? '') } : null;
};

/** The parent, name and start token of a running process, or null when it is gone or the platform has no lookup. */
export const processInfoOf = (pid: number): ProcessInfo | null => {
  try {
    if (process.platform === 'linux') return linuxInfoOf(pid);
    if (process.platform === 'darwin') return psInfoOf(pid);
  } catch {
    return null;
  }

  return null;
};

/** The first ancestor of `pid` that is no shell or launcher: the agent session that runs the design commands. */
export const sessionProcessOf = (pid = process.ppid) => {
  let current = pid;

  for (let depth = 0; depth < 16 && current > 1; depth++) {
    const info = processInfoOf(current);
    if (!info) return null;
    if (!WRAPPERS.has(info.name.replace(/^-/u, ''))) return { pid: current, start: info.start };
    current = info.ppid;
  }

  return null;
};

/** Records that the agent session running this command is alive, now. */
export const recordAgentSession = (designRoot: string, now = Date.now()) => {
  if (!existsSync(designRoot)) return;

  const file = agentSessionFileOf(designRoot);
  const found = sessionProcessOf();
  const session: AgentSession = {
    pid: found?.pid ?? null,
    start: found?.start ?? null,
    at: new Date(now).toISOString(),
  };

  try {
    mkdirSync(dirname(file), { recursive: true });
    const ignore = join(dirname(file), '.gitignore');
    if (!existsSync(ignore)) writeFileSync(ignore, '*\n');
    writeFileSync(`${file}.${process.pid}.tmp`, `${JSON.stringify(session)}\n`);
    renameSync(`${file}.${process.pid}.tmp`, file);
  } catch {
    return;
  }
};

const readSession = (file: string): AgentSession | null => {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as AgentSession;
  } catch {
    return null;
  }
};

const isRunning = ({ pid, start }: AgentSession) => {
  if (pid === null) return true;

  if (process.platform === 'linux' || process.platform === 'darwin') {
    const info = processInfoOf(pid);

    return !!info && (start === null || info.start === start);
  }

  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
};

/**
 * Whether the agent session still draws: its process runs and it reported within `AGENT_SILENT_MS`, by a design command
 * or by `lastActivity` (the last direction write Studio saw).
 */
export const agentSessionRuns = (designRoot: string, lastActivity: number, now = Date.now()) => {
  const session = readSession(agentSessionFileOf(designRoot));
  const reported = Math.max(lastActivity, session ? Date.parse(session.at) || 0 : 0);

  if (now - reported > AGENT_SILENT_MS) return false;

  return !session || isRunning(session);
};
