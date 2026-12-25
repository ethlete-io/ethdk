import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { mkdir, mkdtemp, open, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join, relative, sep } from 'node:path';
import { fsUrlOf } from '../src/canvas/design-frame-urls.ts';
import { isVideoFile } from '../src/app/studio-image.ts';
import { writeProduct } from './product-write.mjs';
import { isSecretName, isUnmentioned, MAX_FILES, readTextFile } from './chat-files.mjs';
import {
  IMAGES_DIR,
  IMAGES_FILE,
  imageFaultOf,
  imageFileOf,
  readImageRecord,
  UNPLAYABLE,
  imageRecordTextOf,
} from './images.mjs';
import { pageIdOf } from './page.mjs';
import { PASTED_DIR } from './pasted-use.mjs';
import { stillsIn, stillsChangeOf } from './video-stills.mjs';

const NAMED_REFUSALS = 3;
const MAX_ID_CHARS = 60;
const UNREADABLE = 'nicht lesbar';

// Linux and Windows show only folders once a dialog may pick both files and folders.
const PICKS_FOLDERS = process.platform === 'darwin';

export const PICTURE_DIALOG = {
  title: 'Bilder und Dateien hinzufügen',
  properties: ['openFile', 'multiSelections', ...(PICKS_FOLDERS ? ['openDirectory'] : [])],
};

const typeOf = (bytes) => {
  const text = bytes.toString('latin1', 0, 12);
  if (text.startsWith('\x89PNG')) return '.png';
  if (text.startsWith('\xff\xd8\xff')) return '.jpg';
  if (text.startsWith('GIF8')) return '.gif';

  return text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP' ? '.webp' : null;
};

const startOf = async (path) => {
  const file = await open(path);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(12), 0, 12, 0);

    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
};

const filesInFolder = async (folder) => {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });

  return entries
    .filter((entry) => !entry.isDirectory())
    .map((entry) => ({ path: relative(folder, join(entry.parentPath, entry.name)), isLink: !entry.isFile() }))
    .filter(({ path }) => !isUnmentioned(path))
    .sort((a, b) => a.path.localeCompare(b.path, 'de', { numeric: true }))
    .map(({ path, isLink }) => ({
      path: join(folder, path),
      name: join(basename(folder), path).split(sep).join('/'),
      isLink,
    }));
};

/** One line that names the first of `refusals` (`{ name, fault }`) and counts the rest, or null. */
export const refusedLineOf = (refusals) => {
  if (!refusals.length) return null;
  const named = refusals.slice(0, NAMED_REFUSALS).map(({ name, fault }) => `${name} (${fault})`);
  const more = refusals.length - named.length;

  return `Nicht dabei: ${named.join(', ')}${more ? ` und ${more} weitere` : ''}.`;
};

const faultOf = async ({ path, name }, stillsOf) => {
  try {
    const { size } = await stat(path);
    const fault = imageFaultOf(name, size);
    if (fault) return fault;

    if (isVideoFile(name)) return (await stillsOf(path)) ? null : UNPLAYABLE;

    return typeOf(await startOf(path)) ? null : 'kein Bild';
  } catch {
    return UNREADABLE;
  }
};

const isPictureName = (name) => imageFaultOf(name, 1) === null;

const noStills = async () => [];

const readFiles = async (files, stillsOf) => {
  const pictures = [];
  const refusals = [];
  let texts = 0;
  for (const { path, name, isLink } of files) {
    const isText = !isPictureName(name);
    let fault;
    if (isLink) fault = 'Verknüpfung';
    else if (!isText) fault = await faultOf({ path, name }, stillsOf);
    else if (texts === MAX_FILES && !isSecretName(name)) fault = `mehr als ${MAX_FILES} Dateien`;
    else fault = (await readTextFile(path).catch(() => ({ fault: UNREADABLE }))).fault;
    if (fault) refusals.push({ name, fault });
    else pictures.push(isText ? { path, name, isText } : { path, name });
    if (isText && !fault) texts++;
  }

  return { pictures, refusals };
};

