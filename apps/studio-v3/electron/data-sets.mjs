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

/** Runs `read` with a list for its errors and throws them together, one per line. */
const strictly = (read) => {
  const errors = [];
  const value = read(errors);
  if (errors.length) throw new Error(errors.join('\n'));

  return value;
};

/** `fields` with the undeclared ones that `rows` hold, each under its own name. */
const heldFieldsOf = (fields, rows) => {
  const held = rows.filter(isRecord).flatMap((row) => Object.keys(row));
  const undeclared = held.filter((key) => FIELD_NAME.test(key) && !Object.hasOwn(fields, key));

  return { ...fields, ...Object.fromEntries(undeclared.map((key) => [key, key])) };
};

/** Whether the rows of a list without entries name themselves by an `id` that is no field of it. */
const isRowNamed = (rows, fields) =>
  !Object.hasOwn(fields, 'id') && rows.some((row) => isRecord(row) && Object.hasOwn(row, 'id'));

const withRowName = (fields) => ({ id: '', ...fields });

/** The rows with a text for each of the `held` fields, or with `isSparse` for those each row names and its `id`; what cannot be read is named in `errors`, and the value `before` it stays. */
const rowsOf = (rows, fields, { where = 'rows', images = [], errors, held = fields, before, isSparse = false }) => {
  if (!Array.isArray(rows)) {
    errors.push(`${where}: "rows" braucht eine Liste`);

    return [];
  }
  if (rows.length > MAX_ROWS) errors.push(`${where}: höchstens ${MAX_ROWS} Zeilen`);

  return rows.slice(0, MAX_ROWS).flatMap((written, index) => {
    const at = `${where}: Zeile ${index + 1}`;
    if (!isRecord(written)) errors.push(`${at} braucht ein Objekt`);
    const row = isRecord(written) ? written : before;
    if (!row) return [];
    for (const key of Object.keys(row)) {
      if (!Object.hasOwn(fields, key)) errors.push(`${at} hat das unbekannte Feld "${key}"`);
    }
    const textOf = (key) => {
      const value = row[key] ?? '';
      const text = String(value);
      if (typeof value !== 'string' && typeof value !== 'number') errors.push(`${at}, Feld "${key}" braucht Text`);
      else if (images.includes(key) && text.trim() !== '' && !isAssetId(text.trim()))
        errors.push(`${at}, Bildfeld "${key}" braucht eine Bild-id (a-z, 0-9, -)`);
      else return text;

      return before?.[key] ?? '';
    };

    const keys = Object.keys(held).filter((key) => !isSparse || key === 'id' || Object.hasOwn(row, key));

    return [Object.fromEntries(keys.map((key) => [key, textOf(key)]))];
  });
};

const fieldsOf = (fields, errors) => {
  if (!isRecord(fields)) {
    errors.push('"fields" braucht ein Objekt { "<Feld>": "<Bezeichnung>" }');

    return {};
  }

  return Object.fromEntries(
    Object.entries(fields).flatMap(([key, label]) => {
      if (!isText(label)) errors.push(`Feld "${key}" braucht eine Bezeichnung`);
      if (FIELD_NAME.test(key)) return [[key, isText(label) ? label.trim() : key]];
      errors.push(`"${key}" ist kein Feldname (a-z, A-Z, 0-9)`);

      return [];
    }),
  );
};

const missingImageOf = (key) => `Bildfeld "${key}" fehlt in "fields"`;

const imagesOf = (images, errors) => {
  if (Array.isArray(images)) return [...new Set(images)];
  errors.push('"images" braucht eine Liste der Bildfelder');

  return [];
};

/** The `images` that are one of the `held` fields; one the file does not declare in `fields` is named in `errors`. */
const heldImagesOf = (images, { fields, held, errors }) =>
  images.filter((key) => {
    if (!Object.hasOwn(fields, key)) errors.push(missingImageOf(key));

    return Object.hasOwn(held, key);
  });

const NO_KIND = { fields: {}, images: [], entries: {} };

