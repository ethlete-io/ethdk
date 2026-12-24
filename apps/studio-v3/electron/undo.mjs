import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DATA_DIR } from './data-sets.mjs';
import { COMPONENTS_DIR, ELEMENTS_DIR } from './page-files.mjs';

/** Where the kept changes stand; a change that cannot be undone removes it. */
export const UNDO_DIR = join('start', 'undo');
const PAGES_DIR = 'pages';
const KEPT_DIRS = [PAGES_DIR, ELEMENTS_DIR, COMPONENTS_DIR, DATA_DIR];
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
  await Promise.all(KEPT_DIRS.map(walk));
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

/** What keeps the undo of `change` (`{ id, text, pageId, pick }`), which writes `next` and deletes `remove`: the `next` and `remove` that belong into the same `replaceFiles`. A change that leaves every file as it is keeps none. */
export async function undoEntryOf(folder, change, { next, remove }) {
  const isKept = (path) => KEPT_DIRS.includes(path.split('/')[0]);
  const also = [...Object.keys(next), ...remove].filter((path) => !isKept(path));
  const before = await filesIn(folder, also);
  const isGone = (path) => !(path in next) && remove.some((own) => path === own || path.startsWith(`${own}/`));
  const after = new Map([...[...before].filter(([path]) => !isGone(path)), ...Object.entries(next)]);
  const isSame = before.size === after.size && [...before].every(([path, text]) => after.get(path) === text);
  if (isSame) return { next: {}, remove: [] };
  const files = Object.fromEntries([...before].filter(([path, text]) => !ROUND.test(path) || after.get(path) !== text));
  const newSets = [...after.keys()].filter((path) => path.startsWith(`${DATA_DIR}/`) && !before.has(path));
  const newFiles = also.filter((path) => after.has(path) && !before.has(path));
  const kept = await changesIn(folder);
  const path = join(UNDO_DIR, `${(kept.at(-1)?.number ?? 0) + 1}_${change.id}.json`);

  return {
    next: { [path]: JSON.stringify({ ...change, files, newSets, newFiles }) },
    remove: kept.slice(0, Math.max(0, kept.length + 1 - KEPT_CHANGES)).map((old) => old.path),
  };
}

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
