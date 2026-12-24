import { mkdir, readdir, readFile, rm, stat, utimes } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import { writeAllAtomic, writeAtomic } from './atomic-write.mjs';
import { bausteineIn, isGeneratedPage } from './bausteine.mjs';
import {
  isSettledProposal,
  newSectionRoundDirOf,
  ownFilesOf,
  pageFilesOf,
  sectionRoundDirOf,
  settledAtOf,
  settleKeyOf,
  START_PAGE_ID,
} from './page.mjs';
import { ELEMENTS_DIR } from './page-files.mjs';
import { readJson, readText, startStateOf } from './product-state.mjs';

export const PAGES_DIR = dirname(pageFilesOf(START_PAGE_ID).dir);
const JOURNAL = join('start', 'replacing.json');
const PREVIOUS = 'previous';

const writeAll = async (entries) => {
  for (const [path] of entries) await mkdir(dirname(path), { recursive: true });
  await writeAllAtomic(entries);
};

const writeJournal = (folder, journal) =>
  writeAtomic(join(folder, JOURNAL), JSON.stringify({ ...journal, writer: process.pid }));

const writeReplaced = async (folder, journal) => {
  await writeAll(Object.entries(journal.next).map(([path, text]) => [join(folder, path), text]));
  for (const path of journal.remove) await rm(join(folder, path), { recursive: true, force: true });
  if (journal.previous) {
    await rm(join(folder, journal.previous), { recursive: true, force: true });
    await writeAll(
      Object.entries(journal.kept).map(([path, base64]) => [
        join(folder, journal.previous, path),
        Buffer.from(base64, 'base64'),
      ]),
    );
  }
  // The canvas holds its updates until the journal is gone; the page source Studio generates must import the new Bausteine by then.
  await startStateOf(folder).catch(() => undefined);
  await rm(join(folder, JOURNAL), { force: true });
};

const finishJournal = async (folder, journal) => {
  try {
    await writeReplaced(folder, journal);
  } catch (error) {
    // `isWriting` of design-write-hold.mts reads this time as a write that ended; it needs no space on a full disk.
    await utimes(join(folder, JOURNAL), 0, 0).catch(() => undefined);
    throw error;
  }
};

/** Finishes a `replaceFiles` Studio stopped in the middle of; call it under `serialized(folder)`. */
export async function finishReplaceFiles(folder) {
  const journal = await readJson(join(folder, JOURNAL));
  if (!journal) return;
  await writeJournal(folder, journal);
  await finishJournal(folder, journal);
}

/** Every file under `path` of the product, but nothing a pick replaced. */
export const filesUnder = async (folder, path) => {
  const info = await stat(join(folder, path)).catch(() => null);
  if (!info) return [];
  if (!info.isDirectory()) return [path];
  const names = (await readdir(join(folder, path))).filter((name) => name !== PREVIOUS);

  return (await Promise.all(names.map((name) => filesUnder(folder, join(path, name))))).flat();
};

/** The files and folders that go when `path` is deleted but the files `next` in it stay. */
const removedFrom = async (folder, path, next) => {
  if (path in next) return [];
  if (!Object.keys(next).some((file) => file.startsWith(`${path}/`))) return [path];
  const names = await readdir(join(folder, path)).catch(() => []);

  return (await Promise.all(names.map((name) => removedFrom(folder, join(path, name), next)))).flat();
};

const keptFilesOf = async (folder, { next, remove, previous }) => {
  const owner = dirname(previous);
  const isOwn = (path) => !relative(owner, path).startsWith('..');
  const old = [
    ...(await Promise.all(remove.map((path) => filesUnder(folder, path)))).flat(),
    ...(
      await Promise.all(
        Object.keys(next)
          .filter(isOwn)
          .map((path) => filesUnder(folder, path)),
      )
    ).flat(),
  ];
  const kept = {};
  for (const path of old)
    kept[isOwn(path) ? relative(owner, path) : path] = await readFile(join(folder, path), 'base64');

  return kept;
};

/**
 * Writes the files `next` (`{ path: text }`) and deletes the files and folders `remove`, all or nothing; the files of `next` in such a folder stay. The folder
 * `previous` then holds what was deleted and what was overwritten beside it, and nothing older; without it nothing is
 * kept. Every path is relative to the product `folder`; call it under `serialized(folder)`.
 */
export async function replaceFiles(folder, { next, remove, previous = null }) {
  const removed = (await Promise.all(remove.map((path) => removedFrom(folder, path, next)))).flat();
  const kept = previous ? await keptFilesOf(folder, { next, remove, previous }) : {};
  await mkdir(join(folder, dirname(JOURNAL)), { recursive: true });
  // The journal is the commit point: before it the old files stand whole, after it `finishReplaceFiles` completes the new ones.
  const journal = { next, remove: removed, previous, kept };
  await writeJournal(folder, journal);
  await finishJournal(folder, journal);
}