/** Reads `kind`, the content of `data/entries/<id>.json`: `{ fields: { <name>: <label> }, images?: [<name>], entries: { <entry id>: { <name>: <text> } } }`, or with `standing` what a round changes of it. A field `id` holds the id of each entry by itself. */
const kindOf = (kind, id, errors, standing) => {
  if (!SET_ID.test(id)) {
    errors.push(`"${id}" ist keine id für Einträge`);

    return null;
  }
  const before = standing ?? NO_KIND;
  const absent = standing ? {} : undefined;
  const fields = { ...before.fields, ...fieldsOf(kind?.fields ?? absent, errors) };
  const isListed = isRecord(kind?.entries ?? absent);
  if (!isListed) errors.push('"entries" braucht ein Objekt { "<Eintrag>": { "<Feld>": "<Text>" } }');
  const written = (isListed && kind.entries) || {};
  const held = heldFieldsOf(fields, Object.values(written));
  const named = [...new Set([...before.images, ...imagesOf(kind?.images ?? [], errors)])];
  const images = heldImagesOf(named, { fields, held, errors });
  const entries = Object.fromEntries(
    [...new Set([...Object.keys(before.entries), ...Object.keys(written)])].flatMap((key) => {
      if (!SET_ID.test(key)) {
        errors.push(`"${key}" ist keine id für einen Eintrag (a-z, 0-9, -)`);

        return [];
      }
      const [stood, own] = [before.entries[key], written[key] ?? {}];
      const [row] = rowsOf([isRecord(own) ? { ...stood, ...own } : own], fields, {
        where: `Eintrag "${key}"`,
        images,
        errors,
        held,
        before: stood,
      });

      return row ? [[key, 'id' in held ? { ...row, id: key } : row]] : [];
    }),
  );

  return { fields: held, images, entries };
};

/** Reads the list `data` of `data/<id>.json` without its entries; null when nothing of it can be read. */
const listOf = (data, id, errors) => {
  if (!SET_ID.test(id)) {
    errors.push(`"${id}" ist keine Datensatz-id`);

    return null;
  }
  if (!isText(data?.name)) errors.push('"name" fehlt');
  const entries = typeof data?.entries === 'string' && SET_ID.test(data.entries) ? data.entries : null;
  if (data?.entries !== undefined && !entries) {
    errors.push(`"entries" braucht die id einer Datei in ${ENTRIES_DIR}/`);
  }
  if (data?.source !== undefined && typeof data.source !== 'string') errors.push('"source" braucht Text');
  const declared = fieldsOf(data?.fields ?? (data?.entries ? {} : undefined), errors);
  if (entries) delete declared.id;
  const written = Array.isArray(data?.rows) ? data.rows : [];
  const held = heldFieldsOf(declared, written);
  const named = imagesOf(data?.images ?? [], errors);
  const images = entries ? named : heldImagesOf(named, { fields: declared, held, errors });
  const isNamed = !entries && isRowNamed(written, declared);
  const rowFields = entries
    ? { id: 'Eintrag', ...declared, ...Object.fromEntries(images.map((key) => [key, key])) }
    : isNamed
      ? withRowName(declared)
      : declared;
  const rows = rowsOf(data?.rows, rowFields, {
    images,
    errors,
    held: entries || isNamed ? withRowName(held) : held,
    isSparse: !!entries,
  });
  if (entries || isNamed) delete held.id;
  if (!entries && !Object.keys(held).length) {
    errors.push('"fields" braucht mindestens ein Feld');

    return null;
  }

  return {
    id,
    name: isText(data.name) ? data.name.trim() : id,
    source: typeof data.source === 'string' ? data.source.trim() : '',
    ...(entries ? { entries } : {}),
    fields: held,
    images,
    rows,
  };
};

/** Parses the list `data/<id>.json` without its entries: with `entries` the rows hold only the entry's `id` and the list's own fields. */
export const dataListOf = (text, id) => strictly((errors) => listOf(JSON.parse(text), id, errors));

const ENTRY_ID_LABEL = 'Kennung';

