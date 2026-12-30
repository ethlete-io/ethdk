import { mkdir, readdir, readFile, rename, rm, stat, utimes } from 'node:fs/promises';
import nodePath, { basename, dirname, join, relative } from 'node:path';
import { writeAllAtomic, writeAtomic } from './atomic-write.mjs';
import { bausteineIn, isGeneratedPage } from './bausteine.mjs';
import { recordChange } from './chat-log.mjs';
import {
  componentRoundsOf,
  isSettledIn,
  isSettledProposal,
  layoutRoundNumberOf,
  newSectionRoundDirOf,
  ownFilesOf,
  pageFilesOf,
  sectionRoundDirOf,
  settledAtOf,
  settleKeyOf,
  START_PAGE_ID,
} from './page.mjs';
import { COMPONENTS_DIR, ELEMENTS_DIR } from './page-files.mjs';
import { readJson, readText, writeSources } from './product-state.mjs';
import { SET_TYPES_FILE, withSetTypes } from './set-types.mjs';
import { copyWritten } from './shown-copy.mjs';

export const PAGES_DIR = dirname(pageFilesOf(START_PAGE_ID).dir);
export const JOURNAL = join('start', 'replacing.json');
/** A larger file stands beside the journal: the text of a journal has a length limit, a video has none. */
const JOURNAL_LIMIT = 8 * 1024 * 1024;
const UNREADABLE_JOURNAL = join('start', 'replacing.unreadable.json');
const PREVIOUS = 'previous';
const DRAWN_DIRS = [PAGES_DIR, ELEMENTS_DIR, COMPONENTS_DIR];

/** Whether the canvas draws from the journal `path`; on Windows it stands with either separator. */
export const isDrawn = (path, { sep } = nodePath) => DRAWN_DIRS.includes(path.split(sep).join('/').split('/')[0]);

const writeAll = async (entries, beforeRename) => {
  for (const [path] of entries) await mkdir(dirname(path), { recursive: true });
  await writeAllAtomic(entries, { beforeRename });
};

const writeJournal = (folder, journal, beforeRename) =>
  writeAtomic(join(folder, JOURNAL), JSON.stringify({ ...journal, writer: process.pid }), { beforeRename });

export const storedOf = (content) => (typeof content === 'string' ? content : { base64: content.toString('base64') });
export const contentOf = (stored) => (typeof stored === 'string' ? stored : Buffer.from(stored.base64, 'base64'));

let loadsEnded = async () => undefined;

/** `wait` resolves once no canvas load is open; `replaceFiles` then deletes what the canvas drew. */
export const setLoadsEnded = (wait) => {
  loadsEnded = wait;
};

const putLarge = async (folder, { next }) => {
  for (const [path, { file }] of Object.entries(next)) {
    if (!file) continue;
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await rename(join(folder, file), join(folder, path)).catch(async (error) => {
      // A stop after this rename: the file is in its place already.
      if (error.code !== 'ENOENT' || !(await stat(join(folder, path)).catch(() => null))) throw error;
    });
  }
};

const sourceTimesOf = async (folder, paths) => {
  const dirs = new Set(paths.filter((path) => isDrawn(path)).map((path) => dirname(path)));
  const times = new Map();
  for (const dir of dirs)
    for (const name of await readdir(join(folder, dir)).catch(() => [])) {
      if (!name.endsWith('.component.ts')) continue;
      const stats = await stat(join(folder, dir, name), { bigint: true }).catch(() => null);
      if (stats) times.set(join(dir, name), stats.mtimeNs);
    }

  return times;
};

const writeReplaced = async (folder, journal, beforeCommit) => {
  if (!beforeCommit) await putLarge(folder, journal);
  const small = Object.entries(journal.next).filter(([, { file }]) => !file);
  await writeAll(
    small.map(([path, stored]) => [join(folder, path), contentOf(stored)]),
    beforeCommit &&
      (async () => {
        await writeJournal(folder, journal, beforeCommit);
        await putLarge(folder, journal);
      }),
  );
  const removesDrawn = journal.remove.some((path) => isDrawn(path));
  const setsChange = [...Object.keys(journal.next), ...journal.remove].includes(SET_TYPES_FILE);
  const generateSources = () => writeSources(folder, { setsChange }).catch(() => undefined);
  if (removesDrawn) {
    // Ordering: a load that begins from here on must read a page source without the old Bausteine; one that began before still asks for them.
    await generateSources();
    await loadsEnded();
  }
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
  // The canvas holds its updates until the journal is gone; the page source Studio generates must import the new Bausteine by then, and nothing of a class that went.
  if (removesDrawn || (journal.draws !== false && Object.keys(journal.next).some((path) => isDrawn(path))))
    await generateSources();
  if (journal.line) await recordChange(folder, journal.line);
  await rm(join(folder, JOURNAL), { force: true });
};

