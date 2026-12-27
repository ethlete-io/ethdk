import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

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
