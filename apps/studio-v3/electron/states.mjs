import { isUtf8 } from 'node:buffer';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { lstat, mkdir, readdir, readFile, realpath, rename, stat } from 'node:fs/promises';
import { basename, dirname, join, sep } from 'node:path';
import { writeAllAtomic, writeAtomic } from './atomic-write.mjs';
import { isGeneratedPage } from './bausteine.mjs';
import { FILES_DIR } from './chat-files.mjs';
import { readComments } from './comments.mjs';
import { withoutDataMembers } from './data-loops.mjs';
import { drawingIdsOf, drawingsOfText } from './drawings-file.mjs';
import { hostLookOf } from './host-class.mjs';
import { isGeneratedDrawing, SDK_DRAWINGS_DIR } from './page-files.mjs';
import { PASTED_DIR } from './pasted-use.mjs';
import { queueOf } from './queue.mjs';
import { SDK_PACKAGES } from './sdk-hosts.mjs';
import { SET_TYPES_FILE } from './set-types.mjs';
import { draftsIn, shownProjectOf, takenOf } from './shown-copy.mjs';
import { refusalOf } from './refusal.mjs';

const HISTORY = 'history.json';
const UNREADABLE_HISTORY = 'history.unreadable.json';
const STAMPS = 'stamps.json';
const CONTENTS = 'contents';
const BROKEN_HISTORY = 'Der Verlauf ist nicht lesbar. Mit der nächsten Änderung beginnt er neu.';
const BROKEN_STATE = 'Dieser Stand ist nicht mehr vollständig und lässt sich nicht öffnen.';
const UNKNOWN_STATE = 'Diesen Stand gibt es im Verlauf nicht.';

/** What of a product folder never belongs to a state: the chat, the comments and the notes of a write under way. */
const LEFT_OUT = new Set([
  'comments',
  FILES_DIR,
  PASTED_DIR,
  'start/undo',
  'start/chat.json',
  'start/agent-sessions.json',
  'start/questions.json',
  'start/questions.settled',
  'start/answers.json',
  SET_TYPES_FILE,
]);
const PASSING = /^start\/replacing[^/]*$|\.(?:tmp|part)$/u;
const isLeftOut = (path) => LEFT_OUT.has(path) || PASSING.test(path);

