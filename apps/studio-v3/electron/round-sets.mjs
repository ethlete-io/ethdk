import { readdir } from 'node:fs/promises';
import { basename, dirname, join, relative, sep } from 'node:path';
import { dataMemberOf } from '../src/app/free-section.ts';
import { dataReadsOf, dataSetsOfClass, ownSetsFileOf } from './data-loops.mjs';
import {
  DATA_DIR,
  ENTRIES_DIR,
  readRoundBase,
  recordOfKind,
  recordOfList,
  roundDataOf,
  rowsAfterPick,
} from './data-sets.mjs';
import { readText } from './product-state.mjs';
import { templateWithReadsNamed } from './split-rename.mjs';

const textOfSet = (set) => `${JSON.stringify(set, null, 2)}\n`;

const isSameSet = (one, other) => JSON.stringify(one) === JSON.stringify(other);

const isTakenBy = ({ lists, readable }, id, set) =>
  readable.has(id) && (!Object.hasOwn(lists, id) || !isSameSet(recordOfList(lists[id]), set));

const readsThis = (source, id) => new RegExp(`\\bthis\\.${dataMemberOf(id)}\\b`, 'u').test(source);

const readCountOf = ({ html, source }, id) =>
  dataReadsOf(html, [id]).reads.length +
  [...(source ?? '').matchAll(new RegExp(`\\bthis\\.${dataMemberOf(id)}\\b`, 'gu'))].length;

/** The own sets of a variant whose id the frame around its `content` reads in the class of the page itself while the product holds another set with it: one class cannot read both. A part of its own class reads the product's set (see `injectStudioRows`). */
export function clashingSetsOf(base, { page, content, sets }) {
  const clashing = [];
  for (const [id, set] of Object.entries(sets)) {
    if (readCountOf(page, id) > readCountOf(content, id) && isTakenBy(base, id, set)) clashing.push(id);
  }

  return clashing;
}

/** The own data sets of the other proposals in the round of the template `file`. */
const siblingSetsOf = async (file, base) => {
  const own = ownSetsFileOf(file);
  const files = (await readdir(dirname(own)).catch(() => [])).filter(
    (name) => name.endsWith('.json') && name !== basename(own),
  );

  return Promise.all(files.map(async (name) => roundDataOf(await readText(join(dirname(own), name)), base).sets));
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

const pickedEntriesOf = (folder, { entries, kinds, lists }) =>
  Object.entries(entries).flatMap(([id, kind]) => {
    const named = new Set(lists.filter((list) => list.entries === id).flatMap(({ rows }) => rows.map((row) => row.id)));
    const standing = kinds[id]?.entries ?? {};
    const picked = Object.fromEntries(
      Object.entries(kind.entries).filter(([entry]) => named.has(entry) || Object.hasOwn(standing, entry)),
    );
    if (!named.size && !Object.keys(picked).length) return [];
    return [
      [
        join(folder, ENTRIES_DIR, `${id}.json`),
        textOfSet(recordOfKind({ ...kind, entries: { ...standing, ...picked } })),
      ],
    ];
  });

/**
 * What the pick of the variant with the template `file` (its `html` and class `source`, null without one) brings into the product
 * `folder`: `files`, the own data sets it reads and their entries as `[path, text]`, their `ids`, and its `html` and `source`, which read a set under
 * a free id where the product holds another one with its id. With `isShared` the other proposals of the round stay pickable: an
 * id one of them uses for another set stays theirs.
 */
export async function pickedSetsOf(folder, { file, html, source, isShared = false, base, roundData }) {
  base ??= await readRoundBase(folder);
  const { sets: own, entries } = roundData ?? roundDataOf(await readText(ownSetsFileOf(file)), base);
  const ownIds = Object.keys(own);
  const lists = { ...base.lists, ...own };
  const inHtml = dataReadsOf(html, Object.keys(lists)).sets;
  const inClass = new Set(source === null ? [] : dataSetsOfClass(source));
  const readIds = Object.keys(lists).filter(
    (id) => inHtml.has(id) || inClass.has(id) || (source && readsThis(source, id)),
  );
  const read = readIds.filter((id) => Object.hasOwn(own, id));
  const siblings = isShared ? await siblingSetsOf(file, base) : [];
  const taken = new Set([...base.ids, ...ownIds, ...siblings.flatMap(Object.keys)]);
  const isTheirs = (id) => siblings.some((sets) => Object.hasOwn(sets, id) && !isSameSet(sets[id], own[id]));
  const picked = { html, source, ids: [], files: [], renamed: new Map() };
  for (const id of read) {
    let next = id;
    if (isTheirs(id) || isTakenBy(base, id, own[id])) {
      next = freeIdOf(id, { taken, texts: [picked.html, picked.source ?? ''] });
      taken.add(next);
      picked.renamed.set(id, next);
      picked.html = templateWithReadsNamed(picked.html, new Map([[dataMemberOf(id), dataMemberOf(next)]]));
      if (picked.source !== null) picked.source = sourceWithSetNamed(picked.source, id, next);
    }
    picked.ids.push(next);
    picked.files.push([join(folder, DATA_DIR, `${next}.json`), textOfSet(own[id])]);
  }

  picked.files.push(...pickedEntriesOf(folder, { entries, kinds: base.kinds, lists: readIds.map((id) => lists[id]) }));

  // A repeated value left in a standing list would contradict its entry once the pick changes it.
  for (const id of base.repeating) {
    if (!Object.hasOwn(entries, base.lists[id].entries) || picked.ids.includes(id)) continue;
    picked.files.push([join(folder, DATA_DIR, `${id}.json`), textOfSet(recordOfList(base.lists[id]))]);
  }

  return picked;
}

export async function frameSetsOf(folder, proposal) {
  const { files, ids, renamed } = await pickedSetsOf(folder, proposal);
  if (!files.length) return {};

  const next = Object.fromEntries(files.map(([path, text]) => [relative(folder, path).split(sep).join('/'), text]));
  return { frameData: { rows: rowsAfterPick(proposal.base, next, ids), renamed: Object.fromEntries(renamed) } };
}
