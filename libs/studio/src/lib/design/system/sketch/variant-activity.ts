import { createHash } from 'crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'path';
import { relativeSpecifierOf, Sketch, SOURCE_FILE, variantDirOf, withSharedImports } from './sketch';

/** What a variant's files show about its agent: when one last changed, and whether none differs from its copy source yet. */
export type VariantActivity = { changedAt: string | null; untouched: boolean };

const IGNORED = new Set(['tsconfig.json']);

const filesOf = (dir: string) =>
  existsSync(dir)
    ? (readdirSync(dir, { recursive: true }) as string[])
        .filter((path) => !IGNORED.has(path) && statSync(resolve(dir, path)).isFile())
        .sort()
    : [];

const hashOf = (path: string) => createHash('sha1').update(readFileSync(path)).digest('hex');

const relocatedSourceOf = (options: { source: string; current: string; variant: string; part: string }) => {
  const { source, current, variant, part } = options;

  return source.replace(/(['"])(\.{1,2}\/[^'"]+)\1/gu, (...[match = '', quote = '', specifier = '']: string[]) => {
    const target = resolve(dirname(current), specifier);
    const fromPart = relative(part, target);

    return fromPart.startsWith('..') || isAbsolute(fromPart)
      ? `${quote}${relativeSpecifierOf({ from: variant, to: target })}${quote}`
      : match;
  });
};

/**
 * Per variant: the newest change time of its files, and whether its files are still a copy - of the product's current
 * files or of an earlier variant - so the agent has drawn nothing in it yet. Read from the files alone, so a forgotten
 * report or a stopped agent cannot leave a wrong state.
 */
export const variantActivityOf = (options: { productDir: string; sketch: Sketch }) => {
  const { productDir, sketch } = options;
  const fingerprints = new Map<string, string>();

  return Object.fromEntries(
    sketch.variants.map((variant): [string, VariantActivity] => {
      const dir = variantDirOf(sketch, variant);
      const files = filesOf(dir);
      const changedAt = files.reduce((newest, path) => Math.max(newest, statSync(resolve(dir, path)).mtimeMs), 0);
      const hashes = files.map((path) => `${path}:${hashOf(resolve(dir, path))}`);
      const fingerprint = hashes.join('\n');
      const copiesCurrent = files.every((path) => {
        const current = resolve(productDir, path);

        if (!existsSync(current) || !statSync(current).isFile()) return false;

        const variant = resolve(dir, path);
        const copy = readFileSync(variant);
        const source = readFileSync(current);
        const part = resolve(productDir, ...path.split(sep).slice(0, 2));

        return (
          source.equals(copy) ||
          (SOURCE_FILE.test(path) &&
            relocatedSourceOf({
              source: withSharedImports({ source: source.toString('utf8'), file: current, partDir: part }),
              current,
              variant,
              part,
            }) === copy.toString('utf8'))
        );
      });
      const copiesEarlier = files.length > 0 && [...fingerprints.values()].includes(fingerprint);

      fingerprints.set(variant, fingerprint);

      return [
        variant,
        {
          changedAt: changedAt === 0 ? null : new Date(changedAt).toISOString(),
          untouched: copiesCurrent || copiesEarlier,
        },
      ];
    }),
  );
};
