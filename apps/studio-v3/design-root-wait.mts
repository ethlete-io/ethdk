import { statSync, watch, type FSWatcher } from 'node:fs';
import { dirname } from 'node:path';

const stampOf = (folder: string) => {
  const stats = statSync(folder, { bigint: true, throwIfNoEntry: false });

  return stats ? `${stats.ino}:${stats.birthtimeNs}` : null;
};

const nearestExisting = (folder: string): string =>
  stampOf(folder) || dirname(folder) === folder ? folder : nearestExisting(dirname(folder));

/**
 * Calls `appeared` for each folder that stands at `folder`, now or later, and `gone` once that one is deleted or another
 * one took its place. Watches only the nearest existing parent. Returns how to stop.
 */
export const followFolder = (folder: string, { appeared, gone }: { appeared: () => void; gone: () => void }) => {
  let watcher: FSWatcher | null = null;
  let watched: string | null = null;
  let standing: string | null = null;
  let done = false;

  const look = () => {
    if (done) return;
    const parent = nearestExisting(dirname(folder));
    const parentStamp = `${parent}:${stampOf(parent)}`;
    if (parentStamp !== watched) {
      watcher?.close();
      watched = parentStamp;
      try {
        watcher = watch(parent, { persistent: false }, look).on('error', look);
      } catch {
        watched = null;
      }

      // A folder made between the check above and the start of the watch sends no event.
      return look();
    }
    const stamp = stampOf(folder);
    if (stamp === standing) return;
    const isReplaced = standing !== null;
    standing = stamp;
    if (isReplaced) gone();
    if (stamp) appeared();
  };

  look();

  return () => {
    done = true;
    watcher?.close();
    watcher = null;
  };
};
