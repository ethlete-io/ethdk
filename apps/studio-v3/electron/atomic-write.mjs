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
export async function writeAllAtomic(entries) {
  const staged = entries.map(([path, text]) => ({
    path,
    temporary: `${path}.${process.pid}.${++temporaryCount}.tmp`,
    text,
  }));
  try {
    for (const { temporary, text } of staged) {
      await textWriter(temporary, text);
      await syncFile(temporary);
    }
    for (const { path, temporary } of staged) await rename(temporary, path);
    for (const folder of new Set(staged.map(({ path }) => dirname(path)))) await syncDirectory(folder);
  } finally {
    await Promise.all(staged.map(({ temporary }) => rm(temporary, { force: true })));
  }
}

export const writeAtomic = (path, text) => writeAllAtomic([[path, text]]);
