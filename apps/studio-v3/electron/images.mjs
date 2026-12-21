import { mkdir, readFile, rm } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { writeAtomic } from './atomic-write.mjs';
import { freeAssetPathsOf } from '../src/app/free-page.ts';
import { freeImagesOf, freeTreeOf, withDataRowsOf } from '../src/app/free-section.ts';
import { freePageTreeOf } from './page.mjs';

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

const ASSET_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

const IMAGE_FILE = /^images\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:png|jpe?g|webp|gif)$/u;

/** Parses `assets/images.json`: per image id the real file under `assets/` that replaced its placeholder. */
export function imageRecordOf(text) {
  const data = JSON.parse(text);
  const images = data?.images;
  if (!images || typeof images !== 'object' || Array.isArray(images)) throw new Error('"images" braucht ein Objekt');
  const record = {};
  for (const [id, entry] of Object.entries(images)) {
    if (!ASSET_ID.test(id)) throw new Error(`"${id}" ist keine Bild-id`);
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
    const bodies = page?.free
      ? [{ id: pageId, name: pageName, tree: () => freePageTreeOf(page.free.html) }]
      : (page?.sections ?? []).map((section) => ({ ...section, tree: () => freeTreeOf(section.html) }));
    for (const section of bodies) {
      let found;
      try {
        found = freeImagesOf(withDataRowsOf(section.tree(), data));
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

/** The `data:` URL of each real image in `images`, read from the product's `assets/` folder; a missing file is reported in `errors` and the image stays a placeholder. */
export async function imageUrlsOf(folder, images, errors = []) {
  const urls = {};
  for (const image of images) {
    if (!image.file) continue;
    const bytes = await readFile(join(folder, 'assets', image.file)).catch(() => null);
    if (!bytes) {
      errors.push(`assets/${image.file} fehlt`);
      continue;
    }
    urls[image.id] = `data:${TYPES[extname(image.file)]};base64,${bytes.toString('base64')}`;
  }

  return urls;
}

/** The `data:` URL of every product asset the free pages among `pages` refer to, keyed by its path under the product folder (`assets/...`); a missing, unknown or oversized file is left out, so the page shows it broken. */
export async function freeAssetUrlsOf(folder, pages) {
  const urls = {};
  for (const page of pages) {
    if (!page?.free) continue;
    for (const path of freeAssetPathsOf(page.free)) {
      const type = FREE_TYPES[extname(path).toLowerCase()];
      if (!type || path in urls) continue;
      const bytes = await readFile(join(folder, path)).catch(() => null);
      if (bytes && bytes.length <= MAX_BYTES) urls[path] = `data:${type};base64,${bytes.toString('base64')}`;
    }
  }

  return urls;
}

/** Replaces the placeholder `id` (an image some page uses, rows of `data` included) with the real file `name` (`bytes`): writes `assets/images/<id>.<ext>`, drops an older file of that id and records it in `assets/images.json`. */
export async function swapImage(folder, { id, name, bytes, pages, data: rows = {} }) {
  if (!imagesOf(pages, {}, rows).some((image) => image.id === id))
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
