import { mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, relative, sep } from 'node:path';
import { writeAtomic } from './atomic-write.mjs';
import { freeImagesOf, withDataRowsOf } from '../src/app/free-section.ts';
import { isAssetId, isVideoFile } from '../src/app/studio-image.ts';
import { fsUrlOf } from '../src/canvas/design-frame-urls.ts';
import { freePageTreeOf } from './page.mjs';
import { splitBodiesOf } from './page-bodies.mjs';
import { writeStills } from './video-stills.mjs';

export const IMAGES_FILE = 'assets/images.json';

export const IMAGES_DIR = 'images';

const NO_IMAGE = 'kein Bild';

export const UNPLAYABLE = 'lässt sich nicht abspielen';

const MAX_BYTES = 8 * 1024 * 1024;

const TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

const IMAGE_FILE = /^images\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:png|jpe?g|webp|gif|mp4|webm|mov)$/u;

/** Parses `assets/images.json`: per image id the real file under `assets/` that replaced its placeholder. */
export function imageRecordOf(text) {
  const data = JSON.parse(text);
  const images = data?.images;
  if (!images || typeof images !== 'object' || Array.isArray(images)) throw new Error('"images" braucht ein Objekt');
  const record = {};
  for (const [id, entry] of Object.entries(images)) {
    if (!isAssetId(id)) throw new Error(`"${id}" ist keine Bild-id`);
    if (typeof entry?.file !== 'string' || !IMAGE_FILE.test(entry.file)) {
      throw new Error(`Bild "${id}" braucht "file" unter images/ (png, jpg, webp, gif, mp4, webm, mov)`);
    }
    record[id] = { file: entry.file };
  }

  return record;
}

/** Why the file `name` of `size` bytes cannot be a picture or video of the product (follows "ist"), or null. */
export function imageFaultOf(name, size) {
  if (!TYPES[extname(String(name)).toLowerCase()]) return NO_IMAGE;
  if (size === 0) return 'leer';

  return size > MAX_BYTES && !isVideoFile(String(name)) ? 'größer als 8 MB' : null;
}

/** The place of picture `id` under `assets/`, with the type of the file `name`. */
export function imageFileOf(id, name) {
  const ext = extname(String(name)).toLowerCase();

  return `${IMAGES_DIR}/${id}${ext === '.jpeg' ? '.jpg' : ext}`;
}

export async function readImageRecord(folder) {
  const text = await readFile(join(folder, IMAGES_FILE), 'utf8').catch((error) => {
    if (error?.code === 'ENOENT') return null;
    throw error;
  });

  return text === null ? {} : imageRecordOf(text);
}

export const writeImageRecord = (folder, record) =>
  writeAtomic(join(folder, IMAGES_FILE), `${JSON.stringify({ images: record }, null, 2)}\n`);

/** Every image with an asset id the pages use (each `{ id, name, page }`), an image of a repeated row with the row's id from `data` (rows by data set id) or from the sets its variant brings along, one entry per id in first-use order: its purpose, aspect and label from the first use, its uses per section and its real file from `record` (null while it is a placeholder). */
export function imagesOf(pages, record = {}, data = {}) {
  const images = new Map();
  for (const { id: pageId, name: pageName, page } of pages) {
    if (!page?.free) continue;
    const own = page.component?.dataSets ?? [];
    const rows = own.length ? { ...data, ...Object.fromEntries(own.map((set) => [set.id, set.rows])) } : data;
    const tree = () => withDataRowsOf(freePageTreeOf(page.free.html), rows);
    const bodies = page.split ? splitBodiesOf(page, tree) : [{ id: pageId, name: '', tree }];
    for (const section of bodies) {
      let found;
      try {
        found = freeImagesOf(section.tree());
      } catch {
        continue;
      }
      for (const use of found) {
        const image = images.get(use.asset) ?? {
          id: use.asset,
          purpose: use.purpose,
          aspect: use.aspect,
          label: use.label,
          ...(use.fit ? { fit: use.fit } : {}),
          file: record[use.asset]?.file ?? null,
          uses: [],
        };
        const at = image.uses.find((entry) => entry.pageId === pageId && entry.sectionId === section.id);
        if (at) at.count++;
        else image.uses.push({ pageId, pageName, sectionId: section.id, section: section.name, count: 1 });
        images.set(use.asset, image);
      }
    }
  }

  return [...images.values()];
}

