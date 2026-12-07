import { existsSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { exportsThemes } from './product-theme.mts';

const PART_ENTRY = 'direction.component.ts';
const PART_IMPORT = /^@design\/([\w.-]+)\/([\w.-]+)$/u;
const SHAPE_DATA = /\s(?:d|points)\s*=\s*"([^"]{24,})"/gu;

export type PartExport = {
  name: string;
  isDefault: boolean;
  selector: string | null;
  shapes: string[];
};

export type MergedPart = {
  part: string;
  file: string;
  importPath: string;
  exports: PartExport[];
};

const EXPORTED_CLASS = /\bexport\s+(default\s+)?class\s+(\w+)/gu;
const SELECTOR = /\bselector\s*:\s*['"`]([^'"`]+)['"`]/u;

const pascalCaseOf = (part: string) =>
  part
    .split(/[^a-z0-9]+/iu)
    .filter(Boolean)
    .map((word) => word[0]?.toUpperCase() + word.slice(1))
    .join('');

/** The import path a direction uses for the merged part `<layer>/<part>` of its own product. */
export const partImportPathOf = (part: string) => `@design/${part}`;

const exportsOf = (source: string, defaultName: string): PartExport[] => {
  let start = 0;

  return [...source.matchAll(EXPORTED_CLASS)].flatMap((match) => {
    const segment = source.slice(start, match.index);
    const isDefault = Boolean(match[1]);
    const selector = SELECTOR.exec(segment)?.[1] ?? null;

    start = match.index + match[0].length;

    if (!isDefault && !selector) return [];

    return [
      {
        name: isDefault ? defaultName : (match[2] ?? ''),
        isDefault,
        selector,
        shapes: [...segment.matchAll(SHAPE_DATA)].map((shape) => shape[1] ?? ''),
      },
    ];
  });
};

/** Lists the merged parts of a product, except its theme, with the import a direction uses for each. */
export const mergedPartsOf = (designRoot: string, product: string): MergedPart[] => {
  const mergedFile = join(designRoot, product, 'merged.json');

  if (!existsSync(mergedFile)) return [];

  return Object.keys(JSON.parse(readFileSync(mergedFile, 'utf8')) as Record<string, unknown>).flatMap((part) => {
    const file = join(designRoot, product, part, PART_ENTRY);

    const source = existsSync(file) ? readFileSync(file, 'utf8') : null;

    if (source === null || exportsThemes(source)) return [];

    return [
      { part, file, importPath: partImportPathOf(part), exports: exportsOf(source, `${pascalCaseOf(part)}Part`) },
    ];
  });
};

/** The lines that tell an agent how to use a part export: the import, the `imports` entry and the tag. */
export const importLineOf = (part: MergedPart, { name, isDefault, selector }: PartExport) =>
  `import ${isDefault ? name : `{ ${name} }`} from '${part.importPath}'; imports: [${name}]` +
  (selector ? `; <${selector} />` : '');

/**
 * Resolves `@design/<layer>/<part>` imported from a file under `<designRoot>/<product>/` to that product's merged part.
 * Returns null for any other import.
 */
export const mergedPartFileOf = (designRoot: string, id: string, importer: string | undefined) => {
  const match = PART_IMPORT.exec(id);
  const path = importer && relative(designRoot, importer.split('?')[0] ?? '');
  const product = path && !path.startsWith('..') ? path.split(sep)[0] : null;

  return match && product ? join(designRoot, product, match[1] ?? '', match[2] ?? '', PART_ENTRY) : null;
};

const importsOf = (source: string, importPath: string) => {
  const path = importPath.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const clauses = [...source.matchAll(new RegExp(`\\bimport\\s+([^;]*?)\\s+from\\s*['"]${path}['"]`, 'gu'))];

  return clauses.map((clause) => clause[1] ?? '');
};

const importsNamed = (clauses: string[], name: string) =>
  clauses.some((clause) => new RegExp(`[{,]\\s*${name}\\b(?:\\s+as\\s+\\w+)?\\s*[,}]`, 'u').test(clause));

/**
 * Names the part exports whose shape data a direction holds without importing them. A copied named piece is named
 * instead of the board; the board counts as imported once anything of its part is.
 */
export const copiedExportsOf = (source: string, parts: MergedPart[]) =>
  parts.flatMap((part) => {
    const clauses = importsOf(source, part.importPath);
    const copied = part.exports.filter(({ shapes }) => shapes.some((shape) => source.includes(shape)));
    const named = copied.filter((partExport) => !partExport.isDefault && !importsNamed(clauses, partExport.name));
    const board = clauses.length ? [] : copied.filter(({ isDefault }) => isDefault);

    return (named.length ? named : board).map((partExport) => ({ part, partExport }));
  });
