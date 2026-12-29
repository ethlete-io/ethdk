import { readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { dataMemberOf } from '../src/app/free-section.ts';
import { dataReadsOf, dataSetIdsIn, dataSetsOfClass, ownSetsFileOf } from './data-loops.mjs';
import {
  DATA_DIR,
  dataListOf,
  ENTRIES_DIR,
  mergedKindsOf,
  readRoundBase,
  recordOfKind,
  roundDataOf,
} from './data-sets.mjs';
import { readText } from './product-state.mjs';
import { templateWithReadsNamed } from './split-rename.mjs';

const textOfSet = (set) => `${JSON.stringify(set, null, 2)}\n`;

const isSameSet = (one, other, id) =>
  JSON.stringify(dataListOf(JSON.stringify(one), id)) === JSON.stringify(dataListOf(JSON.stringify(other), id));

/** Whether the product `folder` holds the data set `id` with another content than `set`. */
const isTakenBy = async (folder, id, set) => {
  const text = await readFile(join(folder, DATA_DIR, `${id}.json`), 'utf8').catch(() => null);
  if (text === null) return false;
  try {
    return !isSameSet(JSON.parse(text), set, id);
  } catch {
    return true;
  }
};

const readsThis = (source, id) => new RegExp(`\\bthis\\.${dataMemberOf(id)}\\b`, 'u').test(source);

const readCountOf = ({ html, source }, id) =>
  dataReadsOf(html, [id]).reads.length +
  [...(source ?? '').matchAll(new RegExp(`\\bthis\\.${dataMemberOf(id)}\\b`, 'gu'))].length;

/** The own sets of a variant whose id the frame around its `content` reads in the class of the page itself while the product holds another set with it: one class cannot read both. A part of its own class reads the product's set (see `injectStudioRows`). */
export async function clashingSetsOf(folder, { page, content, sets }) {
  const clashing = [];
  for (const [id, set] of Object.entries(sets)) {
    if (readCountOf(page, id) > readCountOf(content, id) && (await isTakenBy(folder, id, set))) clashing.push(id);
  }

  return clashing;
}

/** The own data sets of the other proposals in the round of the template `file`. */
const siblingSetsOf = async (file, base) => {
  const own = ownSetsFileOf(file);
  const files = (await readdir(dirname(own)).catch(() => [])).filter(
    (name) => name.endsWith('.json') && name !== basename(own),
  );

  return Promise.all(
    files.map(async (name) => {
      try {
        return roundDataOf(await readText(join(dirname(own), name)), base).sets;
      } catch {
        return {};
      }
    }),
  );
};

const sourceWithSetNamed = (source, id, next) => {
  const [member, nextMember] = [dataMemberOf(id), dataMemberOf(next)];

  return source
    .replace(new RegExp(`^(\\s*(?:[a-z]+ +)*)${member}(\\s*=\\s*injectStudioRows\\()`, 'gmu'), `$1${nextMember}$2`)
    .replace(new RegExp(`(\\binjectStudioRows\\(\\s*['"])${id}(?=['"])`, 'gu'), `$1${next}`)
    .replace(new RegExp(`\\bthis\\.${member}\\b`, 'gu'), `this.${nextMember}`);
};

const freeIdOf = (id, { taken, texts }) => {
  for (let count = 2; ; count++) {
    const next = `${id}-${count}`;
    const isNamed = new RegExp(`(?<![\\w$])${dataMemberOf(next)}(?![\\w$])`, 'u');
    if (!taken.has(next) && !texts.some((text) => isNamed.test(text))) return next;
  }
};

/** The files of the entries that the read `lists` name among the `entries` a variant brings along, put over the product's `kinds`. */
const pickedEntriesOf = (folder, { entries, kinds, lists }) =>
  Object.entries(entries).flatMap(([id, kind]) => {
    const named = new Set(lists.filter((list) => list.entries === id).flatMap(({ rows }) => rows.map((row) => row.id)));
    if (!named.size) return [];
    const picked = Object.fromEntries(Object.entries(kind.entries ?? {}).filter(([entry]) => named.has(entry)));
    const { [id]: merged } = mergedKindsOf(kinds, { [id]: { ...kind, entries: picked } });

    return [[join(folder, ENTRIES_DIR, `${id}.json`), textOfSet(recordOfKind(merged))]];
  });

/**
 * What the pick of the variant with the template `file` (its `html` and class `source`, null without one) brings into the product
 * `folder`: `files`, the own data sets it reads and their entries as `[path, text]`, their `ids`, and its `html` and `source`, which read a set under
 * a free id where the product holds another one with its id. With `isShared` the other proposals of the round stay pickable: an
 * id one of them uses for another set stays theirs.
 */
export async function pickedSetsOf(folder, { file, html, source, isShared = false }) {
  const base = await readRoundBase(folder);
  const { sets: own, entries } = roundDataOf(await readText(ownSetsFileOf(file)), base);
  const ownIds = Object.keys(own);
  const lists = { ...base.lists, ...own };
  const inHtml = dataReadsOf(html, Object.keys(lists)).sets;
  const inClass = new Set(source === null ? [] : dataSetsOfClass(source));
  const readIds = Object.keys(lists).filter(
    (id) => inHtml.has(id) || inClass.has(id) || (source && readsThis(source, id)),
  );
  const read = readIds.filter((id) => Object.hasOwn(own, id));
  const siblings = isShared ? await siblingSetsOf(file, base) : [];
  const taken = new Set([...dataSetIdsIn(folder), ...ownIds, ...siblings.flatMap(Object.keys)]);
  const isTheirs = (id) => siblings.some((sets) => Object.hasOwn(sets, id) && !isSameSet(sets[id], own[id], id));
  const picked = { html, source, ids: [], files: [] };
  for (const id of read) {
    let next = id;
    if (isTheirs(id) || (await isTakenBy(folder, id, own[id]))) {
      next = freeIdOf(id, { taken, texts: [picked.html, picked.source ?? ''] });
      taken.add(next);
      picked.html = templateWithReadsNamed(picked.html, new Map([[dataMemberOf(id), dataMemberOf(next)]]));
      if (picked.source !== null) picked.source = sourceWithSetNamed(picked.source, id, next);
    }
    picked.ids.push(next);
    picked.files.push([join(folder, DATA_DIR, `${next}.json`), textOfSet(own[id])]);
  }

  picked.files.push(...pickedEntriesOf(folder, { entries, kinds: base.kinds, lists: readIds.map((id) => lists[id]) }));

  return picked;
}
