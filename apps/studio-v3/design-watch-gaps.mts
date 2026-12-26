import { statSync, type Stats } from 'node:fs';
import type { FSWatcher } from 'vite';

type Close = () => void;
type FolderWatch = { open: () => void; close: () => void; read: () => void };
type Handler = {
  _handleDir: (folder: string, stats: Stats, ...rest: unknown[]) => Promise<Close | undefined>;
  _handleRead: (folder: string, initialAdd: boolean, helpers: unknown, ...rest: unknown[]) => unknown;
  _watchWithNodeFs: (path: string, listener: () => void) => Close | undefined;
};

const stampOf = (folder: string) => {
  const stats = statSync(folder, { bigint: true, throwIfNoEntry: false });

  return stats ? `${stats.ino}:${stats.birthtimeNs}` : null;
};

/** The open watches per folder, of every watcher: chokidar 3 shares one system watch per path between all of them. */
const folderWatches = new Map<string, Set<FolderWatch>>();

/** Ordering: one watch that stays open keeps the shared system watch, so all close before the first opens again. */
const openAgain = (folder: string) => {
  const watches = [...(folderWatches.get(folder) ?? [])];
  for (const watch of watches) watch.close();
  for (const watch of watches) watch.open();
  for (const watch of watches) watch.read();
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
  const openWatches = new Set<Close>();
  const closeWatcher = watcher.close.bind(watcher);
  // Workaround: chokidar 3 never settles the read of a folder it is closed in, so nobody else ends that watch.
  watcher.close = () => {
    const closed = closeWatcher();
    for (const end of openWatches) end();

    return closed;
  };
  handler._handleDir = async (folder, stats, ...rest) => {
    const [, depth, target, helpers] = rest;
    if (target || !isWatched(folder)) return handleDir(folder, stats, ...rest);
    let stamp: string | null = null;
    let close: Close | undefined;
    let isRead = false;
    let isMissed = false;
    const watch: FolderWatch = {
      open: () => {
        stamp = stampOf(folder);
        close = handler._watchWithNodeFs(folder, changed);
      },
      close: () => {
        close?.();
        close = undefined;
      },
      read: () => {
        if (internals.closed) return;
        if (isRead) handler._handleRead(folder, false, helpers, target, folder, depth);
        else isMissed = true;
      },
    };
    const changed = () => {
      const standing = stampOf(folder);
      if (standing && standing !== stamp) openAgain(folder);
      else watch.read();
    };
    const watches = folderWatches.get(folder) ?? new Set();
    folderWatches.set(folder, watches.add(watch));
    const end = () => {
      openWatches.delete(end);
      watches.delete(watch);
      if (!watches.size && folderWatches.get(folder) === watches) folderWatches.delete(folder);
      watch.close();
    };
    openWatches.add(end);
    // Before the read in `handleDir`: a watch that starts after it cannot tell what came in between.
    watch.open();
    const closeOwn = await handleDir(folder, stats, ...rest);
    closeOwn?.();
    isRead = true;
    if (isMissed) changed();

    return end;
  };
};
