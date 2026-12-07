import { statSync } from 'node:fs';

type Watcher = {
  on(event: 'add' | 'change', listener: (file: string) => void): unknown;
  emit(event: 'change', file: string): unknown;
};

const versionOf = (file: string) => {
  try {
    const { mtimeMs, size } = statSync(file);

    return `${mtimeMs}:${size}`;
  } catch {
    return null;
  }
};

/**
 * Re-emits `change` for a file written again shortly after a reported write. Chokidar 3 (Vite's watcher) drops a
 * second `change` of one path within 50 ms (`_throttle(EV_CHANGE, path, 50)` in `_emit`), so a fast rewrite would
 * never reach Vite.
 */
export const reportLateWrites = (watcher: Watcher, watches: (file: string) => boolean, settleMs = 80) => {
  const pending = new Map<string, ReturnType<typeof setTimeout>>();

  const check = (file: string) => {
    if (!watches(file)) return;

    const seen = versionOf(file);

    clearTimeout(pending.get(file));
    pending.set(
      file,
      setTimeout(() => {
        pending.delete(file);
        const now = versionOf(file);

        if (now !== null && now !== seen) watcher.emit('change', file);
      }, settleMs),
    );
  };

  watcher.on('add', check);
  watcher.on('change', check);
};
