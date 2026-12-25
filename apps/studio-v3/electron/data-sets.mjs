import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isAssetId } from '../src/app/studio-image.ts';
import { dataReadsOf, dataSetsOfClass } from './data-loops.mjs';
import { splitBodiesOf } from './page-bodies.mjs';
import { jsonTextOf, writeProduct } from './product-write.mjs';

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

/** The data sets a page round variant brings along, from its `data/<id>.json` (`{ "sets": { "<id>": <data set> } }`): as written; none without the file (`text` null). Throws when one is no data set. */
export const roundSetsOf = (text) => {
  if (text === null) return {};
  const sets = JSON.parse(text)?.sets;
  if (!sets || typeof sets !== 'object' || Array.isArray(sets)) {
    throw new Error('braucht { "sets": { "<id>": <Datensatz> } }');
  }
  for (const [id, set] of Object.entries(sets)) {
    try {
      dataSetOf(JSON.stringify(set), id);
    } catch (error) {
      throw new Error(`"${id}": ${error.message}`, { cause: error });
    }
  }

  return sets;
};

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

const holdsAssetIds = (rows, field) => {
  const values = rows.map((row) => String(row[field] ?? '').trim()).filter(Boolean);

  return values.length > 0 && values.every(isAssetId);
};

/** What a loop of `dataReadsOf` reads that its set lacks, one text per field. */
const lackingOf = ({ set: id, fields, imageFields, isRows }, { fields: known, images, rows = [] }) =>
  fields.flatMap((field) => {
    if (!Object.hasOwn(known, field))
      return isRows ? [`liest das Feld "${field}", ${DATA_DIR}/${id}.json hat es nicht`] : [];

    return imageFields.includes(field) && !images.includes(field) && !holdsAssetIds(rows, field)
      ? [`zeigt das Feld "${field}" als Bild, ${DATA_DIR}/${id}.json führt es nicht unter "images"`]
      : [];
  });

/** What the template `html` reads that the data sets `sets` (a list) lack, one text per field. */
export const lackingFieldsOf = (html, sets) => {
  const byId = new Map(sets.map((set) => [set.id, set]));

  return [...new Set(dataReadsOf(html, [...byId.keys()]).loops.flatMap((loop) => lackingOf(loop, byId.get(loop.set))))];
};

/** The data sets with their uses on the pages (each `{ id, name, page, classes }`): every set under `data/` once, in id order, with `uses` per section, and for the page alone when only a class of `classes` reads it. A page that reads a field its set lacks is reported in `errors`. */
export function dataSetsOf(pages, sets, errors = []) {
  const uses = Object.fromEntries(Object.keys(sets).map((id) => [id, []]));
  for (const { id: pageId, name: pageName, page, classes = [] } of pages) {
    const where = `Seite "${pageName}"`;
    if (!page?.free) continue;
    const sections = page.split ? splitBodiesOf(page) : [{ id: pageId, name: '' }];
    const addUse = (id, section) => {
      if (uses[id].some((entry) => entry.pageId === pageId && entry.sectionId === section.id)) return;
      uses[id].push({ pageId, pageName, sectionId: section.id, section: section.name });
    };
    const { loops, reads } = dataReadsOf(page.free.html, Object.keys(sets));
    for (const section of sections) {
      for (const use of loops.filter(({ sectionId }) => !page.split || sectionId === section.id)) {
        const file = page.split ? `elements/${section.id}/${section.id}.html` : `pages/${pageId}/page.html`;
        errors.push(...lackingOf(use, sets[use.set]).map((text) => `${where}, ${file}: ${text}`));
      }
      for (const { set, sectionId } of reads) if (!page.split || sectionId === section.id) addUse(set, section);
    }
    for (const id of classes.flatMap(dataSetsOfClass)) {
      if (Object.hasOwn(uses, id) && !uses[id].some((entry) => entry.pageId === pageId))
        addUse(id, { id: '', name: '' });
    }
  }

  return Object.values(sets).map((set) => ({ ...set, uses: uses[set.id] }));
}

/** The rows of each data set by id, as the page renderer reads them. */
export const dataRowsOf = (sets) => Object.fromEntries(Object.values(sets).map((set) => [set.id, set.rows]));

/** Replaces the rows of data set `id` with `rows` (checked against its fields); name, source and fields stay. */
export async function writeDataRows(folder, { id, rows }) {
  if (!SET_ID.test(id)) throw new Error(`"${id}" ist keine Datensatz-id`);
  const file = join(DATA_DIR, `${id}.json`);
  const set = dataSetOf(await readFile(join(folder, file), 'utf8'), id);
  const next = rowsOf(rows, set.fields, 'rows', set.images);
  const record = {
    name: set.name,
    ...(set.source ? { source: set.source } : {}),
    fields: set.fields,
    ...(set.images.length ? { images: set.images } : {}),
    rows: next,
  };
  await writeProduct(folder, { next: { [file]: jsonTextOf(record) } });

  return next;
}
