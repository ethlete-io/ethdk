import { CANVAS_ORIGIN } from './canvas-protocol.mjs';

const ANSWER_LIMIT_MS = 3000;

const stackOf = (frame) => {
  const { promise: late, resolve } = Promise.withResolvers();
  const timer = setTimeout(resolve, ANSWER_LIMIT_MS, null);
  const asked = Promise.resolve(frame.collectJavaScriptCallStack()).then(
    (stack) => (/^\s*at /mu.test(stack ?? '') ? stack : null),
    () => null,
  );

  return Promise.race([asked, late]).finally(() => clearTimeout(timer));
};

/**
 * Answers what the canvas in the window of `webContents` is busy with, also while it answers nothing itself: its
 * process, the CPU time that process has used, and the script it is in, null when it runs none.
 */
export const canvasWorkOf =
  (webContents, { metricsOf }) =>
  async () => {
    const frame = webContents.mainFrame.framesInSubtree.findLast(({ origin }) => origin === CANVAS_ORIGIN);
    if (!frame) return null;
    const pid = frame.osProcessId;
    const stack = await stackOf(frame);
    const used = metricsOf().find((metric) => metric.pid === pid)?.cpu.cumulativeCPUUsage;

    return used === undefined ? null : { pid, cpuMs: used * 1000, stack };
  };
