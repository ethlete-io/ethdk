import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, posix } from 'node:path';
import ts from 'typescript';
import { GENERATED_DIR, storeSource } from '../../server/asset-sources.mts';
import { productAssetsOf } from '../../server/product-assets.mts';
import { SAMPLE_DATA_DIR, SAMPLE_SHAPES, partSamplesOf } from '../../server/product-samples.mts';
import { fieldKeyOf, fieldValueSourcesOf, rememberWrittenFields } from '../../server/sample-field-source.mts';
import { localImageSourcesOf } from '../../server/sample-source.mts';
import {
  SAMPLE_MEDIA_DIR,
  propertyNameOf,
  sampleRecordSetsOf,
  sampleSetsOf,
  shapeFieldsOf,
  unwrapped,
} from '../../server/sample-sets.mts';
import { isFolderName } from '../../server/http.mts';
import { UsageError, agentCommand } from './shared.mjs';

/** @import { PartsSampleConfig } from '../../server/product-samples.mts' */

/**
 * @typedef {{
 *   designRoot: string;
 *   product: string;
 *   records?: string;
 *   shape?: string;
 *   name?: string;
 *   field?: string[];
 *   media?: string[];
 *   part?: string;
 *   input?: string;
 *   list?: boolean;
 *   'as-list'?: boolean;
 *   remove?: boolean;
 *   rename?: string;
 * }} SampleOptions
 */

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/u;
const MEDIA_DIR = SAMPLE_MEDIA_DIR;

/**
 * @param {string} option
 * @param {string[] | undefined} pairs
 */
const pairsOf = (option, pairs) =>
  (pairs ?? []).map((pair) => {
    const at = pair.indexOf('=');
    const key = at > 0 ? pair.slice(0, at) : '';
    if (!IDENTIFIER.test(key)) throw new UsageError(`--${option} needs <key>=<value>, got "${pair}".`);

    return { key, value: pair.slice(at + 1) };
  });

/** @param {string} path */
const assetPathOf = (path) => {
  const [file = '', query = ''] = path.replace(/^(@?assets\/)/u, '').split('?');
  const segments = file.split('/');
  if (!file || segments.some((segment) => !segment || segment === '.' || segment === '..' || segment === GENERATED_DIR))
    throw new UsageError(`--media needs a file in the product's assets folder, got "${path}".`);

  return { file, query: query ? `?${query}` : '' };
};

/**
 * @param {string} productDir
 * @param {string} file
 */
