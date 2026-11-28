#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const GRACE_MS = Number(process.env['KILL_WITH_PARENT_GRACE_MS'] ?? 3000);

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

/** Returns `root` and every live descendant of it, parents before children. */
export const processTree = (root) => {
  const listed = spawnSync('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8' }).stdout ?? '';
  const children = new Map();
  for (const line of listed.split('\n')) {
    const [pid, ppid] = line.trim().split(/\s+/).map(Number);
    if (!pid) continue;
    children.set(ppid, [...(children.get(ppid) ?? []), pid]);
  }
  const tree = [];
  const queue = [root];
  while (queue.length) {
    const pid = queue.shift();
    if (tree.includes(pid) || !isAlive(pid)) continue;
    tree.push(pid);
    queue.push(...(children.get(pid) ?? []));
  }
  return tree;
};

const signalAll = (pids, signal) => {
  for (const pid of pids) {
    try {
      process.kill(pid, signal);
    } catch {
      // already gone
    }
  }
};

const killTree = async (root) => {
  const first = processTree(root);
  signalAll(first, 'SIGTERM');
  const deadline = Date.now() + GRACE_MS;
  while (Date.now() < deadline && first.some(isAlive)) await new Promise((r) => setTimeout(r, 100));
  const rest = [...new Set(first.filter(isAlive).flatMap(processTree))];
  signalAll(rest, 'SIGKILL');
};

/**
 * Spawns `command` like `spawn(command, args, options)` and kills it with its whole process tree when this process
 * dies without `command` having exited first, even by SIGKILL. `options.stdio` must be an array or omitted.
 */
export const spawnWithParent = (command, args = [], options = {}) => {
  const watchdog = spawn(process.execPath, [SELF], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] });
  watchdog.unref();
  watchdog.stdin.unref();
  watchdog.stdin.on('error', () => undefined);
  const stdio = [...(options.stdio ?? ['pipe', 'pipe', 'pipe'])];
  const gate = stdio.length;
  const child = spawn(
    '/bin/sh',
    ['-c', `read -r _ <&${gate} || exit 125; exec ${gate}<&-; exec "$@"`, command, command, ...args],
    { ...options, stdio: [...stdio, 'pipe'] },
  );
  if (!child.pid) {
    watchdog.kill('SIGKILL');
    return child;
  }
  if (command === process.env['KILL_WITH_PARENT_DIE_AFTER_SPAWN']) process.kill(process.pid, 'SIGKILL');
  // The gate keeps `command` from starting until the watchdog holds its pid: opened earlier, a SIGKILL of this
  // process before the write leaves `command` running unwatched.
  watchdog.stdin.write(`${child.pid}\n`, () => child.stdio[gate].end('\n'));
  child.once('exit', () => watchdog.kill('SIGKILL'));
  return child;
};

if (process.argv[1] === SELF) {
  let root;
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    input += chunk;
    root ??= Number(input.match(/^(\d+)\n/)?.[1]) || undefined;
  });
  const onEnd = () => (root ? killTree(root).then(() => process.exit(0)) : process.exit(0));
  process.stdin.once('end', onEnd);
  process.stdin.once('error', onEnd);
  setInterval(() => root && !isAlive(root) && process.exit(0), 1000);
}
