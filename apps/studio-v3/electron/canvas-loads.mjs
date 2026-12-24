import { setTimeout as delay } from 'node:timers/promises';

const WAIT_MS = 10_000;
const LOADED = `new Promise((resolve) => {
  const check = () =>
    document.documentElement.hasAttribute('data-frames-loading') ? setTimeout(check, 20) : resolve();
  check();
})`;

/** Resolves once no canvas in the windows `contents` still loads a frame, after `waitMs` also when one hangs. */
export const canvasLoadsEnded = async (contents, { waitMs = WAIT_MS } = {}) => {
  const waiting = new AbortController();
  const frames = contents.filter((one) => !one.isDestroyed()).flatMap(({ mainFrame }) => mainFrame.framesInSubtree);
  const loaded = frames.map(async (frame) => frame.executeJavaScript(LOADED).catch(() => undefined));
  try {
    await Promise.race([Promise.allSettled(loaded), delay(waitMs, undefined, { signal: waiting.signal })]);
  } finally {
    waiting.abort();
  }
};
