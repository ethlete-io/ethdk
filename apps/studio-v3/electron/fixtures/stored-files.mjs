import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** The files below `folder` whose path matches `wanted`, by path. Studio may write meanwhile: a `*.tmp` of an atomic write is gone before it is read. */
export const storedFilesIn = async (folder, { wanted = /./u, encoding = 'utf8' } = {}) => {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile() && !entry.name.endsWith('.tmp'))
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .filter((path) => wanted.test(path))
    .sort();

  return Object.fromEntries(
    await Promise.all(paths.map(async (path) => [path, await readFile(join(folder, path), encoding)])),
  );
};

/**
 * Copies the files below `from` to `to` while Studio may write them. Not `cp`: libuv's file copy loops for ever, and its
 * promise never settles, when a file gets shorter during the copy.
 */
export const copyStoredFiles = async (from, to) => {
  const files = await storedFilesIn(from, { encoding: null });
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(to, path)), { recursive: true });
    await writeFile(join(to, path), content);
  }
};
