import { mkdir, readdir, readFile, realpath, rm, stat } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import { writeAtomic } from './atomic-write.mjs';
import { freeAssetPathsOf } from '../src/app/free-page.ts';
import { freeImagesOf, freeTreeOf, withDataRowsOf } from '../src/app/free-section.ts';
import { isAssetId } from '../src/app/studio-image.ts';
import { fsUrlOf } from '../src/canvas/design-frame-urls.ts';
import { freePageTreeOf } from './page.mjs';
import { splitBodiesOf } from './parts.mjs';

export const IMAGES_FILE = 'assets/images.json';

const IMAGES_DIR = 'images';

const MAX_BYTES = 8 * 1024 * 1024;

const TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const FREE_TYPES = { ...TYPES, '.svg': 'image/svg+xml', '.avif': 'image/avif' };

const IMAGE_FILE = /^images\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:png|jpe?g|webp|gif)$/u;

/** Parses `assets/images.json`: per image id the real file under `assets/` that replaced its placeholder. */
export function imageRecordOf(text) {
  const data = JSON.parse(text);
  const images = data?.images;
  if (!images || typeof images !== 'object' || Array.isArray(images)) throw new Error('"images" braucht ein Objekt');
  const record = {};
  for (const [id, entry] of Object.entries(images)) {
    if (!isAssetId(id)) throw new Error(`"${id}" ist keine Bild-id`);
    if (typeof entry?.file !== 'string' || !IMAGE_FILE.test(entry.file)) {
      throw new Error(`Bild "${id}" braucht "file" unter images/ (png, jpg, webp, gif)`);
    }
    record[id] = { file: entry.file };
  }

  return record;
}

/** Every image with an asset id the pages use (each `{ id, name, page }`), an image of a repeated row with the row's id from `data` (rows by data set id), one entry per id in first-use order: its purpose, aspect and label from the first use, its uses per section and its real file from `record` (null while it is a placeholder). */
export function imagesOf(pages, record = {}, data = {}) {
  const images = new Map();
  for (const { id: pageId, name: pageName, page } of pages) {
    const rowsIn = (nodes) => withDataRowsOf(nodes, data);
    const bodies = !page?.free
      ? (page?.sections ?? []).map((section) => ({ ...section, tree: () => rowsIn(freeTreeOf(section.html)) }))
      : page.split
        ? splitBodiesOf(page, () => rowsIn(freePageTreeOf(page.free.html)))
        : [{ id: pageId, name: '', tree: () => rowsIn(freePageTreeOf(page.free.html)) }];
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

/** The images the shown layout rounds (`{ number, variants: [{ id, name, page }] }`) and section rounds (`{ section, number, alternatives: [{ id, name, section }] }`) use that `known` (the pages' images) lacks, rows of `data` included, so a round draws its real files before it is adopted. */
export function roundImagesOf({ layoutRounds = [], sectionRounds = [] }, record = {}, data = {}, known = []) {
  const variantPages = [
    ...layoutRounds.flatMap((round) =>
      round.variants.map((variant) => ({
        id: `${round.number}:${variant.id}`,
        name: variant.name,
        page: variant.page,
      })),
    ),
    ...sectionRounds.flatMap((round) =>
      round.alternatives.map((alternative) => ({
        id: `${round.section}:${round.number}:${alternative.id}`,
        name: alternative.name,
        page: { sections: [{ id: round.section, ...alternative.section }] },
      })),
    ),
  ];
  const knownIds = new Set(known.map((image) => image.id));

  return imagesOf(variantPages, record, data).filter((image) => !knownIds.has(image.id));
}

const localAssetOf = async (path, folder) => {
  const file = await realpath(path).catch(() => null);

  return file?.startsWith(`${folder}${sep}assets${sep}`) ? file : null;
};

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
      const bytes = used.has(id) ? await readFile(asset.local).catch(() => null) : null;
      if (used.has(id) && !bytes) return;
      sources[id] = asset.url;
      if (bytes) previews[id] = `data:${TYPES[extname(file)]};base64,${bytes.toString('base64')}`;
    }),
  );
  for (const { id, file } of images) {
    if (file && !Object.hasOwn(previews, id)) errors.push(`assets/${file} fehlt`);
  }

  return { sources, previews: { ...previews } };
}

/** The `data:` URL of every product asset the free pages among `pages` refer to, keyed by its path under the product folder (`assets/...`); a missing, unknown or oversized file is left out, so the page shows it broken. */
export async function freeAssetUrlsOf(folder, pages) {
  const urls = {};
  const realFolder = await realpath(folder);
  for (const page of pages) {
    if (!page?.free) continue;
    for (const path of freeAssetPathsOf(page.free)) {
      const type = FREE_TYPES[extname(path).toLowerCase()];
      if (!type || path in urls) continue;
      const local = await localAssetOf(join(folder, path), realFolder);
      const bytes = local && (await readFile(local).catch(() => null));
      if (bytes && bytes.length <= MAX_BYTES) urls[path] = `data:${type};base64,${bytes.toString('base64')}`;
    }
  }

  return urls;
}

/** Replaces the placeholder `id` (an image some page uses, rows of `data` included) with the real file `name` (`bytes`): writes `assets/images/<id>.<ext>`, drops an older file of that id and records it in `assets/images.json`. */
export async function swapImage(folder, { id, name, bytes, pages, data: rows = {} }) {
  const { pagesWithBausteine } = await import('./bausteine.mjs');
  if (!imagesOf(pagesWithBausteine(folder, pages), {}, rows).some((image) => image.id === id))
    throw new Error(`Keine Seite verwendet das Bild "${id}"`);
  const ext = extname(String(name)).toLowerCase();
  if (!TYPES[ext]) throw new Error(`"${name}" ist kein Bild (png, jpg, webp, gif)`);
  const data = Buffer.from(bytes);
  if (data.length === 0) throw new Error(`"${name}" ist leer`);
  if (data.length > MAX_BYTES) throw new Error(`"${name}" ist größer als 8 MB`);
  const recordPath = join(folder, IMAGES_FILE);
  const text = await readFile(recordPath, 'utf8').catch((error) => {
    if (error?.code === 'ENOENT') return null;
    throw error;
  });
  const record = text === null ? {} : imageRecordOf(text);
  const file = `${IMAGES_DIR}/${id}${ext === '.jpeg' ? '.jpg' : ext}`;
  await mkdir(join(folder, 'assets', IMAGES_DIR), { recursive: true });
  await writeAtomic(join(folder, 'assets', file), data);
  const before = record[id]?.file;
  record[id] = { file };
  try {
    await writeAtomic(recordPath, `${JSON.stringify({ images: record }, null, 2)}\n`);
  } catch (error) {
    if (before !== file) await rm(join(folder, 'assets', file), { force: true });
    throw error;
  }
  if (before && before !== file) await rm(join(folder, 'assets', before), { force: true });

  return file;
}
