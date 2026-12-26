import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** When the process `pid` started, which tells it from a later one with the same id; null where the system does not say it. */
const startOf = (pid) => {
  try {
    return readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ').at(-1).split(' ')[19];
  } catch {
    return null;
  }
};

const isRunning = ({ pid, start }) => {
  try {
    process.kill(pid, 0);
  } catch (error) {
    if (error.code !== 'EPERM') return false;
  }

  return startOf(pid) === start;
};

const logged = (write) => {
  try {
    write();
  } catch (error) {
    console.error(`Studio v3: the running turn is not noted: ${error.message}`);
  }
};

/** Notes in `path` that a turn of this Studio runs since `began`, in the agent session of `resumeKey`. */
export const noteTurn = (path, { began, resumeKey }) =>
  logged(() => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify({ began, resumeKey, pid: process.pid, start: startOf(process.pid) }));
  });

export const turnEnded = (path) => logged(() => rmSync(path, { force: true }));

/** Takes the note of a turn that never ended out of `path`; null without one, or while its Studio may still run it. A turn of this process counts as left only as the project opens. */
export const takeLeftTurn = (path, { isOpening }) => {
  let left;
  try {
    left = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
  if (left.pid === process.pid ? !isOpening : isRunning(left)) return null;
  turnEnded(path);

  return left;
};
