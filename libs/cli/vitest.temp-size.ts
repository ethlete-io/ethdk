import { readdirSync, statSync } from 'fs';
import { join } from 'path';

type Fs = { readdir: typeof readdirSync; stat: typeof statSync };

const vanished = (error: unknown) => (error as NodeJS.ErrnoException | null)?.code === 'ENOENT';

const orZeroIfVanished = (read: () => number) => {
  try {
    return read();
  } catch (error) {
    if (vanished(error)) return 0;
    throw error;
  }
};

/** The byte size of the files below `dir`. An entry that vanishes while it is read counts as 0. */
export const sizeOf = (dir: string, fs: Fs = { readdir: readdirSync, stat: statSync }): number =>
  orZeroIfVanished(() =>
    fs.readdir(dir, { withFileTypes: true }).reduce((sum, entry) => {
      const path = join(dir, entry.name);

      if (entry.isDirectory()) return sum + sizeOf(path, fs);

      return sum + (entry.isFile() ? orZeroIfVanished(() => fs.stat(path).size) : 0);
    }, 0),
  );
