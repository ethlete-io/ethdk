import { existsSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';

const PART_ENTRY = 'direction.component.ts';
const THEMES_EXPORT = /\bexport\s+const\s+(?:themes|surfaceThemes|colorThemes)\b/u;
const SWITCHES_EXPORT = /\bexport\s+const\s+switches\b/u;
const PART_IMPORT = /^@design\/([\w.-]+)\/([\w.-]+)$/u;
const SDK_IMPORT = /^@design-sdk\/(components\/[\w.-]+)$/u;
const SHAPE_DATA = /\s(?:d|points)\s*=\s*"([^"]{24,})"/gu;

export type PartExport = {
  name: string;
  isDefault: boolean;
  selector: string | null;
  shapes: string[];
};

export type MergedName = {
  part: string;
  file: string;
  isTheme: boolean;
  variant?: string;
  round?: string;
  mergedAt?: string;
};

type MergedEntry = { variant?: string; round?: string; at?: string; changedAt?: string };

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

export const exportsThemes = (source: string) => THEMES_EXPORT.test(source);

/** True when the merged part declares no `switches` export, so its base case is its only case. */
export const hasOnlyBaseCase = (designRoot: string, product: string, part: string) => {
  const file = join(designRoot, product, part, PART_ENTRY);

  return existsSync(file) && !SWITCHES_EXPORT.test(readFileSync(file, 'utf8'));
};

/** Lists every merged part of a product, its theme parts included, with the file of each. */
export const mergedNamesOf = (designRoot: string, product: string): MergedName[] => {
  const mergedFile = join(designRoot, product, 'merged.json');

  if (!existsSync(mergedFile)) return [];

  const merged = JSON.parse(readFileSync(mergedFile, 'utf8')) as Record<string, MergedEntry | string>;

  return Object.entries(merged).map(([part, value]) => {
    const file = join(designRoot, product, part, PART_ENTRY);
    const entry = typeof value === 'object' && value ? value : {};

    return {
      part,
      file,
      isTheme: existsSync(file) && exportsThemes(readFileSync(file, 'utf8')),
      variant: entry.variant,
      round: entry.round,
      mergedAt: entry.changedAt ?? entry.at,
    };
  });
};

/** Lists the merged parts a direction can import, theme parts left out, with the import a direction uses for each. */
export const mergedPartsOf = (designRoot: string, product: string): MergedPart[] =>
  mergedNamesOf(designRoot, product).flatMap(({ part, file, isTheme }) =>
    isTheme || !existsSync(file)
      ? []
      : [
          {
            part,
            file,
            importPath: partImportPathOf(part),
            exports: exportsOf(readFileSync(file, 'utf8'), `${pascalCaseOf(part)}Part`),
          },
        ],
  );

/** Maps each merged part of a product to the other merged parts that import it through `@design/<layer>/<part>`. */
export const mergedPartUsersOf = (designRoot: string, product: string): Map<string, string[]> => {
  const parts = mergedNamesOf(designRoot, product);
  const usersByPart = new Map<string, string[]>(parts.map(({ part }) => [part, []]));

  for (const { part, file } of parts) {
    if (!existsSync(file)) continue;

    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
    const importedParts = new Set<string>();

    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;

      const match = PART_IMPORT.exec(statement.moduleSpecifier.text);

      if (!match) continue;

      const importedPart = `${match[1]}/${match[2]}`;

      if (importedPart !== part) importedParts.add(importedPart);
    }

    for (const importedPart of importedParts) usersByPart.get(importedPart)?.push(part);
  }

  return usersByPart;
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

/** The import path a product direction uses for the merged SDK change `components/<name>`. */
export const sdkImportPathOf = (target: string) => `@design-sdk/${target}`;

/** Resolves `@design-sdk/components/<name>` to the merged SDK change in `mergedDir`; null for any other import. */
export const mergedSdkFileOf = (mergedDir: string, id: string) => {
  const target = SDK_IMPORT.exec(id)?.[1];

  return target ? join(mergedDir, target, PART_ENTRY) : null;
};

/**
 * The import line of the merged SDK change `components/<name>` in `file`, or null while the file is missing. Its named
 * piece wins over the default export: a product renders it under the SDK selector, so the line names no tag.
 */
export const sdkImportLineOf = (file: string, target: string) => {
  if (!existsSync(file)) return null;

  const found = exportsOf(readFileSync(file, 'utf8'), `Sdk${pascalCaseOf(target.split('/')[1] ?? '')}`);
  const piece = found.find(({ isDefault }) => !isDefault);
  const partExport = piece ? { ...piece, selector: null } : found[0];

  return partExport
    ? importLineOf({ part: target, file, importPath: sdkImportPathOf(target), exports: [partExport] }, partExport)
    : null;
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
