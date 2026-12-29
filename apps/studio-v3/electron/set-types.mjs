import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR, readDataSets } from './data-sets.mjs';
import { writeIfUnchanged } from './design-component.mjs';

/** The generated list of a product's data sets, beside the data folder. */
export const SET_TYPES_FILE = 'data-sets.d.ts';

const keyOf = (id) => (/^[a-z]\w*$/u.test(id) ? id : `'${id}'`);

const typeOf = ({ id, entries, fields }) => {
  if (!entries) return `typeof import('./${DATA_DIR}/${id}.json')`;
  const record = `Record<${Object.keys(fields)
    .map((field) => `'${field}'`)
    .join(' | ')}, string>`;

  return `{ fields: ${record}; rows: ${record}[] }`;
};

const setTypesOf = (sets) =>
  [
    `import 'studio:design';`,
    '',
    `declare module 'studio:design' {`,
    '  interface StudioSets {',
    ...[...sets]
      .sort((one, other) => (one.id < other.id ? -1 : 1))
      .map((set) => `    ${keyOf(set.id)}: ${typeOf(set)};`),
    '  }',
    '}',
    '',
  ].join('\n');

/** Names the data `sets` of the product `folder` to TypeScript, which reads the fields of `StudioRow<'<id>'>` from the set's own json, or from here when its rows name entries; a product without a set has no list. */
export function writeSetTypes(folder, sets) {
  const path = join(folder, SET_TYPES_FILE);
  const known = existsSync(path) ? readFileSync(path, 'utf8') : null;
  if (!sets.length) {
    if (known !== null) rmSync(path);

    return;
  }
  const text = setTypesOf(sets);
  if (known !== text) writeIfUnchanged(path, known, text);
}

/** The change `{ next, remove }` of the product `folder` together with the list its data sets need after it, so that both are written, finished and taken back as one. */
export async function withSetTypes(folder, { next, remove }) {
  const isData = (path) => path === DATA_DIR || path.startsWith(`${DATA_DIR}/`);
  if (![...Object.keys(next), ...remove].some(isData)) return { next, remove };
  const sets = Object.values(await readDataSets(folder, [], { next, remove }));

  return sets.length
    ? { next: { ...next, [SET_TYPES_FILE]: setTypesOf(sets) }, remove }
    : { next, remove: [...remove, SET_TYPES_FILE] };
}