const sampleMediaFileOf = (productDir, file) => {
  const inMedia = file.replace(/^(?:sample-data\/)?media\//u, '');
  const isSampleMedia =
    inMedia !== file &&
    !existsSync(join(productDir, 'assets', file)) &&
    existsSync(join(productDir, SAMPLE_DATA_DIR, MEDIA_DIR, inMedia));

  return isSampleMedia ? inMedia : file;
};

/**
 * Moves `assets/<file>` to `sample-data/media/<file>` with fresh generated sizes; a file already there stays.
 *
 * @param {string} productDir
 * @param {string} file
 */
const moveToSampleMedia = async (productDir, file) => {
  const source = join(productDir, 'assets', file);
  const target = join(productDir, SAMPLE_DATA_DIR, MEDIA_DIR, file);
  if (existsSync(target) && !existsSync(source)) return false;
  if (!existsSync(source))
    throw new UsageError(
      `No file assets/${file} in the product, and none in sample-data/media. ` +
        `List the images that can move with: ${agentCommand} sample --product <p> --list`,
    );

  await storeSource(target, readFileSync(source));
  const generatedDir = join(dirname(source), GENERATED_DIR);
  const sidecar = join(generatedDir, `${basename(source)}.json`);
  if (existsSync(sidecar)) {
    const { sizes = [] } = /** @type {{ sizes?: { file: string }[] }} */ (JSON.parse(readFileSync(sidecar, 'utf8')));
    for (const size of sizes) rmSync(join(generatedDir, size.file), { force: true });
    rmSync(sidecar, { force: true });
  }
  rmSync(source);

  return true;
};

/** @param {string} text */
const camelOf = (text) =>
  text
    .replace(/\.[^.]+$/u, '')
    .split(/[^A-Za-z0-9]+/u)
    .filter(Boolean)
    .map((word, index) => (index ? word[0]?.toUpperCase() + word.slice(1) : word.toLowerCase()))
    .join('');

/** @param {string} text */
const literalOf = (text) => `'${JSON.stringify(text).slice(1, -1).replaceAll('\\"', '"').replaceAll("'", "\\'")}'`;

/** @param {string} key */
const keyOf = (key) => (IDENTIFIER.test(key) ? key : literalOf(key));

/**
 * The records file with `name` set to the given values: new keys appended, given keys replaced, others kept.
 *
 * @param {string} code
 * @param {string} shape
 * @param {string} name
 * @param {{ key: string; value: string }[]} values  value is source text
 * @param {string[]} imports
 */
export const recordsCodeOf = (code, shape, name, values, imports) => {
  const fresh = !code.trim();
  const text = fresh
    ? `import type { ${shape} } from './shapes';\n\nexport default {\n} satisfies Record<string, ${shape}>;\n`
    : code;
  const source = ts.createSourceFile('records.ts', text, ts.ScriptTarget.Latest, true);
  const exported = source.statements.find(ts.isExportAssignment);
  const records = exported ? unwrapped(exported.expression) : null;
  if (!records || !ts.isObjectLiteralExpression(records))
    throw new UsageError('The records file has no "export default { ... }" object; fix it by hand first.');

  /** @type {{ at: number; end: number; text: string }[]} */
  const edits = [];
  const record = records.properties
    .filter(ts.isPropertyAssignment)
    .find((property) => propertyNameOf(property.name) === name);
  const body = values.map(({ key, value }) => `${keyOf(key)}: ${value}`).join(', ');
  if (record && ts.isObjectLiteralExpression(record.initializer)) {
    const object = record.initializer;
    const added = [];
    for (const { key, value } of values) {
      const property = object.properties.find(
        (candidate) => ts.isPropertyAssignment(candidate) && propertyNameOf(candidate.name) === key,
      );
      if (property && ts.isPropertyAssignment(property))
        edits.push({ at: property.initializer.getStart(), end: property.initializer.end, text: value });
      else added.push(`${keyOf(key)}: ${value}`);
    }
    if (added.length) {
      const last = object.properties.at(-1);
      const at = last ? last.end : object.getStart() + 1;
      edits.push({ at, end: at, text: `${last ? ', ' : ' '}${added.join(', ')}${last ? '' : ' '}` });
    }
  } else if (record) {
    edits.push({ at: record.initializer.getStart(), end: record.initializer.end, text: `{ ${body} }` });
  } else {
    const last = records.properties.at(-1);
    const rest = last ? text.slice(last.end, records.end) : '';
    const trailing = rest.trimStart().startsWith(',');
    const comma = last && !trailing ? ',' : '';
    const at = last ? last.end + (trailing ? rest.indexOf(',') + 1 : 0) : records.getStart() + 1;
    edits.push({ at, end: at, text: `${comma}\n  ${keyOf(name)}: { ${body} },` });
  }

  const known = new Set(
    source.statements.filter(ts.isImportDeclaration).map((statement) => statement.getText(source).trim()),
  );
  const newImports = imports.filter((line) => !known.has(line));
  const lastImport = source.statements.filter(ts.isImportDeclaration).at(-1);
  if (newImports.length) {
    const at = lastImport ? lastImport.end : 0;
    edits.push({ at, end: at, text: lastImport ? `\n${newImports.join('\n')}` : `${newImports.join('\n')}\n\n` });
  }

  return edits
    .sort((a, b) => b.at - a.at)
    .reduce((result, edit) => result.slice(0, edit.at) + edit.text + result.slice(edit.end), text);
};

/**
 * shapes.ts with `export type <shape>` added, or its declared literal type extended by the keys it lacks; null when
 * nothing changes.
 *
 * @param {string} code
 * @param {string} shape
 * @param {string[]} keys
 */
export const shapesCodeOf = (code, shape, keys) => {
  const source = ts.createSourceFile(SAMPLE_SHAPES, code, ts.ScriptTarget.Latest, true);
  const declaration = source.statements
    .filter(
      /** @returns {statement is ts.TypeAliasDeclaration | ts.InterfaceDeclaration} */
      (statement) => ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement),
    )
    .find((statement) => statement.name.text === shape);
  if (!declaration) {
    const fields = keys.map((key) => `${keyOf(key)}: string`).join('; ');

    return `${code.trimEnd()}${code.trim() ? '\n\n' : ''}export type ${shape} = { ${fields} };\n`;
  }

  const literal = ts.isInterfaceDeclaration(declaration)
    ? declaration
    : ts.isTypeLiteralNode(declaration.type)
      ? declaration.type
      : null;
  if (!literal) return null;

  const known = new Set(literal.members.map((member) => (member.name ? propertyNameOf(member.name) : null)));
  const missing = keys.filter((key) => !known.has(key));
  if (!missing.length) return null;

  const last = literal.members.at(-1);
  const multiline = literal.getText(source).includes('\n');
  const added = missing.map((key) => `${keyOf(key)}: string`);
  const separated = last ? /[;,]$/u.test(last.getText(source)) : true;
  const at = last ? last.end : literal.end - 1;
  const text = !last
    ? ` ${added.join('; ')} `
    : multiline
      ? `${separated ? '' : ';'}${added.map((field) => `\n  ${field};`).join('')}`
      : `${separated ? '' : ';'} ${added.join('; ')}${separated ? ';' : ''}`;

  return code.slice(0, at) + text + code.slice(at);
};

