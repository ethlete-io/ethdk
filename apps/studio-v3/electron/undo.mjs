import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { writeAtomic } from './atomic-write.mjs';
import { DATA_DIR } from './data-sets.mjs';
import { COMPONENTS_DIR, ELEMENTS_DIR } from './page-files.mjs';

const UNDO_DIR = join('start', 'undo');
const PAGES_DIR = 'pages';
const KEPT_CHANGES = 20;
const ROUND = /(?:^|\/)[^/]+-round-[1-9]\d*\//u;

const readText = (path) => readFile(path, 'utf8').catch(() => null);

const filesIn = async (folder, also = []) => {
  const paths = [...also];
  const walk = async (dir) => {
    for (const entry of await readdir(join(folder, dir), { withFileTypes: true }).catch(() => [])) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory() && entry.name !== 'previous') await walk(path);
      else if (entry.isFile() && !entry.name.endsWith('.tmp')) paths.push(path);
    }
  };
  await Promise.all([PAGES_DIR, ELEMENTS_DIR, COMPONENTS_DIR, DATA_DIR].map(walk));
  const texts = await Promise.all(paths.map(async (path) => [path, await readText(join(folder, path))]));

  return new Map(texts.filter(([, text]) => text !== null));
};

const changesIn = async (folder) =>
  (await readdir(join(folder, UNDO_DIR)).catch(() => []))
    .flatMap((file) => {
      const match = /^(\d+)_(.+)\.json$/u.exec(file);

      return match ? [{ number: Number(match[1]), id: match[2], path: join(UNDO_DIR, file) }] : [];
    })
    .sort((a, b) => a.number - b.number);

/** The id of the newest change `undoneFilesOf` can take back, or null. */
export const undoIdOf = async (folder) => (await changesIn(folder)).at(-1)?.id ?? null;

/** Runs `task` and keeps the files as they were before it under `change` (`{ id, text, pageId, pick }`), unless it changed none; without a `change` it only runs `task`. `also` names files outside the page folders the change writes. Call it under `serialized(folder)`. */
export async function keepingUndo(folder, change, task, also = []) {
  if (!change) return task();
  const before = await filesIn(folder, also);
  const result = await task();
  const after = await filesIn(folder, also);
  const isSame = before.size === after.size && [...before].every(([path, text]) => after.get(path) === text);
  if (isSame) return result;
  const files = Object.fromEntries([...before].filter(([path, text]) => !ROUND.test(path) || after.get(path) !== text));
  const newSets = [...after.keys()].filter((path) => path.startsWith(`${DATA_DIR}/`) && !before.has(path));
  const newFiles = also.filter((path) => after.has(path) && !before.has(path));
  const kept = await changesIn(folder);
  const path = join(folder, UNDO_DIR, `${(kept.at(-1)?.number ?? 0) + 1}_${change.id}.json`);
  await mkdir(dirname(path), { recursive: true });
  await writeAtomic(path, JSON.stringify({ ...change, files, newSets, newFiles }));
  for (const old of kept.slice(0, Math.max(0, kept.length + 1 - KEPT_CHANGES))) await rm(join(folder, old.path));

  return result;
}

/** Drops every kept change: a change that cannot be undone stands on top of them. */
export const forgetUndo = (folder) => rm(join(folder, UNDO_DIR), { recursive: true, force: true });

/** What takes back the newest change, which has to be `id`: the `change` and the `next` and `remove` for `replaceFiles`. Rounds and data sets that came after it stay. */
export async function undoneFilesOf(folder, id) {
  const newest = (await changesIn(folder)).at(-1);
  if (newest?.id !== id) throw new Error('Das ist nicht mehr die letzte Änderung.');
  const {
    files,
    newSets = [],
    newFiles = [],
    ...change
  } = JSON.parse(await readFile(join(folder, newest.path), 'utf8'));
  const now = await filesIn(folder);
  const folderOf = (path) => path.split('/').slice(0, 2).join('/');
  const known = new Set(Object.keys(files).map(folderOf));
  const added = [...now.keys()].flatMap((path) => {
    if (path in files) return [];
    if (path.startsWith(`${DATA_DIR}/`)) return newSets.includes(path) ? [path] : [];
    if (known.has(folderOf(path))) return ROUND.test(path) ? [] : [path];

    return path.startsWith(`${PAGES_DIR}/`) ? [] : [folderOf(path)];
  });

  return {
    change,
    next: Object.fromEntries(Object.entries(files).filter(([path, text]) => now.get(path) !== text)),
    remove: [...new Set(added), ...newFiles, newest.path],
  };
}
