import { readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { isAssetId } from '../src/app/studio-image.ts';
import { dataReadsOf, dataSetsOfClass } from './data-loops.mjs';
import { splitBodiesOf } from './page-bodies.mjs';
import { jsonTextOf, writeProduct } from './product-write.mjs';
import { refusalOf } from './refusal.mjs';

export const DATA_DIR = 'data';

export const ENTRIES_DIR = `${DATA_DIR}/entries`;

const SET_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

const FIELD_NAME = /^[A-Za-z][A-Za-z0-9]*$/u;

/** The most rows one data set may hold. */
export const MAX_ROWS = 100;

const isText = (value) => typeof value === 'string' && value.trim() !== '';

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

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

const fieldsOf = (fields, where = '"fields"') => {
  if (!isRecord(fields)) throw new Error(`${where} braucht ein Objekt { "<Feld>": "<Bezeichnung>" }`);
  for (const [key, label] of Object.entries(fields)) {
    if (!FIELD_NAME.test(key)) throw new Error(`"${key}" ist kein Feldname (a-z, A-Z, 0-9)`);
    if (!isText(label)) throw new Error(`Feld "${key}" braucht eine Bezeichnung`);
  }

  return Object.fromEntries(Object.entries(fields).map(([key, label]) => [key, label.trim()]));
};

const imagesOf = (images, fields) => {
  if (!Array.isArray(images)) throw new Error('"images" braucht eine Liste der Bildfelder');
  for (const key of images) {
    if (typeof key !== 'string' || !(key in fields)) throw new Error(`Bildfeld "${key}" fehlt in "fields"`);
  }

  return [...new Set(images)];
};

/** Checks `kind`, the content of `data/entries/<id>.json`: `{ fields: { <name>: <label> }, images?: [<name>], entries: { <entry id>: { <name>: <text> } } }`. A field `id` holds the id of each entry by itself. */
const kindOf = (kind, id) => {
  if (!SET_ID.test(id)) throw new Error(`"${id}" ist keine id für Einträge`);
  const fields = fieldsOf(kind?.fields);
  const images = imagesOf(kind.images ?? [], fields);
  if (!isRecord(kind.entries)) throw new Error('"entries" braucht ein Objekt { "<Eintrag>": { "<Feld>": "<Text>" } }');
  const entries = Object.fromEntries(
    Object.entries(kind.entries).map(([key, entry]) => {
      if (!SET_ID.test(key)) throw new Error(`"${key}" ist keine id für einen Eintrag (a-z, 0-9, -)`);
      const [row] = rowsOf([entry], fields, `Eintrag "${key}"`, images);

      return [key, 'id' in fields ? { ...row, id: key } : row];
    }),
  );

  return { fields, images, entries };
};

/** Parses the list `data/<id>.json` without its entries: with `entries` the rows hold only the entry's `id` and the list's own fields. */
export function dataListOf(text, id) {
  if (!SET_ID.test(id)) throw new Error(`"${id}" ist keine Datensatz-id`);
  const data = JSON.parse(text);
  if (!isText(data?.name)) throw new Error('"name" fehlt');
  const { entries } = data;
  if (entries !== undefined && !(typeof entries === 'string' && SET_ID.test(entries))) {
    throw new Error(`"entries" braucht die id einer Datei in ${ENTRIES_DIR}/`);
  }
  const fields = fieldsOf(data.fields ?? (entries ? {} : undefined));
  if (!entries && !Object.keys(fields).length) throw new Error('"fields" braucht mindestens ein Feld');
  if (entries && 'id' in fields) throw new Error('"id" nennt den Eintrag und ist kein eigenes Feld der Liste');
  if (data.source !== undefined && typeof data.source !== 'string') throw new Error('"source" braucht Text');
  const images = imagesOf(data.images ?? [], fields);

  return {
    id,
    name: data.name.trim(),
    source: data.source?.trim() ?? '',
    ...(entries ? { entries } : {}),
    fields,
    images,
    rows: rowsOf(data.rows, entries ? { id: 'Eintrag', ...fields } : fields, 'rows', images),
  };
}

const ENTRY_ID_LABEL = 'Kennung';

const filledListOf = (list, kinds) => {
  if (!list.entries) return list;
  const file = `${ENTRIES_DIR}/${list.entries}.json`;
  if (!Object.hasOwn(kinds, list.entries)) throw new Error(`${file} fehlt`);
  const kind = kinds[list.entries];
  for (const key of Object.keys(list.fields)) {
    if (key in kind.fields) throw new Error(`Feld "${key}" steht schon am Eintrag in ${file}`);
  }

  return {
    ...list,
    fields: { id: ENTRY_ID_LABEL, ...kind.fields, ...list.fields },
    images: [...kind.images, ...list.images],
    rows: list.rows.map(({ id: entry, ...own }, index) => {
      if (!Object.hasOwn(kind.entries, entry)) {
        throw new Error(`rows: Zeile ${index + 1} nennt den Eintrag "${entry}", ${file} hat ihn nicht`);
      }

      return { ...kind.entries[entry], id: entry, ...own };
    }),
  };
};

/** Parses `data/<id>.json`, a data set of dummy server data: `{ name, source?, entries?: <id in data/entries>, fields: { <name>: <label> }, images?: [<name>], rows: [{ id?: <entry id>, <name>: <text> }] }`, its rows filled from the entries in `kinds`; a field listed in `images` holds each row's image id. */
export const dataSetOf = (text, id, kinds = {}) => filledListOf(dataListOf(text, id), kinds);

const mergedKind = (standing, own) => ({
  fields: { ...standing?.fields, ...own.fields },
  images: [...new Set([...(standing?.images ?? []), ...(own.images ?? [])])],
  entries: Object.fromEntries(
    [...new Set([...Object.keys(standing?.entries ?? {}), ...Object.keys(own.entries ?? {})])].map((id) => [
      id,
      { ...standing?.entries[id], ...own.entries?.[id] },
    ]),
  ),
});

export const mergedKindsOf = (standing, own) => ({
  ...standing,
  ...Object.fromEntries(
    Object.entries(own).map(([id, kind]) => {
      if (!isRecord(kind)) throw new Error(`"entries": "${id}" braucht ein Objekt`);
      try {
        return [id, kindOf(mergedKind(standing[id], kind), id)];
      } catch (error) {
        throw new Error(`"entries": "${id}": ${error.message}`, { cause: error });
      }
    }),
  ),
});

/** What a page round variant brings along, from its `data/<id>.json` (`{ "entries"?: { "<id>": <entries> }, "sets"?: { "<id>": <data set> } }`): its `sets` and `entries` as written, and `dataSets`, those it shows other than the product (`kinds`, and `lists` by id): its own and the product's lists of the entries it changes. Empty without the file (`text` null). Throws when one is no data set. */
export const roundDataOf = (text, { kinds = {}, lists = {} } = {}) => {
  if (text === null) return { sets: {}, entries: {}, dataSets: [] };
  const data = JSON.parse(text);
  const entries = data?.entries ?? {};
  const sets = data?.sets ?? (data?.entries ? {} : undefined);
  if (!isRecord(sets)) throw new Error('braucht { "sets": { "<id>": <Datensatz> } }');
  if (!isRecord(entries)) throw new Error('"entries" braucht ein Objekt { "<id>": <Einträge> }');
  const known = mergedKindsOf(kinds, entries);
  const own = Object.entries(sets).map(([id, set]) => {
    try {
      return dataSetOf(JSON.stringify(set), id, known);
    } catch (error) {
      throw new Error(`"${id}": ${error.message}`, { cause: error });
    }
  });
  const changed = Object.values(lists).filter(
    (list) => list.entries && Object.hasOwn(entries, list.entries) && !Object.hasOwn(sets, list.id),
  );

  return { sets, entries, dataSets: [...own, ...changed.map((list) => filledListOf(list, known))] };
};

const jsonFilesIn = async (folder, dir, { next = {}, remove = [] } = {}) => {
  const isGone = (path) => remove.some((one) => path === one || path.startsWith(`${one}/`));
  const stored = (await readdir(join(folder, dir)).catch(() => []))
    .map((name) => `${dir}/${name}`)
    .filter((path) => !isGone(path));
  const written = Object.keys(next).filter((path) => dirname(path) === dir);

  return Promise.all(
    [...new Set([...stored, ...written])]
      .filter((path) => path.endsWith('.json'))
      .sort()
      .map(async (path) => ({
        path,
        id: basename(path, '.json'),
        text: async () => (path in next ? String(next[path]) : readFile(join(folder, path), 'utf8')),
      })),
  );
};

const readEach = async (files, errors, parse) => {
  const read = {};
  for (const { path, id, text } of files) {
    try {
      read[id] = parse(await text(), id);
    } catch (error) {
      errors.push(`${path} ist ungültig: ${error.message}`);
    }
  }

  return read;
};

/** The entries under `data/entries/` by the id of their file, after the change `{ next, remove }` when one is given. */
export const readKinds = async (folder, errors = [], change) =>
  readEach(await jsonFilesIn(folder, ENTRIES_DIR, change), errors, (text, id) => kindOf(JSON.parse(text), id));

/** What a round stands on, for `roundDataOf`: the `kinds` and `lists` of the product `folder`. */
export const readRoundBase = async (folder, errors) => {
  const kinds = await readKinds(folder, errors);
  const files = await jsonFilesIn(folder, DATA_DIR);
  const lists = {};
  const readable = new Set();
  const dataSets = await readEach(files, errors ?? [], (text, id) => {
    readable.add(id);
    const list = dataListOf(text, id);
    lists[id] = list;

    return errors ? filledListOf(list, kinds) : list;
  });

  return { kinds, lists, readable, ids: files.map(({ id }) => id), dataSets };
};

export const rowsAfterPick = ({ kinds, lists }, next, ids) => {
  const changedKinds = { ...kinds };
  for (const [path, text] of Object.entries(next)) {
    if (dirname(path) !== ENTRIES_DIR) continue;
    const id = basename(path, '.json');
    changedKinds[id] = kindOf(JSON.parse(text), id);
  }
  const changedLists = Object.values(lists).filter(
    ({ entries }) => entries && Object.hasOwn(next, `${ENTRIES_DIR}/${entries}.json`),
  );
  const projected = [
    ...changedLists.filter(({ id }) => !ids.includes(id)).map((list) => filledListOf(list, changedKinds)),
    ...ids.map((id) => dataSetOf(next[`${DATA_DIR}/${id}.json`], id, changedKinds)),
  ];

  return dataRowsOf(projected);
};

/** Every valid data set under `data/`, by id, its rows filled from their entries; an unreadable file is reported in `errors` and left out. With a change `{ next, remove }` those after it. */
export async function readDataSets(folder, errors = [], change) {
  const kinds = await readKinds(folder, errors, change);

  return readEach(await jsonFilesIn(folder, DATA_DIR, change), errors, (text, id) => dataSetOf(text, id, kinds));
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

/** The index in `rows`, the rows as they are now, of the row the person saw as `shown[at]`; -1 when it is not there any more. */
const standingIndexOf = (rows, shown, at, { entries }) => {
  const seen = shown[at];
  const isSeen = (row) => Object.entries(seen).every(([key, text]) => row[key] === text);
  const isNamed = (row) => Boolean(seen.id) && row.id === seen.id;
  if (rows[at] && isSeen(rows[at])) return at;

  for (const isSame of [isSeen, isNamed]) {
    const [before, now] = [shown, rows].map((all) => [...all.keys()].filter((index) => isSame(all[index])));
    if (now.length && now.length === before.length) return now[before.indexOf(at)];
  }
  const isOther = (row) => shown.some((one) => Object.entries(one).every(([key, text]) => row[key] === text));
  if (!entries && rows.length === shown.length && !isOther(rows[at])) return at;

  return rows.findLastIndex(isSeen);
};

const recordOfList = ({ name, source, entries, fields, images, rows }) => ({
  name,
  ...(source ? { source } : {}),
  ...(entries ? { entries } : {}),
  ...(entries && !Object.keys(fields).length ? {} : { fields }),
  ...(images.length ? { images } : {}),
  rows,
});

export const recordOfKind = ({ fields, images, entries }) => ({
  fields,
  ...(images.length ? { images } : {}),
  entries: Object.fromEntries(
    Object.entries(entries).map(([id, entry]) => [
      id,
      Object.fromEntries(Object.entries(entry).filter(([key]) => key !== 'id')),
    ]),
  ),
});

const freeEntryIdOf = (list, entries) => {
  let count = 1;
  while (Object.hasOwn(entries, `${list.entries}-${count}`)) count++;

  return `${list.entries}-${count}`;
};

const pickedOf = (row, fields) => Object.fromEntries(Object.keys(fields).map((key) => [key, row[key]]));

/** The list and its entries with `row` at `index`, or without that row when `row` is undefined: a field of the entry changes at the entry, a field of the list in its row. */
const editedListOf = (list, kind, { index, row }) => {
  if (!row) return { list: { ...list, rows: list.rows.toSpliced(index, 1) }, kind };
  const id = list.rows[index]?.id ?? freeEntryIdOf(list, kind.entries);
  if (list.rows[index] && row.id !== id) {
    throw new Error(`Die id "${id}" steht fest: über sie finden die Listen den Eintrag`);
  }

  return {
    list: { ...list, rows: list.rows.toSpliced(index, 1, { id, ...pickedOf(row, list.fields) }) },
    kind: { ...kind, entries: { ...kind.entries, [id]: { ...kind.entries[id], ...pickedOf(row, kind.fields) } } },
  };
};

/** Writes one edit of data set `id` into its rows as they are now: `fields` go into the row the person saw as `shown[at]`, or into a new last row when `at` is null; `fields` null removes the row. A changed field of an entry shows in every list of that entry. */
export async function writeDataRow(folder, { id, shown, at, fields }) {
  if (!SET_ID.test(id)) throw new Error(`"${id}" ist keine Datensatz-id`);
  const file = join(DATA_DIR, `${id}.json`);
  const list = dataListOf(await readFile(join(folder, file), 'utf8'), id);
  const kinds = list.entries ? await readKinds(folder) : {};
  const set = filledListOf(list, kinds);
  const index = at === null ? set.rows.length : standingIndexOf(set.rows, shown, at, list);
  if (index < 0) {
    throw refusalOf(
      `Deine Änderung in „${list.name}“ ist nicht gespeichert: Die Zeile wurde inzwischen geändert oder entfernt.`,
    );
  }
  if (at === null && set.rows.length >= MAX_ROWS) {
    throw refusalOf(`In „${list.name}“ passen höchstens ${MAX_ROWS} Zeilen.`);
  }
  const changed = fields ? [{ ...set.rows[index], ...fields }] : [];
  const rows = rowsOf(set.rows.toSpliced(index, 1, ...changed), set.fields, 'rows', set.images);
  if (!list.entries) {
    await writeProduct(folder, { next: { [file]: jsonTextOf(recordOfList({ ...list, rows })) } });

    return;
  }
  const edited = editedListOf(list, kinds[list.entries], { index, row: fields ? rows[index] : undefined });
  await writeProduct(folder, {
    next: {
      [file]: jsonTextOf(recordOfList(edited.list)),
      [join(ENTRIES_DIR, `${list.entries}.json`)]: jsonTextOf(recordOfKind(edited.kind)),
    },
  });
}