const FRAMED_ROUND = /-round-\d+\/[^/]+\.page\.(?:html|css|component\.ts)$/u;
const PAGE_FILE = /^(pages\/[^/]+\/page)\.(?:html|css|component\.ts)$/u;
const isGenerated = (folder, path) => {
  const page = PAGE_FILE.exec(path)?.[1];

  if (!isGeneratedDrawing(path)) return FRAMED_ROUND.test(path) || (!!page && isGeneratedPage(folder, `${page}.html`));
  const style = /^((?:elements|components)\/([^/]+))\/drawings\/\2\/\2\.css$/u.exec(path);
  if (!style) return true;
  const [, part, id] = style;
  const source = join(folder, part, `${id}.drawings.html`);
  let text;
  try {
    text = readFileSync(source, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return true;
    throw error;
  }
  const { drawn, errors } = drawingsOfText(text, source);

  return !errors.length && !drawingIdsOf(drawn.map(({ name }) => name)).includes(id);
};
/** The start of the paths a generated file is written from: without one of them it goes. */
const originOf = (path) => {
  if (PAGE_FILE.test(path)) return `${dirname(path)}/content.`;
  if (path.startsWith(`${SDK_DRAWINGS_DIR}/`)) return '';
  if (!isGeneratedDrawing(path)) return `${dirname(path)}/${basename(path).split('.')[0]}.`;
  const component = dirname(dirname(dirname(path)));

  return `${component}/${basename(component)}.drawings.`;
};

const GENERATED_IMPORT = new RegExp(
  `^import\\s+(?:type\\s+)?\\{[^}]*\\}\\s+from\\s+['"](?:@angular/core|${SDK_PACKAGES.join('|')}|studio:design|\\.[^']*/([a-z0-9-]+)/\\1\\.component)['"];?\\n?`,
  'gmu',
);
const GENERATED_HEAD =
  /^@Component\(\{\n(?: {2}.*\n)*? {2}templateUrl: '\.\/.*\n(?: {2}.*\n)*?\}\)\nexport class [\w$]+/mu;

/** The part of a component source that Studio does not write anew with every read of the product. */
const ownSourceOf = (source) => {
  const own = withoutDataMembers(source).replace(GENERATED_IMPORT, '');
  const code = own
    .replace(GENERATED_HEAD.test(own) ? GENERATED_HEAD : /^export class [\w$]+/mu, 'export class')
    .replace(/\n\s*\n/gu, '\n')
    .trim();
  const host = hostLookOf(source);

  return host === '[]' ? code : JSON.stringify([code, host]);
};

const isSource = (path) => path.endsWith('.component.ts');
const hashOf = (content) => createHash('sha256').update(content).digest('hex');
const ownHashOf = (content) => hashOf(ownSourceOf(content.toString('utf8')));
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

const orNull = (read) =>
  read.catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });

const parsedOf = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** The folder that keeps the states of one product, beside the shown copies and not in the product. */
export const statesDirOf = (userData, project, productId) =>
  join(userData, 'states', basename(shownProjectOf(userData, project)), productId);

const contentPathOf = (dir, hash) => join(dir, CONTENTS, hash);

const wholeOf = (content, hash) => {
  if (!content || hashOf(content) !== hash) throw refusalOf(BROKEN_STATE);

  return content;
};
const contentOf = async (dir, hash) => wholeOf(await orNull(readFile(contentPathOf(dir, hash))), hash);

const isHistory = (value) => {
  if (!isObject(value) || !Array.isArray(value.states) || !isObject(value.redo) || !isObject(value.extra)) return false;
  const known = new Set();
  const isKnown = (id) => known.has(id);
  const areWhole = value.states.every((state) => {
    // A parent stands before its child, so no way up the tree is a circle.
    const isWhole =
      typeof state?.id === 'string' &&
      typeof state.list === 'string' &&
      Array.isArray(state.ids) &&
      (state.parent === null || isKnown(state.parent));
    known.add(state?.id);

    return isWhole;
  });

  return (
    areWhole &&
    (value.aim === undefined || (isKnown(value.aim?.id) && Array.isArray(value.aim.keeps))) &&
    Object.entries(value.redo).flat().every(isKnown) &&
    (value.current === null || isKnown(value.current))
  );
};

const emptyHistory = () => ({ current: null, steps: 0, redo: {}, extra: {}, states: [] });

/** The stored history, an empty one before the first state, or null when it cannot be read. */
const readHistory = async (dir) => {
  const text = await orNull(readFile(join(dir, HISTORY), 'utf8'));
  if (text === null) return emptyHistory();
  const history = parsedOf(text);

  return isHistory(history) ? history : null;
};

const writeHistory = (dir, history) => writeAtomic(join(dir, HISTORY), JSON.stringify(history));

const stateIn = (history, id) => {
  const state = history?.states.find((one) => one.id === id);
  if (!state) throw refusalOf(history ? UNKNOWN_STATE : BROKEN_HISTORY);

  return state;
};

const listOf = async (dir, state) => JSON.parse((await contentOf(dir, state.list)).toString('utf8'));

const isFileInside = async (root, path) => {
  const target = await orNull(realpath(join(root, path)));

  return !!target && target.startsWith((await realpath(root)) + sep) && (await stat(target)).isFile();
};

const pathsIn = async (root, folder = '') => {
  const entries = (await orNull(readdir(join(root, folder), { withFileTypes: true }))) ?? [];
  const paths = await Promise.all(
    entries.map(async (entry) => {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (isLeftOut(path)) return [];
      if (entry.isDirectory()) return pathsIn(root, path);

      return entry.isFile() || (entry.isSymbolicLink() && (await isFileInside(root, path))) ? [path] : [];
    }),
  );

  return paths.flat();
};

const STAMP_AGE = 2000;

/** The stamp of a file, and whether it proves the content: a second write within one tick of the file system's clock leaves the same times. */
const stampOf = async (file) => {
  const now = Date.now();
  const stats = await orNull(stat(file, { bigint: true }));

  return (
    stats && {
      stamp: [stats.dev, stats.ino, stats.size, stats.mtimeNs, stats.ctimeNs].join(':'),
      isProof: Number(stats.ctimeMs) < now - STAMP_AGE,
    }
  );
};

/** The files of `folder` as a list, and the `contents` the store `dir` lacks. */
const readFolder = async (dir, folder, { watch = false } = {}) => {
  const [paths, drafts, known, stored] = await Promise.all([
    pathsIn(folder),
    draftsIn(folder),
    orNull(readFile(join(dir, STAMPS), 'utf8')).then((text) => parsedOf(text ?? '{}')),
    orNull(readdir(join(dir, CONTENTS))).then((names) => new Set(names)),
  ]);
  const stamps = {};
  const entries = {};
  const observed = new Map();
  const contents = new Map();
  const read = async (path, isKept) => {
    // Before the read: a write during it leaves an older stamp, and the next call reads again.
    const taken = await stampOf(join(folder, path));
    if (!taken) return;
    let entry = known?.[path];
    if (entry?.stamp !== taken.stamp || !stored.has(entry.hash)) {
      const content = await orNull(readFile(join(folder, path)));
      if (!content) return;
      const hash = hashOf(content);
      entry = { stamp: taken.stamp, hash };
      if (isSource(path)) entry.own = ownHashOf(content);
      if (isKept && !stored.has(hash)) contents.set(hash, content);
    }
    if (watch) observed.set(path, entry.own ?? entry.hash);
    if (isKept) {
      entries[path] = entry;
      if (taken.isProof) stamps[path] = entry;
    }
  };
  await Promise.all(
    paths.map((path) => {
      const isKept = !drafts.has(path) && !isGenerated(folder, path);
      if (isKept || watch) return read(path, isKept);
    }),
  );
  const files = {};
  const own = {};
  for (const path of Object.keys(entries).sort()) {
    files[path] = entries[path].hash;
    if (entries[path].own) own[path] = entries[path].own;
  }
  const isStamped =
    JSON.stringify(Object.entries(stamps).sort()) === JSON.stringify(Object.entries(known ?? {}).sort());

  return { paths, list: { files, own }, contents, stamps: isStamped ? null : stamps, observed };
};

const missingFromStep = (error) => {
  if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
  throw error;
};

const pathsRemovedBy = async (folder, path) => {
  const info = await lstat(join(folder, path)).catch(missingFromStep);
  if (!info) return [];
  if (!info.isDirectory()) return [path];
  const names = (await readdir(join(folder, path)).catch(missingFromStep)) ?? [];

  return (await Promise.all(names.map((name) => pathsRemovedBy(folder, `${path}/${name}`)))).flat();
};

const canReplace = async (folder, next, remove, observed) => {
  const removed = (await Promise.all(remove.map((path) => pathsRemovedBy(folder, path)))).flat();
  if (removed.some((path) => !observed.has(path))) return false;
  const wasThere = [...observed.keys()].filter((path) =>
    remove.some((gone) => path === gone || path.startsWith(`${gone}/`)),
  );
  const paths = new Set([...Object.keys(next), ...wasThere]);
  const matches = await Promise.all(
    [...paths].map(async (path) => {
      const file = join(folder, path);
      const info = await lstat(file).catch(missingFromStep);
      if (!info) return !observed.has(path);
      if (!info.isFile() && !info.isSymbolicLink()) return false;
      if (info.isSymbolicLink() && !(await isFileInside(folder, path))) return false;
      const content = await readFile(file).catch((error) => (error.code === 'EISDIR' ? null : missingFromStep(error)));

      return content !== null && observed.get(path) === (isSource(path) ? ownHashOf(content) : hashOf(content));
    }),
  );

  return matches.every(Boolean);
};

const BLANK_HASHES = new Set(['export class {}', 'export class {\n}'].map(hashOf));
/** Without the component sources that hold nothing of their own: Studio adds them to a template whenever it reads the product, so they are no work. */
const withoutBlanks = ({ files, own }) => ({
  files: Object.fromEntries(Object.entries(files).filter(([path]) => !BLANK_HASHES.has(own[path]))),
  own,
});

const isSameFile = (a, b, path) =>
  path in a.files && path in b.files && (a.own[path] ?? a.files[path]) === (b.own[path] ?? b.files[path]);

const isSameList = (storedList, nowList, extra) => {
  const [stored, now] = [storedList, nowList].map(withoutBlanks);
  const paths = Object.keys(now.files).filter((path) => path in stored.files || extra[path] !== now.files[path]);

  return paths.length === Object.keys(stored.files).length && paths.every((path) => isSameFile(stored, now, path));
};

const marksOf = async (folder) =>
  Object.fromEntries(
    (await readComments(folder)).comments.map(({ id, afterRound, afterPageRound }) => [
      id,
      { afterRound, ...(afterPageRound === undefined ? {} : { afterPageRound }) },
    ]),
  );

/** What of the way between the lists `from` and `to` stays as it is in the product, whose list is `now`: `leaves` are the running work's (`isOwn`), `isOff` says that the way would overwrite work. */
const besideOf = ({ from, to, now, extra, isOwn }) => {
  const [a, b, own] = [from, to, now].map(withoutBlanks);
  const isAlike = (one, other, path) => !(path in one.files || path in other.files) || isSameFile(one, other, path);
  const leaves = [];
  let isOff = false;
  for (const path of Object.keys({ ...a.files, ...b.files })) {
    if (isAlike(a, b, path)) continue;
    if (!isOwn(path)) isOff ||= !isAlike(own, a, path) && !(path in extra && extra[path] === own.files[path]);
    else if (!(path in b.files) || isAlike(own, b, path)) leaves.push(path);
    else isOff = true;
  }

  return { leaves, isOff };
};

const queues = new Map();
const queued = (dir, task) => {
  if (!queues.has(dir)) queues.set(dir, queueOf());

  return queues.get(dir).run(task);
};

const extraOf = (history, from, to, keeps) => {
  const standing = { ...from.files, ...history.extra };

  return Object.fromEntries(
    keeps.filter((path) => path in standing && !(path in to.files)).map((path) => [path, standing[path]]),
  );
};

const enterIn = async (dir, history, id, keeps) => {
  const [from, to] = [history.current, id].map((one) => stateIn(history, one));
  const lists = await Promise.all([from, to].map((state) => listOf(dir, state)));
  const byId = new Map(history.states.map((state) => [state.id, state]));
  for (let state = from; state.parent !== null; state = byId.get(state.parent)) history.redo[state.parent] = state.id;
  history.extra = extraOf(history, ...lists, keeps);
  history.current = id;
  history.steps = (history.steps ?? 0) + 1;
  delete history.aim;
};

const settleAim = async (dir, history, list) => {
  const { id, keeps } = history.aim;
  const [from, to] = await Promise.all(
    [history.current, id].map((one) => listOf(dir, stateIn(history, one)).catch(() => null)),
  );
  if (from && to && isSameList(to, list, extraOf(history, from, to, keeps))) await enterIn(dir, history, id, keeps);
  delete history.aim;
};

const storeList = async (dir, folder, { list, contents }) => {
  const text = JSON.stringify({ ...list, marks: await marksOf(folder) });
  const hash = hashOf(text);
  await writeAllAtomic([...contents, [hash, text]].map(([name, content]) => [contentPathOf(dir, name), content]));

  return hash;
};

/** `before` with what Studio `wrote`; of the files `now`, only those that differ from `before` by nothing a person did. */
const withWritten = (folder, { before, now, extra, wrote }) => {
  const next = Object.entries(wrote.next).filter(([path]) => isKept(folder, path));
  const isGone = (path) => wrote.remove.some((gone) => path === gone || path.startsWith(`${gone}/`));
  const isStudios = (path) =>
    path in before.files
      ? isSameFile(before, now, path)
      : BLANK_HASHES.has(now.own[path]) || extra[path] === now.files[path];
  const files = { ...before.files };
  const own = { ...before.own };
  for (const path of Object.keys(before.files)) {
    const isLostBlank = !(path in now.files) && BLANK_HASHES.has(own[path]);
    if (!isGone(path) && !isLostBlank) continue;
    delete files[path];
    delete own[path];
  }
  for (const path of Object.keys(now.files).filter(isStudios)) {
    files[path] = now.files[path];
    if (now.own[path]) own[path] = now.own[path];
  }
  for (const [path, content] of next) {
    const written = { files: { [path]: hashOf(content) }, own: {} };
    if (isSource(path)) written.own[path] = ownHashOf(content);
    const { files: from, own: ownFrom } = isSameFile(written, now, path) ? now : written;
    files[path] = from[path];
    if (ownFrom[path]) own[path] = ownFrom[path];
  }
  const sorted = (entries) => Object.fromEntries(Object.entries(entries).sort(([a], [b]) => (a < b ? -1 : 1)));

  return {
    list: { files: sorted(files), own: sorted(own) },
    contents: next.map(([, content]) => [hashOf(content), content]),
  };
};

const keepNow = async (
  dir,
  folder,
  { page = null, ids = [], into = null, isOutside = false, isOrder = false, wrote = null },
) => {
  await mkdir(join(dir, CONTENTS), { recursive: true });
  const [stored, read] = await Promise.all([readHistory(dir), readFolder(dir, folder)]);
  const { contents, stamps } = read;
  let { list } = read;
  if (!stored) {
    await rename(join(dir, HISTORY), join(dir, UNREADABLE_HISTORY));
    console.error(`Studio v3: ${join(dir, HISTORY)} cannot be read; it is now ${UNREADABLE_HISTORY}`);
  }
  const history = stored ?? emptyHistory();
  const hadAim = !!history.aim;
  if (hadAim) await settleAim(dir, history, list);
  const current = history.states.find(({ id }) => id === history.current);
  const before = current && (await listOf(dir, current).catch(() => null));
  if (before && wrote) {
    const written = withWritten(folder, { before, now: list, extra: history.extra, wrote });
    list = written.list;
    for (const [hash, content] of written.contents) contents.set(hash, content);
  }
  const isSame = !!before && isSameList(before, list, history.extra);
  const hasOtherBlanks =
    isSame &&
    Object.keys(before.files)
      .concat(Object.keys(list.files))
      .some((path) => !isSameFile(before, list, path) && !(path in history.extra));
  const joins = !!current && (hasOtherBlanks || !!wrote || (current.id === into && history.states.at(-1) === current));
  if (isSame && !hasOtherBlanks) {
    const known = current.ids.length;
    const added = ids.filter((id) => !current.ids.includes(id));
    if (added.length) current.unchanged = [...(current.unchanged ?? []), ...added];
    current.ids = [...new Set([...current.ids, ...ids])];
    if (hadAim || current.ids.length > known) await writeHistory(dir, history);
  } else {
    const hash = await storeList(dir, folder, { list, contents });
    if (joins)
      Object.assign(current, {
        list: hash,
        ids: [...new Set([...current.ids, ...ids])],
        ...(isOrder && { isOrder }),
      });
    else {
      const state = {
        id: randomUUID(),
        parent: current?.id ?? null,
        at: Date.now(),
        steps: history.steps ?? 0,
        page,
        ids,
        isOutside: isOutside && !!current,
        ...(isOrder && { isOrder }),
        list: hash,
      };
      history.states.push(state);
      history.current = state.id;
    }
    if (!hasOtherBlanks) history.extra = {};
    // The history is the commit point: before it the contents and the list belong to no state.
    await writeHistory(dir, history);
  }
  if (stamps) await writeAtomic(join(dir, STAMPS), JSON.stringify(stamps));

  return { id: history.current, isNew: !isSame && !joins, ...(!current && { isFirst: true }) };
};

/**
 * Keeps the files of the product `folder` as a state in `dir` (`statesDirOf`), as the child of the current one, and resolves with its `id`.
 * Equal files make no new state (`isNew` is false); the message or change `ids` then go to the current one. With `into` the files go into
 * that state, unless another one came after it; what Studio `wrote` by itself (`next` and `remove`) goes into the current one without any other edit, so its `redo` stays. `isOutside` marks an edit that neither the agent nor Studio made.
 */
export const keepState = (dir, folder, options = {}) => queued(dir, () => keepNow(dir, folder, options));

/**
 * Keeps the files of `folder` beside the current state, which stays the current one: no step and no line of the chat leads to them.
 * Resolves with what `stateSince` takes as the state an agent knows, or null when the files are those of the current state.
 */
export const keepDropped = (dir, folder) =>
  queued(dir, async () => {
    const [history, { list, contents }] = await Promise.all([readHistory(dir), readFolder(dir, folder)]);
    const current = history?.states.find(({ id }) => id === history.current);
    if (!current || isSameList(await listOf(dir, current), list, history.extra)) return null;
    const hash = await storeList(dir, folder, { list, contents });
    const { id: parent, page } = current;
    const steps = history.steps ?? 0;
    const state = { id: randomUUID(), parent, at: Date.now(), steps, page, ids: [], isOutside: false, list: hash };
    history.states.push({ ...state, isDropped: true });
    await writeHistory(dir, history);

    return { id: state.id, steps };
  });

/** The history in `dir`: every state (`{ id, parent, at, page, ids, isOutside }`, oldest first), the `current` one and the targets `undo` and `redo`, each an id or null. `error` says that it cannot be read. */
export const historyOf = (dir) =>
  queued(dir, async () => {
    const history = await readHistory(dir).catch(() => null);
    const { current, redo, states } = history ?? emptyHistory();

    return {
      states: states
        .filter(({ isDropped }) => !isDropped)
        .map(({ id, parent, at, page, ids, isOutside, isOrder }) => ({
          id,
          parent,
          at,
          page,
          ids,
          isOutside,
          ...(isOrder && { isOrder }),
        })),
      current,
      undo: states.find(({ id }) => id === current)?.parent ?? null,
      redo: redo[current] ?? null,
      error: history ? null : BROKEN_HISTORY,
    };
  });

export const changesOrder = (states, from, to) => {
  const wayUp = (id) => {
    const state = states.find((one) => one.id === id);

    return state ? [state, ...wayUp(state.parent)] : [];
  };
  const [left, entered] = [wayUp(from), wayUp(to)];

  return [
    ...left.filter((state) => !entered.includes(state)),
    ...entered.filter((state) => !left.includes(state)),
  ].some(({ isOrder }) => !!isOrder);
};

/** Whether the file `path` of the product `folder` belongs to a state. */
export const isKept = (folder, path) => ![path, ...parentsOf([path])].some(isLeftOut) && !isGenerated(folder, path);

const shownListOf = async (shown) => {
  const taken = Object.entries(await takenOf(shown)).filter(([path]) => isKept(shown, path));
  const sources = taken.filter(([path]) => isSource(path));
  const own = await Promise.all(
    sources.map(async ([path, hash]) => {
      const source = await orNull(readFile(join(shown, path), 'utf8'));

      return [path, source === null ? hash : ownHashOf(source)];
    }),
  );

  return { files: Object.fromEntries(taken), own: Object.fromEntries(own) };
};

const stepsFrom = (history, id) => {
  const isBack = history.states.some((state) => state.id === history.current && state.parent === id);

  return { undo: stateIn(history, id).parent !== null, redo: isBack || !!history.redo[id] };
};

/**
 * The steps from the state whose files the copy `shown` of `folder` holds; an edit not kept yet counts as a step.
 * With `isUnkept` there is such an edit. With `isBehind` the copy has not taken the current state yet: bring it in step and ask again. Without a `folder` only kept states count.
 */
export const stepsOf = (dir, { folder = null, shown = null } = {}) =>
  queued(dir, async () => {
    const history = await readHistory(dir);
    if (!history?.current) return { undo: false, redo: false };
    const { current, aim, extra } = history;
    if (!folder) return stepsFrom(history, current);
    const [kept, list] = await Promise.all([listOf(dir, stateIn(history, current)), shownListOf(shown)]);
    if (isSameList(kept, list, extra)) return stepsFrom(history, current);
    if (aim) {
      // The files of a step stand before the history names them.
      const next = await listOf(dir, stateIn(history, aim.id));
      if (isSameList(next, list, extraOf(history, kept, next, aim.keeps))) return stepsFrom(history, aim.id);
    } else if (isSameList(kept, (await readFolder(dir, folder)).list, extra)) {
      return { ...stepsFrom(history, current), isBehind: true };
    }

    return { undo: true, redo: false, isUnkept: true };
  });

/** Every state, oldest first: the message and change `ids` it came out of, those that only found it `unchanged`, and where it stands to the current one. */
export const keptStatesOf = (dir) =>
  queued(dir, async () => {
    const { states = [], current = null } = (await readHistory(dir)) ?? {};
    const byId = new Map(states.map((state) => [state.id, state]));
    const standing = new Set();
    for (let state = byId.get(current); state; state = byId.get(state.parent)) standing.add(state.id);

    return states
      .filter(({ isDropped }) => !isDropped)
      .map(({ id, parent, ids, unchanged = [], isOutside, isOrder }) => ({
        id,
        ids: ids.filter((line) => !unchanged.includes(line)),
        unchanged,
        isFirst: parent === null,
        isOutside,
        ...(isOrder && { isOrder }),
        isCurrent: id === current,
        undone: !standing.has(id),
      }));
  });

/** Per message or change id of the chat: the `state` that came out of it, null for the current one and for a line that changed no file, and whether it is `undone`. */
export const standsIn = (states) =>
  Object.fromEntries(
    states.flatMap(({ id, ids, unchanged, isCurrent, undone }) => [
      ...ids.map((line) => [line, { state: isCurrent ? null : id, undone }]),
      ...unchanged.map((line) => [line, { state: null, undone }]),
    ]),
  );

export const standsOf = async (dir) => standsIn(await keptStatesOf(dir));

const parentsOf = (paths) => {
  const folders = new Set();
  for (const path of paths)
    for (let folder = dirname(path); folder !== '.' && !folders.has(folder); folder = dirname(folder))
      folders.add(folder);

  return folders;
};

/** `path`, or the highest folder over it that holds nothing of `standing`; a folder at the top of the product stays. */
const goneAt = (path, standing) => {
  const parts = path.split('/');
  for (let depth = 2; depth < parts.length; depth++) {
    const folder = parts.slice(0, depth).join('/');
    if (!standing.has(folder)) return folder;
  }

  return path;
};

const isWorkedOnFrom = (history, known) => {
  const byId = new Map(history.states.map((state) => [state.id, state]));
  let state = byId.get(history.current);
  while (state && state.id !== known.id) {
    // A state older than the last step the agent knows of was not made since: a step led back to it.
    if (state.isOutside || state.isOrder || (state.steps ?? 0) < known.steps) return false;
    state = byId.get(state.parent);
  }

  return !!state;
};

const differenceOf = (dir, history, id) => {
  const [from, to] = [id, history.current].map((one) => {
    const { list } = stateIn(history, one);

    return withoutBlanks(JSON.parse(wholeOf(readFileSync(contentPathOf(dir, list)), list).toString('utf8')));
  });
  const gone = Object.keys(from.files).filter((path) => !(path in to.files) && !(path in history.extra));
  const standing = parentsOf(Object.keys({ ...to.files, ...history.extra }));

  return {
    changed: Object.keys(to.files).filter((path) => !isSameFile(from, to, path)),
    gone,
    goneAt: (path) => {
      const at = goneAt(path, standing);

      return at === path ? path : `${at}/`;
    },
  };
};

/** The ids of the states no step can lead to while an agent works in `folder`: the way there changes a file it has changed. `isOwn` names the round files of the running work, which every step leaves alone. */
export const offStatesOf = (dir, folder, { isOwn }) =>
  queued(dir, async () => {
    const history = await readHistory(dir);
    if (!history?.current) return [];
    const { current, extra, states } = history;
    const [from, { list: now }] = await Promise.all([listOf(dir, stateIn(history, current)), readFolder(dir, folder)]);
    const off = await Promise.all(
      states
        .filter(({ id, isDropped }) => id !== current && !isDropped)
        .map(async (state) => {
          const to = await listOf(dir, state).catch(() => null);

          return !to || besideOf({ from, to, now, extra, isOwn }).isOff ? state.id : null;
        }),
    );

    return off.filter(Boolean);
  });

/** The paths of the files that differ between the states `from` and `to`. */
export const pathsBetween = (dir, from, to) =>
  queued(dir, async () => {
    const history = await readHistory(dir);
    const [a, b] = await Promise.all(
      [from, to].map(async (id) => withoutBlanks(await listOf(dir, stateIn(history, id)))),
    );

    return Object.keys({ ...a.files, ...b.files }).filter((path) => !isSameFile(a, b, path));
  });

/** The current state: its `id`, the `paths` it keeps, the `hashes` of their contents by path and `textOf(path)`, null for a path it lacks; null before the first one. */
export const currentStateOf = (dir) =>
  queued(dir, async () => {
    const history = await readHistory(dir);
    if (!history?.current) return null;
    const { files } = await listOf(dir, stateIn(history, history.current));

    return {
      id: history.current,
      paths: Object.keys(files),
      hashes: files,
      textOf: async (path) => (path in files ? (await contentOf(dir, files[path])).toString('utf8') : null),
    };
  });

/** Reads synchronously on purpose: a wait between this and the delivery of the message would let a step slip in untold. */
export const stateSince = (dir, known) => {
  let history;
  try {
    history = parsedOf(readFileSync(join(dir, HISTORY), 'utf8'));
  } catch {
    return { now: null, difference: null };
  }
  if (!isHistory(history) || !history.current) return { now: null, difference: null };
  const now = { id: history.current, steps: history.steps ?? 0 };
  if (!known || isWorkedOnFrom(history, known)) return { now, difference: null };
  try {
    return { now, difference: differenceOf(dir, history, known.id) };
  } catch {
    return { now, difference: { isUnknown: true } };
  }
};

/**
 * What turns the `folder`, which holds the current state, into those of the state `id`: `next` and `remove` for `replaceFiles`, and the comment `marks` of that state.
 * The files `keeps` are not deleted; name the same ones to `enterState`. With `isOwn` (see `offStatesOf`) an agent works in `folder`: its files stay, and a way over a file it has changed is refused with `busyText`. A state with a missing or broken file throws and changes nothing.
 */
export const changeTo = (dir, folder, id, { keeps = [], isOwn = null, busyText = '' } = {}) =>
  queued(dir, async () => {
    const [history, { paths, list: now, observed }] = await Promise.all([
      readHistory(dir),
      isOwn ? readFolder(dir, folder, { watch: true }) : pathsIn(folder).then((paths) => ({ paths })),
    ]);
    const [from, to] = await Promise.all([history?.current, id].map(async (one) => listOf(dir, stateIn(history, one))));
    const beside = isOwn ? besideOf({ from, to, now, extra: history.extra, isOwn }) : { leaves: [], isOff: false };
    if (beside.isOff) throw refusalOf(busyText);
    const leaves = new Set(beside.leaves);
    const next = {};
    await Promise.all(
      Object.keys(to.files)
        .filter((path) => !isSameFile(from, to, path) && !leaves.has(path))
        .map(async (path) => {
          const content = await contentOf(dir, to.files[path]);
          next[path] = isUtf8(content) ? content.toString('utf8') : content;
        }),
    );
    const kept = new Set(keeps);
    const targets = Object.keys(to.files);
    const isFrom = (path, sources) => sources.some((source) => source.startsWith(originOf(path)));
    const left = Object.keys(from.files).filter((path) => !(path in to.files) && !leaves.has(path));
    const isOrphan = (path) => !isFrom(path, [...targets, ...leaves]) && (!isOwn || isFrom(path, left));
    const gone = [
      ...Object.keys({ ...from.files, ...history.extra }),
      ...paths.filter((path) => isGenerated(folder, path) && isOrphan(path)),
    ].filter((path) => !(path in to.files) && !kept.has(path) && !leaves.has(path));
    const standing = parentsOf([...targets, ...kept, ...(isOwn ? paths.filter((path) => !gone.includes(path)) : [])]);

    const remove = [...new Set(gone.map((path) => goneAt(path, standing)))].sort();
    const canWrite = observed && (() => canReplace(folder, next, remove, observed));

    return { next, remove, marks: to.marks, canWrite };
  });

/** Makes the state `id` the current one, once its files are written. Every state on the way up from the one left names the child it was left by, so `redo` leads back. */
export const enterState = (dir, id, { keeps = [] } = {}) =>
  queued(dir, async () => {
    const history = await readHistory(dir);
    if (!history) throw refusalOf(BROKEN_HISTORY);
    await enterIn(dir, history, id, keeps);
    await writeHistory(dir, history);
  });

export const aimAt = (dir, id, { keeps = [] } = {}) =>
  queued(dir, async () => {
    const history = await readHistory(dir);
    stateIn(history, id);
    await writeHistory(dir, { ...history, aim: { id, keeps } });
  });

export const clearAim = (dir, id) =>
  queued(dir, async () => {
    const history = await readHistory(dir);
    if (history?.aim?.id !== id) return;
    delete history.aim;
    await writeHistory(dir, history);
  });

export const untouchedAimOf = (dir, folder) =>
  queued(dir, async () => {
    const history = await readHistory(dir);
    if (!history?.aim) return null;
    const [from, { list }] = await Promise.all([
      listOf(dir, stateIn(history, history.current)),
      readFolder(dir, folder),
    ]);

    return isSameList(from, list, history.extra) ? history.aim : null;
  });
