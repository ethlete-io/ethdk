import { open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const readTextIfPresent = (path) =>
  readFile(path, 'utf8').catch((error) => {
    if (error?.code === 'ENOENT') return null;
    throw error;
  });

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

const renameDurably = async (from, to) => {
  await syncFile(from);
  await rename(from, to);
  await syncDirectory(dirname(to));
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

const replaceAtomic = async (path, text) => {
  const temporary = `${path}.${process.pid}.${++temporaryCount}.tmp`;
  try {
    await writeFile(temporary, text);
    await renameDurably(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
};

/** Writes every `[path, text]` to a temp file first and renames them only once all are written; a failing rename puts the already renamed targets back, so the files change together or not at all. */
export async function writeAllAtomic(entries) {
  const staged = entries.map(([path, text]) => ({
    path,
    temporary: `${path}.${process.pid}.${++temporaryCount}.tmp`,
    text,
  }));
  const renamed = [];
  try {
    for (const { temporary, text } of staged) {
      await textWriter(temporary, text);
      await syncFile(temporary);
    }
    for (const entry of staged) {
      const before = await readTextIfPresent(entry.path);
      await rename(entry.temporary, entry.path);
      renamed.push({ path: entry.path, before });
      await syncDirectory(dirname(entry.path));
    }
  } catch (error) {
    for (const { path, before } of renamed.reverse()) {
      if (before === null) {
        await rm(path, { force: true });
        await syncDirectory(dirname(path));
      } else await replaceAtomic(path, before);
    }
    throw error;
  } finally {
    await Promise.all(staged.map(({ temporary }) => rm(temporary, { force: true })));
  }
}

export const writeAtomic = (path, text) => writeAllAtomic([[path, text]]);
