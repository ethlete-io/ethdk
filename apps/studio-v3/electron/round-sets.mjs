import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { dataMemberOf } from '../src/app/free-section.ts';
import { pagesWithBausteine } from './bausteine.mjs';
import { dataReadsOf, dataSetIdsIn, dataSetsOfClass, ownSetsFileOf } from './data-loops.mjs';
import { DATA_DIR, dataSetOf, roundSetsOf } from './data-sets.mjs';
import { readText } from './product-state.mjs';
import { templateWithReadsNamed } from './split-rename.mjs';

const textOfSet = (set) => `${JSON.stringify(set, null, 2)}\n`;

/** Whether the product `folder` holds the data set `id` with another content than `set`. */
const isTakenBy = async (folder, id, set) => {
  const text = await readFile(join(folder, DATA_DIR, `${id}.json`), 'utf8').catch(() => null);
  if (text === null) return false;
  try {
    return JSON.stringify(dataSetOf(text, id)) !== JSON.stringify(dataSetOf(JSON.stringify(set), id));
  } catch {
    return true;
  }
};

const readsThis = (source, id) => new RegExp(`\\bthis\\.${dataMemberOf(id)}\\b`, 'u').test(source);

/** How often the html and the classes read each data set of `ids`. */
const readCountsOf = (html, sources, ids) => {
  const counts = new Map(ids.map((id) => [id, 0]));
  const add = (id) => counts.has(id) && counts.set(id, counts.get(id) + 1);
  for (const { set } of dataReadsOf(html, ids).reads) add(set);
  for (const source of sources) dataSetsOfClass(source).forEach(add);

  return counts;
};

/** The own sets of a variant whose id a shared part around or in its content reads from the product's set of another content: one frame cannot draw both. `page` is the whole page, `content` the variant's own html. */
export async function clashingSetsOf(folder, { page, content, sets }) {
  const taken = [];
  for (const [id, set] of Object.entries(sets)) if (await isTakenBy(folder, id, set)) taken.push(id);
  if (!taken.length) return [];
  const [whole] = pagesWithBausteine(folder, [{ id: '', page: { free: { html: page } } }], { split: true });
  const all = readCountsOf(whole.page.free.html, whole.classes, taken);
  const own = readCountsOf(content, [], taken);

  return taken.filter((id) => all.get(id) > own.get(id));
}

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

/**
 * What the pick of the variant with the template `file` (its `html` and class `source`, null without one) brings into the product
 * `folder`: `files`, the own data sets it reads as `[path, text]`, their `ids`, and its `html` and `source`, which read a set under
 * a free id where the product holds another one with its id.
 */
export async function pickedSetsOf(folder, { file, html, source }) {
  const own = roundSetsOf(await readText(ownSetsFileOf(file)));
  const ownIds = Object.keys(own);
  const inHtml = dataReadsOf(html, ownIds).sets;
  const inClass = new Set(source === null ? [] : dataSetsOfClass(source));
  const read = ownIds.filter((id) => inHtml.has(id) || inClass.has(id) || (source && readsThis(source, id)));
  const taken = new Set([...dataSetIdsIn(folder), ...ownIds]);
  const picked = { html, source, ids: [], files: [] };
  for (const id of read) {
    let next = id;
    if (await isTakenBy(folder, id, own[id])) {
      next = freeIdOf(id, { taken, texts: [picked.html, picked.source ?? ''] });
      taken.add(next);
      picked.html = templateWithReadsNamed(picked.html, new Map([[dataMemberOf(id), dataMemberOf(next)]]));
      if (picked.source !== null) picked.source = sourceWithSetNamed(picked.source, id, next);
    }
    picked.ids.push(next);
    picked.files.push([join(folder, DATA_DIR, `${next}.json`), textOfSet(own[id])]);
  }

  return picked;
}
