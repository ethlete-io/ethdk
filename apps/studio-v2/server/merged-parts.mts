import { existsSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { exportsThemes } from './product-theme.mts';

const PART_ENTRY = 'direction.component.ts';
const PART_IMPORT = /^@design\/([\w.-]+)\/([\w.-]+)$/u;
const SHAPE_DATA = /\s(?:d|points)\s*=\s*"([^"]{24,})"/gu;

export type MergedPart = {
  part: string;
  file: string;
  importPath: string;
  name: string;
  selector: string | null;
};

const pascalCaseOf = (part: string) =>
  part
    .split(/[^a-z0-9]+/iu)
    .filter(Boolean)
    .map((word) => word[0]?.toUpperCase() + word.slice(1))
    .join('');

/** The import path a direction uses for the merged part `<layer>/<part>` of its own product. */
export const partImportPathOf = (part: string) => `@design/${part}`;

/** Lists the merged parts of a product, except its theme, with the import a direction uses for each. */
export const mergedPartsOf = (designRoot: string, product: string): MergedPart[] => {
  const mergedFile = join(designRoot, product, 'merged.json');

  if (!existsSync(mergedFile)) return [];

  return Object.keys(JSON.parse(readFileSync(mergedFile, 'utf8')) as Record<string, unknown>).flatMap((part) => {
    const file = join(designRoot, product, part, PART_ENTRY);

    const source = existsSync(file) ? readFileSync(file, 'utf8') : null;

    if (source === null || exportsThemes(source)) return [];

    const selector = /\bselector\s*:\s*['"`]([^'"`]+)['"`]/u.exec(source)?.[1] ?? null;

    return [{ part, file, importPath: partImportPathOf(part), name: `${pascalCaseOf(part)}Part`, selector }];
  });
};

/** The lines that tell an agent how to use a merged part: the import, the `imports` entry and the tag. */
export const importLineOf = ({ name, importPath, selector }: MergedPart) =>
  `import ${name} from '${importPath}'; imports: [${name}]` + (selector ? `; <${selector} />` : '');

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

const importsPart = (source: string, importPath: string) =>
  new RegExp(`\\bfrom\\s*['"]${importPath.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}['"]`, 'u').test(source);

/** Names the merged parts whose shape data a direction source contains without importing the part. */
export const copiedPartsOf = (source: string, parts: MergedPart[]): MergedPart[] =>
  parts.filter((part) => {
    if (importsPart(source, part.importPath)) return false;

    const shapes = [...readFileSync(part.file, 'utf8').matchAll(SHAPE_DATA)].map((match) => match[1] ?? '');

    return shapes.some((shape) => source.includes(shape));
  });
