import { statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const WRITING_TOOLS = new Set(['Write', 'Edit']);
/** The CLI may report a command a little after it began. */
const REPORT_DELAY_MS = 200;
const statsOf = (path) => statSync(path, { bigint: true, throwIfNoEntry: false });
const stampOf = (path) => {
  const stats = statsOf(path);

  return stats ? `${stats.size}:${stats.mtimeNs}` : null;
};

/** By file, what Studio's own rewrites made of each stamp; `null` stands for a file that was not there. */
const rewrites = new Map();
/** Runs `write`, with which Studio brings the source `file` in line with its page: the file stays with whoever wrote it last. */
export const rewriting = (file, write) => {
  const from = stampOf(file);
  write();
  if (!rewrites.has(file)) rewrites.set(file, new Map());
  rewrites.get(file).set(from, { to: stampOf(file), at: Date.now() });
};

/** Follows the events of a turn and its repair turns and says which files of a folder the agent wrote in them; `cwd` is the folder it works in. */
export const turnWritesOf = ({ cwd, now = Date.now }) => {
  const calls = new Map();
  const stamps = new Map();
  const commands = [];
  const began = Date.now();
  let atEnd = null;
  let standing = new Map();
  const isStill = (file) => {
    const steps = rewrites.get(file);
    const made = steps?.get(null);
    const isMade = !stamps.has(file) && made?.at >= began;
    if (!stamps.has(file) && !isMade) return false;
    const seen = new Set();
    let stamp = isMade ? made.to : stamps.get(file);
    while (stamp !== stampOf(file) && steps?.has(stamp) && !seen.has(stamp)) {
      seen.add(stamp);
      stamp = steps.get(stamp).to;
    }

    return stamp === stampOf(file);
  };
  const isNamed = (file) => [...calls.values()].some(({ path }) => path === file) || isStill(file);
  const isDuringCommand = (path) => {
    let at = path;
    // A deleted file leaves its time only in the folder that held it.
    while (!statsOf(at) && dirname(at) !== at) at = dirname(at);
    const changed = Number(statsOf(at)?.mtimeMs ?? 0);

    return commands.some(({ from, to }) => changed >= from - REPORT_DELAY_MS && changed <= (to ?? Infinity));
  };

  const wrote = (path) => {
    stamps.set(path, stampOf(path));
    atEnd?.add(path);
  };
  const isNamedUnread = (file) => [...calls.values()].some(({ path, isUnread }) => isUnread && path === file);

  return {
    /** Takes an event of the agent; `since` is a time it was surely sent after. */
    event: ({ type, id, name, path, error }, since = now()) => {
      // A call without a result would claim every later change of its file, a command every later change at all.
      if (type === 'turn-end') {
        for (const { path: written, command } of calls.values()) {
          if (command) command.to = now();
          else wrote(written);
        }
        calls.clear();
      } else if (type === 'tool' && WRITING_TOOLS.has(name) && path)
        calls.set(id, { path: resolve(cwd, path), isUnread: !!atEnd });
      else if (type === 'tool' && name === 'Bash') {
        const command = { from: since, to: null };
        commands.push(command);
        calls.set(id, { command });
      } else if (type === 'tool-result' && calls.has(id)) {
        const { path: written, command } = calls.get(id);
        calls.delete(id);
        if (command) command.to = now();
        else if (!error) wrote(written);
      }
    },
    /** Counts the file `path` as the agent's: Studio wrote it for the work of this turn. */
    wrote,
    /** Call it right before the agent is ended: its last write comes without an event and would look like an edit from outside. */
    ending: () => {
      atEnd = new Set([...stamps.keys(), ...[...calls.values()].flatMap(({ path }) => path ?? [])].filter(isNamed));
    },
    /** Whether a tool that names its file wrote `file` last. */
    names: (file) =>
      atEnd ? atEnd.has(file) || isNamedUnread(file) || (!stamps.has(file) && isStill(file)) : isNamed(file),
    /** Whether `file` changed while a command ran, which names no file. */
    mayHaveChanged: isDuringCommand,
    /** Sets what `aheadOfShown` found before the agent got the message, by full path. */
    startedOn: (files) => {
      standing = files;
    },
    /** How `file` stood when the turn started, if the shown copy did not have it like that. */
    startOf: (file) => standing.get(file),
    started: () => [...standing.keys()],
  };
};

/** Says of several turns together what each says of its own writes. */
export const anyWritesOf = (turns) => ({
  names: (file) => turns.some((writes) => writes.names(file)),
  mayHaveChanged: (file) => turns.some((writes) => writes.mayHaveChanged(file)),
  startOf: (file) =>
    turns
      .filter((writes) => writes.names(file) || writes.mayHaveChanged(file))
      .map((writes) => writes.startOf(file))
      .findLast(Boolean),
  started: () => [...new Set(turns.flatMap((writes) => writes.started()))],
});

/** Says what `session` wrote from the message on that wrote one of `files`, with the files as they stood before that message; null when none of its messages with open work did. */
export const writesSince = (session, files) => {
  const turns = [];
  for (let work = session; work; work = work.message?.under) if (work.writesOfTurn) turns.unshift(work.writesOfTurn);
  const first = turns.findIndex((writes) => files.some((file) => writes.names(file) || writes.mayHaveChanged(file)));
  if (first < 0) return null;
  const { startOf, started } = turns[first];

  return { ...anyWritesOf(turns.slice(first)), startOf, started };
};

/** What takes `own`, files of a product, back to its shown copy: those in `taken` are read again, the others go, with each folder that then holds nothing. `ahead` are all files that differ. */
export const takenBackOf = ({ own, ahead, taken }) => {
  const isOwn = new Set(own);
  const standing = [...Object.keys(taken), ...ahead.filter((path) => !isOwn.has(path))];
  const goneAt = (path) => {
    const parts = path.split('/');
    const at = parts.findIndex(
      (_, index) => index > 0 && !standing.some((one) => one.startsWith(`${parts.slice(0, index + 1).join('/')}/`)),
    );

    return at < 0 ? path : parts.slice(0, at + 1).join('/');
  };

  return {
    restore: own.filter((path) => path in taken),
    remove: [...new Set(own.filter((path) => !(path in taken)).map(goneAt))].sort(),
  };
};