/**
 * @param {PartsSampleConfig} parts
 * @param {string} part
 * @param {string} input
 * @param {string} shape
 * @param {string} records
 * @param {string} name
 * @param {boolean} [list]
 */
export const partsWithInput = (parts, part, input, shape, records, name, list) => {
  const current = parts[part]?.[input];
  const cases =
    current?.records === records && current.cases
      ? { cases: current.cases.includes(name) ? current.cases : [...current.cases, name] }
      : {};

  return {
    ...parts,
    [part]: { ...parts[part], [input]: { shape, records, ...cases, ...(list || current?.list ? { list: true } : {}) } },
  };
};

/**
 * The parts config with `input` of `part` removed, or moved to `to`; a part left without inputs is dropped.
 *
 * @param {PartsSampleConfig} parts
 * @param {string} part
 * @param {string} input
 * @param {string} [to]
 * @returns {PartsSampleConfig}
 */
export const partsWithoutInput = (parts, part, input, to) => {
  const wired = parts[part] ?? {};
  if (!Object.hasOwn(wired, input)) {
    const names = Object.keys(wired);
    throw new UsageError(
      `${part} has no sample wiring on input ${input}; wired: ${names.length ? names.join(', ') : 'nothing'}.`,
    );
  }
  if (to !== undefined && Object.hasOwn(wired, to))
    throw new UsageError(`${part} input ${to} is wired already; remove it first with --input ${to} --remove.`);

  const kept = Object.fromEntries(
    Object.entries(wired).flatMap(([name, config]) =>
      name !== input ? [[name, config]] : to !== undefined ? [[to, config]] : [],
    ),
  );
  const rest = Object.fromEntries(Object.entries(parts).filter(([name]) => name !== part));

  return Object.keys(kept).length ? { ...rest, [part]: kept } : rest;
};

/**
 * Removes or renames one wiring of sample-data/parts.json.
 *
 * @param {string} productDir
 * @param {string} part
 * @param {string} input
 * @param {string} [to]
 */
const unwire = (productDir, part, input, to) => {
  const partsFile = join(productDir, SAMPLE_DATA_DIR, 'parts.json');
  /** @type {PartsSampleConfig} */
  const parts = existsSync(partsFile) ? JSON.parse(readFileSync(partsFile, 'utf8')) : {};
  writeFileSync(partsFile, JSON.stringify(partsWithoutInput(parts, part, input, to), null, 2) + '\n');

  console.log(
    to === undefined
      ? `Removed the sample wiring of ${part} input ${input}; its records stay in ${SAMPLE_DATA_DIR}/.`
      : `Renamed the sample wiring of ${part} input ${input} to ${to}.`,
  );
  console.log(
    to === undefined
      ? `Next: in ${part}, drop ${input} or give it a default; Studio no longer sets it from sample data.`
      : `Next: in ${part}, declare ${to} in place of ${input}; Studio sets ${to} from the same records.`,
  );
};

