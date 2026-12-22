import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';
import { SDK_PART_FAMILIES } from '../src/app/sdk-parts.ts';
import { SDK_INPUT_LIST_FILE, sdkInputListOf } from './sdk-input-list.mjs';
import { SDK_PART_INPUTS_FILE, sdkPartInputsOf, sdkPartInputsSourceOf } from './sdk-part-inputs.mjs';

const format = async (text, filepath) =>
  prettier.format(text, { ...(await prettier.resolveConfig(filepath)), filepath });

/** The generated files for `families`, formatted: `{ inputs, list }`. */
export const generatedOf = async (families = SDK_PART_FAMILIES) => ({
  inputs: await format(sdkPartInputsSourceOf(await sdkPartInputsOf(families)), SDK_PART_INPUTS_FILE),
  list: await format(JSON.stringify(await sdkInputListOf()), SDK_INPUT_LIST_FILE),
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2] ?? '--write';
  const next = await generatedOf();
  const stale = [];
  for (const [file, text] of [
    [SDK_PART_INPUTS_FILE, next.inputs],
    [SDK_INPUT_LIST_FILE, next.list],
  ]) {
    const now = await readFile(file, 'utf8').catch(() => '');
    if (now === text) continue;
    stale.push(file);
    if (mode === '--write') await writeFile(file, text);
  }
  if (mode === '--check' && stale.length) {
    console.error(`veraltet: ${stale.join(', ')}; node apps/studio-v3/electron/sdk-part-hosts.mjs`);
    process.exit(1);
  }
  console.log(
    stale.length ? `${mode === '--write' ? 'geschrieben' : 'würde schreiben'}: ${stale.join(', ')}` : 'aktuell',
  );
}
