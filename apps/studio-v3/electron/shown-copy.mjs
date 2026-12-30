import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, posix, resolve, sep } from 'node:path';
import { ownCodeOf } from './design-component.mjs';
import { hostLookOf } from './host-class.mjs';
import { isGeneratedDrawing, SDK_DRAWINGS_DIR } from './page-files.mjs';
import { designRootOf } from './product-state.mjs';
import { queueOf } from './queue.mjs';

const JOURNAL = 'start/replacing.json';
const UNCOPIED = /(?:^start\/replacing\.json|\.tmp|\.part)$/u;
const WRITE_POLL = 10;
const WRITE_LIMIT = 5000;

export const shownProjectOf = (userData, project) =>
  join(userData, 'shown', createHash('sha256').update(resolve(project)).digest('hex').slice(0, 16));

const orNull = (read) =>
  read.catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });

const isFileInside = async (root, path) => {
  const target = await orNull(realpath(join(root, path)));

  return !!target && target.startsWith((await realpath(root)) + sep) && (await stat(target)).isFile();
};

const treeOf = async (root, folder = '', tree = { files: [], folders: [] }) => {
  const entries = (await orNull(readdir(join(root, folder), { withFileTypes: true }))) ?? [];
  await Promise.all(
    entries.map(async (entry) => {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        tree.folders.push(path);
        await treeOf(root, path, tree);
      } else if (
        !UNCOPIED.test(path) &&
        (entry.isFile() || (entry.isSymbolicLink() && (await isFileInside(root, path))))
      )
        tree.files.push(path);
    }),
  );

  return tree;
};

const stampOf = async (file) => {
  const stats = await orNull(stat(file, { bigint: true }));

  return stats && `${stats.size}:${stats.mtimeNs}`;
};

/** The entry of an unfinished file in the list of a copy: it has no product hash, so the next sync replaces or removes the file. */
const isDraft = (entry) => entry?.draft !== undefined;

const hashOf = (content) => createHash('sha256').update(content).digest('hex');

const REPLACE_ATTEMPTS = 5;

const replace = async (file, content, next = `${file}.shown.tmp`) => {
  for (let attempt = 1; ; attempt++) {
    try {
      await mkdir(dirname(file), { recursive: true });
      await writeFile(next, content);
      await rename(next, file);

      return;
    } catch (error) {
      // Ordering: a state read that began before this write still clears empty drawing folders in the copy.
      if (error.code !== 'ENOENT' || attempt === REPLACE_ATTEMPTS) throw error;
    }
  }
};

/** Whether this process is replacing files of the product `folder` right now; the journal of a failed or ended write does not count. */
export const isReplacing = async (folder) => {
  const journal = join(folder, JOURNAL);
  try {
    if ((await stat(journal)).mtimeMs === 0) return false;

    return JSON.parse(await readFile(journal, 'utf8')).writer === process.pid;
  } catch {
    return false;
  }
};

const replaced = async (folder) => {
  const end = Date.now() + WRITE_LIMIT;
  while (Date.now() < end && (await isReplacing(folder))) await new Promise((done) => setTimeout(done, WRITE_POLL));
};

/** Mirrors `config.json` next to the product folder: a state read of the copy takes the base of the product from it. */
const syncConfig = async (from, to, isStopped) => {
  const file = join(dirname(to), 'config.json');
  const [content, copied] = await Promise.all(
    [join(dirname(from), 'config.json'), file].map((path) => orNull(readFile(path))),
  );
  if (isStopped()) return;
  if (!content) await rm(file, { force: true });
  // The copies of two products share this file, so each writes it through a name of its own.
  else if (!copied?.equals(content)) await replace(file, content, `${to}.config.tmp`);
};

