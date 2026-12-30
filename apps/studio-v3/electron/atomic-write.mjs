import { open, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const UNSYNCABLE_DIRECTORY = new Set(['EISDIR', 'EPERM', 'EACCES', 'EINVAL', 'ENOTSUP']);

const syncFile = async (path) => {
  const handle = await open(path, 'r+');
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
};

const syncDirectory = async (path) => {
  let handle;
  try {
    handle = await open(path, 'r');
    await handle.sync();
  } catch (error) {
    if (!UNSYNCABLE_DIRECTORY.has(error?.code)) throw error;
  } finally {
    await handle?.close();
  }
};

// Node does file work on four threads: with a fourth sync at once, every other read of the app waits until one ends.
const FILES_AT_ONCE = 3;

// Rejects only once the work under way has ended: `writeAllAtomic` then deletes the temporary files, and a late write would leave one.
const eachOf = async (items, work) => {
  const waiting = [...items];
  const errors = [];
  const run = async () => {
    while (waiting.length && !errors.length) {
      try {
        await work(waiting.shift());
      } catch (error) {
        errors.push(error);
      }
    }
  };
  await Promise.all(Array.from({ length: FILES_AT_ONCE }, run));
  if (errors.length) throw errors[0];
};

let temporaryCount = 0;
let textWriter = writeFile;

/** Test seam: swaps the function that writes adopted and staged files; returns a function that restores the previous one. */
export const useTextWriter = (writer) => {
  const previous = textWriter;
  textWriter = writer;
  return () => {
    textWriter = previous;
  };
};

/** Writes every `[path, text]` to a temp file first and renames them only once all are written, so a reader never sees half a file. A stop between two renames leaves some old and some new: several files of a product go through `replaceFiles`. */
export async function writeAllAtomic(entries, { beforeRename } = {}) {
  const staged = entries.map(([path, text]) => ({
    path,
    temporary: `${path}.${process.pid}.${++temporaryCount}.tmp`,
    text,
  }));
  try {
    await eachOf(staged, ({ temporary, text }) => textWriter(temporary, text));
    await eachOf(staged, ({ temporary }) => syncFile(temporary));
    if (beforeRename) await beforeRename();
    for (const { path, temporary } of staged) await rename(temporary, path);
    await eachOf(new Set(staged.map(({ path }) => dirname(path))), syncDirectory);
  } finally {
    await Promise.all(staged.map(({ temporary }) => rm(temporary, { force: true })));
  }
}

export const writeAtomic = (path, text, options) => writeAllAtomic([[path, text]], options);