const finishJournal = async (folder, journal, beforeCommit) => {
  const before = await sourceTimesOf(folder, Object.keys(journal.next));
  try {
    await writeReplaced(folder, journal, beforeCommit);
  } catch (error) {
    // `isWriting` of design-write-hold.mts reads this time as a write that ended; it needs no space on a full disk.
    await utimes(join(folder, JOURNAL), 0, 0).catch(() => undefined);
    throw error;
  }
  const { next, remove, previous } = journal;
  const sources = [...(await sourceTimesOf(folder, Object.keys(next)))]
    .filter(([path, time]) => !(path in next) && before.get(path) !== time)
    .map(([path]) => path);
  await copyWritten(folder, [...Object.keys(next), ...sources, ...remove, ...(previous ? [previous] : [])]);

  return sources;
};

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
/** Whether a journal `path` stays in the product; on Windows it stands with either separator. */
export const isInside = (path, { isAbsolute, posix, sep } = nodePath) => {
  if (typeof path !== 'string' || isAbsolute(path)) return false;
  const plain = path.split(sep).join('/');

  return (
    posix.normalize(plain) === plain && !/^\.\.?(?:\/|$)/u.test(plain) && !(sep === '\\' && /^[a-z]:/iu.test(plain))
  );
};
const isContent = (stored) =>
  typeof stored === 'string' || typeof stored?.base64 === 'string' || isInside(stored?.file);

/** The journal in `text`, or null when it is not whole or names a path outside of the product. */
const journalOf = (text) => {
  let journal;
  try {
    journal = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(journal) || !isObject(journal.next) || !Array.isArray(journal.remove)) return null;
  const { next, remove, previous = null, kept = {}, line = null } = journal;
  const isWhole =
    [...Object.keys(next), ...remove, ...(previous === null ? [] : [previous])].every((path) => isInside(path)) &&
    Object.values(next).every(isContent) &&
    isObject(kept) &&
    Object.entries(kept).every(([path, base64]) => isInside(path) && typeof base64 === 'string') &&
    (line === null || (typeof line.id === 'string' && typeof line.text === 'string'));

  return isWhole ? { next, remove, previous, kept, line } : null;
};

const removeTemporaryOf = async (folder, paths) => {
  for (const dir of new Set(paths.map(dirname))) {
    const targets = new Set(paths.filter((path) => dirname(path) === dir).map((path) => basename(path)));
    for (const name of await readdir(join(folder, dir)).catch(() => []))
      if (targets.has(/^(.+)\.\d+\.\d+\.tmp$/u.exec(name)?.[1])) await rm(join(folder, dir, name), { force: true });
  }
};

