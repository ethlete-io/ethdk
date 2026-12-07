import { existsSync, readdirSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { classifyImport, SHARED_PREFIX } from '../imports';
import { importsOf } from '../ts-source';
import { Sketch, sharedDirOf, variantDirOf } from './sketch';

const DESIGN_HELPER = /^@ethlete\/components\/design\/([a-z0-9-]+)$/u;

const tsFilesIn = (dir: string) =>
  existsSync(dir)
    ? (readdirSync(dir, { recursive: true }) as string[])
        .filter((path) => path.endsWith('.ts'))
        .map((path) => resolve(dir, path))
    : [];

/**
 * The parts a variant draws through their own design helpers (`@ethlete/components/design/<name>`), imported by
 * the variant's files or by the `shared/` files they import. What such a helper draws is that part, not an imitation of it.
 */
export const drawnPartsOf = (sketch: Sketch, variant: string): Set<string> =>
  importedSpecifiersOf(
    sketch,
    variant,
  )((specifier) => {
    const helper = DESIGN_HELPER.exec(specifier)?.[1];

    return helper ? `components/${helper}` : null;
  });

/** The parts a variant imports as `@system/<layer>/<name>`, in its files or the `shared/` files they import. */
export const importedPartsOf = (sketch: Sketch, variant: string): Set<string> =>
  importedSpecifiersOf(
    sketch,
    variant,
  )((specifier) => {
    const imported = classifyImport(specifier);

    return imported.kind === 'part' && !imported.stylesheet ? `${imported.layer}/${imported.name}` : null;
  });

const importedSpecifiersOf = (sketch: Sketch, variant: string) => (keyOf: (specifier: string) => string | null) => {
  if (!sketch.dir) return new Set<string>();

  const sharedDir = sharedDirOf(sketch);
  const parts = new Set<string>();
  const seen = new Set<string>();
  const queue = tsFilesIn(variantDirOf(sketch, variant));

  for (const file of queue) {
    if (seen.has(file) || !existsSync(file)) continue;
    seen.add(file);

    for (const specifier of importsOf(readFileSync(file, 'utf8'))) {
      const key = keyOf(specifier);

      if (key) parts.add(key);
      if (specifier.startsWith(SHARED_PREFIX))
        queue.push(resolve(sharedDir, `${specifier.slice(SHARED_PREFIX.length)}.ts`));
    }
  }

  return parts;
};
