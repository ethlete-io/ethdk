import { spawn, spawnSync } from 'node:child_process';

const END_LIMIT_MS = 2000;
const FORCED_LIMIT_MS = 5000;
const POLL_MS = 20;

const signalled = (group, signal) => {
  try {
    process.kill(-group, signal);

    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

let listed = null;

/** `[pid, parent, group]` of every process, listed once for all agents that are ended in the same tick. */
const processRows = () => {
  if (!listed) {
    const { stdout } = spawnSync('ps', ['-A', '-o', 'pid=,ppid=,pgid='], { encoding: 'utf8' });
    listed = (stdout ?? '').split('\n').map((line) => line.trim().split(/\s+/u).map(Number));
    queueMicrotask(() => (listed = null));
  }

  return listed;
};

/** The process group of `root` and those of all it started: Codex gives each command a session of its own, which a signal to its own group misses. */
const groupsOf = (root) => {
  const rows = processRows();
  const own = rows.find(([pid]) => pid === process.pid)?.[2];
  const tree = new Set([root]);
  for (let size = 0; size !== tree.size;) {
    size = tree.size;
    for (const [pid, parent] of rows) if (tree.has(parent)) tree.add(pid);
  }
  const groups = rows.filter(([pid]) => tree.has(pid)).map(([, , group]) => group);

  return [...new Set([root, ...groups])].filter((group) => group !== own);
};

/** Those of `groups` that still hold a process after `ms`. */
const leftAfter = async (groups, ms) => {
  const end = performance.now() + ms;
  let left = groups;
  while ((left = left.filter((group) => signalled(group, 0))).length && performance.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }

  return left;
};

/** Prints the process groups of `root` and of all it started, for a shell. */
const treeScriptOf = (root) =>
  `ps -A -o pid=,ppid=,pgid= | awk -v root=${root} '{ parent[$1] = $2; group[$1] = $3 } END { tree[root]; do { grown = 0; for (pid in parent) if (!(pid in tree) && (parent[pid] in tree)) { tree[pid]; grown = 1 } } while (grown); for (pid in tree) if (pid in group) print group[pid] }'`;

/**
 * Ends `root` and all it started once this process is gone, also by a signal that leaves it no time: a group of its own gets no Ctrl-C from the terminal.
 * `force` names the groups this process has asked to end itself, so that the guard only forces them. `callOff` ends the guard.
 */
const guardOf = (root) => {
  // dash knows a negative id only behind `-s <signal> --`.
  const script = `read -r groups
if [ -z "$groups" ]; then
  groups="${root} $(${treeScriptOf(root)})"
  for group in $groups; do kill -s TERM -- "-$group"; done
fi
sleep ${END_LIMIT_MS / 1000}
for group in $groups; do kill -s KILL -- "-$group"; done`;
  const guard = spawn('/bin/sh', ['-c', script], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] });
  guard.on('error', () => undefined);
  guard.stdin.on('error', () => undefined);
  guard.stdin.unref();
  guard.unref();

  return {
    force: (groups) => guard.stdin.write(`${groups.join(' ')}\n`),
    callOff: () => {
      if (guard.pid && guard.exitCode === null && guard.signalCode === null) signalled(guard.pid, 'SIGKILL');
    },
  };
};

/**
 * Gives the function that ends `child`, which must be spawned `detached`, with everything it started: it asks, and forces what is left after two seconds.
 * Its promise resolves with `true` once all of it is gone, with `false` when something outlives even the force. What a child leaves behind at its own end is ended too.
 */
export const endOf = (child) => {
  let ended = null;
  const guard = child.pid ? guardOf(child.pid) : null;
  const run = async () => {
    if (!child.pid) return true;
    const isRunning = child.exitCode === null && child.signalCode === null;
    const groups = isRunning ? groupsOf(child.pid) : [child.pid];
    guard.force(groups);
    for (const group of groups) signalled(group, 'SIGTERM');
    const left = await leftAfter(groups, END_LIMIT_MS);
    for (const group of left) signalled(group, 'SIGKILL');

    return !(await leftAfter(left, FORCED_LIMIT_MS)).length;
  };
  const end = () => (ended ??= run().finally(() => guard?.callOff()));
  // Not later: once its group is empty, the system may give the id to a foreign process.
  child.once('exit', end);

  return end;
};