/** Finishes a `replaceFiles` Studio stopped in the middle of; call it under `serialized(folder)`. A journal that cannot be read changes no file: it is set aside as `start/replacing.unreadable.json`. */
export async function finishReplaceFiles(folder) {
  const path = join(folder, JOURNAL);
  const text = await readFile(path, 'utf8').catch((error) => {
    if (error?.code === 'ENOENT') return null;
    throw error;
  });
  if (text === null) return;
  const journal = journalOf(text);
  if (!journal) {
    await rename(path, join(folder, UNREADABLE_JOURNAL));
    console.error(`Studio v3: ${path} cannot be read; no file is changed, it is now ${UNREADABLE_JOURNAL}`);

    return;
  }
  await writeJournal(folder, journal);
  await removeTemporaryOf(folder, Object.keys(journal.next));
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
 * Writes the files `next` (`{ path: text or Buffer }`) and deletes the files and folders `remove`, all or nothing; the files of `next` in such a folder stay. The folder
 * `previous` then holds what was deleted and what was overwritten beside it, and nothing older; without it nothing is
 * kept. `line` (`{ id, text }`) is the chat line of the change, which stands with the files; `draws: false` says that no page source changes with them. Every path is relative to the product `folder`; call it under `serialized(folder)`.
 * With `into` the change was computed from `folder`, the shown copy, and is written to the product `into`.
 * Resolves with the component `sources` beside `next` that Studio wrote anew.
 */
export async function replaceFiles(
  folder,
  { into = folder, previous = null, line = null, draws = true, beforeCommit, ...change },
) {
  const { next, remove } = await withSetTypes(folder, change);
  const removed = (await Promise.all(remove.map((path) => removedFrom(folder, path, next)))).flat();
  const kept = previous ? await keptFilesOf(folder, { next, remove, previous }) : {};
  await mkdir(join(into, dirname(JOURNAL)), { recursive: true });
  // The journal is the commit point: before it the old files stand whole, after it `finishReplaceFiles` completes the new ones.
  const stored = {};
  for (const [path, content] of Object.entries(next)) {
    if (typeof content === 'string' || content.length <= JOURNAL_LIMIT) stored[path] = storedOf(content);
    else {
      stored[path] = { file: join(dirname(JOURNAL), `replacing-${Object.keys(stored).length}.part`) };
      await writeAtomic(join(into, stored[path].file), content);
    }
  }
  const journal = { next: stored, remove: removed, previous, kept, line, draws };
  if (!beforeCommit) {
    await writeJournal(into, journal);

    return { sources: await finishJournal(into, journal) };
  }
  const check = async () => {
    try {
      await beforeCommit();
    } catch (error) {
      await Promise.all(
        Object.values(stored).flatMap(({ file }) => (file ? [rm(join(into, file), { force: true })] : [])),
      );
      throw error;
    }
  };
  return { sources: await finishJournal(into, journal, check) };
}

/** The markup of the rounds of the component `id`; with `isOpen` only of those that are not settled. */
const componentDraftsOf = async (folder, id, { isOpen, next = {} }) => {
  const { dir, changes } = componentRoundsOf(id);
  const stored = changes in next ? JSON.parse(next[changes]) : await readJson(join(folder, changes));
  const paths = (await filesUnder(folder, dir)).filter((path) => {
    const round = sectionRoundDirOf(basename(dirname(path)));

    return (
      path.endsWith('.html') && !isGeneratedPage(folder, path) && round && (!isOpen || !isSettledIn(stored, round))
    );
  });

  return Promise.all(paths.map(async (path) => (await readText(join(folder, path))) ?? ''));
};

const reachedFrom = async (
  folder,
  markups,
  bausteine,
  { textOf = (path) => readText(join(folder, path)), draftsOf = () => [] } = {},
) => {
  const reached = new Set();
  const open = [...markups];
  while (open.length) {
    const markup = open.pop();
    for (const baustein of bausteine) {
      if (reached.has(baustein) || !new RegExp(`\\s${baustein.attribute}(?=[\\s=/>])`, 'u').test(markup)) continue;
      reached.add(baustein);
      open.push((await textOf(relative(folder, join(baustein.dir, `${baustein.id}.html`)))) ?? '');
      if (baustein.kind === 'component') open.push(...(await draftsOf(baustein.id)));
    }
  }

  return reached;
};

/** The ids of the components that `markup` places, itself or through the Bausteine it places. */
export const placedComponentsOf = async (folder, markup) =>
  [...(await reachedFrom(folder, [markup], bausteineIn(folder, basename(folder))))].flatMap(({ id, kind }) =>
    kind === 'component' ? [id] : [],
  );

/** The folders of the Bausteine that only page `pageId` reaches: they go when it is replaced. Those the markup `next` of its new version places itself stay, and with `settledRound` those a layout round of the page after that one places; so do those an open round of a component that stays places. */
export const ownBausteineOf = async (folder, pageId, next = '', { settledRound = null } = {}) => {
  const bausteine = bausteineIn(folder, basename(folder));
  const pages = (await readdir(join(folder, PAGES_DIR))).filter((id) => id !== pageId);
  const others = (await Promise.all(pages.map((id) => filesUnder(folder, join(PAGES_DIR, id))))).flat();
  const markupsOf = (paths) => Promise.all(paths.map(async (path) => (await readText(join(folder, path))) ?? ''));
  const { dir } = pageFilesOf(pageId);
  const drafts = settledRound === null ? [] : await filesUnder(folder, dir);
  const roundOf = (path) => layoutRoundNumberOf(basename(dirname(path)));
  const isDrawnHtml = (path) => path.endsWith('.html') && !isGeneratedPage(folder, path);
  const open = drafts.filter((path) => roundOf(path) > settledRound);
  const settled = drafts.filter((path) => roundOf(path) !== null && roundOf(path) <= settledRound);
  const kept = await reachedFrom(
    folder,
    [next, ...(await markupsOf([...others, ...open].filter(isDrawnHtml)))],
    bausteine,
    { draftsOf: (id) => componentDraftsOf(folder, id, { isOpen: true }) },
  );
  const own = [ownFilesOf(pageId).html, ...settled.filter(isDrawnHtml)];
  const reached = await reachedFrom(folder, await markupsOf(own), bausteine, {
    draftsOf: (id) => componentDraftsOf(folder, id, { isOpen: false }),
  });

  return [...reached].filter((baustein) => !kept.has(baustein)).map(({ dir }) => relative(folder, dir));
};

/** Whether the html at `path` is of a section round that `changesOf` (the text of a changes file by its path) calls settled. */
export const isSettledRound = async (path, textOf) => {
  const [root, id, dir] = path.split('/');
  const after = newSectionRoundDirOf(dir);
  const round = root === PAGES_DIR && (after ?? sectionRoundDirOf(dir));
  if (!round) return false;
  const stored = JSON.parse((await textOf(pageFilesOf(id).changes)) ?? '{}');
  if (isSettledIn(stored, { ...round, after: Boolean(after) })) return true;
  if (!after) return false;
  const text = await textOf(path.replace(/\.html$/u, '.json'));

  return isSettledProposal(settledAtOf(stored), { number: round.number, text });
};

/** The folders of the components that a page, a section or an open round reaches now and none does once `next` (`{ path: text }`) is written and `remove` is gone. */
export const unusedAfterOf = async (folder, { next, remove = [] }) => {
  const components = bausteineIn(folder, basename(folder)).filter(({ kind }) => kind === 'component');
  if (!components.length) return [];
  const paths = (await Promise.all([PAGES_DIR, ELEMENTS_DIR].map((dir) => filesUnder(folder, dir)))).flat();
  const reachedIn = async (all, textOf, written = {}) => {
    const markups = [];
    for (const path of all) {
      if (
        !path.endsWith('.html') ||
        path.endsWith('.drawings.html') ||
        path.split('/').includes(PREVIOUS) ||
        isGeneratedPage(folder, path)
      )
        continue;
      if (!(await isSettledRound(path, textOf))) markups.push((await textOf(path)) ?? '');
    }

    return reachedFrom(folder, markups, components, {
      textOf,
      draftsOf: (id) => componentDraftsOf(folder, id, { isOpen: true, next: written }),
    });
  };
  const isGone = (path) => remove.some((own) => path === own || path.startsWith(`${own}/`));
  const stored = (path) => readText(join(folder, path));
  const before = await reachedIn(paths, stored);
  const left = [...new Set([...paths.filter((path) => !isGone(path)), ...Object.keys(next)])];
  const after = await reachedIn(left, async (path) => next[path] ?? stored(path), next);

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

/** Replaces page `pageId` by `entries` (`[absolute path, text]`): the Bausteine `removed` (see `ownBausteineOf`) go with it, and every section round drawn for it is settled. The old files stay in `pages/<pageId>/previous/`. Call it under `serialized(folder)`. */
export async function replacePage(folder, pageId, entries, removed, { into = folder, line = null } = {}) {
  const { dir, page, changes } = pageFilesOf(pageId);
  const next = {
    ...Object.fromEntries(entries.map(([path, text]) => [relative(folder, path), text])),
    ...(await settledChangesOf(folder, pageId)),
  };
  const remove = [page, ...Object.values(ownFilesOf(pageId)), changes, ...removed];
  const { withoutLostDrawingsOf } = await import('./page-drawings.mjs');
  await replaceFiles(folder, {
    into,
    ...withoutLostDrawingsOf(folder, { next, remove }),
    previous: join(dir, PREVIOUS),
    line,
  });
}
