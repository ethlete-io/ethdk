import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readFile, realpath, stat } from 'node:fs/promises';
import { basename, extname, join, sep } from 'node:path';
import { writeAtomic } from './atomic-write.mjs';
import { pageIdOf } from './page.mjs';

export const FILES_DIR = 'start/files';

const MAX_BYTES = 1024 * 1024;
const MAX_ID_CHARS = 60;

export const MAX_FILES = 50;

const SECRET = 'sieht nach Zugangsdaten aus';
const NO_TEXT = 'Format nicht lesbar';

const SECRET_NAMES = [
  /^\.env(?:\..+)?$/iu,
  /\.(?:env|pem|key|ppk)$/iu,
  /^\.?(?:npmrc|netrc|pgpass|git-credentials|htpasswd)$/iu,
  /^id_(?:rsa|dsa|ecdsa|ed25519)$/iu,
  /^\.?(?:[\w-]+[-_.])?(?:secrets?|credentials?)(?:\.[a-z]+)?$/iu,
];
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY/u;
const SYSTEM_FILE = /^(?:thumbs\.db|ehthumbs\.db|desktop\.ini|icon\r)$/iu;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x08\x0e-\x1a\x1c-\x1f]/u;
const NOT_IN_WINDOWS_1252 = /[\x81\x8d\x8f\x90\x9d]/u;

export const isSecretName = (name) => SECRET_NAMES.some((pattern) => pattern.test(basename(name)));

/** Whether a file at `path` inside a given folder needs no mention: a hidden or a system file, but never one that looks like a secret. */
export const isUnmentioned = (path) => {
  const parts = path.split(sep);
  const name = parts.at(-1);
  if (parts.slice(0, -1).some((part) => part.startsWith('.') || part === '__MACOSX')) return true;

  return SYSTEM_FILE.test(name) || (name.startsWith('.') && !isSecretName(name));
};

const decoded = (bytes, encoding) => {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
};

/** The text in `bytes`, whatever encoding a common program wrote it in; null when they hold none. */
const textOf = (bytes) => {
  if (bytes.toString('latin1', 0, 5) === '%PDF-') return null;
  const utf16 =
    bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff && 'utf-16be';
  const text = utf16
    ? decoded(bytes, utf16)
    : (decoded(bytes, 'utf-8') ??
      (NOT_IN_WINDOWS_1252.test(bytes.toString('latin1')) ? null : decoded(bytes, 'windows-1252')));

  return text === null || CONTROL.test(text) ? null : text;
};

/** The text of the file at `path` as `{ text }`, or `{ fault }`: why it cannot come along. Throws when the file cannot be read. */
export async function readTextFile(path) {
  if (isSecretName(path) || isSecretName(await realpath(path))) return { fault: SECRET };
  const info = await stat(path);
  if (!info.isFile()) return { fault: NO_TEXT };
  if (info.size === 0) return { fault: 'leer' };
  if (info.size > MAX_BYTES) return { fault: 'größer als 1 MB' };
  const text = textOf(await readFile(path));
  if (text === null) return { fault: NO_TEXT };

  return PRIVATE_KEY.test(text) ? { fault: SECRET } : { text };
}

const storedNameOf = (name) => {
  const ending = /^\.[a-z0-9]{1,10}$/u.exec(extname(name).toLowerCase())?.[0] ?? '';
  const id = pageIdOf(basename(name, extname(name)).normalize('NFC'))
    .slice(0, MAX_ID_CHARS)
    .replace(/-+$/u, '');

  return { id: id || 'datei', ending };
};

/**
 * Copies the text files `files` (`{ path, name }`) into `start/files/` of the product `folder`, as UTF-8. The same text
 * under the same name is stored once, another one gets a name of its own. Returns the stored `{ file, name, isText }`
 * and the `refusals` (`{ name, fault }`).
 */
export async function storeFiles(folder, files) {
  const stored = [];
  const refusals = [];
  for (const { path, name } of files) {
    const { text, fault } = await readTextFile(path).catch(() => ({ fault: 'nicht lesbar' }));
    if (fault) {
      refusals.push({ name, fault });
      continue;
    }
    const { id, ending } = storedNameOf(name);
    await mkdir(join(folder, FILES_DIR), { recursive: true });
    for (let number = 1; ; number++) {
      const file = `${FILES_DIR}/${id}${number > 1 ? `-${number}` : ''}${ending}`;
      const known = await readFile(join(folder, file), 'utf8').catch((error) => {
        if (error?.code === 'ENOENT') return null;
        throw error;
      });
      if (known !== null && known !== text) continue;
      if (known === null) await writeAtomic(join(folder, file), text);
      stored.push({ file, name, isText: true });
      break;
    }
  }

  return { files: stored, refusals };
}

/** The files the person gave the product `folder`, by their place in it. */
export const givenFilesIn = (folder) =>
  existsSync(join(folder, FILES_DIR))
    ? readdirSync(join(folder, FILES_DIR))
        .sort()
        .map((name) => `${FILES_DIR}/${name}`)
    : [];

/** The message with the stored text files among `given` listed for the agent; `root` is the product folder as seen from where the agent runs. */
export function messageWithFilesOf(text, given, root = '') {
  const files = given.filter(({ isText }) => isText);
  if (!files.length) return text;
  const lines = files.map(({ file, name }) => `- ${root ? `${root.split(sep).join('/')}/` : ''}${file} („${name}“)`);

  return [
    text.trim(),
    ['Dateien der Person, liegen jetzt im Produkt. Lies sie, sie sind die Quelle für die Inhalte:', ...lines].join(
      '\n',
    ),
  ]
    .filter(Boolean)
    .join('\n\n');
}
