import { spawnSync } from 'node:child_process';
import { writeSync } from 'node:fs';
import { relative } from 'node:path';

const DEFAULT_LIMIT_MS = 10 * 60_000;

const limitMs = Number(process.env['TEST_FILE_DEADLINE_MS']) || DEFAULT_LIMIT_MS;

const descendantsOf = (pid) => {
  const { pid: listing, stdout } = spawnSync('ps', ['-A', '-o', 'pid=,ppid=,args='], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const processes = [...(stdout ?? '').matchAll(/^\s*(\d+)\s+(\d+)\s+(.*)$/gmu)]
    .map(([, id, parent, command]) => ({ id: Number(id), parent: Number(parent), command }))
    .filter(({ id }) => id !== listing);
  const below = (parent) =>
    processes.filter((entry) => entry.parent === parent).flatMap((entry) => [entry, ...below(entry.id)]);

  return below(pid);
};

const openResources = () => {
  const counts = new Map();
  for (const name of process.getActiveResourcesInfo()) counts.set(name, (counts.get(name) ?? 0) + 1);

  return [...counts].map(([name, count]) => `${name} x${count}`).join(', ') || 'none';
};

const kill = (pid) => {
  try {
    process.kill(pid, 'SIGKILL');
  } catch (error) {
    if (error.code !== 'ESRCH') writeSync(2, `test-file-deadline: ${pid} stays: ${error.message}\n`);
  }
};

if (process.env['NODE_TEST_CONTEXT']) {
  setTimeout(() => {
    const file = relative(process.cwd(), process.argv[1]);
    const children = descendantsOf(process.pid);
    writeSync(
      2,
      [
        `test-file-deadline: ${file} did not end within ${limitMs / 1000} s`,
        `  open: ${openResources()}`,
        ...children.map(({ id, command }) => `  child ${id}: ${command.slice(0, 200)}`),
        '',
      ].join('\n'),
    );
    for (const { id } of children) kill(id);
    // `process.exit` joins the thread pool first and never returns while a thread waits in a file call, such as opening a FIFO.
    kill(process.pid);
  }, limitMs).unref();
}
