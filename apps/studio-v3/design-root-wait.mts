import { existsSync, watch, type FSWatcher } from 'node:fs';
import { dirname } from 'node:path';

const nearestExisting = (folder: string): string =>
  existsSync(folder) || dirname(folder) === folder ? folder : nearestExisting(dirname(folder));

/** Calls `appeared` once `folder` exists, watching only its nearest existing parent until then. Returns how to stop waiting. */
export const whenFolderAppears = (folder: string, appeared: () => void) => {
  let watcher: FSWatcher | null = null;
  let watched: string | null = null;
  let done = false;

  const stop = () => {
    done = true;
    watcher?.close();
    watcher = null;
  };

  const look = () => {
    if (done) return;
    const nearest = nearestExisting(folder);
    if (nearest === folder) {
      stop();
      appeared();

      return;
    }
    if (nearest === watched) return;
    watcher?.close();
    watched = nearest;
    try {
      watcher = watch(nearest, { persistent: false }, look).on('error', look);
    } catch {
      watched = null;
    }
    // A folder made between the check above and the start of the watch sends no event.
    look();
  };

  look();

  return stop;
};
