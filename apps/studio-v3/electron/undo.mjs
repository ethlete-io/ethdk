import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import { writeAtomic } from './atomic-write.mjs';
import { drawsOwnLook } from './page-look.mjs';
import { COMPONENTS_DIR, ELEMENTS_DIR } from './page-files.mjs';
import { THEMES_FILE, themesIn } from './product-themes.mjs';
import { contentOf, JOURNAL, storedOf } from './start-page-replace.mjs';

/** Where the kept changes stand; the pick of a further page removes it. */
export const UNDO_DIR = join('start', 'undo');
/** The newest round of each step the person took a pick of. */
export const ADOPTED_JSON = join('start', 'adopted.json');
const ICONS = join('assets', 'icons');
const KEPT_CHANGES = 20;
/** "Again" in the line of a pick, which a line that takes the pick back does not repeat. */
const PICKED_AGAIN = / erneut(?= übernommen\.$)/u;
const SOURCE = /\.component\.ts$/u;

const readText = (path) => readFile(path, 'utf8').catch(() => null);
/** The file at `path` as text, as a Buffer when it is none, or null. */
const readContent = async (path) => {
  const bytes = await readFile(path).catch(() => null);
  const text = bytes?.toString('utf8') ?? null;

  return text === null || Buffer.from(text).equals(bytes) ? text : bytes;
};
const hashOf = (text) => (text === null ? null : createHash('sha1').update(text).digest('hex'));

const filesUnder = async (folder, path) => {
  const info = await stat(join(folder, path)).catch(() => null);
  if (!info?.isDirectory()) return info ? [path] : [];

  return (await readdir(join(folder, path), { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile() && !entry.name.endsWith('.tmp'))
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)));
};

const keptIn = (file) => {
  const match = /^(\d+)_(.+)\.json$/u.exec(file);

  return match ? [{ number: Number(match[1]), id: match[2], path: join(UNDO_DIR, file) }] : [];
};

const changesIn = async (folder) =>
  (await readdir(join(folder, UNDO_DIR)).catch(() => [])).flatMap(keptIn).sort((a, b) => a.number - b.number);

const newestIn = async (folder) => {
  const newest = (await changesIn(folder)).at(-1);

  return newest ? { ...newest, change: JSON.parse(await readFile(join(folder, newest.path), 'utf8')) } : null;
};

const contentIn = ({ before }) => (before === null ? null : contentOf(before));

/** The numbers `ADOPTED_JSON` has before `next` changes them, by step. The undo of a pick puts back only these: the file is shared with every other step. */
const adoptedBefore = async (folder, next) => {
  const before = JSON.parse((await readText(join(folder, ADOPTED_JSON))) ?? '{}');
  const after = JSON.parse(next[ADOPTED_JSON] ?? '{}');

  return Object.keys(after).flatMap((step) => (after[step] === before[step] ? [] : [[step, before[step] ?? null]]));
};

/** `change` with the files `next` and `remove` touch: the content `before` it and the hash `after` it, and the `folders` of the Bausteine it brings in. */
const withFilesOf = async (folder, change, { into = folder, next, remove }) => {
  const files = { ...change.files };
  const removed = (await Promise.all(remove.map((path) => filesUnder(folder, path)))).flat();
  for (const path of new Set([...removed, ...Object.keys(next)])) {
    if (path === ADOPTED_JSON) continue;
    const before =
      path in files
        ? contentIn(files[path])
        : await readContent(join(basename(path) === 'changes.json' ? into : folder, path));
    const after = hashOf(next[path] ?? null);
    if (hashOf(before) === after) delete files[path];
    else files[path] = { before: before === null ? null : storedOf(before), after };
  }
  const adopted = [...(change.adopted ?? []), ...(await adoptedBefore(folder, next))];
  const owners = Object.keys(next)
    .map((path) => path.split('/').slice(0, 2).join('/'))
    .filter((dir) => [ELEMENTS_DIR, COMPONENTS_DIR].includes(dirname(dir)) && !existsSync(join(folder, dir)));
  const folders = [...new Set([...(change.folders ?? []).filter((dir) => !remove.includes(dir)), ...owners])];

  return { ...change, files, folders, adopted };
};

/** Whether every file of `change` is as the change left it, and nothing else came into a folder it brought in. */
const stands = async (folder, { files, folders }) => {
  if (!folders) return false;
  for (const [path, { after }] of Object.entries(files))
    if (hashOf(await readContent(join(folder, path))) !== after) return false;
  const inside = await Promise.all(folders.map((dir) => filesUnder(folder, dir)));

  return inside.flat().every((path) => path in files);
};

/** The change the open write of the product keeps for the undo, or null. */
const openChangeIn = async (folder) => {
  const text = await readText(join(folder, JOURNAL));
  if (text === null) return null;
  try {
    const { next } = JSON.parse(text);
    const [kept] = Object.keys(next)
      .filter((path) => dirname(path) === UNDO_DIR)
      .flatMap((path) => keptIn(basename(path)));

    return kept ? { ...kept, change: JSON.parse(next[kept.path]) } : null;
  } catch {
    return null;
  }
};

/** The id of the change `undoneFilesOf` can take back while page `pageId` is shown, or null: the newest one, made on this page, while its files are as it left them. A change that is being written counts as written. */
export const undoIdOf = async (folder, pageId) => {
  const newest = await newestIn(folder);
  const standing = newest && (await stands(folder, newest.change)) ? newest : null;
  // Read last: a write that starts while the files are compared leaves them neither old nor new, and only its journal tells.
  const current = (await openChangeIn(folder)) ?? standing;

  return current?.change.pageId === pageId ? current.id : null;
};