/** The pictures and text files (`{ path, name }`, a text file with `isText`) behind the dropped or picked `paths`, a folder read with its subfolders, and one line that names what is left out (or null). Nothing is stored yet. */
export async function readPictures(paths, { stillsOf = noStills } = {}) {
  const files = new Map();
  const refusals = [];
  for (const path of paths) {
    const name = basename(path);
    try {
      const isFolder = (await stat(path)).isDirectory();
      const found = isFolder ? await filesInFolder(path) : [{ path, name }];
      if (!found.length) refusals.push({ name, fault: 'leer' });
      for (const file of found) if (!files.has(file.path)) files.set(file.path, file);
    } catch {
      refusals.push({ name, fault: UNREADABLE });
    }
  }
  const read = await readFiles([...files.values()], stillsOf);

  return { pictures: read.pictures, refused: refusedLineOf([...refusals, ...read.refusals]) };
}

/** Holds pictures, videos and text files without a file (`{ name, bytes }`, `bytes` null when unreadable) in a temporary folder until their message is sent. */
export const heldPicturesOf = ({ stillsOf = noStills } = {}) => {
  let made = null;
  let folder = null;
  const make = async () => (folder = await mkdtemp(join(tmpdir(), 'studio-v3-pasted-')));
  const dir = () => (made ??= make());

  return {
    dir,
    hold: async (files) => {
      const pictures = [];
      const refusals = [];
      for (const { name, bytes } of files) {
        const type = bytes && typeOf(Buffer.from(bytes));
        if (bytes && (isVideoFile(name) || !(type || isPictureName(name)))) {
          const own = join(await dir(), randomUUID());
          await mkdir(own);
          const path = join(own, basename(name));
          await writeFile(path, bytes);
          const read = await readFiles([{ path, name }], stillsOf);
          pictures.push(...read.pictures);
          refusals.push(...read.refusals);
          continue;
        }
        const fault = bytes ? imageFaultOf(`bild${type ?? ''}`, bytes.length) : UNREADABLE;
        if (fault) {
          refusals.push({ name, fault });
          continue;
        }
        const held = `${randomUUID()}${type}`;
        const path = join(await dir(), held);
        await writeFile(path, bytes);
        pictures.push({ path, name: held, pasted: true });
      }

      return { pictures, refused: refusedLineOf(refusals) };
    },
    clear: () => {
      if (folder) rmSync(folder, { recursive: true, force: true });
      folder = null;
      made = null;
    },
  };
};

/**
 * Keeps the held pictures `files` with the chat of the product `folder`, outside its `assets/`; without a product they
 * stay where they are held. Returns them as the chat stores them, the `paths` the agent reads and the refusal line.
 */
export async function keepPasted(folder, files) {
  const pictures = [];
  const paths = [];
  const refusals = [];
  const next = {};
  for (const { path, name } of files) {
    const file = `${PASTED_DIR}/${basename(name)}`;
    const bytes = await readFile(path).catch(() => null);
    if (!bytes) {
      refusals.push({ name: 'Bild', fault: UNREADABLE });
      continue;
    }
    if (folder) {
      next[file] = bytes;
    }
    pictures.push({ file, name, pasted: true });
    paths.push(folder ? join(folder, file) : path);
  }
  if (Object.keys(next).length) await writeProduct(folder, { next });

  return { pictures, paths, refused: refusedLineOf(refusals) };
}

/** The address of each picture kept with the chat of the product `folder`, by its `file` on the message. */
export async function pastedUrlsOf(folder) {
  const entries = await readdir(join(folder, PASTED_DIR), { withFileTypes: true }).catch(() => []);

  return Object.fromEntries(
    entries
      .filter((entry) => entry.isFile() && imageFaultOf(entry.name, 1) === null)
      .map(({ name }) => [`${PASTED_DIR}/${name}`, fsUrlOf(join(folder, PASTED_DIR, name).split(sep).join('/'))]),
  );
}

const idOf = (name) =>
  pageIdOf(basename(name, extname(name)).normalize('NFC'))
    .slice(0, MAX_ID_CHARS)
    .replace(/-+$/u, '') || 'bild';

const freeIdOf = (name, taken) => {
  const id = idOf(name);
  if (!taken.has(id)) return id;
  let number = 2;
  while (taken.has(`${id}-${number}`)) number++;

  return `${id}-${number}`;
};

const storedOf = async (assets, record) => {
  const stored = [];
  for (const { file } of Object.values(record)) {
    const info = await stat(join(assets, file)).catch(() => null);
    if (info?.isFile()) stored.push({ file, size: info.size });
  }

  return stored;
};