const MODULE = /\.[cm]?[jt]sx?$/u;
const RELATIVE_IMPORT =
  /\b(?:import|export)\s+(?!type\s)(?:[^'";]*?\bfrom\s*)?['"](\.{1,2}\/[^'"?#]+)['"]|\bimport\s*\(\s*['"](\.{1,2}\/[^'"?#]+)['"]/gu;

const publicationBatchesOf = (writes) => {
  const modules = new Map(writes.filter(({ path }) => MODULE.test(path)).map((write) => [write.path, write]));
  const batches = [writes.filter(({ path }) => !modules.has(path))];
  const dependencies = new Map();
  const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.mjs', '.cts', '.cjs'];
  for (const [path, { content }] of modules) {
    const imports = [...content.toString().matchAll(RELATIVE_IMPORT)].flatMap(([, specifier, dynamic]) => {
      const target = posix.join(posix.dirname(path), specifier ?? dynamic);
      const candidates = [target, ...extensions.flatMap((ext) => [`${target}${ext}`, `${target}/index${ext}`])];
      if (/\.[cm]?js$/u.test(target)) candidates.push(target.replace(/js$/u, 'ts'));
      const dependency = candidates.find((candidate) => modules.has(candidate));

      return dependency && dependency !== path ? [dependency] : [];
    });
    dependencies.set(path, imports);
  }
  while (modules.size) {
    const ready = [...modules.keys()].filter((path) => dependencies.get(path).every((one) => !modules.has(one)));
    const batch = ready.length ? ready : [...modules.keys()];
    batches.push(batch.map((path) => modules.get(path)));
    for (const path of batch) modules.delete(path);
  }

  return batches;
};

const syncNow = async (from, to, { isHeld = () => false, isStopped, onRead, isAgain = false }) => {
  if (isStopped()) return [];
  const list = `${to}.copied.json`;
  const journal = join(to, JOURNAL);
  await syncConfig(from, to, isStopped);
  if (!isAgain) await rm(journal, { force: true });
  const known = await orNull(readFile(list, 'utf8'));
  const hasWholeCopy = known && !isAgain;
  // The copy keeps the last whole state meanwhile; the end of the replacement is a change of the product and syncs again.
  if (hasWholeCopy && (isHeld() || (await isReplacing(from)))) return [];
  await replaced(from);
  onRead();
  const before = JSON.parse(known ?? '{}');
  const [product, copy] = await Promise.all([treeOf(from), treeOf(to)]);
  const [files, folders, standing] = [new Set(product.files), new Set(product.folders), new Set(copy.files)];
  const after = {};
  const writes = [];
  const read = async (path) => {
    if (isStopped()) return;
    if (before[path]) after[path] = before[path];
    // Before the read: a write during it leaves an older stamp, and the next call copies again.
    const stamp = await stampOf(join(from, path));
    if (!stamp || (standing.has(path) && before[path]?.stamp === stamp)) return;
    const content = await orNull(readFile(join(from, path)));
    if (!content) return;
    const entry = { stamp, hash: hashOf(content) };
    const isKnown = standing.has(path) && before[path]?.hash === entry.hash;
    if (isKnown || (standing.has(path) && (await orNull(readFile(join(to, path))))?.equals(content)))
      after[path] = entry;
    else writes.push({ path, content, entry });
  };
  const reads = await Promise.allSettled(product.files.map(read));
  if (isStopped()) return [];
  // A replacement that began during the reads may have been read by half.
  if (hasWholeCopy && (await isReplacing(from))) return [];
  const removed = Object.keys(before).filter((path) => !files.has(path) && standing.has(path));
  // Ordering: a state read can generate drawings in the copy before the product has them. Deleted here and generated
  // again at once, they can stay out of the watcher for good, and no later edit of them is drawn.
  const generated = copy.files
    .filter(
      (path) =>
        isGeneratedDrawing(path) &&
        !before[path] &&
        (path.startsWith(`${SDK_DRAWINGS_DIR}/`) || folders.has(dirname(dirname(dirname(path))))),
    )
    .flatMap((path) => [
      dirname(path),
      dirname(dirname(path)),
      ...(path.startsWith(`${SDK_DRAWINGS_DIR}/`) ? [SDK_DRAWINGS_DIR] : []),
    ]);
  const kept = new Set([...product.folders, ...generated]);
  const isGone = (path) => !kept.has(path);
  if (writes.length + removed.length) writeBegins(to);
  if (writes.length + removed.length > 1) await replace(journal, JSON.stringify({ writer: process.pid }));
  const goneFolders = copy.folders.filter(isGone);
  const needed = [...product.folders, ...product.files];
  const isInTheWay = (path) => needed.some((one) => one === path || one.startsWith(`${path}/`));
  const removeWhere = async (isMeant) => {
    await Promise.all(removed.filter(isMeant).map((path) => rm(join(to, path), { force: true })));
    for (const path of goneFolders.filter(isMeant)) await rm(join(to, path), { recursive: true, force: true });
  };
  await removeWhere(isInTheWay);
  const standingFolders = new Set(copy.folders);
  for (const path of product.folders.filter((one) => !standingFolders.has(one)))
    await mkdir(join(to, path), { recursive: true });
  const written = [];
  // Ordering: a module can be loaded at rename, so its resources and local dependencies must already stand.
  for (const batch of publicationBatchesOf(writes)) {
    const results = await Promise.allSettled(
      batch.map(async ({ path, content, entry }) => {
        if (isStopped()) return;
        await replace(join(to, path), content);
        after[path] = entry;
      }),
    );
    written.push(...results);
    if (results.some(({ status }) => status === 'rejected')) break;
  }
  const failed = [...reads, ...written].find(({ status }) => status === 'rejected');
  // Ordering: a load that runs now may still read the old page source, which imports what goes; that goes once the new one stands.
  // After a failure a module may still be the old one: what it names stays, listed so that the next sync removes it.
  if (failed) for (const path of removed.filter((one) => !isInTheWay(one))) after[path] = before[path];
  else await removeWhere((path) => !isInTheWay(path));
  if (JSON.stringify(Object.entries(after).sort()) !== JSON.stringify(Object.entries(before).sort()))
    await replace(list, JSON.stringify(after));
  if (failed) {
    await rm(journal, { force: true });
    throw failed.reason;
  }
  const changed = [...writes.map(({ path }) => path), ...removed];
  // A first copy may have taken a replacement by half: the journal stays until the second pass has the rest.
  if (!hasWholeCopy && changed.length && (await isReplacing(from)))
    changed.push(...(await syncNow(from, to, { isStopped, onRead, isAgain: true })));
  await rm(journal, { force: true });

  return [...new Set(changed)].sort();
};

/** Whether one of the files `paths` in the product `from` is another one than its copy `to` took; sources that Studio generated in the copy do not count. */
export const isAheadOfCopy = async (from, to, paths) => {
  const copied = JSON.parse((await orNull(readFile(`${to}.copied.json`, 'utf8'))) ?? '{}');
  const isAhead = async (path) => {
    const [own, shown] = await Promise.all([from, to].map((root) => orNull(readFile(join(root, path)))));
    if (!own) return path in copied && !isDraft(copied[path]);
    if (isDraft(copied[path])) return true;

    return copied[path]?.hash !== hashOf(own) && !shown?.equals(own);
  };

  return (await Promise.all(paths.map(isAhead))).includes(true);
};

/** The product files that differ from the copy `to`, and those it still holds that the product lost; sources that Studio generated in the copy do not count. */
export const pathsAheadOf = async (from, to) => {
  const copied = JSON.parse((await orNull(readFile(`${to}.copied.json`, 'utf8'))) ?? 'null');
  if (!copied) return [];
  const { files } = await treeOf(from);
  const isAhead = async (path) => {
    if (copied[path] && copied[path].stamp === (await stampOf(join(from, path)))) return false;

    return isAheadOfCopy(from, to, [path]);
  };
  const ahead = await Promise.all(files.map(isAhead));
  const standing = new Set(files);

  return [
    ...files.filter((_, index) => ahead[index]),
    ...Object.keys(copied).filter((path) => !standing.has(path) && !isDraft(copied[path])),
  ];
};

/** Those of `pathsAheadOf` that differ in more than what Studio writes in the class head: it writes the heads of all parts anew when one of them changes, and keeps the classes of their own tags. */
export const changedAheadOf = async (from, to) => {
  const paths = await pathsAheadOf(from, to);
  const isOnlyHead = async (path) => {
    if (!path.endsWith('.component.ts')) return false;
    const [own, shown] = await Promise.all([from, to].map((root) => orNull(readFile(join(root, path), 'utf8'))));
    if (own === null || shown === null) return false;
    const code = ownCodeOf(own);

    return code !== null && code === ownCodeOf(shown) && hostLookOf(own) === hostLookOf(shown);
  };
  const onlyHeads = await Promise.all(paths.map(isOnlyHead));

  return paths.filter((_, index) => !onlyHeads[index]);
};

/** The files of the product `folder` that its shown copy has not taken: `content` is null for one that is gone, `taken` the hash the copy has of it. */
export const aheadOfShown = async (folder) => {
  const to = shownCopyOf(folder);
  if (!to) return new Map();
  const [paths, taken] = await Promise.all([pathsAheadOf(folder, to), takenOf(to)]);

  return new Map(
    await Promise.all(
      paths.map(async (path) => [path, { content: await orNull(readFile(join(folder, path))), taken: taken[path] }]),
    ),
  );
};

/** The content hash of each product file the copy `to` took; a source that a state read generated in the copy is not among them. */
export const takenOf = async (to) => {
  const copied = JSON.parse((await orNull(readFile(`${to}.copied.json`, 'utf8'))) ?? '{}');

  return Object.fromEntries(
    Object.entries(copied)
      .filter(([, entry]) => !isDraft(entry))
      .map(([path, { hash }]) => [path, hash]),
  );
};

/** The files in the copy `to` that `writeDraft` put there. */
export const draftsIn = async (to) => {
  const copied = JSON.parse((await orNull(readFile(`${to}.copied.json`, 'utf8'))) ?? '{}');

  return new Set(Object.keys(copied).filter((path) => isDraft(copied[path])));
};

const syncs = new Map();
const syncOf = (to) => {
  if (!syncs.has(to)) syncs.set(to, { queue: queueOf(), waiting: null, callers: [], writes: 0, writing: null });

  return syncs.get(to);
};

const writeBegins = (to) => {
  const sync = syncOf(to);
  sync.writes += 1;
  sync.writing ??= Promise.withResolvers();
};

const copies = new Set();
const running = (to, copy) => {
  copies.add(copy);

  return copy.finally(() => {
    copies.delete(copy);
    const sync = syncOf(to);
    sync.writing?.resolve();
    sync.writing = null;
  });
};

/** Resolves with what `read` finds in the copy `to`; a read that a write into the copy ran into is made again, so it never mixes two states. */
export const readWhole = async (to, read) => {
  const sync = syncOf(to);
  for (;;) {
    while (sync.writing) await sync.writing.promise;
    const { writes } = sync;
    const [result] = await Promise.allSettled([read()]);
    if (sync.writes !== writes) continue;
    if (result.status === 'rejected') throw result.reason;

    return result.value;
  }
};

/** Resolves once every copy that runs now is over. It waits for no task of `inCopyQueue`: one may start an agent and take long. */
export const shownCopiesSettled = async () => {
  await Promise.allSettled(copies);
};

/**
 * Brings the copy `to` of the product folder `from` in step and resolves with the paths it changed. `<to>.copied.json`
 * keeps the stamp and the content hash each file had in the product, so sources that a state read generates in the
 * copy stay as they are. Calls for one copy run one after the other; those that wait share one run, which ends early once `isStopped` holds for all of them.
 * `onRead` runs right before the product is read: the copy gets every change made until then.
 * While `isHeld` holds as the run begins, a copy that exists stays as it is; see `inCopyQueue` for what ends that.
 */
export const syncShown = (
  from,
  to,
  { isHeld = () => false, isStopped = () => false, onRead = () => undefined } = {},
) => {
  const sync = syncOf(to);
  sync.callers.push({ isHeld, isStopped, onRead });
  sync.waiting ??= sync.queue.run(() => {
    const callers = sync.callers;
    Object.assign(sync, { waiting: null, callers: [] });

    return running(
      to,
      syncNow(from, to, {
        isHeld: () => callers.some((caller) => caller.isHeld()),
        isStopped: () => callers.every((caller) => caller.isStopped()),
        onRead: () => callers.forEach((caller) => caller.onRead()),
      }),
    );
  });

  return sync.waiting;
};

let shownCopyOf = () => null;

/** `copyOf(folder)` names the shown copy of the product `folder`, or null when none is shown; a copy that still waits then never begins. */
export const setShownCopyOf = (copyOf) => {
  shownCopyOf = copyOf;
};

/** Runs `task` between two syncs of the shown copy of `folder`: work that begins in it never writes into a product a sync still reads. `task` must not await `copyWritten`. */
export const inCopyQueue = (folder, task) => {
  const to = shownCopyOf(folder);

  return to ? syncOf(to).queue.run(task) : task();
};

const landingLater = new Set();
/** Keeps what `task` writes into the product `folder` out of its shown copy until the next sync. Call it under `serialized(folder)`, so no other write is kept out with it. */
export const landsLater = async (folder, task) => {
  landingLater.add(folder);
  try {
    return await task();
  } finally {
    landingLater.delete(folder);
  }
};

const filesAt = async (root, path) => {
  const stats = await orNull(stat(join(root, path)));
  if (!stats?.isDirectory()) return stats ? [path] : [];

  return (await treeOf(root, path)).files;
};

const copyNow = async (from, to, named, { isMeant = null, newOutside = null }) => {
  const list = `${to}.copied.json`;
  const known = await orNull(readFile(list, 'utf8'));
  // Without a list there is no copy yet: the first sync makes it whole.
  if (!known) return;
  const copied = JSON.parse(known);
  const isNew = (path) => !!newOutside && !(path in copied) && !path.startsWith(`${newOutside}/`);
  const candidates = isMeant || newOutside ? [...Object.keys(copied), ...(await treeOf(from)).files] : [];
  const paths = new Set([...named, ...candidates.filter((path) => isMeant?.(path) || isNew(path))]);
  const writes = new Map();
  const removed = [];
  for (const path of [...paths].map((one) => one.split(sep).join('/'))) {
    const standing = new Set(await filesAt(from, path));
    for (const file of standing) {
      const stamp = await stampOf(join(from, file));
      const content = stamp && (await orNull(readFile(join(from, file))));
      if (!content) continue;
      // A sync that ran since the landing has copied it: written again, the window would draw it a second time.
      if (!(await orNull(readFile(join(to, file))))?.equals(content)) writes.set(file, content);
      copied[file] = { stamp, hash: hashOf(content) };
    }
    if (!standing.size) removed.push(path);
    for (const file of Object.keys(copied))
      if (!standing.has(file) && (file === path || file.startsWith(`${path}/`))) {
        removed.push(file);
        delete copied[file];
      }
  }
  const isInCopy = await Promise.all(removed.map((path) => orNull(stat(join(to, path)))));
  const journal = join(to, JOURNAL);
  try {
    if (writes.size || isInCopy.some(Boolean)) {
      writeBegins(to);
      await replace(journal, JSON.stringify({ writer: process.pid }));
    }
    for (const [file, content] of writes) await replace(join(to, file), content);
    for (const path of removed) await rm(join(to, path), { recursive: true, force: true });
    await replace(list, JSON.stringify(copied));
  } finally {
    await rm(journal, { force: true });
  }
};

/**
 * Puts an unfinished page into the shown copy of the product `folder` alone: the `texts` by path and the files under `dir` that `isMeant` names, as they stand in the product.
 * `complete` gets them all by path with the copy and resolves with what to write, in that order, or null for nothing. Nothing is written once `isWanted` fails.
 */
export const writeDraft = async (folder, { dir, texts, isMeant, complete, isWanted }) => {
  const to = shownCopyOf(folder);
  if (!to) return;
  const draftNow = async () => {
    const list = `${to}.copied.json`;
    const known = await orNull(readFile(list, 'utf8'));
    if (!known || !isWanted()) return;
    const copied = JSON.parse(known);
    const found = new Map(Object.entries(texts));
    for (const path of (await treeOf(folder, dir)).files.filter((one) => isMeant(one) && !(one in texts))) {
      const content = await orNull(readFile(join(folder, path)));
      if (content) found.set(path, content);
    }
    const writes = await complete(found, to);
    if (!writes) return;
    for (const [path, content] of writes) {
      const draft = hashOf(content);
      if (copied[path]?.draft === draft) writes.delete(path);
      copied[path] = { draft };
    }
    if (!writes.size || !isWanted()) return;
    const journal = join(to, JOURNAL);
    writeBegins(to);
    try {
      await replace(journal, JSON.stringify({ writer: process.pid }));
      // Ordering: listed before they are written, so a Studio that ends in between leaves no file the next sync keeps.
      await replace(list, JSON.stringify(copied));
      for (const [path, content] of writes) await replace(join(to, path), content);
    } finally {
      await rm(journal, { force: true });
    }
  };
  await syncOf(to).queue.run(() => running(to, draftNow()));
};

/** `takenOf` for the shown copy of the product `folder`, nothing without one. */
export const takenOfProduct = async (folder) => {
  const to = shownCopyOf(folder);

  return to ? takenOf(to) : {};
};

/** Brings only `paths` of the product `folder` into its shown copy, so what others write there meanwhile stays out; `isMeant` adds every file it holds for, `newOutside` names a folder and adds every file the copy lacks beside it. A failure is left to the next `syncShown`. */
export const copyWritten = async (folder, paths, options = {}) => {
  const to = shownCopyOf(folder);
  if (!to || landingLater.has(folder)) return;
  await syncOf(to)
    .queue.run(() => (shownCopyOf(folder) === to ? running(to, copyNow(folder, to, paths, options)) : undefined))
    .catch((error) => console.error(`Studio v3: ${to} is behind: ${error.message}`));
};

const mapped = (value, textOf) => {
  if (typeof value === 'string') return textOf(value);
  if (Array.isArray(value)) return value.map((one) => mapped(one, textOf));
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) return value;

  return Object.fromEntries(Object.entries(value).map(([key, one]) => [textOf(key), mapped(one, textOf)]));
};

/** Turns the file paths in a message between `project` and its copy `shown`: `toShown` only a text that is a path or `/@fs` address, `toProduct` every mention. */
export const shownPathsOf = (project, shown) => {
  const [own, copy] = [project, shown].map((root) => designRootOf(root) + sep);
  const shownOf = (text) => {
    const prefix = ['', '/@fs'].find((start) => text.startsWith(start + own));

    return prefix === undefined ? text : prefix + copy + text.slice(prefix.length + own.length);
  };

  return {
    toShown: (value) => mapped(value, shownOf),
    toProduct: (value) => mapped(value, (text) => text.replaceAll(copy, () => own)),
  };
};
