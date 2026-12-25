import { statSync, type Stats } from 'node:fs';
import type { FSWatcher } from 'vite';

type Close = () => void;
type Handler = {
  _handleDir: (folder: string, stats: Stats, ...rest: unknown[]) => Promise<Close | undefined>;
  _handleRead: (folder: string, initialAdd: boolean, helpers: unknown, ...rest: unknown[]) => unknown;
  _watchWithNodeFs: (path: string, listener: () => void) => Close | undefined;
};

const stampOf = (folder: string) => {
  const stats = statSync(folder, { bigint: true, throwIfNoEntry: false });

  return stats ? `${stats.ino}:${stats.birthtimeNs}` : null;
};

/**
 * Workaround: chokidar 3 (`_handleDir` in its `nodefs-handler.js`, bundled in Vite) reads a new folder first and
 * watches it after that, so what is made in between is never reported, nor is anything below it. It also keeps the dead
 * watch of a folder that was deleted and made again before it looked.
 */
export const closeWatchGaps = (watcher: FSWatcher, isWatched: (folder: string) => boolean) => {
  const internals = watcher as unknown as { closed: boolean; _nodeFsHandler?: Handler };
  const handler = internals._nodeFsHandler;
  if (!handler) return;
  const handleDir = handler._handleDir.bind(handler);
  handler._handleDir = async (folder, stats, ...rest) => {
    const [, depth, target, helpers] = rest;
    if (target || !isWatched(folder)) return handleDir(folder, stats, ...rest);
    let stamp: string | null = null;
    let close: Close | undefined;
    let isRead = false;
    let isMissed = false;
    const watch = () => {
      stamp = stampOf(folder);
      close = handler._watchWithNodeFs(folder, changed);
    };
    const changed = () => {
      if (internals.closed) return;
      if (!isRead) {
        isMissed = true;
        return;
      }
      const standing = stampOf(folder);
      if (standing && standing !== stamp) {
        close?.();
        watch();
      }
      handler._handleRead(folder, false, helpers, target, folder, depth);
    };
    // Before the read in `handleDir`: a watch that starts after it cannot tell what came in between.
    watch();
    const closeOwn = await handleDir(folder, stats, ...rest);
    closeOwn?.();
    isRead = true;
    if (isMissed) changed();

    return () => close?.();
  };
};
