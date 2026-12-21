import { createHash, randomUUID } from 'node:crypto';
import { execFile, execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const VOLATILE_ROOTS = ['/tmp', '/var/tmp'];
const CLI_VERSION_MS = 2000;
const STUDIO_DIR = fileURLToPath(new URL('..', import.meta.url));

const existingAncestorOf = (path) => {
  let current = path;
  while (!existsSync(current) && dirname(current) !== current) current = dirname(current);

  return current;
};

const isWithin = (path, root) => path === root || path.startsWith(root.endsWith(sep) ? root : `${root}${sep}`);

/** The folder a real run is recorded into: `value` made absolute; refuses a folder under /tmp (a reboot clears it) or inside a git checkout (recordings hold real briefs). */
export function recordRootOf(value) {
  const path = resolve(value.replace(/^~(?=$|\/)/u, homedir()));
  const ancestor = existingAncestorOf(path);
  const real = join(realpathSync(ancestor), relative(ancestor, path));
  const volatile = VOLATILE_ROOTS.flatMap((root) => {
    const resolved = [root];
    try {
      resolved.push(realpathSync(root));
    } catch {
      // A missing root cannot hold the folder.
    }

    return resolved;
  }).find((root) => isWithin(path, root) || isWithin(real, root));
  if (volatile) {
    throw new Error(`STUDIO_V3_RECORD=${value} is under ${volatile}, which a reboot clears. Use a folder elsewhere.`);
  }
  for (let folder = realpathSync(ancestor); ; folder = dirname(folder)) {
    if (existsSync(join(folder, '.git'))) {
      throw new Error(
        `STUDIO_V3_RECORD=${value} is inside the git checkout ${folder}. Recordings hold real briefs: use a folder outside git.`,
      );
    }
    if (dirname(folder) === folder) break;
  }

  return path;
}

const sha256Of = (value) => createHash('sha256').update(value).digest('hex');

const snapshotFilter = (source) => !source.split(sep).includes('node_modules');

/** Records one real Studio run into a new folder below `root`, ordered by `seq`; every write is synchronous so the order of the files matches the order of events. */
export function runRecorderOf({ root, now = Date.now, id = () => randomUUID().slice(0, 8), copy = cpSync }) {
  const stamp = new Date(now())
    .toISOString()
    .replaceAll(':', '-')
    .replace(/\.\d+Z$/u, 'Z');
  const dir = join(recordRootOf(root), `${stamp}-${id()}`);
  mkdirSync(dir, { recursive: true });
  let seq = 0;
  const turns = new Map();
  const snapshotted = new Set();

  const append = (file, entry) => {
    appendFileSync(join(dir, file), `${JSON.stringify({ seq: ++seq, t: now(), ...entry })}\n`);
  };
  const jsonSafe = (value) =>
    JSON.stringify(value, (_key, item) => {
      const bytes = item instanceof ArrayBuffer ? new Uint8Array(item) : ArrayBuffer.isView(item) ? item : null;
      if (!bytes) return item;
      const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const sha = sha256Of(buffer);
      mkdirSync(join(dir, 'blobs'), { recursive: true });
      writeFileSync(join(dir, 'blobs', sha), buffer);

      return { blob: sha, length: buffer.length };
    });
  const plain = (value) => (value === undefined ? null : JSON.parse(jsonSafe(value)));
  const snapshot = (label, folder) => {
    if (!folder || !existsSync(folder)) return;
    const name = `${String(seq + 1).padStart(4, '0')}-${label}`;
    const staged = join(dir, 'staging', name);
    copy(folder, join(staged, folder.split(sep).at(-1)), { recursive: true, filter: snapshotFilter });
    mkdirSync(join(dir, 'snapshots'), { recursive: true });
    renameSync(staged, join(dir, 'snapshots', name));
    append('snapshots.jsonl', { label, folder, dir: name });
  };

  const recorder = {
    dir,
    action: (channel, payload) => append('actions.jsonl', { channel, payload: plain(payload) }),
    sent: ({ key, folder = null, ...rest }) => {
      if (folder && !snapshotted.has(folder)) {
        snapshotted.add(folder);
        snapshot('start', folder);
      }
      const turn = (turns.get(key) ?? 0) + 1;
      turns.set(key, turn);
      append('sent.jsonl', { key, turn, ...plain(rest) });
    },
    chunk: (key, chunk) => append('stream.jsonl', { key, turn: turns.get(key) ?? 0, chunk }),
    verdict: (event) => append('verdicts.jsonl', { turn: turns.get(event.key) ?? 0, event: plain(event) }),
    snapshot: (label, folder) => snapshot(label, folder),
    meta: ({ settings, prompts }) => {
      const cli = settings?.cli ?? 'claude';
      const head = (() => {
        try {
          return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: STUDIO_DIR, encoding: 'utf8' }).trim();
        } catch {
          return null;
        }
      })();
      const write = (cliVersion) =>
        writeFileSync(
          join(dir, 'meta.json'),
          `${JSON.stringify(
            {
              startedAt: new Date(now()).toISOString(),
              studioHead: head,
              node: process.version,
              electron: process.versions.electron ?? null,
              cli,
              cliVersion,
              settings: plain(settings),
              promptSha256: prompts
                ? Object.fromEntries(Object.entries(prompts).map(([k, v]) => [k, sha256Of(v)]))
                : null,
            },
            null,
            2,
          )}\n`,
        );

      return new Promise((done) => {
        execFile(cli, ['--version'], { timeout: CLI_VERSION_MS }, (error, stdout) => {
          write(error ? null : String(stdout).trim());
          done();
        });
      });
    },
  };

  return recorder;
}

/** A recorder when `STUDIO_V3_RECORD` names a folder, else null: without the variable nothing is recorded or computed. */
export const runRecorderFromEnv = (env = process.env) =>
  env['STUDIO_V3_RECORD'] ? runRecorderOf({ root: env['STUDIO_V3_RECORD'] }) : null;
