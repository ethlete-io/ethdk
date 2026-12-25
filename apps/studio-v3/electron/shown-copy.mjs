import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

const UNCOPIED = /(?:^start\/replacing\.json|\.tmp)$/u;

/** The folder in `userData` that holds the shown copy of `project`, laid out like the project itself. */
export const shownProjectOf = (userData, project) =>
  join(userData, 'shown', createHash('sha256').update(resolve(project)).digest('hex').slice(0, 16));

const orNull = (read) =>
  read.catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });

const filesIn = async (root, folder = '') => {
  const entries = (await orNull(readdir(join(root, folder), { withFileTypes: true }))) ?? [];
  const found = await Promise.all(
    entries.map((entry) => {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.isDirectory()) return filesIn(root, path);

      return entry.isFile() && !UNCOPIED.test(path) ? [path] : [];
    }),
  );

  return found.flat();
};

const stampOf = async (file) => {
  const stats = await orNull(lstat(file, { bigint: true }));

  return stats && `${stats.size}:${stats.mtimeNs}`;
};

const isEqual = async (one, other) => {
  const [a, b] = await Promise.all([orNull(readFile(one)), orNull(readFile(other))]);

  return !!a && !!b && a.equals(b);
};

const replace = async (file, write) => {
  await mkdir(dirname(file), { recursive: true });
  const next = `${file}.shown.tmp`;
  await write(next);
  await rename(next, file);
};

/**
 * Brings the copy `to` of the product folder `from` in step and resolves with the paths it changed. `<to>.copied.json`
 * keeps the stamp each file had in the product, so sources that a state read generates in the copy stay as they are.
 */
export const syncShown = async (from, to) => {
  const list = `${to}.copied.json`;
  const before = new Map(Object.entries(JSON.parse((await orNull(readFile(list, 'utf8'))) ?? '{}')));
  const [files, standing] = await Promise.all([filesIn(from), filesIn(to).then((paths) => new Set(paths))]);
  const after = {};
  const changed = [];
  await Promise.all(
    files.map(async (path) => {
      const [source, target] = [join(from, path), join(to, path)];
      // Before the copy: a write during it leaves an older stamp, and the next call copies again.
      const stamp = await stampOf(source);
      if (!stamp) return;
      if (!standing.has(path) || (before.get(path) !== stamp && !(await isEqual(source, target)))) {
        if ((await orNull(replace(target, (next) => copyFile(source, next)).then(() => true))) === null) return;
        changed.push(path);
      }
      after[path] = stamp;
    }),
  );
  for (const path of before.keys()) {
    if (path in after || !standing.has(path)) continue;
    await rm(join(to, path), { force: true });
    changed.push(path);
  }
  if (JSON.stringify(Object.entries(after).sort()) !== JSON.stringify([...before].sort())) {
    await replace(list, (next) => writeFile(next, JSON.stringify(after)));
  }

  return changed.sort();
};