const sameAs = async (assets, stored, bytes) => {
  for (const { file, size } of stored) {
    if (size !== bytes.length) continue;
    const known = await readFile(join(assets, file)).catch(() => null);
    if (known?.equals(bytes)) return file;
  }

  return null;
};

/**
 * Copies the pictures `files` (`{ path, name }`) into `assets/images/` of the product `folder` and records them in
 * `assets/images.json`. A picture the product has already keeps its file; an id in use, also one of `taken` (the ids
 * the pages use), is never given again. Returns the stored `{ file, name }` and the line that names what is left out.
 */
export async function storePictures(folder, files, { taken = [], stillsOf = noStills } = {}) {
  const assets = join(folder, 'assets');
  const record = await readImageRecord(folder);
  const present = (await readdir(join(assets, IMAGES_DIR)).catch(() => [])).map((file) =>
    basename(file, extname(file)),
  );
  const ids = new Set([...taken, ...Object.keys(record), ...present]);
  const stored = await storedOf(assets, record);
  const { pictures, refusals } = await readFiles(files, noStills);
  const result = new Map();
  const stillsOfNew = new Map();
  const next = {};
  const remove = [];
  for (const { path, name } of pictures) {
    const bytes = await readFile(path).catch(() => null);
    if (!bytes) {
      refusals.push({ name, fault: UNREADABLE });
      continue;
    }
    const added = Object.keys(next).find(
      (path) => path.startsWith(`assets/${IMAGES_DIR}/`) && next[path].equals(bytes),
    );
    let file = added?.slice('assets/'.length) ?? (await sameAs(assets, stored, bytes));
    if (!file) {
      const stills = isVideoFile(name) ? await stillsOf(path) : [];
      if (!stills) {
        refusals.push({ name, fault: UNPLAYABLE });
        continue;
      }
      const id = freeIdOf(name, ids);
      file = imageFileOf(id, name);
      next[`assets/${file}`] = bytes;
      const change = stillsChangeOf(folder, id, stills);
      Object.assign(next, change.next);
      if (stills.length) {
        remove.push(...change.remove);
        stillsOfNew.set(file, Object.keys(change.next));
      }
      ids.add(id);
      record[id] = { file };
    }
    const stills = isVideoFile(file) ? (stillsOfNew.get(file) ?? stillsIn(folder, basename(file, extname(file)))) : [];
    if (!result.has(file)) result.set(file, { file: `assets/${file}`, name, ...(stills.length ? { stills } : {}) });
  }
  if (Object.keys(next).length)
    await writeProduct(folder, { next: { ...next, [IMAGES_FILE]: imageRecordTextOf(record) }, remove });

  return { pictures: [...result.values()], refused: refusedLineOf(refusals) };
}

/** The message with the `paths` of pasted pictures listed for the agent. */
export function messageWithPastedOf(text, paths) {
  if (!paths.length) return text;
  const lines = [
    'Bilder der Person zu dieser Nachricht. Sie liegen noch nicht im Produkt und kommen nur hinein, wenn die Person sie dort haben will. Sieh sie dir an:',
    ...paths.map((path) => `- ${path}`),
  ];

  return [text.trim(), lines.join('\n')].filter(Boolean).join('\n\n');
}

/** The message with the stored `pictures` listed for the agent; `root` is the product folder as seen from where the agent runs. */
export function messageWithPicturesOf(text, pictures, root = '') {
  if (!pictures.length) return text;
  const placeOf = (file) => `${root ? `${root.split(sep).join('/')}/` : ''}${file}`;
  const stillsLineOf = (stills) => (stills?.length ? `, Standbilder daraus: ${stills.map(placeOf).join(', ')}` : '');
  const lines = pictures.map(({ file, name, stills }) => `- ${placeOf(file)} („${name}“)${stillsLineOf(stills)}`);
  const what = pictures.some(({ file }) => isVideoFile(file)) ? 'Bilder und Videos' : 'Bilder';

  return [text.trim(), [`${what} der Person, liegen jetzt im Produkt. Sieh sie dir an:`, ...lines].join('\n')]
    .filter(Boolean)
    .join('\n\n');
}