/**
 * Prints the product's images in assets/ that no merged part or sketch imports: the files --media can move.
 *
 * @param {string} designRoot
 * @param {string} product
 */
export const printSampleCandidates = (designRoot, product) => {
  const images = productAssetsOf(designRoot, product).filter(({ kind }) => kind === 'image');
  const free = images.filter(({ users }) => !users.length).map(({ path }) => path);
  const used = images.length - free.length;

  console.log(`Images in assets/ that no part or sketch imports (${free.length}), each can move with --media:`);
  for (const path of free) console.log(`  ${path}`);
  if (used) console.log(`${used} more image(s) are imported by a part or sketch and stay in assets/.`);
  console.log(
    `Next: one sample call per record, e.g. ${agentCommand} sample --product ${product} --records <file> ` +
      `--shape <Type> --name <record> --field <key>=<value> --media <key>=${free[0] ?? '<file>'}`,
  );
};

export const SAMPLE_FIELD_RULE =
  "Every --field value (years, numbers, names) comes from the project's own data under the same key (JSON, CSV, " +
  'source and fixture files; seasons=3 needs a seasons value of 3 there), never from memory and never from a ' +
  'value an earlier sample call wrote; when no data holds a field, leave it out and ask the designer.';

/** @param {string[]} names */
const namesTextOf = (names) => `${names.slice(0, 5).join(', ')}${names.length > 5 ? ', ...' : ''}`;

/**
 * @param {string} designRoot
 * @param {string} product
 * @returns {string[]}
 */
const recordLinesOf = (designRoot, product) => {
  const sets = sampleRecordSetsOf(designRoot, product).filter(({ images, names }) => !images && names.length);
  const [first] = sets;
  if (!first) return [];

  const files = sets.map(({ records, shape, names }) => {
    const fields = shapeFieldsOf(designRoot, product, shape);

    return (
      `${SAMPLE_DATA_DIR}/${records}.ts holds ${names.length} ${shape} records (${namesTextOf(names)})` +
      (fields.length ? ` with fields ${fields.join(', ')}` : '')
    );
  });

  return [
    `Sample data in ${product}, the records the real product shows: ${files.join('; ')}. Draw every list, card and ` +
      `detail from them, never from records you invent. Wire a part with ${agentCommand} sample --product ${product} ` +
      `--records ${first.records} --shape ${first.shape} --name ${first.names[0]} --part <layer>/<name> --input <name> ` +
      `[--as-list], declare the input as input.required<${first.shape}>() (${first.shape}[] with --as-list) with ` +
      `import type { ${first.shape} } from '@samples', and render its fields; never import a records file.`,
  ];
};

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} part
 * @returns {string[]}
 */
const wiredInputLinesOf = (designRoot, product, part) => {
  const { inputs } = partSamplesOf(designRoot, product, part);

  return inputs.length
    ? [
        `${part} gets sample data: ` +
          inputs
            .map(({ input, shape, records, list }) => `input ${input} (${shape}${list ? '[]' : ''} from ${records})`)
            .join(', ') +
          '.',
      ]
    : [];
};

/**
 * @param {string} designRoot
 * @param {string} product
 * @returns {string[]}
 */
const imageSetLinesOf = (designRoot, product) =>
  sampleSetsOf(designRoot, product).map(
    ({ records, shape, names, imageFields, images }) =>
      `Sample data in ${product}: ${SAMPLE_DATA_DIR}/${records}.ts holds ${names.length} ${shape} records with ${images} images ` +
      `(${imageFields.join(', ')}). Draw each image area from them, never as an empty frame or a title in a box, ` +
      `and never by importing the file: wire a part with ${agentCommand} sample --product ${product} --records ${records} ` +
      `--shape ${shape} --name ${names[0]} --part <layer>/<name> --input <name> [--as-list], declare the input as ` +
      `input.required<${shape}>() (${shape}[] with --as-list) with import type { ${shape} } from '@samples', and ` +
      `render its ${imageFields.join(', ')} fields as the image src. The records that exist: ${namesTextOf(names)}. ` +
      `${agentCommand} sample --product ${product} --list shows the loose images.`,
  );