/** The list with entries without what it only repeats of its entry; a value that differs from the entry stays the row's own, also an empty one. */
const ownListOf = (list, kinds, errors) => {
  const { entries: kindId, ...plain } = list;
  const file = `${ENTRIES_DIR}/${kindId}.json`;
  const kind = Object.hasOwn(kinds, kindId) ? kinds[kindId] : null;
  if (!kind) errors.push(`${file} fehlt`);
  const rows = list.rows.flatMap((row, index) => {
    if (!kind) return [row];
    const entry = Object.hasOwn(kind.entries, row.id) ? kind.entries[row.id] : null;
    if (!entry) errors.push(`rows: Zeile ${index + 1} nennt den Eintrag "${row.id}", ${file} hat ihn nicht`);
    const isOwn = ([key, text]) => key === 'id' || entry[key] !== text;

    return entry ? [Object.fromEntries(Object.entries(row).filter(isOwn))] : [];
  });
  const isOfEntry = (key) => !!kind && Object.hasOwn(kind.fields, key);
  const fields = Object.fromEntries(
    Object.entries(list.fields).filter(([key]) => !isOfEntry(key) || rows.some((row) => Object.hasOwn(row, key))),
  );
  const ownCellsOf = (row) => {
    const keys = Object.keys(fields).filter((key) => !isOfEntry(key) || Object.hasOwn(row, key));

    return { id: row.id, ...Object.fromEntries(keys.map((key) => [key, row[key] ?? ''])) };
  };
  const images = list.images.filter((key) => {
    const isKnown = isOfEntry(key) || Object.hasOwn(fields, key);
    if (kind && !isKnown) errors.push(missingImageOf(key));

    return isKnown && !kind?.images.includes(key);
  });

  return kind
    ? { ...list, fields, images, rows: rows.map(ownCellsOf) }
    : { ...plain, fields: { id: ENTRY_ID_LABEL, ...fields }, images, rows: rows.map(ownCellsOf) };
};

const filledListOf = (list, kinds, errors) => {
  if (!list?.entries) return list;
  const own = ownListOf(list, kinds, errors);
  if (!own.entries) return own;
  const kind = kinds[own.entries];

  return {
    ...own,
    fields: { id: ENTRY_ID_LABEL, ...kind.fields, ...own.fields },
    images: [...kind.images, ...own.images],
    rows: own.rows.map((row) => ({ ...kind.entries[row.id], ...row })),
  };
};

/** Parses `data/<id>.json`, a data set of dummy server data: `{ name, source?, entries?: <id in data/entries>, fields: { <name>: <label> }, images?: [<name>], rows: [{ id?: <entry id>, <name>: <text> }] }`, its rows filled from the entries in `kinds`; a field listed in `images` holds each row's image id. */
export const dataSetOf = (text, id, kinds = {}) =>
  strictly((errors) => filledListOf(listOf(JSON.parse(text), id, errors), kinds, errors));

