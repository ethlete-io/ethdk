import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { copyOfCase } from './case-dir.mjs';
import { splitStartPage } from './split-case.mjs';

/** A copy of the case `envName` names whose tomflix start page is split, as Studio writes it. */
export const splitCopyOfCase = async (envName, prefix) => {
  const copy = copyOfCase(envName, prefix);
  const product = join(copy, '.ethlete', 'design', 'tomflix');
  if (JSON.parse(await readFile(join(product, 'pages', 'start', 'page.json'), 'utf8')).sections)
    await splitStartPage(product);

  return copy;
};
