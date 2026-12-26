import { statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const WRITING_TOOLS = new Set(['Write', 'Edit']);
/** An event reaches Studio a little after the command it reports began. */
const EVENT_DELAY_MS = 200;
const statsOf = (path) => statSync(path, { bigint: true, throwIfNoEntry: false });
const stampOf = (path) => {
  const stats = statsOf(path);

  return stats ? `${stats.size}:${stats.mtimeNs}` : null;
};

/** Follows the events of one turn and says which files of a folder the agent wrote in it; `cwd` is the folder it works in. */
export const turnWritesOf = ({ cwd, now = Date.now }) => {
  const calls = new Map();
  const stamps = new Map();
  const commands = [];
  let atEnd = null;
  const isNamed = (file) =>
    [...calls.values()].some(({ path }) => path === file) || (stamps.has(file) && stamps.get(file) === stampOf(file));
  const isDuringCommand = (path) => {
    let at = path;
    // A deleted file leaves its time only in the folder that held it.
    while (!statsOf(at) && dirname(at) !== at) at = dirname(at);
    const changed = Number(statsOf(at)?.mtimeMs ?? 0);

    return commands.some(({ from, to }) => changed >= from - EVENT_DELAY_MS && changed <= (to ?? Infinity));
  };

  return {
    event: ({ type, id, name, path, error }) => {
      if (type === 'tool' && WRITING_TOOLS.has(name) && path) calls.set(id, { path: resolve(cwd, path) });
      else if (type === 'tool' && name === 'Bash') {
        const command = { from: now(), to: null };
        commands.push(command);
        calls.set(id, { command });
      } else if (type === 'tool-result' && calls.has(id)) {
        const { path: written, command } = calls.get(id);
        calls.delete(id);
        if (command) command.to = now();
        else if (!error) stamps.set(written, stampOf(written));
      }
    },
    /** Call it right before the agent is ended: its last write comes without an event and would look like an edit from outside. */
    ending: () => {
      atEnd = new Set([...stamps.keys(), ...[...calls.values()].flatMap(({ path }) => path ?? [])].filter(isNamed));
    },
    /** Whether a tool that names its file wrote `file` last. */
    names: (file) => (atEnd ? atEnd.has(file) : isNamed(file)),
    /** Whether `file` changed while a command ran, which names no file. */
    mayHaveChanged: isDuringCommand,
  };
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
