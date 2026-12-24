import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR, dataSetOf, readDataSets } from './data-sets.mjs';
import { writeIfUnchanged } from './design-component.mjs';

/** The generated list of a product's data sets, beside the data folder. */
export const SET_TYPES_FILE = 'data-sets.d.ts';

const setTypesOf = (ids) =>
  [
    `import 'studio:design';`,
    '',
    `declare module 'studio:design' {`,
    '  interface StudioSets {',
    ...[...ids]
      .sort()
      .map((id) => `    ${/^[a-z]\w*$/u.test(id) ? id : `'${id}'`}: typeof import('./${DATA_DIR}/${id}.json');`),
    '  }',
    '}',
    '',
  ].join('\n');

/** Names the data sets `ids` of the product `folder` to TypeScript, which reads the fields of `StudioRow<'<id>'>` from the set's own json; a product without a set has no list. */
export function writeSetTypes(folder, ids) {
  const path = join(folder, SET_TYPES_FILE);
  const known = existsSync(path) ? readFileSync(path, 'utf8') : null;
  if (!ids.length) {
    if (known !== null) rmSync(path);

    return;
  }
  const text = setTypesOf(ids);
  if (known !== text) writeIfUnchanged(path, known, text);
}

const setIdOf = (path) => (path.startsWith(`${DATA_DIR}/`) ? /^[^/]+\/([^/]+)\.json$/u.exec(path)?.[1] : undefined);

const isSet = (id, content) => {
  try {
    return Boolean(dataSetOf(String(content), id));
  } catch {
    return false;
  }
};

/** The change `{ next, remove }` of the product `folder` together with the list its data sets need after it, so that both are written, finished and taken back as one. */
export async function withSetTypes(folder, { next, remove }) {
  const isData = (path) => path === DATA_DIR || path.startsWith(`${DATA_DIR}/`);
  if (![...Object.keys(next), ...remove].some(isData)) return { next, remove };
  const ids = new Set(Object.keys(await readDataSets(folder)));
  for (const id of ids) if (remove.some((path) => path === DATA_DIR || setIdOf(path) === id)) ids.delete(id);
  for (const [path, content] of Object.entries(next)) {
    const id = setIdOf(path);
    if (id === undefined) continue;
    if (isSet(id, content)) ids.add(id);
    else ids.delete(id);
  }

  return ids.size
    ? { next: { ...next, [SET_TYPES_FILE]: setTypesOf(ids) }, remove }
    : { next, remove: [...remove, SET_TYPES_FILE] };
}