const reachedFrom = async (folder, markups, bausteine, textOf = (path) => readText(join(folder, path))) => {
  const reached = new Set();
  const open = [...markups];
  while (open.length) {
    const markup = open.pop();
    for (const baustein of bausteine) {
      if (reached.has(baustein) || !new RegExp(`\\s${baustein.attribute}(?=[\\s=/>])`, 'u').test(markup)) continue;
      reached.add(baustein);
      open.push((await textOf(relative(folder, join(baustein.dir, `${baustein.id}.html`)))) ?? '');
    }
  }

  return reached;
};

/** The folders of the Bausteine that only page `pageId` reaches: they go when it is replaced. Those the markup `next` of its new version places itself stay. */
export const ownBausteineOf = async (folder, pageId, next = '') => {
  const bausteine = bausteineIn(folder, basename(folder));
  const pages = (await readdir(join(folder, PAGES_DIR))).filter((id) => id !== pageId);
  const others = (await Promise.all(pages.map((id) => filesUnder(folder, join(PAGES_DIR, id))))).flat();
  const markupsOf = (paths) => Promise.all(paths.map(async (path) => (await readText(join(folder, path))) ?? ''));
  const kept = await reachedFrom(
    folder,
    [next, ...(await markupsOf(others.filter((path) => path.endsWith('.html') && !isGeneratedPage(folder, path))))],
    bausteine,
  );
  const reached = await reachedFrom(folder, await markupsOf([ownFilesOf(pageId).html]), bausteine);

  return [...reached].filter((baustein) => !kept.has(baustein)).map(({ dir }) => relative(folder, dir));
};

/** Whether the html at `path` is of a section round that `changesOf` (the text of a changes file by its path) calls settled. */
export const isSettledRound = async (path, textOf) => {
  const [root, id, dir] = path.split('/');
  const after = newSectionRoundDirOf(dir);
  const round = root === PAGES_DIR && (after ?? sectionRoundDirOf(dir));
  if (!round) return false;
  const settledAt = settledAtOf(JSON.parse((await textOf(pageFilesOf(id).changes)) ?? '{}'));
  if (round.number <= (settledAt[settleKeyOf(round.section, Boolean(after))] ?? 0)) return true;
  if (!after) return false;
  const text = await textOf(path.replace(/\.html$/u, '.json'));

  return isSettledProposal(settledAt, { number: round.number, text });
};

/** The folders of the components that a page, a section or an open round reaches now and none does once `next` (`{ path: text }`) is written and `remove` is gone. */
export const unusedAfterOf = async (folder, { next, remove = [] }) => {
  const components = bausteineIn(folder, basename(folder)).filter(({ kind }) => kind === 'component');
  if (!components.length) return [];
  const paths = (await Promise.all([PAGES_DIR, ELEMENTS_DIR].map((dir) => filesUnder(folder, dir)))).flat();
  const reachedIn = async (all, textOf) => {
    const markups = [];
    for (const path of all) {
      if (!path.endsWith('.html') || path.split('/').includes(PREVIOUS) || isGeneratedPage(folder, path)) continue;
      if (!(await isSettledRound(path, textOf))) markups.push((await textOf(path)) ?? '');
    }

    return reachedFrom(folder, markups, components, textOf);
  };
  const isGone = (path) => remove.some((own) => path === own || path.startsWith(`${own}/`));
  const stored = (path) => readText(join(folder, path));
  const before = await reachedIn(paths, stored);
  const left = [...new Set([...paths.filter((path) => !isGone(path)), ...Object.keys(next)])];
  const after = await reachedIn(left, async (path) => next[path] ?? stored(path));

  return [...before].filter((one) => !after.has(one)).map(({ dir }) => relative(folder, dir));
};

const settledChangesOf = async (folder, pageId) => {
  const { dir: pageDir, changes } = pageFilesOf(pageId);
  const settledAt = settledAtOf(await readJson(join(folder, changes)));
  for (const dir of await readdir(join(folder, pageDir))) {
    const after = newSectionRoundDirOf(dir);
    const round = after ?? sectionRoundDirOf(dir);
    if (!round) continue;
    const key = settleKeyOf(round.section, Boolean(after));
    settledAt[key] = Math.max(settledAt[key] ?? 0, round.number);
  }

  return Object.keys(settledAt).length ? { [changes]: `${JSON.stringify({ settledAt }, null, 2)}\n` } : {};
};

/** Replaces page `pageId` by `entries` (`[absolute path, text]`): the Bausteine `removed` (see `ownBausteineOf`) go with it, and every section round drawn for it is settled. The old files stay in `pages/<pageId>/previous/`; call it under `serialized(folder)`. */
export async function replacePage(folder, pageId, entries, removed) {
  const { dir, page, changes } = pageFilesOf(pageId);
  await replaceFiles(folder, {
    next: {
      ...Object.fromEntries(entries.map(([path, text]) => [relative(folder, path), text])),
      ...(await settledChangesOf(folder, pageId)),
    },
    remove: [page, ...Object.values(ownFilesOf(pageId)), changes, ...removed],
    previous: join(dir, PREVIOUS),
  });
}