/** What keeps the undo of `change` (`{ id, text, pageId, pick, direct }`, `direct` being the folder of the round it takes over), which writes `next` and deletes `remove`: the `next` and `remove` that belong into the same `replaceFiles`. A change that leaves every file as it is keeps none. */
export async function undoEntryOf(folder, change, { into = folder, next, remove }) {
  const entry = await withFilesOf(folder, change, { into, next, remove });
  if (!Object.keys(entry.files).length && !entry.adopted.length) return { next: {}, remove: [] };
  const kept = await changesIn(into);
  const path = join(UNDO_DIR, `${(kept.at(-1)?.number ?? 0) + 1}_${change.id}.json`);

  return {
    next: { [path]: JSON.stringify(entry) },
    remove: kept.slice(0, Math.max(0, kept.length + 1 - KEPT_CHANGES)).map((old) => old.path),
  };
}

/** The `next` that puts a write of `next` and `remove` into the undo of the change `id`, for the same `replaceFiles`. Nothing once `id` is not the newest change or one of its files was written again: the write then stays when `id` is taken back. */
export async function joinedUndoOf(folder, id, { next, remove }) {
  const newest = id ? await newestIn(folder) : null;
  if (!newest || newest.id !== id || !(await stands(folder, newest.change))) return {};

  return { [newest.path]: JSON.stringify(await withFilesOf(folder, newest.change, { next, remove })) };
}

/** Takes the component sources Studio generated from the change kept at `path` into it, as they stand now. */
export async function sealUndo(folder, path) {
  const change = JSON.parse(await readFile(join(folder, path), 'utf8'));
  const inside = (await Promise.all(change.folders.map((dir) => filesUnder(folder, dir)))).flat();
  const sources = [...new Set([...inside, ...Object.keys(change.files)])].filter((file) => SOURCE.test(file));
  for (const file of sources) {
    const after = hashOf(await readText(join(folder, file)));
    change.files[file] = { before: change.files[file]?.before ?? null, after };
  }
  await writeAtomic(join(folder, path), JSON.stringify(change));
}

/** The icons among the files `brought` in that anything of the product but `gone` names: work drawn since shows them. A page that brings its own look draws the icons of its round. */
const iconsInUse = async (folder, brought, isGone) => {
  const icons = brought.filter((path) => dirname(path) === ICONS && path.endsWith('.svg'));
  if (!icons.length) return [];
  const paths = (
    await Promise.all(['pages', ELEMENTS_DIR, COMPONENTS_DIR, 'data'].map((dir) => filesUnder(folder, dir)))
  )
    .flat()
    .filter((path) => /\.(?:html|json|ts)$/u.test(path) && !isGone(path));
  const texts = await Promise.all(
    paths.map(async (path) => ((await drawsOwnLook(folder, path)) ? null : readText(join(folder, path)))),
  );

  return icons.filter((path) => {
    const named = new RegExp(`(["'\`])${basename(path, '.svg')}\\1`, 'u');

    return texts.some((text) => text && named.test(text));
  });
};

/** The templates that name the surface levels of now, work drawn since included, with the names the themes in `before` give them. */
const olderSurfacesOf = async (folder, before) => {
  const now = await readText(join(folder, THEMES_FILE));
  if (typeof before !== 'string' || now === null) return {};
  const { renamedSurfacesOf } = await import('./surface-names.mjs');

  return renamedSurfacesOf(folder, { before: themesIn(now).surfaceThemes, after: themesIn(before).surfaceThemes });
};

/** What takes back the newest change, which has to be `id`: the `change` and the `next` and `remove` for `replaceFiles`. In it are the files the change wrote or removed, the round of a direct change, which would be taken over again, and the templates drawn since that name a surface level the older themes lack. An icon that work drawn since shows stays. */
export async function undoneFilesOf(folder, id) {
  const newest = await newestIn(folder);
  if (newest?.id !== id) throw new Error('Das ist nicht mehr die letzte Änderung.');
  if (!(await stands(folder, newest.change)))
    throw new Error('Das geht nicht mehr zurück: Seitdem hat sich dort etwas geändert.');
  const { files, folders, adopted = [], ...change } = newest.change;
  const gone = [...folders, ...(change.direct ? [change.direct] : [])];
  const isGone = (path) => gone.some((dir) => path.startsWith(`${dir}/`));
  const paths = Object.keys(files).filter((path) => !isGone(path));
  const brought = paths.filter((path) => files[path].before === null);
  const inUse = await iconsInUse(folder, brought, isGone);
  const next = await olderSurfacesOf(folder, files[THEMES_FILE]?.before);
  for (const path of paths) if (files[path].before !== null) next[path] = contentIn(files[path]);
  if (adopted.length) {
    const numbers = JSON.parse((await readText(join(folder, ADOPTED_JSON))) ?? '{}');
    for (const [step, number] of adopted) numbers[step] = number ?? undefined;
    next[ADOPTED_JSON] = `${JSON.stringify(numbers, null, 2)}\n`;
  }

  const text = change.pick ? change.text.replace(PICKED_AGAIN, '') : change.text;

  return {
    change: { ...change, text },
    next,
    remove: [...gone, ...brought.filter((path) => !inUse.includes(path)), newest.path],
  };
}
