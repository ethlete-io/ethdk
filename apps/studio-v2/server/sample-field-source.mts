import { readFileSync, readdirSync, statSync, writeFileSync, type Dirent } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

const DATA_FILE = /\.(?:json|csv|tsv|ya?ml|[cm]?[jt]s|py)$/iu;
const SKIPPED_FILE = /^(?:package(?:-lock)?\.json|tsconfig[\w.-]*\.json|project\.json|nx\.json|.*\.lock|.*\.d\.ts)$/iu;
const SKIPPED_DIRS = new Set([
  'node_modules',
  '.git',
  '.nx',
  '.angular',
  '.claude',
  '.agents',
  '.codex',
  '.husky',
  '.yarn',
  '.cache',
  'dist',
  'coverage',
]);
const MAX_DEPTH = 7;
const MAX_FILES = 4000;
const MAX_BYTES = 3_000_000;

const entriesOf = (dir: string): Dirent[] => {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
};

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** Whether `value` stands in `text` as a whole token, not inside a longer word or number. */
export const hasValueToken = (text: string, value: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${escaped(value)}(?![\\p{L}\\p{N}])`, 'iu').test(text);

const NOISE_WORDS = new Set(['number', 'of', 'count', 'total', 'num', 'no']);
const SYNONYMS = new Map([
  ['name', 'title'],
  ['label', 'title'],
]);

const singular = (word: string) =>
  word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;

/**
 * The words that identify a key, so `seasons`, `season_count`, `numberOfSeasons` and `Seasons` are one key and
 * `name`, `label` and `title` are one key.
 */
export const keyStemOf = (key: string) =>
  key
    .replace(/([a-z\d])([A-Z])/gu, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !NOISE_WORDS.has(word))
    .map((word) => singular(word))
    .map((word) => SYNONYMS.get(word) ?? word)
    .sort()
    .join(' ');

const PAIR =
  /(?<![\p{L}\p{N}_$])["']?([A-Za-z_$][\w$-]*)["']?\s*[:=]\s*(?:\[\s*)?(?:"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`([^`\n]*)`|([^\s,;{}[\]()"'`][^,;}\])\n]*))/gu;

/** Whether `text` holds `value` as the value of a key that means `key`: `key: value`, `"key": "value"`, `key=value`. */
const hasKeyedValue = (text: string, key: string, value: string) => {
  const stem = keyStemOf(key);
  for (const match of text.matchAll(PAIR)) {
    const raw = match[2] ?? match[3] ?? match[4] ?? match[5] ?? '';
    if (keyStemOf(match[1] ?? '') === stem && hasValueToken(raw, value)) return true;
  }

  return false;
};

const csvCells = (line: string) =>
  [...line.matchAll(/"((?:[^"]|"")*)"|([^,]*)(?:,|$)/gu)].map((m) => m[1] ?? m[2] ?? '');

const hasCsvValue = (text: string, key: string, value: string) => {
  const [header = '', ...rows] = text.split(/\r?\n/u);
  const stem = keyStemOf(key);
  const columns = csvCells(header)
    .map((cell, index) => ({ cell, index }))
    .filter(({ cell }) => keyStemOf(cell) === stem)
    .map(({ index }) => index);

  return columns.some((column) => rows.some((row) => hasValueToken(csvCells(row)[column] ?? '', value)));
};

/** Whether one sentence or line of designer text names a word that means `key` together with `value`. */
const namesKeyedValue = (text: string, key: string, value: string) => {
  const stem = keyStemOf(key);

  return text
    .split(/[.!?;\n]+(?!\d)/u)
    .some(
      (sentence) =>
        hasValueToken(sentence, value) &&
        (sentence.match(/[\p{L}\p{N}_$]+/gu) ?? []).some((word) => keyStemOf(word) === stem),
    );
};

export type SampleField = { key: string; value: string };

export const fieldKeyOf = ({ key, value }: SampleField) => `${key}=${value}`;

/**
 * The files that hold each `key=value` pair: the project's own data files (outside the design folder and everything
 * generated) with the value under the same or an equivalent key, and what the designer wrote (comments, briefs,
 * notes) when it names the field and the value together, and the product's sample records for the pairs `sample`
 * did not write itself (see `rememberWrittenFields`) and outside the record being rewritten.
 * Returns the project-relative paths of the sources of each pair, keyed by `fieldKeyOf`.
 */
export const fieldValueSourcesOf = (
  projectRoot: string,
  product: string,
  record: { records: string; name: string },
  fields: SampleField[],
): Map<string, string[]> => {
  const found = new Map(fields.map((field) => [fieldKeyOf(field), [] as string[]]));
  const design = join(projectRoot, '.ethlete', 'design', product);
  let seen = 0;

  const check = (path: string, text: string) => {
    const csv = /\.(?:csv|tsv)$/iu.test(path);
    for (const field of fields) {
      if (csv ? hasCsvValue(text, field.key, field.value) : hasKeyedValue(text, field.key, field.value))
        found.get(fieldKeyOf(field))?.push(relative(projectRoot, path));
    }
  };

  const visit = (dir: string, depth: number) => {
    for (const entry of entriesOf(dir)) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < MAX_DEPTH && !SKIPPED_DIRS.has(entry.name) && path !== join(projectRoot, '.ethlete'))
          visit(path, depth + 1);
        continue;
      }
      if (!entry.isFile() || !DATA_FILE.test(entry.name) || SKIPPED_FILE.test(entry.name) || seen >= MAX_FILES)
        continue;
      if (statSync(path).size > MAX_BYTES) continue;
      seen++;
      check(path, readFileSync(path, 'utf8'));
    }
  };
  visit(projectRoot, 0);

  const written = writtenFieldsOf(design);
  const sampleDir = join(design, 'sample-data');
  for (const entry of entriesOf(sampleDir)) {
    if (!entry.isFile() || !entry.name.endsWith('.ts') || entry.name === 'shapes.ts') continue;
    const file = entry.name.slice(0, -3);
    const path = join(sampleDir, entry.name);
    for (const { name, pairs } of recordPairsOf(readFileSync(path, 'utf8'))) {
      if (file === record.records && name === record.name) continue;
      for (const field of fields)
        for (const pair of pairs) {
          const wrote = written[`${file}/${name}`]?.[pair.key] === pair.value;
          if (!wrote && keyStemOf(pair.key) === keyStemOf(field.key) && hasValueToken(pair.value, field.value))
            found.get(fieldKeyOf(field))?.push(relative(projectRoot, path));
        }
    }
  }

  for (const text of designerTextsOf(design))
    for (const field of fields)
      if (namesKeyedValue(text, field.key, field.value))
        found.get(fieldKeyOf(field))?.push(relative(projectRoot, design));

  return found;
};

const jsonOf = (path: string): Record<string, unknown> | null => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
};

