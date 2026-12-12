import { readFileSync, readdirSync, statSync, type Dirent } from 'node:fs';
import { join, relative } from 'node:path';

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

/**
 * The data files a sample field value may come from: the project's own data files (outside the design folder's
 * assets and everything generated), the product's sample-data records other than the one being written, and what
 * the designer wrote (comments, briefs, notes).
 * Returns the project-relative paths of the files that hold each value as a whole token.
 */
export const fieldValueSourcesOf = (
  projectRoot: string,
  product: string,
  record: { records: string; name: string },
  values: string[],
): Map<string, string[]> => {
  const found = new Map(values.map((value) => [value, [] as string[]]));
  const design = join(projectRoot, '.ethlete', 'design', product);
  let seen = 0;

  const check = (path: string, text: string) => {
    for (const [value, files] of found) if (hasValueToken(text, value)) files.push(relative(projectRoot, path));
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

  for (const entry of entriesOf(join(design, 'sample-data'))) {
    if (!entry.isFile() || !entry.name.endsWith('.ts') || entry.name === 'shapes.ts') continue;
    const path = join(design, 'sample-data', entry.name);
    const text = readFileSync(path, 'utf8');
    check(path, entry.name === `${record.records}.ts` ? withoutRecord(text, record.name) : text);
  }

  for (const text of designerTextsOf(design)) check(design, text);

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

const withoutRecord = (text: string, name: string) =>
  text
    .split('\n')
    .filter((line) => !new RegExp(`^\\s*['"]?${escaped(name)}['"]?\\s*:`, 'u').test(line))
    .join('\n');