/**
 * @param {string} designRoot
 * @param {string} product
 * @param {string} [part]
 * @returns {string[]}
 */
export const sampleSetLinesOf = (designRoot, product, part) => [
  ...imageSetLinesOf(designRoot, product),
  ...recordLinesOf(designRoot, product),
  ...(part ? wiredInputLinesOf(designRoot, product, part) : []),
];

/**
 * The step before drawing when the product has no sample data with images: build it from the product's real images,
 * from a local source first and from the network only when there is none.
 *
 * @param {string} designRoot
 * @param {string} product
 * @returns {string[]}
 */
export const buildSampleDataLinesOf = (designRoot, product) => {
  if (sampleSetsOf(designRoot, product).length) return [];

  const sources = localImageSourcesOf(join(designRoot, '..', '..'));
  const where = sources.length
    ? `Take them from the project's own files first: ${sources
        .map(
          ({ dir, images, catalogs }) =>
            `${dir}/ (${images} images${catalogs.length ? `, data in ${catalogs.join(', ')}` : ''})`,
        )
        .join('; ')}. Read titles, years and image file names from that data; go to the network only for what ` +
      'the local files lack.'
    : "The project has no local image folder: take the image URLs from the product's source (API code, fixtures, " +
      'catalog) and download them.';

  return [
    `No sample data with images in ${product}. If this part shows pictures, ` +
      `build sample data with real images before you draw, never an empty frame or a title in a box. ${where} ` +
      `Save the files in .ethlete/design/${product}/assets/ (every image each record shows), then per ` +
      `record: ${agentCommand} sample --product ${product} --records <file> --shape <Type> --name <record> ` +
      '--field title=<text> --media <image field>=<file>, one --media per image field of the record; ' +
      'ready refuses a drawing with an empty image area once sample data with images exists.',
  ];
};

