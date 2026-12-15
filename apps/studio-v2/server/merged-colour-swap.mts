import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { COLOURS_PART, foundationOf } from '../src/app/foundations.mts';
import { accentThemeOf, withColourRolesSwapped } from './colour-placeholders.mts';
import { jsonText } from './http.mts';
import { mergedNamesOf } from './merged-parts.mts';
import { partHashOf, readJson } from './sketch-actions.mts';

const DIRECTION_FILE = 'direction.component.ts';

/**
 * Swaps the colour placeholders and own logo colours of a part that was just merged into a product whose colours are
 * merged, and records the new content hash. Must run before the users of the part are marked checking: their diff of
 * the merge is built from the merged file.
 */
export const swapMergedColourRoles = ({
  designRoot,
  product,
  part,
  write,
}: {
  designRoot: string;
  product: string;
  part: string;
  write: (file: string, content: string) => void;
}) => {
  const merged = mergedNamesOf(designRoot, product);
  const entry = merged.find((candidate) => candidate.part === part);
  if (!entry || entry.isTheme || !existsSync(entry.file) || !merged.some(({ isTheme }) => isTheme)) return;

  const source = readFileSync(entry.file, 'utf8');
  const colorsFile = join(designRoot, product, COLOURS_PART, DIRECTION_FILE);
  const swapped = withColourRolesSwapped(source, {
    ownColours: !!foundationOf(part)?.ownColours,
    accentTheme: existsSync(colorsFile) ? accentThemeOf(readFileSync(colorsFile, 'utf8')) : undefined,
  });
  if (swapped === source) return;

  write(entry.file, swapped);
  const mergedFile = join(designRoot, product, 'merged.json');
  const record = readJson<Record<string, unknown>>(mergedFile);
  const current = record[part];
  if (current && typeof current === 'object')
    write(mergedFile, jsonText({ ...record, [part]: { ...current, hash: partHashOf(dirname(entry.file)) } }));
};