/** What the designer wrote in the product: comments, sketch briefs and round or variant notes. */
const designerTextsOf = (design: string): string[] => {
  const texts: string[] = [];
  const add = (value: unknown) => {
    if (typeof value === 'string') texts.push(value);
  };
  for (const entry of entriesOf(join(design, 'comments'))) add(jsonOf(join(design, 'comments', entry.name))?.['text']);
  for (const entry of entriesOf(join(design, 'sketches'))) {
    const sketch = jsonOf(join(design, 'sketches', entry.name, 'sketch.json'));
    if (!sketch) continue;
    add(sketch['brief']);
    for (const round of (sketch['rounds'] as { note?: unknown }[] | undefined) ?? []) add(round.note);
    for (const info of Object.values((sketch['variantInfo'] as Record<string, { note?: unknown }> | undefined) ?? {}))
      add(info.note);
  }

  return texts;
};

const WRITTEN_FILE = 'written-by-sample.json';

type WrittenFields = Record<string, Record<string, string>>;

const writtenFieldsOf = (design: string): WrittenFields =>
  (jsonOf(join(design, 'sample-data', WRITTEN_FILE)) as WrittenFields | null) ?? {};

/** Notes which values `sample` put into a record, so they stop counting as data for later calls. */
export const rememberWrittenFields = (
  design: string,
  record: { records: string; name: string },
  fields: SampleField[],
) => {
  const written = writtenFieldsOf(design);
  const id = `${record.records}/${record.name}`;
  written[id] = { ...written[id], ...Object.fromEntries(fields.map(({ key, value }) => [key, value])) };
  writeFileSync(join(design, 'sample-data', WRITTEN_FILE), `${JSON.stringify(written, null, 2)}\n`);
};

/** The records of a sample-data file with their string and number fields. */
const recordPairsOf = (code: string) => {
  const source = ts.createSourceFile('records.ts', code, ts.ScriptTarget.Latest, true);
  const exported = source.statements.find(ts.isExportAssignment);
  let records: ts.Expression | undefined = exported?.expression;
  while (records && (ts.isSatisfiesExpression(records) || ts.isAsExpression(records))) records = records.expression;
  if (!records || !ts.isObjectLiteralExpression(records)) return [];

  const nameOf = (name: ts.PropertyName) => (ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : null);

  return records.properties.filter(ts.isPropertyAssignment).flatMap((property) => {
    const name = nameOf(property.name);
    if (name === null || !ts.isObjectLiteralExpression(property.initializer)) return [];
    const pairs = property.initializer.properties.filter(ts.isPropertyAssignment).flatMap((field) => {
      const key = nameOf(field.name);
      const value = field.initializer;
      return key !== null && (ts.isStringLiteralLike(value) || ts.isNumericLiteral(value))
        ? [{ key, value: value.text }]
        : [];
    });

    return [{ name, pairs }];
  });
};
