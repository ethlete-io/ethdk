import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';

const RELATIVE_SPECIFIER = /(\b(?:from|import)\s*\(?\s*)(['"])(\.{1,2}\/[^'"\n]*)\2/gu;
const EXTENSIONS = ['', '.ts', '.mts', '.js', '.mjs', '/index.ts'];

const isInside = (root, path) => path === root || path.startsWith(root + sep);

const fileOf = (base) =>
  EXTENSIONS.map((extension) => base + extension).find((path) => existsSync(path) && statSync(path).isFile());

const specifierOf = (from, to) => {
  const path = relative(from, to).split(sep).join('/');

  return path.startsWith('.') ? path : `./${path}`;
};

/** `source` (a file in `fromDir`) as it must read in `toDir`: a relative import of a file outside `roundDir` points at the same file from the new place, one of a file inside `roundDir` is copied next to `toDir` (its own imports relocated the same way); resolves the new text and the files to write. */
export async function relocatedSourceOf({ source, fromDir, toDir, roundDir }) {
  const copies = new Map();
  const relocate = async (text, from, to) => {
    const replacements = [];
    for (const match of text.matchAll(RELATIVE_SPECIFIER)) {
      const target = resolve(from, match[3]);
      const file = fileOf(target);
      if (file && isInside(roundDir, file)) {
        const destination = join(toDir, relative(roundDir, file));
        if (!copies.has(destination)) {
          copies.set(destination, null);
          copies.set(destination, await relocate(await readFile(file, 'utf8'), dirname(file), dirname(destination)));
        }
        replacements.push([
          match[0],
          `${match[1]}${match[2]}${specifierOf(to, join(toDir, relative(roundDir, target)))}${match[2]}`,
        ]);
      } else {
        replacements.push([match[0], `${match[1]}${match[2]}${specifierOf(to, target)}${match[2]}`]);
      }
    }

    return replacements.reduce((current, [old, next]) => current.replace(old, next), text);
  };
  const text = await relocate(source, fromDir, toDir);

  return { source: text, copies: [...copies].map(([path, content]) => [path, content]) };
}
