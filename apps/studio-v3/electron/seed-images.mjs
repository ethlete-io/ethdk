import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR, dataSetOf } from './data-sets.mjs';
import { IMAGES_FILE, imageRecordOf } from './images.mjs';

export const DEFAULT_CACHE = join(homedir(), 'dev', 'studio-3-tests', 'test-assets');

const CHECKOUT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));

const MAX_BYTES = 8 * 1024 * 1024;

const TITLE_FIELD = 'titel';

const IMAGE_FIELDS = [
  { field: 'poster', label: 'Poster', width: 600, height: 900 },
  { field: 'cover', label: 'Cover', width: 1280, height: 720 },
];

const HERO_FIELD = { field: 'hero', label: 'Titelbild breit', width: 2100, height: 900 };

const HERO_SET = 'highlights';

const TRANSLITERATED = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss', ø: 'o', æ: 'ae', å: 'a' };

/** The image-id slug of a title: `Nordlicht über Tromsø` → `nordlicht-ueber-tromso`. */
export const slugOf = (title) =>
  title
    .toLowerCase()
    .replace(/[äöüßøæå]/gu, (char) => TRANSLITERATED[char])
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');

/** The picsum.photos address of the photo for `id` at `width`×`height`: the same id always gets the same photo (Unsplash license). */
export const photoUrlOf = (id, width, height) => `https://picsum.photos/seed/${id}/${width}/${height}.jpg`;

const fetchPhoto = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);

  return Buffer.from(await response.arrayBuffer());
};

const isJpeg = (bytes) => bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

const isInside = (child, parent) => {
  const path = relative(parent, child);

  return path === '' || (!path.startsWith('..') && !path.startsWith(sep) && path !== '..');
};

const cachedPhoto = async ({ cache, id, width, height, fetchImage }) => {
  const path = join(cache, `${id}-${width}x${height}.jpg`);
  if (existsSync(path)) return path;
  const bytes = await fetchImage(photoUrlOf(id, width, height));
  if (!isJpeg(bytes)) throw new Error(`${id}: die Quelle lieferte kein jpg`);
  if (bytes.length > MAX_BYTES) throw new Error(`${id}: das Foto ist größer als 8 MB`);
  await mkdir(cache, { recursive: true });
  await writeFile(path, bytes);

  return path;
};

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

/** Gives every title (field `titel`) in the data sets of each product (or `product`) of `project` a poster (2:3) and cover (16:9), the `highlights` set also a wide hero (21:9), as image fields with ids like `poster-<slug>`; fetches each photo once into `cache`, copies it to `assets/images/` and records it in `assets/images.json`. Keeps a row's existing image id and an image that already has a file. Refuses a project inside the SDK checkout. Resolves the image ids per product. */
export async function seedImages({ project, product = null, cache = DEFAULT_CACHE, fetchImage = fetchPhoto }) {
  const target = resolve(project);
  if (isInside(target, CHECKOUT))
    throw new Error(`${target} liegt im SDK-Checkout; seed-images schreibt nur in Testprojekte`);
  if (isInside(resolve(cache), target)) throw new Error('Der Cache gehört nicht in das Projekt');
  const root = join(target, '.ethlete', 'design');
  if (!existsSync(root)) throw new Error(`${target} hat kein .ethlete/design`);
  const ids = (await readdir(root, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, 'product.json')))
    .map((entry) => entry.name)
    .filter((id) => product === null || id === product);
  if (!ids.length) throw new Error(product ? `${target} hat kein Produkt "${product}"` : `${target} hat kein Produkt`);

  const seeded = {};
  for (const id of ids) {
    const folder = join(root, id);
    const wanted = new Map();
    for (const file of (await readdir(join(folder, DATA_DIR)).catch(() => [])).sort()) {
      if (!file.endsWith('.json')) continue;
      const setId = file.slice(0, -'.json'.length);
      const path = join(folder, DATA_DIR, file);
      const raw = JSON.parse(await readFile(path, 'utf8'));
      const set = dataSetOf(json(raw), setId);
      if (!(TITLE_FIELD in set.fields)) continue;
      const added = setId === HERO_SET ? [...IMAGE_FIELDS, HERO_FIELD] : IMAGE_FIELDS;
      const fields = { ...raw.fields };
      for (const { field, label } of added) fields[field] ??= label;
      const images = [...new Set([...(raw.images ?? []), ...added.map(({ field }) => field)])];
      const rows = raw.rows.map((row) => {
        const slug = slugOf(String(row[TITLE_FIELD] ?? ''));
        if (!slug) return row;
        const next = { ...row };
        for (const size of added) {
          next[size.field] = String(next[size.field] ?? '').trim() || `${size.field}-${slug}`;
          if (!wanted.has(next[size.field])) wanted.set(next[size.field], size);
        }

        return next;
      });
      const updated = { ...raw, fields, images, rows };
      dataSetOf(json(updated), setId);
      const text = json(updated);
      if (text !== (await readFile(path, 'utf8'))) await writeFile(path, text);
    }

    const recordPath = join(folder, IMAGES_FILE);
    const record = existsSync(recordPath) ? imageRecordOf(await readFile(recordPath, 'utf8')) : {};
    await mkdir(join(folder, 'assets', 'images'), { recursive: true });
    for (const [imageId, { width, height }] of wanted) {
      if (record[imageId] && existsSync(join(folder, 'assets', record[imageId].file))) continue;
      const photo = await cachedPhoto({ cache, id: imageId, width, height, fetchImage });
      const file = `images/${imageId}.jpg`;
      await copyFile(photo, join(folder, 'assets', file));
      record[imageId] = { file };
    }
    const recordText = json({ images: record });
    if (recordText !== (await readFile(recordPath, 'utf8').catch(() => null))) await writeFile(recordPath, recordText);
    seeded[id] = [...wanted.keys()];
  }

  return seeded;
}

const argOf = (args, name) => {
  const at = args.indexOf(name);

  return at === -1 ? null : (args[at + 1] ?? null);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const project = argOf(args, '--project');
  if (!project) {
    console.error('Aufruf: node apps/studio-v3/electron/seed-images.mjs --project <Ordner> [--product <id>]');
    process.exit(2);
  }
  seedImages({ project, product: argOf(args, '--product') }).then(
    (seeded) => {
      for (const [id, images] of Object.entries(seeded)) console.log(`${id}: ${images.length} Bilder`);
    },
    (error) => {
      console.error(error.message);
      process.exit(1);
    },
  );
}