/** The images the shown layout rounds (`{ number, variants: [{ id, name, page }] }`) use that `known` (the pages' images) lacks, rows of `data` included, so a round draws its real files before it is adopted. */
export function roundImagesOf({ layoutRounds = [] }, record = {}, data = {}, known = []) {
  const variantPages = layoutRounds.flatMap((round) =>
    round.variants.map((variant) => ({ id: `${round.number}:${variant.id}`, name: variant.name, page: variant.page })),
  );
  const knownIds = new Set(known.map((image) => image.id));

  return imagesOf(variantPages, record, data).filter((image) => !knownIds.has(image.id));
}

const localAssetOf = async (path, folder) => {
  const file = await realpath(path).catch(() => null);

  return file?.startsWith(`${folder}${sep}assets${sep}`) ? file : null;
};

const inKeyOrder = (byKey) =>
  Object.fromEntries(
    Object.keys(byKey)
      .sort()
      .map((key) => [key, byKey[key]]),
  );

export async function imageAssetsOf(folder, record, images, errors = []) {
  const realFolder = await realpath(folder);
  const used = new Set(images.map(({ id }) => id));
  const sources = Object.create(null);
  const previews = Object.create(null);
  const entries = await readdir(join(folder, 'assets'), { recursive: true, withFileTypes: true }).catch(() => []);
  const paths = new Set(Object.values(record).map(({ file }) => `assets/${file}`));
  for (const entry of entries) {
    if (entry.isFile() || entry.isSymbolicLink()) {
      paths.add(relative(folder, join(entry.parentPath, entry.name)).split(sep).join('/'));
    }
  }
  const assets = new Map();
  await Promise.all(
    [...paths].map(async (file) => {
      const path = join(folder, file);
      const local = await localAssetOf(path, realFolder);
      const info = local && (await stat(local, { bigint: true }).catch(() => null));
      if (!info?.isFile()) return;
      const url = `${fsUrlOf(path.split(sep).join('/'))}?v=${info.mtimeNs}-${info.ino}`;
      assets.set(file, { local, url });
      sources[file] = url;
    }),
  );
  await Promise.all(
    Object.entries(record).map(async ([id, { file }]) => {
      const asset = assets.get(`assets/${file}`);
      if (!asset) return;
      if (used.has(id) && isVideoFile(file)) previews[id] = asset.url;
      const bytes = used.has(id) && !isVideoFile(file) ? await readFile(asset.local).catch(() => null) : null;
      if (used.has(id) && !bytes && !isVideoFile(file)) return;
      sources[id] = asset.url;
      if (bytes) previews[id] = `data:${TYPES[extname(file)]};base64,${bytes.toString('base64')}`;
    }),
  );
  for (const { id, file } of images) {
    if (file && !Object.hasOwn(previews, id)) errors.push(`assets/${file} fehlt`);
  }

  return { sources: inKeyOrder(sources), previews: inKeyOrder(previews) };
}

const stillsOfBytes = async (name, bytes, stillsOf) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-video-'));
  try {
    const path = join(dir, `video${extname(name).toLowerCase()}`);
    await writeFile(path, bytes);

    return await stillsOf(path);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

/** Replaces the placeholder `id` (an image some page uses, rows of `data` included) with the real file `name` (`bytes`): writes `assets/images/<id>.<ext>`, drops an older file of that id and records it in `assets/images.json`. */
export async function swapImage(folder, { id, name, bytes, pages, data: rows = {}, stillsOf = async () => [] }) {
  const { pagesWithBausteine } = await import('./bausteine.mjs');
  if (!imagesOf(pagesWithBausteine(folder, pages), {}, rows).some((image) => image.id === id))
    throw new Error(`Keine Seite verwendet das Bild "${id}"`);
  const data = Buffer.from(bytes);
  const fault = imageFaultOf(name, data.length);
  if (fault)
    throw new Error(`"${name}" ist ${fault}${fault === NO_IMAGE ? ' (png, jpg, webp, gif, mp4, webm, mov)' : ''}`);
  const stills = isVideoFile(name) ? await stillsOfBytes(name, data, stillsOf) : [];
  if (!stills) throw new Error(`"${name}" ${UNPLAYABLE}`);
  const record = await readImageRecord(folder);
  const file = imageFileOf(id, name);
  await mkdir(join(folder, 'assets', IMAGES_DIR), { recursive: true });
  await writeAtomic(join(folder, 'assets', file), data);
  const before = record[id]?.file;
  record[id] = { file };
  try {
    await writeImageRecord(folder, record);
  } catch (error) {
    if (before !== file) await rm(join(folder, 'assets', file), { force: true });
    throw error;
  }
  await writeStills(folder, id, stills);
  if (before && before !== file) await rm(join(folder, 'assets', before), { force: true });

  return file;
}
