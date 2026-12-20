import { statSync, watch } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { PAGE_DIR } from './page.mjs';

const isDirectory = (path) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

export const WATCH_DEBOUNCE = 150;

/** Watches the folders the agent writes rounds into (`start`, `pages/start`, every `parts/<part>`), creating them first, with one recursive watch on the product folder that reports every changed file; a folder that appears or moves re-opens the watch once per burst, so a replaced subfolder stays watched, and a re-open that fails calls `onFail`. Returns a closer. */
export async function watchRoundFolders(folder, onChange, onFail = () => undefined) {
  for (const path of [join(folder, 'start'), join(folder, PAGE_DIR), join(folder, 'parts')]) {
    await mkdir(path, { recursive: true });
  }
  let watcher = null;
  let reopenTimer = null;
  let closed = false;
  const open = () =>
    watch(folder, { recursive: true }, (_type, name) => {
      if (!name || isDirectory(join(folder, String(name)))) reopenTimer ??= setTimeout(reopen, WATCH_DEBOUNCE);
      else onChange();
    }).on('error', () => undefined);
  const reopen = () => {
    reopenTimer = null;
    watcher?.close();
    watcher = null;
    if (closed) return;
    try {
      watcher = open();
    } catch (error) {
      onFail(error);
      return;
    }
    onChange();
  };
  watcher = open();

  return {
    close: () => {
      closed = true;
      clearTimeout(reopenTimer);
      watcher?.close();
      watcher = null;
    },
  };
}
