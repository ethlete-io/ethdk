import { readdirSync, type Dirent } from 'node:fs';
import { join, relative } from 'node:path';

const IMAGE_FILE = /\.(?:webp|png|jpe?g|avif)$/iu;
const SKIPPED_DIRS = new Set([
  'node_modules',
  '.git',
  '.ethlete',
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
const MIN_IMAGES = 20;
const MAX_DEPTH = 5;
const MAX_JSON = 3;

export type LocalImageSource = { dir: string; images: number; catalogs: string[] };

const entriesOf = (dir: string): Dirent[] => {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
};

const catalogsNear = (projectRoot: string, dir: string) => {
  const parent = join(dir, '..');
  const found: string[] = [];
  const visit = (current: string, depth: number) => {
    for (const entry of entriesOf(current)) {
      const path = join(current, entry.name);
      if (entry.isFile() && entry.name.endsWith('.json')) found.push(relative(projectRoot, path));
      else if (entry.isDirectory() && depth < 2 && !SKIPPED_DIRS.has(entry.name) && path !== dir)
        visit(path, depth + 1);
    }
  };
  visit(parent, 0);

  return found.slice(0, MAX_JSON);
};

/** Folders of the project that hold real images in bulk (and the JSON files beside them), outside the design folder. */
export const localImageSourcesOf = (projectRoot: string): LocalImageSource[] => {
  const sources: LocalImageSource[] = [];
  const visit = (dir: string, depth: number) => {
    const entries = entriesOf(dir);
    const images = entries.filter((entry) => entry.isFile() && IMAGE_FILE.test(entry.name)).length;
    if (images >= MIN_IMAGES)
      sources.push({ dir: relative(projectRoot, dir), images, catalogs: catalogsNear(projectRoot, dir) });
    if (depth >= MAX_DEPTH) return;
    for (const entry of entries)
      if (entry.isDirectory() && !SKIPPED_DIRS.has(entry.name)) visit(join(dir, entry.name), depth + 1);
  };
  visit(projectRoot, 0);

  return sources.sort((a, b) => b.images - a.images).slice(0, 3);
};
