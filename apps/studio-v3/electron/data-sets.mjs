import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeAtomic } from './atomic-write.mjs';
import { freeDataUsesOf, freeTreeOf } from '../src/app/free-section.ts';
import { isAssetId } from '../src/app/studio-image.ts';
import { freePageTreeOf } from './page.mjs';
import { splitBodiesOf } from './parts.mjs';

export const DATA_DIR = 'data';

const SET_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

const FIELD_NAME = /^[A-Za-z][A-Za-z0-9]*$/u;

/** The most rows one data set may hold. */
export const MAX_ROWS = 100;

const isText = (value) => typeof value === 'string' && value.trim() !== '';

const rowsOf = (rows, fields, where, images = []) => {
  if (!Array.isArray(rows)) throw new Error(`${where}: "rows" braucht eine Liste`);
  if (rows.length > MAX_ROWS) throw new Error(`${where}: höchstens ${MAX_ROWS} Zeilen`);

  return rows.map((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row))
      throw new Error(`${where}: Zeile ${index + 1} braucht ein Objekt`);
    for (const key of Object.keys(row)) {
      if (!(key in fields)) throw new Error(`${where}: Zeile ${index + 1} hat das unbekannte Feld "${key}"`);
    }

    return Object.fromEntries(
      Object.keys(fields).map((key) => {
        const value = row[key] ?? '';
        if (typeof value !== 'string' && typeof value !== 'number') {
          throw new Error(`${where}: Zeile ${index + 1}, Feld "${key}" braucht Text`);
        }

        const text = String(value);
        if (images.includes(key) && text.trim() !== '' && !isAssetId(text.trim())) {
          throw new Error(`${where}: Zeile ${index + 1}, Bildfeld "${key}" braucht eine Bild-id (a-z, 0-9, -)`);
        }

        return [key, text];
      }),
    );
  });
};

/** Parses `data/<id>.json`, a data set of dummy server data: `{ name, source?, fields: { <name>: <label> }, images?: [<name>], rows: [{ <name>: <text> }] }`; a field listed in `images` holds each row's image id. */
export function dataSetOf(text, id) {
  if (!SET_ID.test(id)) throw new Error(`"${id}" ist keine Datensatz-id`);
  const data = JSON.parse(text);
  if (!isText(data?.name)) throw new Error('"name" fehlt');
  const fields = data.fields;
  if (!fields || typeof fields !== 'object' || Array.isArray(fields) || !Object.keys(fields).length) {
    throw new Error('"fields" braucht ein Objekt { "<Feld>": "<Bezeichnung>" }');
  }
  for (const [key, label] of Object.entries(fields)) {
    if (!FIELD_NAME.test(key)) throw new Error(`"${key}" ist kein Feldname (a-z, A-Z, 0-9)`);
    if (!isText(label)) throw new Error(`Feld "${key}" braucht eine Bezeichnung`);
  }
  if (data.source !== undefined && typeof data.source !== 'string') throw new Error('"source" braucht Text');
  const images = data.images ?? [];
  if (!Array.isArray(images)) throw new Error('"images" braucht eine Liste der Bildfelder');
  for (const key of images) {
    if (typeof key !== 'string' || !(key in fields)) throw new Error(`Bildfeld "${key}" fehlt in "fields"`);
  }

  return {
    id,
    name: data.name.trim(),
    source: data.source?.trim() ?? '',
    fields: Object.fromEntries(Object.entries(fields).map(([key, label]) => [key, label.trim()])),
    images: [...new Set(images)],
    rows: rowsOf(data.rows, fields, 'rows', images),
  };
}

/** Every valid data set under `data/`, by id; an unreadable file is reported in `errors` and left out. */
export async function readDataSets(folder, errors = []) {
  const sets = {};
  for (const file of (await readdir(join(folder, DATA_DIR)).catch(() => [])).sort()) {
    if (!file.endsWith('.json')) continue;
    const id = file.slice(0, -'.json'.length);
    try {
      sets[id] = dataSetOf(await readFile(join(folder, DATA_DIR, file), 'utf8'), id);
    } catch (error) {
      errors.push(`${DATA_DIR}/${file} ist ungültig: ${error.message}`);
    }
  }

  return sets;
}

/** The data sets with their uses on the pages (each `{ id, name, page }`): every set under `data/` once, in id order, with `uses` per section. A section that repeats over a missing set or reads a field the set lacks is reported in `errors`. */
export function dataSetsOf(pages, sets, errors = []) {
  const uses = Object.fromEntries(Object.keys(sets).map((id) => [id, []]));
  for (const { id: pageId, name: pageName, page } of pages) {
    const where = `Seite "${pageName}"`;
    const bodies = !page?.free
      ? (page?.sections ?? []).map((section) => ({
          ...section,
          where: `Abschnitt "${section.id}"`,
          tree: () => freeTreeOf(section.html),
        }))
      : page.split
        ? splitBodiesOf(page, () => freePageTreeOf(page.free.html)).map((body) => ({ ...body, where }))
        : [{ id: pageId, name: '', where, tree: () => freePageTreeOf(page.free.html) }];
    for (const section of bodies) {
      let found;
      try {
        found = freeDataUsesOf(section.tree());
      } catch {
        continue;
      }
      for (const use of found) {
        if (!Object.hasOwn(sets, use.set)) {
          errors.push(`${section.where} wiederholt den Datensatz "${use.set}", es fehlt ${DATA_DIR}/${use.set}.json`);
          continue;
        }
        const set = sets[use.set];
        for (const field of use.fields) {
          if (!(field in set.fields)) {
            errors.push(`${section.where} liest das Feld "${field}", ${DATA_DIR}/${use.set}.json hat es nicht`);
          } else if (use.imageFields.includes(field) && !set.images.includes(field)) {
            errors.push(
              `${section.where} zeigt das Feld "${field}" als Bild, ${DATA_DIR}/${use.set}.json führt es nicht unter "images"`,
            );
          }
        }
        const at = uses[use.set].find((entry) => entry.pageId === pageId && entry.sectionId === section.id);
        if (!at) uses[use.set].push({ pageId, pageName, sectionId: section.id, section: section.name });
      }
    }
  }

  return Object.values(sets).map((set) => ({ ...set, uses: uses[set.id] }));
}

/** The rows of each data set by id, as the page renderer reads them. */
export const dataRowsOf = (sets) => Object.fromEntries(Object.values(sets).map((set) => [set.id, set.rows]));

/** Replaces the rows of data set `id` with `rows` (checked against its fields); name, source and fields stay. */
export async function writeDataRows(folder, { id, rows }) {
  if (!SET_ID.test(id)) throw new Error(`"${id}" ist keine Datensatz-id`);
  const path = join(folder, DATA_DIR, `${id}.json`);
  const set = dataSetOf(await readFile(path, 'utf8'), id);
  const next = rowsOf(rows, set.fields, 'rows', set.images);
  const record = {
    name: set.name,
    ...(set.source ? { source: set.source } : {}),
    fields: set.fields,
    ...(set.images.length ? { images: set.images } : {}),
    rows: next,
  };
  await writeAtomic(path, `${JSON.stringify(record, null, 2)}\n`);

  return next;
}