/** @param {SampleOptions} options */
export async function sampleCommand(options) {
  const { designRoot, product, records = '', shape = '', name = '', part, input } = options;
  const asList = options['as-list'] === true;
  if (options.list) return printSampleCandidates(designRoot, product);
  if (options.remove || options.rename !== undefined) {
    if (options.remove && options.rename !== undefined)
      throw new UsageError('Pass either --remove or --rename <new input>, not both.');
    if (!part || !input || !IDENTIFIER.test(input))
      throw new UsageError(`${options.remove ? '--remove' : '--rename'} needs --part <layer>/<name> --input <name>.`);
    if (options.rename !== undefined && !IDENTIFIER.test(options.rename))
      throw new UsageError('--rename needs the new input name, e.g. --rename item.');

    return unwire(join(designRoot, product), part, input, options.rename);
  }
  if (!isFolderName(records)) throw new UsageError('sample needs --records <file name>, e.g. --records items.');
  if (!IDENTIFIER.test(shape)) throw new UsageError('sample needs --shape <TypeName>, e.g. --shape Item.');
  if (!name) throw new UsageError('sample needs --name <record name>, e.g. --name first.');
  if ((part === undefined) !== (input === undefined))
    throw new UsageError('Pass --part <layer>/<name> and --input <name> together.');
  if (asList && part === undefined) throw new UsageError('--as-list needs --part <layer>/<name> and --input <name>.');
  if (input !== undefined && !IDENTIFIER.test(input)) throw new UsageError('--input needs an input name, e.g. item.');

  const fields = pairsOf('field', options.field);
  const productDir = join(designRoot, product);
  const media = pairsOf('media', options.media).map(({ key, value }) => {
    const { file, query } = assetPathOf(value);

    return { key, file: sampleMediaFileOf(productDir, file), query };
  });
  if (!fields.length && !media.length && !part)
    throw new UsageError('sample needs at least one --field <key>=<value> or --media <key>=<assets file>.');

  const sources = fieldValueSourcesOf(
    join(designRoot, '..', '..'),
    product,
    { records, name },
    fields.filter(({ value }) => value),
  );
  const missing = fields.filter((field) => field.value && !sources.get(fieldKeyOf(field))?.length);

  const users = new Map(productAssetsOf(designRoot, product).map((asset) => [asset.path, asset.users]));
  const used = media.filter(({ file }) => users.get(file)?.length);
  if (used.length)
    throw new Error(
      used.map(({ file }) => `assets/${file} is used by ${users.get(file)?.join(', ')}.`).join('\n') +
        '\nA fixed asset that a part imports stays in assets; pass only sample images to --media.',
    );

  const sampleDir = join(productDir, SAMPLE_DATA_DIR);
  mkdirSync(sampleDir, { recursive: true });
  const moved = [];
  for (const { file } of media) if (await moveToSampleMedia(productDir, file)) moved.push(file);

  const taken = new Set();
  const imports = media.map(({ key, file, query }) => {
    let binding = camelOf(`${key}-${name}`) || key;
    if (!IDENTIFIER.test(binding)) binding = `${key}${camelOf(name)}`;
    while (taken.has(binding)) binding += '_';
    taken.add(binding);

    return { key, binding, line: `import ${binding} from './${posix.join(MEDIA_DIR, file)}${query}';` };
  });
  const recordsFile = join(sampleDir, `${records}.ts`);
  const code = existsSync(recordsFile) ? readFileSync(recordsFile, 'utf8') : '';
  const importedBindings = new Set(
    [...code.matchAll(/^import\s+(\w+)\s+from/gmu)].map((match) => match[1]).filter((binding) => binding),
  );
  const values = [
    ...fields.map(({ key, value }) => ({ key, value: literalOf(value) })),
    ...imports.map(({ key, binding, line }) => {
      if (importedBindings.has(binding) && !code.includes(line))
        throw new Error(`sample-data/${records}.ts already imports another file as ${binding}; rename it there first.`);

      return { key, value: binding };
    }),
  ];
  writeFileSync(
    recordsFile,
    recordsCodeOf(
      code,
      shape,
      name,
      values,
      imports.map(({ line }) => line),
    ),
  );

  rememberWrittenFields(join(productDir), { records, name }, fields);

  const shapesFile = join(sampleDir, SAMPLE_SHAPES);
  const shapes = shapesCodeOf(
    existsSync(shapesFile) ? readFileSync(shapesFile, 'utf8') : '',
    shape,
    values.map(({ key }) => key),
  );
  if (shapes !== null) writeFileSync(shapesFile, shapes);

  const partsFile = join(sampleDir, 'parts.json');
  if (part && input) {
    /** @type {PartsSampleConfig} */
    const parts = existsSync(partsFile) ? JSON.parse(readFileSync(partsFile, 'utf8')) : {};
    writeFileSync(
      partsFile,
      JSON.stringify(partsWithInput(parts, part, input, shape, records, name, asList), null, 2) + '\n',
    );
  }

  for (const file of moved) console.log(`Moved assets/${file} to ${SAMPLE_DATA_DIR}/${MEDIA_DIR}/${file}.`);
  console.log(`Wrote record ${name} in ${SAMPLE_DATA_DIR}/${records}.ts (shape ${shape}).`);
  if (missing.length)
    console.log(
      `Hint: ${missing.map(({ key, value }) => `${key}=${value}`).join(', ')} stand under that key in no data file ` +
        'of the project and in nothing the designer wrote; values an earlier sample call wrote do not count. ' +
        'Check each against the project data, or ask the designer which value to use.',
    );
  if (shapes !== null)
    console.log(`Added fields of ${shape} in ${SAMPLE_DATA_DIR}/${SAMPLE_SHAPES}; edit their types there.`);
  if (part && input)
    console.log(`Wired ${part} input ${input} to the ${records} records${asList ? ' as one list' : ''}.`);
  console.log(
    part && input
      ? `Next: in ${part}, declare ${input} = input.required<${asList ? `${shape}[]` : shape}>() ` +
          `with import type { ${shape} } from '@samples'; ` +
          (asList ? 'Studio shows one case holding every record.' : 'Studio shows one case per record.')
      : `Next: run ${agentCommand} sample again for the next record, or wire the records to a part with ` +
          `--part <layer>/<name> --input <name>.`,
  );
}