/** What a page round variant brings along, from its `data/<id>.json` (`{ "entries"?: { "<id>": <entries> }, "sets"?: { "<id>": <data set> } }`): its `sets` and `entries` as a pick writes them, and `dataSets`, those it shows other than the product (`kinds`, and `lists` by id): its own and the product's lists of the entries it changes. What cannot be read is left out and named in `errors`. Empty without the file (`text` null). */
export const roundDataOf = (text, { kinds = {}, lists = {} } = {}) => {
  const errors = [];
  const partOf = (where, read) => {
    const own = [];
    const value = read(own);
    errors.push(...own.map((line) => `${where}: ${line}`));

    return value;
  };
  let data = { sets: {} };
  try {
    if (text !== null) data = JSON.parse(text);
  } catch (error) {
    errors.push(error.message);
  }
  if (!isRecord(data?.sets ?? data?.entries)) errors.push('braucht { "sets": { "<id>": <Datensatz> } }');
  if (!isRecord(data?.entries ?? {})) errors.push('"entries" braucht ein Objekt { "<id>": <Einträge> }');
  const known = { ...kinds };
  const entries = {};
  for (const [id, kind] of Object.entries(isRecord(data?.entries) ? data.entries : {})) {
    if (!isRecord(kind)) errors.push(`"entries": "${id}" braucht ein Objekt`);
    else {
      const read = partOf(`"entries": "${id}"`, (own) => kindOf(kind, id, own, kinds[id] ?? NO_KIND));
      if (!read) continue;
      known[id] = read;
      const isWritten = ([entry]) => isRecord(kind.entries) && Object.hasOwn(kind.entries, entry);
      entries[id] = { ...read, entries: Object.fromEntries(Object.entries(read.entries).filter(isWritten)) };
    }
  }
  const sets = {};
  const dataSets = Object.entries(isRecord(data?.sets) ? data.sets : {}).flatMap(([id, set]) =>
    partOf(`"${id}"`, (own) => {
      const written = listOf(set, id, own);
      if (!written) return [];
      const list = written.entries ? ownListOf(written, known, own) : written;
      sets[id] = recordOfList(list);

      return [filledListOf(list, known, own)];
    }),
  );
  const changed = Object.values(lists).filter(
    (list) => list.entries && Object.hasOwn(entries, list.entries) && !Object.hasOwn(sets, list.id),
  );

  return { sets, entries, dataSets: [...dataSets, ...changed.map((list) => filledListOf(list, known, []))], errors };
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
      errors.push(...error.message.split('\n').map((line) => `${path} ist ungültig: ${line}`));
    }
  }

  return read;
};

/** The entries under `data/entries/` by the id of their file, after the change `{ next, remove }` when one is given. */
export const readKinds = async (folder, errors = [], change) =>
  readEach(await jsonFilesIn(folder, ENTRIES_DIR, change), errors, (text, id) =>
    strictly((found) => kindOf(JSON.parse(text), id, found)),
  );

const cellsOf = (list) => JSON.stringify(list, (_key, value) => (value === '' ? undefined : value));

/** What a round stands on, for `roundDataOf`: the `kinds` and `lists` of the product `folder`, and `repeating`, the ids of the lists whose file repeats something of their entry. */
export const readRoundBase = async (folder, errors) => {
  const kinds = await readKinds(folder, errors);
  const files = await jsonFilesIn(folder, DATA_DIR);
  const lists = {};
  const readable = new Set();
  const repeating = new Set();
  const dataSets = await readEach(files, errors ?? [], (text, id) => {
    readable.add(id);
    const list = dataListOf(text, id);
    lists[id] = list;
    // `filledListOf` reports what `ownListOf` cannot read.
    if (Object.hasOwn(kinds, list.entries ?? '')) lists[id] = ownListOf(list, kinds, []);
    if (cellsOf(lists[id]) !== cellsOf(list)) repeating.add(id);

    return errors ? strictly((found) => filledListOf(list, kinds, found)) : list;
  });

  return { kinds, lists, readable, repeating, ids: files.map(({ id }) => id), dataSets };
};

