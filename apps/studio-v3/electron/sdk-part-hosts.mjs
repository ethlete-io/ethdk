import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';
import ts from 'typescript';
import { SDK_PART_FAMILIES, SDK_PARTS } from '../src/app/sdk-parts.ts';
import { SDK_INPUT_LIST_FILE, sdkInputListOf } from './sdk-input-list.mjs';
import { SDK_PART_INPUTS_FILE, sdkPartInputsOf, sdkPartInputsSourceOf } from './sdk-part-inputs.mjs';
import { SDK_PART_DOCS_FILE } from './sdk-parts-prompt.mjs';

const COMPONENTS_DIR = fileURLToPath(new URL('../../../libs/components/src/lib', import.meta.url));

const sourcesOf = async (dir) =>
  (await readdir(dir, { withFileTypes: true, recursive: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts'))
    .map((entry) => join(entry.parentPath, entry.name));

const firstSentenceOf = (text) => {
  const flat = text
    .replace(/\{@link\s+([^}\s]+)[^}]*\}/gu, '$1')
    .replace(/\s+/gu, ' ')
    .trim();

  return flat.match(/^.*?(?<!\be\.g|\bi\.e)\.(?=\s|$)/u)?.[0] ?? flat;
};

const classDocOf = async (name, files) => {
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    if (!text.includes(`export class ${name}`)) continue;
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const found = source.statements.find((node) => ts.isClassDeclaration(node) && node.name?.text === name);
    const comment = found?.jsDoc?.at(-1)?.comment;
    if (!comment) throw new Error(`${name} (${file}) has no JSDoc`);

    return firstSentenceOf(ts.getTextOfJSDocComment(comment) ?? '');
  }
  throw new Error(`class ${name} not found under ${COMPONENTS_DIR}`);
};

/** `{ <kind>: { default } }`: the first JSDoc sentence of each row's `component` class under `libs/components`. */
export const sdkPartDocsOf = async (rows = SDK_PARTS, dir = COMPONENTS_DIR) => {
  const files = await sourcesOf(dir);

  return Object.fromEntries(
    await Promise.all(
      Object.entries(rows).map(async ([kind, row]) => [
        kind,
        {
          default: await classDocOf(row.component, files),
          ...(row.headless ? { headless: await classDocOf(row.headless.component, files) } : {}),
        },
      ]),
    ),
  );
};

const format = async (text, filepath) =>
  prettier.format(text, { ...(await prettier.resolveConfig(filepath)), filepath });

/** The generated files for `families` (or, given, `rows`), formatted: `{ docs, inputs, list }`. */
export const generatedOf = async (rows = null, families = SDK_PART_FAMILIES) => {
  const inputs = await sdkPartInputsOf(families);
  const fresh =
    rows ??
    Object.fromEntries(Object.entries(families).map(([kind, family]) => [kind, { ...family, inputs: inputs[kind] }]));

  return {
    docs: await format(JSON.stringify(await sdkPartDocsOf(fresh)), SDK_PART_DOCS_FILE),
    inputs: await format(sdkPartInputsSourceOf(inputs), SDK_PART_INPUTS_FILE),
    list: await format(JSON.stringify(await sdkInputListOf()), SDK_INPUT_LIST_FILE),
  };
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2] ?? '--write';
  const next = await generatedOf();
  const stale = [];
  for (const [file, text] of [
    [SDK_PART_DOCS_FILE, next.docs],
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
