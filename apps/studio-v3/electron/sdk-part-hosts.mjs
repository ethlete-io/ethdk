import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';
import { SDK_PART_FAMILIES } from '../src/app/sdk-parts.ts';
import { SDK_DOCS_DIR, sdkDocFilesIn, sdkDocsOf } from './sdk-docs.mjs';
import { sdkFunctionPagesOf } from './sdk-function-list.mjs';
import { SDK_INPUT_LIST_FILE, sdkInputListOf, sdkProgramOf } from './sdk-input-list.mjs';
import { SDK_PART_INPUTS_FILE, sdkPartInputsOf, sdkPartInputsSourceOf } from './sdk-part-inputs.mjs';

const format = async (text, filepath) =>
  prettier.format(text, { ...(await prettier.resolveConfig(filepath)), filepath });

/** The generated files for `families`, formatted: `{ inputs, list, docs }`, `docs` keyed by path. */
export const generatedOf = async (families = SDK_PART_FAMILIES) => {
  const sdk = sdkProgramOf();
  // TypeScript lists union members in the order it first met them: the functions are read after the list.
  const list = await sdkInputListOf(sdk);
  const docs = Object.entries(sdkDocsOf(list, sdkFunctionPagesOf(sdk, list))).map(async ([name, text]) => {
    const file = join(SDK_DOCS_DIR, name);

    return [file, await format(text, file)];
  });

  return {
    inputs: await format(sdkPartInputsSourceOf(await sdkPartInputsOf(families)), SDK_PART_INPUTS_FILE),
    list: await format(JSON.stringify(list), SDK_INPUT_LIST_FILE),
    docs: Object.fromEntries(await Promise.all(docs)),
  };
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2] ?? '--write';
  const next = await generatedOf();
  const stale = [];
  for (const [file, text] of [
    [SDK_PART_INPUTS_FILE, next.inputs],
    [SDK_INPUT_LIST_FILE, next.list],
    ...Object.entries(next.docs),
  ]) {
    const now = await readFile(file, 'utf8').catch(() => '');
    if (now === text) continue;
    stale.push(file);
    if (mode === '--write') {
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, text);
    }
  }
  for (const file of await sdkDocFilesIn()) {
    if (Object.hasOwn(next.docs, file)) continue;
    stale.push(file);
    if (mode === '--write') await rm(file);
  }
  if (mode === '--check' && stale.length) {
    console.error(`veraltet: ${stale.join(', ')}; node apps/studio-v3/electron/sdk-part-hosts.mjs`);
    process.exit(1);
  }
  console.log(
    stale.length ? `${mode === '--write' ? 'geschrieben' : 'würde schreiben'}: ${stale.join(', ')}` : 'aktuell',
  );
}