export const rowsAfterPick = ({ kinds, lists }, next, ids) => {
  const changedKinds = { ...kinds };
  for (const [path, text] of Object.entries(next)) {
    if (dirname(path) !== ENTRIES_DIR) continue;
    const id = basename(path, '.json');
    changedKinds[id] = strictly((errors) => kindOf(JSON.parse(text), id, errors));
  }
  const changedLists = Object.values(lists).filter(
    ({ entries }) => entries && Object.hasOwn(next, `${ENTRIES_DIR}/${entries}.json`),
  );
  const projected = [
    ...changedLists.filter(({ id }) => !ids.includes(id)).map((list) => filledListOf(list, changedKinds, [])),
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
    if (!Object.hasOwn(known, field) && !rows.some((row) => Object.hasOwn(row, field)))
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

export const recordOfList = ({ name, source, entries, fields, images, rows }) => ({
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

const freeIdOf = (prefix, isTaken) => {
  let count = 1;
  while (isTaken(`${prefix}-${count}`)) count++;

  return `${prefix}-${count}`;
};

const pickedOf = (row, keys) => Object.fromEntries(keys.map((key) => [key, row[key]]));

/** The list and its entries with `row` at `index`, or without that row when `row` is undefined: a field of the entry changes at the entry, a field of the list in its row. */
const editedListOf = (list, kind, { index, row }) => {
  if (!row) return { list: { ...list, rows: list.rows.toSpliced(index, 1) }, kind };
  const id = list.rows[index]?.id ?? freeIdOf(list.entries, (one) => Object.hasOwn(kind.entries, one));
  if (list.rows[index] && row.id !== id) {
    throw new Error(`Die id "${id}" steht fest: über sie finden die Listen den Eintrag`);
  }
  const isOwn = (key) => !Object.hasOwn(kind.fields, key) || Object.hasOwn(list.rows[index] ?? {}, key);
  const ofEntry = Object.keys(kind.fields).filter((key) => !Object.hasOwn(list.fields, key) || !isOwn(key));

  return {
    list: {
      ...list,
      rows: list.rows.toSpliced(index, 1, { id, ...pickedOf(row, Object.keys(list.fields).filter(isOwn)) }),
    },
    kind: { ...kind, entries: { ...kind.entries, [id]: { ...kind.entries[id], ...pickedOf(row, ofEntry) } } },
  };
};

/** Writes one edit of data set `id` into its rows as they are now: `fields` go into the row the person saw as `shown[at]`, or into a new last row when `at` is null; `fields` null removes the row. A changed field of an entry shows in every list of that entry. */
export async function writeDataRow(folder, { id, shown, at, fields }) {
  if (!SET_ID.test(id)) throw new Error(`"${id}" ist keine Datensatz-id`);
  const file = join(DATA_DIR, `${id}.json`);
  const written = dataListOf(await readFile(join(folder, file), 'utf8'), id);
  const base = written.entries ? await readRoundBase(folder) : null;
  const kinds = base?.kinds ?? {};
  const set = strictly((errors) => filledListOf(written, kinds, errors));
  const list = written.entries ? ownListOf(written, kinds, []) : written;
  const index = at === null ? set.rows.length : standingIndexOf(set.rows, shown, at, list);
  if (index < 0) {
    throw refusalOf(
      `Deine Änderung in „${list.name}“ ist nicht gespeichert: Die Zeile wurde inzwischen geändert oder entfernt.`,
    );
  }
  if (at === null && set.rows.length >= MAX_ROWS) {
    throw refusalOf(`In „${list.name}“ passen höchstens ${MAX_ROWS} Zeilen.`);
  }
  const isNamed = !list.entries && isRowNamed(set.rows, set.fields);
  const newName = isNamed && at === null ? { id: freeIdOf(id, (one) => set.rows.some((row) => row.id === one)) } : {};
  const changed = fields ? [{ ...newName, ...set.rows[index], ...fields }] : [];
  const rows = strictly((errors) =>
    rowsOf(set.rows.toSpliced(index, 1, ...changed), isNamed ? withRowName(set.fields) : set.fields, {
      images: set.images,
      errors,
    }),
  );
  if (!list.entries) {
    await writeProduct(folder, { next: { [file]: jsonTextOf(recordOfList({ ...list, rows })) } });

    return;
  }
  const edited = editedListOf(list, kinds[list.entries], { index, row: fields ? rows[index] : undefined });
  const beside = [...base.repeating].filter((other) => other !== id && base.lists[other].entries === list.entries);
  await writeProduct(folder, {
    next: {
      // A repeated value left in another list would contradict the entry once the edit changes it.
      ...Object.fromEntries(
        beside.map((other) => [join(DATA_DIR, `${other}.json`), jsonTextOf(recordOfList(base.lists[other]))]),
      ),
      [file]: jsonTextOf(recordOfList(edited.list)),
      [join(ENTRIES_DIR, `${list.entries}.json`)]: jsonTextOf(recordOfKind(edited.kind)),
    },
  });
}
